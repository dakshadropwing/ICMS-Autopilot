"""Reusable KYC status resolution + enforcement.

Single source of truth for "is this user's KYC verified?", consumed by the KYC
status endpoint AND by the booking / payment / wallet-pay gates so an unverified
user cannot bypass the check via direct API calls (spec §5).
"""
from __future__ import annotations

import datetime
from typing import Dict

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.kyc import KYCDocument
from app.models.user import User

# Per-role required document types (mirrors app/api/kyc.py ROLE_REQUIRED_DOCS).
ROLE_REQUIRED_DOCS = {
    "pickup_executive": {"aadhaar", "pan", "driving_license"},
    "driver": {"aadhaar", "pan", "driving_license"},
    "customer": {"aadhaar", "pan"},
}

# Derived, user-facing KYC states.
NOT_SUBMITTED = "not_submitted"
PENDING = "pending"
REJECTED = "rejected"
VERIFIED = "verified"

_MESSAGES = {
    NOT_SUBMITTED: "KYC verification is required before proceeding to payment. Please complete your KYC first.",
    PENDING: "Your KYC verification is still pending. Please wait until it is verified before proceeding to payment.",
    REJECTED: "Your KYC was rejected. Please update and verify your KYC before proceeding to payment.",
}


def get_kyc_state(db: Session, user: User) -> Dict[str, object]:
    """Resolve a user's overall KYC state against their role's required docs.

    Returns ``{status, all_approved, required, approved, message}`` where status
    is one of not_submitted | pending | rejected | verified.
    """
    required = ROLE_REQUIRED_DOCS.get(user.role, {"aadhaar"})
    docs = (
        db.query(KYCDocument)
        .filter(
            KYCDocument.user_id == user.id,
            KYCDocument.is_superseded.is_(False),
        )
        .all()
    )
    now = datetime.datetime.utcnow()

    approved: set = set()
    latest_status_by_type: Dict[str, str] = {}
    for d in docs:
        dt = (d.doc_type or "").lower()
        latest_status_by_type.setdefault(dt, d.status)
        if d.status == "approved" and not (d.expires_at and d.expires_at < now):
            approved.add(dt)

    has_expired = any(d.status == "approved" and d.expires_at and d.expires_at < now for d in docs)

    if getattr(user, "is_verified", False):
        all_approved = not has_expired
    elif getattr(user, "role", "customer") == "customer":
        all_approved = (len(approved) > 0 or required.issubset(approved)) and not has_expired
    else:
        all_approved = required.issubset(approved) and not has_expired

    if all_approved:
        status = VERIFIED
    else:
        missing = required - approved
        # If any required doc was explicitly rejected → rejected (actionable).
        if any(latest_status_by_type.get(t) == "rejected" for t in required):
            status = REJECTED
        # Else if the user has uploaded something toward the requirement → pending.
        elif any(t in latest_status_by_type for t in required):
            status = PENDING
        else:
            status = NOT_SUBMITTED

    return {
        "status": status,
        "all_approved": all_approved,
        "required": sorted(required),
        "approved": sorted(approved),
        "message": _MESSAGES.get(status),
    }


def is_kyc_verified(db: Session, user: User) -> bool:
    return bool(get_kyc_state(db, user)["all_approved"])


def require_kyc_verified(db: Session, user: User) -> None:
    """Raise 403 KYC_REQUIRED unless the user's KYC is fully verified.

    Only enforced for customers (staff/ops act on behalf of customers and are
    not themselves KYC-gated). The error carries a machine code + the derived
    status so the client can show the right message and CTA.
    """
    if user.role != "customer":
        return
    state = get_kyc_state(db, user)
    if state["all_approved"]:
        return
    raise HTTPException(
        status_code=403,
        detail={
            "code": "KYC_REQUIRED",
            "kyc_status": state["status"],
            "message": state["message"],
        },
    )
