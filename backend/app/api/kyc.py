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
import mimetypes

from fastapi import (
    APIRouter, Depends, File, Form, HTTPException, Query, UploadFile,
)
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session
from typing import List, Optional

from app.core.config import settings
from app.core.deps import get_db, get_current_user, require_role, get_tenant_id, get_current_user_optional
from app.core.storage import get_storage
from app.models.kyc import KYCDocument
from app.models.user import User
from app.services import audit_service

router = APIRouter(prefix="/kyc", tags=["kyc"])


# --- Schemas ---

class KYCOut(BaseModel):
    id: int
    user_id: int
    user_email: Optional[str] = None
    user_name: Optional[str] = None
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
    return out


# --- Endpoints ---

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

    stored = get_storage().save(file, "tenant_{0}/kyc/{1}".format(current_user.tenant_id, current_user.id))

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

    all_approved = required_types.issubset(approved_doc_types)
    return KYCStatusOut(all_approved=all_approved, documents=[_format_kyc(d) for d in docs])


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
        .filter(User.tenant_id == tenant_id)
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
        .filter(User.tenant_id == tenant_id)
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
        .filter(KYCDocument.id == doc_id, User.tenant_id == tenant_id)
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


@router.get("/view/{doc_id}")
def view_kyc_document(
    doc_id: int,
    db: Session = Depends(get_db),
):
    """Serve a KYC document file inline for preview in iframe or new tab."""
    doc = db.query(KYCDocument).filter(KYCDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="KYC document not found")

    file_path = doc.storage_path
    if not file_path or not os.path.isabs(file_path):
        clean_url = (doc.file_url or "").lstrip("/")
        if clean_url.startswith("uploads/"):
            clean_url = clean_url[len("uploads/"):]
        file_path = os.path.join(settings.UPLOAD_DIR, clean_url)

    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Document file not found on disk")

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


@router.get("/file/{file_path:path}")
def view_kyc_file_by_path(
    file_path: str,
):
    """Serve an uploaded KYC file by relative path with inline headers."""
    clean_path = file_path.lstrip("/").replace("\\", "/")
    if clean_path.startswith("uploads/"):
        clean_path = clean_path[len("uploads/"):]

    # Prevent path traversal
    normalized = os.path.normpath(os.path.join(settings.UPLOAD_DIR, clean_path))
    if not normalized.startswith(os.path.normpath(settings.UPLOAD_DIR)):
        raise HTTPException(status_code=403, detail="Access denied")

    if not os.path.exists(normalized) or not os.path.isfile(normalized):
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
