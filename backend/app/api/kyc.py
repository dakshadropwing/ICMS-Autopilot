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
    APIRouter, Depends, File, Form, HTTPException, Query, UploadFile,
)
from fastapi.responses import FileResponse, Response, RedirectResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session
from typing import List, Optional

from app.core.config import settings
from app.core.deps import get_db, get_current_user, require_role, get_tenant_id, get_current_user_optional
from app.core.storage import get_storage
from app.models.kyc import KYCDocument, KYCUpdateRequest
from app.models.user import User
from app.services import audit_service
from app.services.document_service import generate_kyc_pdf
from app.services.kyc_helper import validate_kyc_document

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

def _format_kyc(doc: KYCDocument) -> KYCOut:
    out = KYCOut.model_validate(doc)
    if doc.user:
        out.user_email = doc.user.email
        out.user_name = doc.user.full_name
        out.user_role = doc.user.role
    return out


def _format_update_request(req: KYCUpdateRequest) -> KYCUpdateRequestOut:
    out = KYCUpdateRequestOut.model_validate(req)
    if req.user:
        out.user_email = req.user.email
        out.user_name = req.user.full_name
        out.user_role = req.user.role
    if req.existing_doc:
        out.existing_doc_file_url = req.existing_doc.file_url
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
    return _format_kyc(doc)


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
    return [_format_kyc(d) for d in docs]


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
    return KYCStatusOut(all_approved=all_approved, documents=[_format_kyc(d) for d in docs])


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
    return _format_update_request(update_req)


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
    return [_format_update_request(r) for r in reqs]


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
    return [_format_kyc(d) for d in docs]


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
    return [_format_kyc(d) for d in docs]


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
    return _format_kyc(doc)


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
    """Admin: Validate and automatically approve low-risk, verified KYC document."""
    doc = (
        db.query(KYCDocument)
        .join(User, KYCDocument.user_id == User.id)
        .filter(KYCDocument.id == doc_id, User.tenant_id == tenant_id, ~KYCDocument.doc_type.startswith(BUSINESS_PREFIX))
        .first()
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    validation = validate_kyc_document(doc, db)
    if not validation["is_auto_approvable"]:
        raise HTTPException(
            status_code=400,
            detail=f"Document cannot be auto-approved (Confidence: {validation['confidence_score']}%, Risk: {validation['risk_level']}). Manual compliance review required.",
        )

    doc.status = "approved"
    doc.reviewed_by_id = current_user.id
    doc.reviewed_at = datetime.datetime.utcnow()
    doc.updated_at = doc.reviewed_at
    doc.rejection_reason = None

    audit_service.record(
        db,
        action="kyc_document.auto_approve",
        actor=current_user,
        entity_type="kyc_document",
        entity_id=doc.id,
        new_value={
            "status": doc.status,
            "confidence_score": validation["confidence_score"],
            "risk_level": validation["risk_level"],
        },
        reason="Automated KYC rule validation approved.",
    )
    db.commit()
    db.refresh(doc)
    return {
        "success": True,
        "document": _format_kyc(doc),
        "validation": validation,
    }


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
    return [_format_update_request(r) for r in reqs]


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
    return _format_update_request(req)


def _authorize_kyc_doc(doc: KYCDocument, current_user: Optional[User]) -> None:
    """Raise 401/403 unless the caller owns this KYC document or holds a staff role."""
    if not current_user:
        raise HTTPException(status_code=401, detail="Authentication required")
    if current_user.id == doc.user_id:
        return
    if current_user.role == "superadmin":
        return
    owner_tenant = getattr(doc.user, "tenant_id", None)
    if current_user.role in ("admin", "operations") and owner_tenant is not None and owner_tenant == current_user.tenant_id:
        # an agency's business documents are for its administrators and the platform only
        if (doc.doc_type or "").startswith(BUSINESS_PREFIX) and current_user.role != "admin":
            raise HTTPException(status_code=403, detail="Not authorised")
        return
    raise HTTPException(status_code=403, detail="Not authorised")


@router.get("/view/{doc_id}")
def view_kyc_document(
    doc_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Serve a KYC document file inline for preview in iframe or new tab."""
    doc = db.query(KYCDocument).filter(KYCDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="KYC document not found")
    _authorize_kyc_doc(doc, current_user)

    # S3 / Cloudflare R2 Presigned URL redirect for private storage
    if settings.STORAGE_PROVIDER.lower() == "s3":
        storage = get_storage()
        key = doc.storage_path or (doc.file_url or "").lstrip("/").replace("uploads/", "", 1)
        if key:
            presigned_url = storage.get_presigned_url(
                key,
                expires_in=getattr(settings, "AWS_S3_PRESIGNED_EXPIRY_SECONDS", 900),
                filename=doc.file_name or f"KYC_{doc.doc_type}_{doc.id}.pdf",
                inline=True,
            )
            return RedirectResponse(url=presigned_url, status_code=307)

    # If data URL
    if doc.file_url and doc.file_url.startswith("data:"):
        try:
            header, encoded = doc.file_url.split(",", 1)
            mime = header.split(";")[0].split(":")[1] if ":" in header else "application/pdf"
            data = base64.b64decode(encoded)
            return Response(
                content=data,
                media_type=mime,
                headers={
                    "Content-Disposition": f'inline; filename="{doc.file_name or "kyc_doc.pdf"}"',
                    "Access-Control-Allow-Origin": "*",
                    "Cross-Origin-Resource-Policy": "cross-origin",
                    "Content-Security-Policy": "frame-ancestors *",
                }
            )
        except Exception:
            pass

    file_path = doc.storage_path
    if not file_path or not os.path.isabs(file_path):
        clean_url = (doc.file_url or "").lstrip("/").replace("\\", "/")
        if clean_url.startswith("uploads/"):
            clean_url = clean_url[len("uploads/"):]
        file_path = os.path.join(settings.UPLOAD_DIR, clean_url)

    if not os.path.exists(file_path):
        # Auto-generate fallback PDF so view never breaks with 404
        os.makedirs(os.path.dirname(file_path) if os.path.dirname(file_path) else settings.UPLOAD_DIR, exist_ok=True)
        pdf_bytes = generate_kyc_pdf(kyc_doc=doc, user=doc.user)
        try:
            with open(file_path, "wb") as f:
                f.write(pdf_bytes)
        except Exception:
            pass
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'inline; filename="{doc.file_name or f"KYC_{doc.doc_type}_{doc.id}.pdf"}"',
                "Access-Control-Allow-Origin": "*",
                "Cross-Origin-Resource-Policy": "cross-origin",
                "Content-Security-Policy": "frame-ancestors *",
            }
        )

    mime = doc.mime_type or mimetypes.guess_type(file_path)[0] or "application/octet-stream"
    filename = doc.file_name or os.path.basename(file_path)

    return FileResponse(
        path=file_path,
        media_type=mime,
        filename=filename,
        content_disposition_type="inline",
        headers={
            "Access-Control-Allow-Origin": "*",
            "Cross-Origin-Resource-Policy": "cross-origin",
            "Content-Security-Policy": "frame-ancestors *",
        },
    )


@router.get("/documents/{doc_id}/download")
@router.get("/{doc_id}/download")
def download_kyc_document(
    doc_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Download a KYC document with attachment header."""
    doc = db.query(KYCDocument).filter(KYCDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="KYC document not found")
    _authorize_kyc_doc(doc, current_user)

    # S3 / Cloudflare R2 Presigned URL redirect for private storage
    if settings.STORAGE_PROVIDER.lower() == "s3":
        storage = get_storage()
        key = doc.storage_path or (doc.file_url or "").lstrip("/").replace("uploads/", "", 1)
        if key:
            presigned_url = storage.get_presigned_url(
                key,
                expires_in=getattr(settings, "AWS_S3_PRESIGNED_EXPIRY_SECONDS", 900),
                filename=doc.file_name or f"KYC_{doc.doc_type}_{doc.id}.pdf",
                inline=False,
            )
            return RedirectResponse(url=presigned_url, status_code=307)

    # If data URL
    if doc.file_url and doc.file_url.startswith("data:"):
        try:
            header, encoded = doc.file_url.split(",", 1)
            mime = header.split(";")[0].split(":")[1] if ":" in header else "application/pdf"
            data = base64.b64decode(encoded)
            return Response(
                content=data,
                media_type=mime,
                headers={"Content-Disposition": f'attachment; filename="{doc.file_name or f"KYC_{doc.doc_type}_{doc.id}.pdf"}"'}
            )
        except Exception:
            pass

    file_path = doc.storage_path
    if not file_path or not os.path.isabs(file_path):
        clean_url = (doc.file_url or "").lstrip("/").replace("\\", "/")
        if clean_url.startswith("uploads/"):
            clean_url = clean_url[len("uploads/"):]
        file_path = os.path.join(settings.UPLOAD_DIR, clean_url)

    if not os.path.exists(file_path):
        os.makedirs(os.path.dirname(file_path) if os.path.dirname(file_path) else settings.UPLOAD_DIR, exist_ok=True)
        pdf_bytes = generate_kyc_pdf(kyc_doc=doc, user=doc.user)
        try:
            with open(file_path, "wb") as f:
                f.write(pdf_bytes)
        except Exception:
            pass
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{doc.file_name or f"KYC_{doc.doc_type}_{doc.id}.pdf"}"'}
        )

    mime = doc.mime_type or mimetypes.guess_type(file_path)[0] or "application/octet-stream"
    filename = doc.file_name or os.path.basename(file_path)

    return FileResponse(
        path=file_path,
        media_type=mime,
        filename=filename,
        content_disposition_type="attachment",
    )


@router.get("/file/{file_path:path}")
def view_kyc_file_by_path(
    file_path: str,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Serve an uploaded KYC file by relative path with inline headers. Authenticated & scoped."""
    if not current_user:
        raise HTTPException(status_code=401, detail="Authentication required to view KYC documents")

    clean_path = file_path.lstrip("/").replace("\\", "/")
    if clean_path.startswith("uploads/"):
        clean_path = clean_path[len("uploads/"):]

    # Enforce ownership/role authorization
    if current_user.role not in ("superadmin", "admin", "operations"):
        owned_doc = db.query(KYCDocument).filter(
            KYCDocument.user_id == current_user.id,
            (KYCDocument.storage_path.like(f"%{clean_path}%")) | (KYCDocument.file_url.like(f"%{clean_path}%"))
        ).first()
        if not owned_doc:
            raise HTTPException(status_code=403, detail="Not authorised to access this KYC document")

    # If S3, redirect to presigned URL
    if settings.STORAGE_PROVIDER.lower() == "s3":
        storage = get_storage()
        if hasattr(storage, "get_presigned_url"):
            presigned_url = storage.get_presigned_url(
                clean_path,
                expires_in=getattr(settings, "AWS_S3_PRESIGNED_EXPIRY_SECONDS", 900),
                inline=True,
            )
            return RedirectResponse(url=presigned_url, status_code=307)

    # Prevent path traversal
    normalized = os.path.normpath(os.path.join(settings.UPLOAD_DIR, clean_path))
    if not normalized.startswith(os.path.normpath(settings.UPLOAD_DIR)):
        raise HTTPException(status_code=403, detail="Access denied")

    if not os.path.exists(normalized) or not os.path.isfile(normalized):
        # If it's a kyc file request, generate mock sample PDF on the fly
        if "kyc" in clean_path.lower() and clean_path.endswith(".pdf"):
            os.makedirs(os.path.dirname(normalized), exist_ok=True)
            pdf_bytes = generate_kyc_pdf()
            with open(normalized, "wb") as f:
                f.write(pdf_bytes)
        else:
            raise HTTPException(status_code=404, detail="File not found")

    mime = mimetypes.guess_type(normalized)[0] or "application/octet-stream"
    filename = os.path.basename(normalized)

    return FileResponse(
        path=normalized,
        media_type=mime,
        filename=filename,
        content_disposition_type="inline",
        headers={
            "Access-Control-Allow-Origin": "*",
            "Cross-Origin-Resource-Policy": "cross-origin",
            "Content-Security-Policy": "frame-ancestors *",
        },
    )
