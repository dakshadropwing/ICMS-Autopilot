"""
Legal Policy Consent Router (BE13).
Tracks accepted Privacy Policy and Terms of Service versions.
"""
from typing import Optional
from fastapi import APIRouter, Depends, Request, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_current_user
from app.models.user import User
from app.models.legal_consent import UserPolicyConsent

router = APIRouter(prefix="/legal", tags=["legal"])


class PolicyConsentRequest(BaseModel):
    document_type: str   # privacy_policy, terms_of_service
    version: str         # e.g., "1.0", "2026-v1"


@router.post("/consent")
def record_policy_consent(
    request: Request,
    req: PolicyConsentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Record acceptance of a versioned legal document."""
    if req.document_type not in ("privacy_policy", "terms_of_service"):
        raise HTTPException(400, "Invalid document_type. Expected privacy_policy or terms_of_service.")

    ip_address = request.headers.get("x-forwarded-for") or (request.client.host if request.client else None)
    user_agent = request.headers.get("user-agent")

    consent = UserPolicyConsent(
        user_id=current_user.id,
        document_type=req.document_type,
        version=req.version,
        ip_address=ip_address,
        user_agent=user_agent,
    )
    db.add(consent)
    db.commit()
    db.refresh(consent)
    return {"message": "Policy consent recorded successfully", "consent_id": consent.id}


@router.get("/consent")
def get_user_consents(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve recorded legal document consents for current user."""
    consents = db.query(UserPolicyConsent).filter(
        UserPolicyConsent.user_id == current_user.id
    ).order_by(UserPolicyConsent.id.desc()).all()
    return consents
