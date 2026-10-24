"""Business verification (KYC) for courier agencies (tenants).

An agency's administrators submit documents about the *business*; the platform operator (Super Admin)
reviews them. Documents are stored as ordinary KYC rows whose doc_type starts with "biz_", which keeps
them out of the agency's own customer/staff KYC queue (see BUSINESS_PREFIX in app/api/kyc.py).
"""
import datetime
from typing import Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.kyc import KYCDocument
from app.models.user import User

PREFIX = "biz_"

# doc_type, label, required, description
REQUIREMENTS: List[dict] = [
    {"doc_type": "biz_registration", "label": "Business registration certificate", "required": True,
     "description": "Certificate of incorporation, partnership deed, or shop & establishment registration."},
    {"doc_type": "biz_gst", "label": "GST registration certificate", "required": True,
     "description": "Your GST registration certificate (GSTIN visible)."},
    {"doc_type": "biz_pan", "label": "Business PAN card", "required": True,
     "description": "PAN card of the business entity."},
    {"doc_type": "biz_address_proof", "label": "Registered address proof", "required": True,
     "description": "Utility bill, rent agreement or property document for the registered address."},
    {"doc_type": "biz_signatory_id", "label": "Authorised signatory ID", "required": True,
     "description": "Government photo ID of the person authorised to act for the business."},
    {"doc_type": "biz_bank_proof", "label": "Bank proof", "required": False,
     "description": "Cancelled cheque or a recent bank statement header (optional)."},
]
LABELS: Dict[str, str] = {r["doc_type"]: r["label"] for r in REQUIREMENTS}
REQUIRED = {r["doc_type"] for r in REQUIREMENTS if r["required"]}


def tenant_documents(db: Session, tenant_id: int) -> List[KYCDocument]:
    return (
        db.query(KYCDocument).join(User, KYCDocument.user_id == User.id)
        .filter(User.tenant_id == tenant_id, KYCDocument.doc_type.startswith(PREFIX))
        .order_by(KYCDocument.created_at.desc()).all()
    )


def latest_by_type(docs: List[KYCDocument]) -> Dict[str, KYCDocument]:
    """Current document for each type: the newest one that has not been superseded."""
    out: Dict[str, KYCDocument] = {}
    for d in docs:  # newest first
        if d.is_superseded or d.doc_type in out:
            continue
        out[d.doc_type] = d
    return out


def overall_status(current: Dict[str, KYCDocument]) -> str:
    """verified | action_needed | in_review | incomplete | not_started"""
    if not current:
        return "not_started"
    statuses = {t: (d.status if d else None) for t, d in ((t, current.get(t)) for t in REQUIRED)}
    if all(s == "approved" for s in statuses.values()):
        return "verified"
    if any(s == "rejected" for s in statuses.values()):
        return "action_needed"
    if any(s == "pending" for s in statuses.values()):
        return "in_review"
    return "incomplete"


def summary(db: Session, tenant_id: int) -> dict:
    docs = tenant_documents(db, tenant_id)
    current = latest_by_type(docs)
    approved = sum(1 for t in REQUIRED if current.get(t) and current[t].status == "approved")
    submitted = max((d.created_at for d in docs), default=None)
    return {
        "status": overall_status(current),
        "required_total": len(REQUIRED),
        "required_approved": approved,
        "pending": sum(1 for d in current.values() if d.status == "pending"),
        "rejected": sum(1 for d in current.values() if d.status == "rejected"),
        "last_submitted_at": submitted.isoformat() if submitted else None,
    }


def doc_view(d: KYCDocument, uploader_email: Optional[str] = None, reviewer_email: Optional[str] = None) -> dict:
    return {
        "id": d.id, "doc_type": d.doc_type, "label": LABELS.get(d.doc_type, d.doc_type), "status": d.status,
        "rejection_reason": d.rejection_reason, "file_name": d.file_name, "mime_type": d.mime_type,
        "size_bytes": d.size_bytes, "uploaded_at": d.created_at.isoformat() if d.created_at else None,
        "reviewed_at": d.reviewed_at.isoformat() if d.reviewed_at else None,
        "uploaded_by": uploader_email, "reviewed_by": reviewer_email,
    }
