"""
KYC document upload endpoints.

POST /api/kyc/upload        — upload a KYC document (multipart/form-data)
GET  /api/kyc/              — list current user's KYC documents
GET  /api/kyc/status        — quick check: are all docs approved?

Admin endpoints:
GET  /api/kyc/admin/pending — list all pending KYC docs (admin only)
PATCH /api/kyc/admin/{id}  — approve or reject a KYC doc
"""
import datetime
import os
import base64
import mimetypes

from fastapi import (
    APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile,
)
from fastapi.responses import FileResponse, Response, RedirectResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session
from typing import List, Optional

from app.core.config import settings
from app.core.deps import get_db, get_current_user, require_role, get_tenant_id, get_current_user_optional
from app.core.upload_static import is_private_upload_dir
from app.core.file_access import UnsafePathError, is_within_root, path_fingerprint, resolve_in_root, verify_file_token
from app.core.storage import get_storage
from app.models.kyc import KYCDocument, KYCUpdateRequest
from app.models.user import User
from app.services import audit_service, kyc_management_service
from app.services.kyc_management_service import KYC_VIEW_ROLES, KycServiceError
from app.ai.agents import kyc_verification_agent
from app.schemas.kyc import (
    KycAgentQueryRequest,
    KycDocumentVerifyRequest,
    KycSubmissionAssignRequest,
    KycSubmissionLifecycleRequest,
)
from app.services.document_service import generate_kyc_pdf
from app.services.kyc_helper import validate_kyc_document
from app.services.kyc_links import KYC_STAFF_ROLES, decide_kyc_access, log_kyc_access, signed_kyc_url

router = APIRouter(prefix="/kyc", tags=["kyc"])


# --- Schemas ---

class KYCOut(BaseModel):
    id: int
    user_id: int
    user_email: Optional[str] = None
    user_name: Optional[str] = None
    user_role: Optional[str] = None
    doc_type: str
    file_url: str
    file_name: Optional[str] = None
    mime_type: Optional[str] = None
    size_bytes: Optional[int] = None
    status: str
    rejection_reason: Optional[str] = None
    is_superseded: Optional[bool] = False
    created_at: datetime.datetime
    model_config = {"from_attributes": True}


class KYCUpdateRequestOut(BaseModel):
    id: int
    user_id: int
    user_email: Optional[str] = None
    user_name: Optional[str] = None
    user_role: Optional[str] = None
    existing_doc_id: Optional[int] = None
    existing_doc_file_url: Optional[str] = None
    existing_doc_file_name: Optional[str] = None
    doc_type: str
    reason: str
    file_url: str
    file_name: Optional[str] = None
    mime_type: Optional[str] = None
    size_bytes: Optional[int] = None
    status: str
    rejection_reason: Optional[str] = None
    reviewed_by_id: Optional[int] = None
    reviewed_at: Optional[datetime.datetime] = None
    created_at: datetime.datetime
    updated_at: Optional[datetime.datetime] = None
    model_config = {"from_attributes": True}


class KYCStatusOut(BaseModel):
    all_approved: bool
    documents: List[KYCOut]


class KYCAdminUpdate(BaseModel):
    status: str             # approved | rejected
    rejection_reason: Optional[str] = None


# --- Helpers ---

def _format_kyc(doc: KYCDocument, viewer: Optional[User]) -> KYCOut:
    """`file_url` is a short-lived signed link for `viewer`, never the stored path."""
    out = KYCOut.model_validate(doc)
    out.file_url = signed_kyc_url("doc", doc.id, viewer, doc.file_url, doc.file_name, doc.mime_type)
    if doc.user:
        out.user_email = doc.user.email
        out.user_name = doc.user.full_name
        out.user_role = doc.user.role
    return out


def _format_update_request(req: KYCUpdateRequest, viewer: Optional[User]) -> KYCUpdateRequestOut:
    out = KYCUpdateRequestOut.model_validate(req)
    out.file_url = signed_kyc_url("upd", req.id, viewer, req.file_url, req.file_name, req.mime_type)
    if req.user:
        out.user_email = req.user.email
        out.user_name = req.user.full_name
        out.user_role = req.user.role
    if req.existing_doc:
        out.existing_doc_file_url = signed_kyc_url(
            "doc", req.existing_doc.id, viewer, req.existing_doc.file_url,
            req.existing_doc.file_name, req.existing_doc.mime_type)
        out.existing_doc_file_name = req.existing_doc.file_name
    return out


# --- Endpoints ---

# Documents a courier agency (tenant) submits about its own business. They are reviewed by the platform
# operator (Super Admin), never by the agency's own staff, so every tenant-level queue below excludes them.
BUSINESS_PREFIX = "biz_"

ALLOWED_KYC_TYPES = {
    "passport", "aadhaar", "pan", "driving_license", "voter_id",
    "gst_certificate", "gst_iec", "address_proof", "other",
}


ROLE_REQUIRED_DOCS = {
    "pickup_executive": {"aadhaar", "pan", "driving_license"},
    "driver": {"aadhaar", "pan", "driving_license"},
    "customer": {"aadhaar", "pan"},
}


@router.post("/upload", response_model=KYCOut, status_code=201)
def upload_kyc(
    doc_type: str = Form(...),
    file: UploadFile = File(...),
    expires_at: Optional[str] = Form(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Upload a KYC document (multipart/form-data)."""
    kind = (doc_type or "").strip().lower()
    if kind not in ALLOWED_KYC_TYPES:
        raise HTTPException(
            status_code=422,
            detail="Unknown doc_type '{0}'. Allowed: {1}.".format(
                doc_type, ", ".join(sorted(ALLOWED_KYC_TYPES))),
        )

    # Check existing documents of the same type: verified and pending docs cannot be re-uploaded
    existing_docs = db.query(KYCDocument).filter(
        KYCDocument.user_id == current_user.id,
        KYCDocument.doc_type == kind,
        KYCDocument.is_superseded.is_(False)
    ).all()
    for prev in existing_docs:
        if prev.status == "approved":
            raise HTTPException(
                status_code=400,
                detail=f"This {kind.replace('_', ' ').title()} document is already verified and approved. It cannot be uploaded again."
            )
        if prev.status == "pending":
            raise HTTPException(
                status_code=400,
                detail=f"A {kind.replace('_', ' ').title()} document is currently pending review by compliance. You cannot upload again while review is pending."
            )
        if prev.status == "rejected":
            prev.is_superseded = True

    stored = get_storage().save(file, "kyc/{0}".format(current_user.id))

    parsed_expires = None
    if expires_at:
        try:
            parsed_expires = datetime.datetime.fromisoformat(expires_at.replace("Z", "+00:00"))
        except Exception:
            pass

    doc = KYCDocument(
        user_id=current_user.id,
        doc_type=kind,
        file_url=stored.url,
        file_name=stored.file_name,
        storage_path=stored.storage_path,
        mime_type=stored.content_type,
        size_bytes=stored.size_bytes,
        checksum=stored.checksum,
        expires_at=parsed_expires,
        is_superseded=False,
        status="pending",
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return _format_kyc(doc, current_user)


@router.get("/", response_model=List[KYCOut])
def list_kyc_docs(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List all KYC documents submitted by the current user."""
    docs = (
        db.query(KYCDocument)
        .filter(KYCDocument.user_id == current_user.id)
        .order_by(KYCDocument.created_at.desc())
        .all()
    )
    return [_format_kyc(d, current_user) for d in docs]


@router.get("/status", response_model=KYCStatusOut)
def kyc_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Check whether all role-required KYC docs are present, approved, and unexpired (BE5, BE6)."""
    docs = (
        db.query(KYCDocument)
        .filter(
            KYCDocument.user_id == current_user.id,
            KYCDocument.is_superseded.is_(False)
        )
        .order_by(KYCDocument.created_at.desc())
        .all()
    )

    required_types = ROLE_REQUIRED_DOCS.get(current_user.role, {"aadhaar"})
    now = datetime.datetime.utcnow()

    approved_doc_types = set()
    for d in docs:
        if d.status == "approved":
            # Expiry check (BE6)
            if d.expires_at and d.expires_at < now:
                continue
            approved_doc_types.add(d.doc_type.lower())

    if current_user.is_verified:
        all_approved = True
    elif current_user.role == "customer":
        all_approved = len(approved_doc_types) > 0 or required_types.issubset(approved_doc_types)
    else:
        all_approved = required_types.issubset(approved_doc_types)
    return KYCStatusOut(all_approved=all_approved, documents=[_format_kyc(d, current_user) for d in docs])


@router.post("/update-request", response_model=KYCUpdateRequestOut, status_code=201)
def request_kyc_update(
    doc_type: str = Form(...),
    reason: str = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Customer: submit a request to update an existing approved KYC document."""
    kind = (doc_type or "").strip().lower()
    if kind == "gst_iec":
        kind = "gst_certificate"
    if kind not in ALLOWED_KYC_TYPES:
        raise HTTPException(
            status_code=422,
            detail="Unknown doc_type '{0}'. Allowed: {1}.".format(
                doc_type, ", ".join(sorted(ALLOWED_KYC_TYPES))
            ),
        )

    clean_reason = (reason or "").strip()
    if not clean_reason:
        raise HTTPException(status_code=400, detail="Reason for document change/update is required.")

    # Must have an existing approved document of this type
    existing_doc = (
        db.query(KYCDocument)
        .filter(
            KYCDocument.user_id == current_user.id,
            KYCDocument.doc_type == kind,
            KYCDocument.status == "approved",
            KYCDocument.is_superseded.is_(False),
        )
        .order_by(KYCDocument.created_at.desc())
        .first()
    )
    if not existing_doc:
        raise HTTPException(
            status_code=400,
            detail=f"No approved {kind.replace('_', ' ').title()} document found to update. Updates can only be requested for verified documents.",
        )

    # Check if there is already a pending update request
    pending_req = (
        db.query(KYCUpdateRequest)
        .filter(
            KYCUpdateRequest.user_id == current_user.id,
            KYCUpdateRequest.doc_type == kind,
            KYCUpdateRequest.status == "pending",
        )
        .first()
    )
    if pending_req:
        raise HTTPException(
            status_code=400,
            detail=f"An update request for {kind.replace('_', ' ').title()} is already pending compliance review.",
        )

    stored = get_storage().save(file, f"kyc/{current_user.id}")

    update_req = KYCUpdateRequest(
        user_id=current_user.id,
        existing_doc_id=existing_doc.id,
        doc_type=kind,
        reason=clean_reason,
        file_url=stored.url,
        file_name=stored.file_name,
        storage_path=stored.storage_path,
        mime_type=stored.content_type,
        size_bytes=stored.size_bytes,
        checksum=stored.checksum,
        status="pending",
    )
    db.add(update_req)
    db.commit()
    db.refresh(update_req)
    return _format_update_request(update_req, current_user)


@router.get("/update-requests", response_model=List[KYCUpdateRequestOut])
def list_my_update_requests(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Customer: list all KYC update requests submitted by the current user."""
    reqs = (
        db.query(KYCUpdateRequest)
        .filter(KYCUpdateRequest.user_id == current_user.id)
        .order_by(KYCUpdateRequest.created_at.desc())
        .all()
    )
    return [_format_update_request(r, current_user) for r in reqs]


# --- Admin ---

@router.get("/admin/pending", response_model=List[KYCOut])
def list_pending_kyc(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "operations")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: list all pending KYC documents for the current tenant."""
    docs = (
        db.query(KYCDocument)
        .join(User, KYCDocument.user_id == User.id)
        .filter(User.tenant_id == tenant_id, ~KYCDocument.doc_type.startswith(BUSINESS_PREFIX))
        .filter(KYCDocument.status == "pending")
        .order_by(KYCDocument.created_at.desc())
        .all()
    )
    return [_format_kyc(d, current_user) for d in docs]


@router.get("/admin/all", response_model=List[KYCOut])
def list_all_kyc(
    status: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "operations")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: list all KYC documents for the current tenant with optional status filter."""
    query = (
        db.query(KYCDocument)
        .join(User, KYCDocument.user_id == User.id)
        .filter(User.tenant_id == tenant_id, ~KYCDocument.doc_type.startswith(BUSINESS_PREFIX))
    )
    if status and isinstance(status, str) and not hasattr(status, 'default'):
        query = query.filter(KYCDocument.status == status)
    docs = query.order_by(KYCDocument.created_at.desc()).all()
    return [_format_kyc(d, current_user) for d in docs]


@router.get("/admin/overview")
def get_kyc_overview_metrics(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*KYC_VIEW_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return kyc_management_service.get_kyc_overview(db, tenant_id=tenant_id, actor=current_user)
    except KycServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.get("/admin/submissions")
def list_kyc_submissions_admin(
    q: Optional[str] = Query(default=None),
    entity_type: Optional[str] = Query(default=None),
    doc_category: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    assigned_reviewer_id: Optional[int] = Query(default=None),
    manual_review_only: bool = Query(default=False),
    incomplete_only: bool = Query(default=False),
    expiring_only: bool = Query(default=False),
    sort_by: str = Query(default="submitted_at"),
    sort_order: str = Query(default="desc"),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*KYC_VIEW_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return kyc_management_service.list_kyc_submissions(
            db,
            tenant_id=tenant_id,
            actor=current_user,
            q=q,
            entity_type=entity_type,
            doc_category=doc_category,
            status=status,
            assigned_reviewer_id=assigned_reviewer_id,
            manual_review_only=manual_review_only,
            incomplete_only=incomplete_only,
            expiring_only=expiring_only,
            sort_by=sort_by,
            sort_order=sort_order,
            skip=skip,
            limit=limit,
        )
    except KycServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.get("/admin/submissions/export")
def export_kyc_submissions_csv(
    entity_type: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*KYC_VIEW_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        csv_text = kyc_management_service.export_kyc_csv(
            db, tenant_id=tenant_id, actor=current_user, entity_type=entity_type, status=status
        )
        return Response(
            content=csv_text,
            media_type="text/csv",
            headers={"Content-Disposition": 'attachment; filename="kyc_submissions.csv"'},
        )
    except KycServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.post("/admin/submissions/upload", status_code=201)
def upload_kyc_submission_document(
    entity_type: str = Form(...),
    doc_type: str = Form(...),
    doc_category: Optional[str] = Form(default=None),
    entity_id: Optional[int] = Form(default=None),
    doc_number: Optional[str] = Form(default=None),
    issuing_authority: Optional[str] = Form(default=None),
    issue_date: Optional[str] = Form(default=None),
    expires_at: Optional[str] = Form(default=None),
    applicant_name: Optional[str] = Form(default=None),
    applicant_email: Optional[str] = Form(default=None),
    applicant_phone: Optional[str] = Form(default=None),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*KYC_VIEW_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return kyc_management_service.submit_kyc_document(
            db,
            tenant_id=tenant_id,
            actor=current_user,
            entity_type=entity_type,
            entity_id=entity_id,
            doc_category=doc_category or "",
            doc_type=doc_type,
            file=file,
            doc_number=doc_number,
            issuing_authority=issuing_authority,
            issue_date=issue_date,
            expires_at=expires_at,
            applicant_name=applicant_name,
            applicant_email=applicant_email,
            applicant_phone=applicant_phone,
        )
    except KycServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.post("/admin/automation/scan")
def trigger_kyc_automation_scan(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "operations")),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return kyc_management_service.run_kyc_automation_scan(
            db, tenant_id=tenant_id, actor=current_user
        )
    except KycServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.post("/admin/agent/query")
def query_kyc_verification_agent(
    body: KycAgentQueryRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*KYC_VIEW_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return kyc_verification_agent.answer_kyc_agent_query(
            db,
            tenant_id=tenant_id,
            actor=current_user,
            message=body.message,
            submission_id=body.submission_id,
        )
    except KycServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.get("/admin/submissions/{submission_id}")
def get_kyc_submission_detail(
    submission_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*KYC_VIEW_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return kyc_management_service.get_submission_detail(
            db, tenant_id=tenant_id, actor=current_user, submission_id=submission_id
        )
    except KycServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.post("/admin/submissions/{submission_id}/assign")
def assign_kyc_submission_reviewer(
    submission_id: int,
    body: KycSubmissionAssignRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "operations")),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return kyc_management_service.assign_reviewer(
            db,
            tenant_id=tenant_id,
            actor=current_user,
            submission_id=submission_id,
            reviewer_id=body.reviewer_id,
            notes=body.notes,
        )
    except KycServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.post("/admin/submissions/{submission_id}/lifecycle")
def transition_kyc_submission(
    submission_id: int,
    body: KycSubmissionLifecycleRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "operations")),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return kyc_management_service.transition_submission_lifecycle(
            db,
            tenant_id=tenant_id,
            actor=current_user,
            submission_id=submission_id,
            status=body.status,
            reason=body.reason,
            reviewer_notes=body.reviewer_notes,
        )
    except KycServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.patch("/admin/documents/{doc_id}/verify")
def verify_kyc_submission_document(
    doc_id: int,
    body: KycDocumentVerifyRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "operations")),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return kyc_management_service.verify_individual_document(
            db,
            tenant_id=tenant_id,
            actor=current_user,
            doc_id=doc_id,
            is_valid=body.is_valid,
            reviewer_notes=body.reviewer_notes,
        )
    except KycServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.patch("/admin/{doc_id}", response_model=KYCOut)
def review_kyc(
    doc_id: int,
    body: KYCAdminUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "operations")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: approve or reject a KYC document (tenant-scoped)."""
    doc = (
        db.query(KYCDocument)
        .join(User, KYCDocument.user_id == User.id)
        .filter(KYCDocument.id == doc_id, User.tenant_id == tenant_id, ~KYCDocument.doc_type.startswith(BUSINESS_PREFIX))
        .first()
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if body.status not in ("approved", "rejected"):
        raise HTTPException(status_code=400, detail="status must be 'approved' or 'rejected'")
    doc.status = body.status
    doc.rejection_reason = body.rejection_reason
    # Record who decided, so a compliance decision is attributable.
    doc.reviewed_by_id = current_user.id
    doc.reviewed_at = datetime.datetime.utcnow()
    doc.updated_at = doc.reviewed_at

    audit_service.record(
        db, action="kyc_document.review", actor=current_user,
        entity_type="kyc_document", entity_id=doc.id,
        new_value={"status": doc.status,
                   "rejection_reason": doc.rejection_reason},
        reason=doc.rejection_reason,
    )
    db.commit()
    db.refresh(doc)
    return _format_kyc(doc, current_user)


@router.post("/admin/{doc_id}/auto-validate")
def auto_validate_kyc_doc(
    doc_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "operations")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: Run automated heuristic & pattern validation on a KYC document."""
    doc = (
        db.query(KYCDocument)
        .join(User, KYCDocument.user_id == User.id)
        .filter(KYCDocument.id == doc_id, User.tenant_id == tenant_id, ~KYCDocument.doc_type.startswith(BUSINESS_PREFIX))
        .first()
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    return validate_kyc_document(doc, db)


@router.post("/admin/{doc_id}/auto-approve")
def auto_approve_kyc_doc(
    doc_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "operations")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Automatic KYC approval is permanently disabled; human compliance review is required."""
    doc = (
        db.query(KYCDocument)
        .join(User, KYCDocument.user_id == User.id)
        .filter(KYCDocument.id == doc_id, User.tenant_id == tenant_id, ~KYCDocument.doc_type.startswith(BUSINESS_PREFIX))
        .first()
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    audit_service.record(
        db,
        action="kyc_document.auto_approve_blocked",
        actor=current_user,
        entity_type="kyc_document",
        entity_id=doc.id,
        new_value={"status": doc.status},
        reason="Automatic KYC approval is disabled — manual compliance review required.",
        tenant_id=tenant_id,
    )
    db.commit()
    raise HTTPException(
        status_code=403,
        detail="Automatic KYC approval is disabled. Manual compliance review via /admin/{doc_id}/review is required.",
    )


@router.post("/admin/batch-auto-validate")
def batch_auto_validate_kyc(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "operations")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: Batch validate all pending KYC documents for tenant."""
    pending_docs = (
        db.query(KYCDocument)
        .join(User, KYCDocument.user_id == User.id)
        .filter(KYCDocument.status == "pending", User.tenant_id == tenant_id, ~KYCDocument.doc_type.startswith(BUSINESS_PREFIX))
        .all()
    )
    results = [validate_kyc_document(d, db) for d in pending_docs]
    auto_approvable_count = sum(1 for r in results if r["is_auto_approvable"])
    return {
        "total_scanned": len(results),
        "auto_approvable_count": auto_approvable_count,
        "results": results,
    }


@router.get("/admin/update-requests", response_model=List[KYCUpdateRequestOut])
def list_admin_update_requests(
    status: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "operations")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: list all KYC document update requests for the current tenant with optional status filter."""
    query = (
        db.query(KYCUpdateRequest)
        .join(User, KYCUpdateRequest.user_id == User.id)
        .filter(User.tenant_id == tenant_id)
    )
    if status and isinstance(status, str) and not hasattr(status, 'default') and status != 'all':
        query = query.filter(KYCUpdateRequest.status == status)
    reqs = query.order_by(KYCUpdateRequest.created_at.desc()).all()
    return [_format_update_request(r, current_user) for r in reqs]


@router.patch("/admin/update-requests/{request_id}", response_model=KYCUpdateRequestOut)
def review_kyc_update_request(
    request_id: int,
    body: KYCAdminUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "operations")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: approve or reject a KYC document update request (tenant-scoped)."""
    req = (
        db.query(KYCUpdateRequest)
        .join(User, KYCUpdateRequest.user_id == User.id)
        .filter(KYCUpdateRequest.id == request_id, User.tenant_id == tenant_id)
        .first()
    )
    if not req:
        raise HTTPException(status_code=404, detail="KYC update request not found")
    if body.status not in ("approved", "rejected"):
        raise HTTPException(status_code=400, detail="status must be 'approved' or 'rejected'")

    now = datetime.datetime.utcnow()
    req.reviewed_by_id = current_user.id
    req.reviewed_at = now
    req.updated_at = now

    if body.status == "approved":
        req.status = "approved"
        req.rejection_reason = None

        # Supersede any previous approved documents of this type for the user
        old_docs = (
            db.query(KYCDocument)
            .filter(
                KYCDocument.user_id == req.user_id,
                KYCDocument.doc_type == req.doc_type,
                KYCDocument.is_superseded.is_(False),
            )
            .all()
        )
        for old in old_docs:
            old.is_superseded = True

        # Create new active approved KYCDocument
        new_doc = KYCDocument(
            user_id=req.user_id,
            doc_type=req.doc_type,
            file_url=req.file_url,
            file_name=req.file_name,
            storage_path=req.storage_path,
            mime_type=req.mime_type,
            size_bytes=req.size_bytes,
            checksum=req.checksum,
            status="approved",
            reviewed_by_id=current_user.id,
            reviewed_at=now,
            is_superseded=False,
        )
        db.add(new_doc)

        audit_service.record(
            db, action="kyc_document.update_approved", actor=current_user,
            entity_type="kyc_update_request", entity_id=req.id,
            new_value={"status": "approved", "doc_type": req.doc_type, "user_id": req.user_id},
            reason=f"Approved KYC update request for {req.doc_type}: {req.reason}",
        )
    else:
        req.status = "rejected"
        req.rejection_reason = body.rejection_reason

        audit_service.record(
            db, action="kyc_document.update_rejected", actor=current_user,
            entity_type="kyc_update_request", entity_id=req.id,
            new_value={"status": "rejected", "rejection_reason": req.rejection_reason},
            reason=req.rejection_reason,
        )

    db.commit()
    db.refresh(req)
    return _format_update_request(req, current_user)


# --- Secure file serving ---------------------------------------------------
#
# Every path that returns KYC bytes goes through `_serve_kyc_file`:
#   authenticate (401) -> tenant/role/ownership (403) -> contained real path -> audit entry -> response.
# The public /uploads and /api/uploads mounts no longer serve the kyc/ tree (see app/main.py).



_log_kyc_access = log_kyc_access


def _decide_kyc_access(owner: Optional[User], actor: Optional[User], doc_type: Optional[str] = None):
    return decide_kyc_access(owner, actor, doc_type)


def _authorize_kyc_row(
    db: Session, request: Request, row, owner: Optional[User], actor: Optional[User], via: str,
    target_ref: Optional[str] = None,
) -> str:
    """Raise 401/403 (after auditing the denial) unless `actor` may read this row's file. Returns the reason."""
    allowed, reason = _decide_kyc_access(owner, actor, getattr(row, "doc_type", None))
    row_id = getattr(row, "id", None)
    if not allowed:
        _log_kyc_access(db, request, actor=actor, outcome="denied", reason=reason, via=via, doc_id=row_id,
                        owner_user_id=getattr(owner, "id", None), owner_tenant_id=getattr(owner, "tenant_id", None),
                        target_ref=target_ref)
        if actor is None:
            raise HTTPException(status_code=401, detail="Authentication required",
                                headers={"WWW-Authenticate": "Bearer"})
        raise HTTPException(status_code=403, detail="Not authorised")
    return reason


def _contained_file(row) -> Optional[str]:
    """Real path of the stored file if it exists inside the upload root, else None."""
    stored = getattr(row, "storage_path", None)
    if stored and os.path.isabs(stored):
        return stored if is_within_root(settings.UPLOAD_DIR, stored) and os.path.isfile(stored) else None
    rel = (getattr(row, "file_url", "") or "").replace("\\", "/").lstrip("/")
    for prefix in ("api/uploads/", "uploads/"):
        if rel.startswith(prefix):
            rel = rel[len(prefix):]
            break
    try:
        real = resolve_in_root(settings.UPLOAD_DIR, rel)
    except UnsafePathError:
        return None
    return real if os.path.isfile(real) else None


def _data_url_response(row, disposition: str) -> Optional[Response]:
    if not (row.file_url and row.file_url.startswith("data:")):
        return None
    try:
        header, encoded = row.file_url.split(",", 1)
        mime = header.split(";")[0].split(":")[1] if ":" in header else "application/pdf"
        name = row.file_name or "kyc_document"
        return Response(content=base64.b64decode(encoded), media_type=mime,
                        headers={"Content-Disposition": f'{disposition}; filename="{name}"'})
    except Exception:
        return None


def _serve_kyc_row(row, disposition: str) -> Response:
    """Bytes of an authorised KYC row. A missing file yields a generated summary PDF (not written to disk)."""
    if settings.STORAGE_PROVIDER.lower() == "s3":
        # Private object storage: authorisation already passed, so hand out a short-lived presigned URL.
        key = row.storage_path or (row.file_url or "").lstrip("/").replace("uploads/", "", 1)
        if key and not (row.file_url or "").startswith("data:"):
            presigned_url = get_storage().get_presigned_url(
                key,
                expires_in=getattr(settings, "AWS_S3_PRESIGNED_EXPIRY_SECONDS", 900),
                filename=row.file_name or f"KYC_{row.doc_type}_{row.id}.pdf",
                inline=(disposition == "inline"),
            )
            return RedirectResponse(url=presigned_url, status_code=307)
    as_data = _data_url_response(row, disposition)
    if as_data is not None:
        return as_data
    path = _contained_file(row)
    if path is None:
        pdf_bytes = generate_kyc_pdf(kyc_doc=row, user=getattr(row, "user", None))
        return Response(
            content=pdf_bytes, media_type="application/pdf",
            headers={"Content-Disposition": f'{disposition}; filename="KYC_{row.doc_type}_{row.id}.pdf"'},
        )
    mime = row.mime_type or mimetypes.guess_type(path)[0] or "application/octet-stream"
    return FileResponse(
        path=path, media_type=mime, filename=row.file_name or os.path.basename(path),
        content_disposition_type=disposition,
    )


@router.get("/view/{doc_id}")
def view_kyc_document(
    doc_id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Serve a KYC document inline (preview in an iframe or new tab). Owner, same-tenant staff or superadmin."""
    if current_user is None:
        _log_kyc_access(db, request, actor=None, outcome="denied", reason="unauthenticated", via="view", doc_id=doc_id)
        raise HTTPException(status_code=401, detail="Authentication required", headers={"WWW-Authenticate": "Bearer"})
    doc = db.query(KYCDocument).filter(KYCDocument.id == doc_id).first()
    if not doc:
        _log_kyc_access(db, request, actor=current_user, outcome="denied", reason="not_found", via="view", doc_id=doc_id)
        raise HTTPException(status_code=404, detail="KYC document not found")
    reason = _authorize_kyc_row(db, request, doc, doc.user, current_user, "view")
    _log_kyc_access(db, request, actor=current_user, outcome="allowed", reason=reason, via="view", doc_id=doc.id,
                    owner_user_id=doc.user_id, owner_tenant_id=getattr(doc.user, "tenant_id", None))
    return _serve_kyc_row(doc, "inline")


@router.get("/documents/{doc_id}/download")
@router.get("/{doc_id}/download")
def download_kyc_document(
    doc_id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Download a KYC document with an attachment header. Same access rule as `view`."""
    if current_user is None:
        _log_kyc_access(db, request, actor=None, outcome="denied", reason="unauthenticated", via="download", doc_id=doc_id)
        raise HTTPException(status_code=401, detail="Authentication required", headers={"WWW-Authenticate": "Bearer"})
    doc = db.query(KYCDocument).filter(KYCDocument.id == doc_id).first()
    if not doc:
        _log_kyc_access(db, request, actor=current_user, outcome="denied", reason="not_found", via="download", doc_id=doc_id)
        raise HTTPException(status_code=404, detail="KYC document not found")
    reason = _authorize_kyc_row(db, request, doc, doc.user, current_user, "download")
    _log_kyc_access(db, request, actor=current_user, outcome="allowed", reason=reason, via="download", doc_id=doc.id,
                    owner_user_id=doc.user_id, owner_tenant_id=getattr(doc.user, "tenant_id", None))
    return _serve_kyc_row(doc, "attachment")


@router.get("/signed/{token}/{name:path}")
@router.get("/signed/{token}")
def view_kyc_by_signed_link(
    token: str,
    request: Request,
    name: str = "",
    db: Session = Depends(get_db),
):
    """Serve a KYC file from a short-lived signed link (minted for an authorised user by the list endpoints).

    Browsers cannot attach the Authorization header to a new tab, iframe or <img>, so the link carries the
    proof instead. Expiry and signature are checked, then the issuing user's access is re-evaluated against
    the current document, owner and tenant, so a link stops working when access is revoked or the file moves.
    """
    ref = path_fingerprint(token)
    payload = verify_file_token(token)
    if not payload or payload.get("k") not in ("doc", "upd"):
        _log_kyc_access(db, request, actor=None, outcome="denied", reason="invalid_or_expired_link", via="signed", target_ref=ref)
        raise HTTPException(status_code=401, detail="Link is invalid or has expired",
                            headers={"WWW-Authenticate": "Bearer"})
    model = KYCDocument if payload["k"] == "doc" else KYCUpdateRequest
    row = db.query(model).filter(model.id == payload.get("id")).first()
    issuer = db.query(User).filter(User.id == payload.get("uid")).first()
    if issuer is None or not issuer.is_active or row is None:
        _log_kyc_access(db, request, actor=issuer, outcome="denied", reason="issuer_or_document_missing", via="signed",
                        doc_id=payload.get("id"), target_ref=ref)
        raise HTTPException(status_code=403, detail="Not authorised")
    if payload.get("tid") != issuer.tenant_id:
        _log_kyc_access(db, request, actor=issuer, outcome="denied", reason="tenant_changed", via="signed",
                        doc_id=row.id, target_ref=ref)
        raise HTTPException(status_code=403, detail="Not authorised")
    owner = row.user
    reason = _authorize_kyc_row(db, request, row, owner, issuer, "signed", target_ref=ref)
    _log_kyc_access(db, request, actor=issuer, outcome="allowed", reason=reason, via="signed", doc_id=row.id,
                    owner_user_id=row.user_id, owner_tenant_id=getattr(owner, "tenant_id", None), target_ref=ref)
    return _serve_kyc_row(row, "inline")


@router.get("/file/{file_path:path}")
def view_kyc_file_by_path(
    file_path: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Serve a stored KYC file by its relative path. Authenticated, tenant/role/ownership checked, KYC tree only.

    The path must resolve (symlinks included) to a file strictly inside `<UPLOAD_DIR>/kyc/` and must belong to
    a KYC record the caller may read. Nothing is created or generated here.
    """
    ref = path_fingerprint(file_path)
    if current_user is None:
        _log_kyc_access(db, request, actor=None, outcome="denied", reason="unauthenticated", via="file", target_ref=ref)
        raise HTTPException(status_code=401, detail="Authentication required", headers={"WWW-Authenticate": "Bearer"})

    rel = file_path
    for prefix in ("api/uploads/", "uploads/"):  # the stored file_url form, without its leading slash
        if rel.startswith(prefix):
            rel = rel[len(prefix):]
            break
    try:
        real = resolve_in_root(settings.UPLOAD_DIR, rel)
        # KYC tree only: a folder named "kyc" or "kyc_<user id>" directly under the upload root, checked on the
        # resolved path so a symlink cannot make a non-KYC file look like one (or the reverse).
        top = os.path.relpath(real, os.path.realpath(settings.UPLOAD_DIR)).split(os.sep)[0]
        if not is_private_upload_dir(top) or top.lower() == "ocr_temp":
            raise UnsafePathError("not a KYC path")
    except UnsafePathError:
        _log_kyc_access(db, request, actor=current_user, outcome="denied", reason="path_rejected", via="file", target_ref=ref)
        raise HTTPException(status_code=403, detail="Access denied")

    candidates = {real, "/uploads/" + rel, "uploads/" + rel, "/api/uploads/" + rel}
    row = db.query(KYCDocument).filter(
        (KYCDocument.storage_path == real) | KYCDocument.file_url.in_(candidates)).first()
    if row is None:
        row = db.query(KYCUpdateRequest).filter(
            (KYCUpdateRequest.storage_path == real) | KYCUpdateRequest.file_url.in_(candidates)).first()
    if row is None:
        # Same answer for non-staff whether or not the file exists, so the path cannot be probed.
        staff = current_user.role in KYC_STAFF_ROLES
        _log_kyc_access(db, request, actor=current_user, outcome="denied", reason="no_matching_record", via="file", target_ref=ref)
        raise HTTPException(status_code=404 if staff else 403, detail="File not found" if staff else "Access denied")

    reason = _authorize_kyc_row(db, request, row, row.user, current_user, "file", target_ref=ref)
    if not os.path.isfile(real):
        _log_kyc_access(db, request, actor=current_user, outcome="denied", reason="file_missing", via="file",
                        doc_id=row.id, target_ref=ref)
        raise HTTPException(status_code=404, detail="File not found")
    _log_kyc_access(db, request, actor=current_user, outcome="allowed", reason=reason, via="file", doc_id=row.id,
                    owner_user_id=row.user_id, owner_tenant_id=getattr(row.user, "tenant_id", None), target_ref=ref)
    mime = getattr(row, "mime_type", None) or mimetypes.guess_type(real)[0] or "application/octet-stream"
    return FileResponse(path=real, media_type=mime, filename=getattr(row, "file_name", None) or os.path.basename(real),
                        content_disposition_type="inline")
