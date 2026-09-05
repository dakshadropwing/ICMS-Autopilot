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

from fastapi import (
    APIRouter, Depends, File, Form, HTTPException, Query, UploadFile,
)
from pydantic import BaseModel
from sqlalchemy.orm import Session
from typing import List, Optional

from app.core.deps import get_db, get_current_user, require_role, get_tenant_id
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


@router.post("/upload", response_model=KYCOut, status_code=201)
def upload_kyc(
    doc_type: str = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Upload a KYC document (multipart/form-data).

    This used to take a `file_url` string -- a URL or a base64 blob -- straight
    into a text column, with no size or type checking and nowhere to serve the
    file back from. It now streams to the configured storage backend.
    """
    kind = (doc_type or "").strip().lower()
    if kind not in ALLOWED_KYC_TYPES:
        raise HTTPException(
            status_code=422,
            detail="Unknown doc_type '{0}'. Allowed: {1}.".format(
                doc_type, ", ".join(sorted(ALLOWED_KYC_TYPES))),
        )

    stored = get_storage().save(file, "kyc/{0}".format(current_user.id))

    doc = KYCDocument(
        user_id=current_user.id,
        doc_type=kind,
        file_url=stored.url,
        file_name=stored.file_name,
        storage_path=stored.storage_path,
        mime_type=stored.content_type,
        size_bytes=stored.size_bytes,
        checksum=stored.checksum,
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
    docs = db.query(KYCDocument).filter(KYCDocument.user_id == current_user.id).all()
    return [_format_kyc(d) for d in docs]


@router.get("/status", response_model=KYCStatusOut)
def kyc_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Quick check: whether all submitted docs are approved."""
    docs = db.query(KYCDocument).filter(KYCDocument.user_id == current_user.id).all()
    all_approved = bool(docs) and all(d.status == "approved" for d in docs)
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
