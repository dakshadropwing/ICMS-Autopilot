"""Business verification for the agency's own administrators (see app/services/business_kyc.py)."""
import datetime
import os
import mimetypes
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, require_role, get_tenant_id
from app.core.storage import get_storage
from app.models.kyc import KYCDocument
from app.models.user import User
from app.services import audit_service, business_kyc as svc

router = APIRouter(prefix="/business-kyc", tags=["business-kyc"])

_ALLOWED_MIME = {"application/pdf", "image/jpeg", "image/png", "image/webp"}


@router.get("")
def my_business_verification(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("admin", "superadmin")),
    tenant_id: int = Depends(get_tenant_id),
):
    """The checklist, the current document for each item, and the overall status."""
    docs = svc.tenant_documents(db, tenant_id)
    current = svc.latest_by_type(docs)
    users = {u.id: u.email for u in db.query(User).filter(User.id.in_({d.user_id for d in docs} | {d.reviewed_by_id for d in docs if d.reviewed_by_id})).all()} if docs else {}
    items = []
    for r in svc.REQUIREMENTS:
        d = current.get(r["doc_type"])
        items.append({**r, "document": svc.doc_view(d, users.get(d.user_id), users.get(d.reviewed_by_id)) if d else None})
    return {**svc.summary(db, tenant_id), "items": items}


@router.post("/{doc_type}", status_code=201)
def submit_document(
    doc_type: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("admin")),
    tenant_id: int = Depends(get_tenant_id),
):
    kind = (doc_type or "").strip().lower()
    if kind not in svc.LABELS:
        raise HTTPException(status_code=422, detail="Unknown document type. Choose one of the items on the checklist.")
    if (file.content_type or "").lower() not in _ALLOWED_MIME:
        raise HTTPException(status_code=422, detail="Upload a PDF, JPG, PNG or WebP file.")
    label = svc.LABELS[kind]
    current = svc.latest_by_type(svc.tenant_documents(db, tenant_id)).get(kind)
    if current is not None:
        if current.status == "approved":
            raise HTTPException(status_code=400, detail=f"{label} is already verified. Contact the platform administrator if it must change.")
        if current.status == "pending":
            raise HTTPException(status_code=400, detail=f"{label} is waiting for review. You can upload a new file if it is rejected.")
        current.is_superseded = True  # rejected -> replaced

    stored = get_storage().save(file, f"kyc/business/{tenant_id}")
    doc = KYCDocument(
        user_id=current_user.id, doc_type=kind, file_url=stored.url, file_name=stored.file_name,
        storage_path=stored.storage_path, mime_type=stored.content_type, size_bytes=stored.size_bytes,
        checksum=stored.checksum, is_superseded=False, status="pending",
    )
    db.add(doc)
    audit_service.record(db, action="business_kyc.submitted", actor=current_user, entity_type="kyc_document",
                         entity_id=None, new_value={"doc_type": kind, "file_name": stored.file_name})
    db.commit()
    db.refresh(doc)
    return svc.doc_view(doc, current_user.email)


@router.get("/{doc_id}/file")
def view_document(
    doc_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("admin", "superadmin")),
    tenant_id: int = Depends(get_tenant_id),
):
    doc = (
        db.query(KYCDocument).join(User, KYCDocument.user_id == User.id)
        .filter(KYCDocument.id == doc_id, User.tenant_id == tenant_id, KYCDocument.doc_type.startswith(svc.PREFIX)).first()
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    path = doc.storage_path
    if not path or not os.path.isabs(path):
        clean = (doc.file_url or "").lstrip("/").replace("\\", "/")
        if clean.startswith("uploads/"):
            clean = clean[len("uploads/"):]
        path = os.path.join(settings.UPLOAD_DIR, clean)
    if not os.path.exists(path):
        raise HTTPException(status_code=404, detail="The stored file could not be found. Please upload it again.")
    return FileResponse(path, media_type=doc.mime_type or mimetypes.guess_type(path)[0] or "application/octet-stream",
                        filename=doc.file_name or os.path.basename(path), content_disposition_type="inline")


class BusinessKYCReviewRequest(BaseModel):
    status: str
    rejection_reason: Optional[str] = None


@router.post("/{doc_id}/review")
def review_document(
    doc_id: int,
    body: BusinessKYCReviewRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("admin", "superadmin")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin/Superadmin: Approve or reject a business verification document."""
    if body.status not in ("approved", "rejected"):
        raise HTTPException(status_code=400, detail="status must be 'approved' or 'rejected'")

    doc = (
        db.query(KYCDocument).join(User, KYCDocument.user_id == User.id)
        .filter(KYCDocument.id == doc_id, User.tenant_id == tenant_id, KYCDocument.doc_type.startswith(svc.PREFIX)).first()
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    now = datetime.datetime.utcnow()
    doc.status = body.status
    doc.reviewed_by_id = current_user.id
    doc.reviewed_at = now
    doc.updated_at = now
    if body.status == "rejected":
        doc.rejection_reason = body.rejection_reason or "Document rejected during compliance review."
    else:
        doc.rejection_reason = None

    audit_service.record(
        db, action=f"business_kyc.{doc.status}", actor=current_user, entity_type="kyc_document",
        entity_id=doc.id, new_value={"status": doc.status, "rejection_reason": doc.rejection_reason}
    )
    db.commit()
    db.refresh(doc)
    uploader = db.query(User).filter(User.id == doc.user_id).first()
    return svc.doc_view(doc, uploader.email if uploader else None, current_user.email)

