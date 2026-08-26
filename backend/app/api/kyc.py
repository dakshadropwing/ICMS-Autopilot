"""
KYC document upload endpoints.

POST /api/kyc/upload        — upload a KYC document (base64 or file URL for now)
GET  /api/kyc/              — list current user's KYC documents
GET  /api/kyc/status        — quick check: are all docs approved?

Admin endpoints:
GET  /api/kyc/admin/pending — list all pending KYC docs (admin only)
PATCH /api/kyc/admin/{id}  — approve or reject a KYC doc
"""
import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session
from typing import List, Optional

from app.core.deps import get_db, get_current_user, require_role
from app.models.kyc import KYCDocument
from app.models.user import User

router = APIRouter(prefix="/kyc", tags=["kyc"])


# --- Schemas ---

class KYCUpload(BaseModel):
    doc_type: str       # passport, aadhaar, pan, driving_license
    file_url: str       # URL or base64 representation of the uploaded file
    file_name: Optional[str] = None


class KYCOut(BaseModel):
    id: int
    user_id: int
    user_email: Optional[str] = None
    user_name: Optional[str] = None
    doc_type: str
    file_url: str
    file_name: Optional[str] = None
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

@router.post("/upload", response_model=KYCOut, status_code=201)
def upload_kyc(
    req: KYCUpload,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Upload a KYC document for verification."""
    doc = KYCDocument(
        user_id=current_user.id,
        doc_type=req.doc_type,
        file_url=req.file_url,
        file_name=req.file_name,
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
    current_user: User = Depends(require_role("superadmin", "operations")),
):
    """Admin: list all pending KYC documents."""
    docs = db.query(KYCDocument).filter(KYCDocument.status == "pending").order_by(KYCDocument.created_at.desc()).all()
    return [_format_kyc(d) for d in docs]


@router.get("/admin/all", response_model=List[KYCOut])
def list_all_kyc(
    status: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "operations")),
):
    """Admin: list all KYC documents with optional status filter."""
    query = db.query(KYCDocument)
    if status:
        query = query.filter(KYCDocument.status == status)
    docs = query.order_by(KYCDocument.created_at.desc()).all()
    return [_format_kyc(d) for d in docs]


@router.patch("/admin/{doc_id}", response_model=KYCOut)
def review_kyc(
    doc_id: int,
    body: KYCAdminUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "operations")),
):
    """Admin: approve or reject a KYC document."""
    doc = db.query(KYCDocument).filter(KYCDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    if body.status not in ("approved", "rejected"):
        raise HTTPException(status_code=400, detail="status must be 'approved' or 'rejected'")
    doc.status = body.status
    doc.rejection_reason = body.rejection_reason
    doc.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(doc)
    return _format_kyc(doc)
