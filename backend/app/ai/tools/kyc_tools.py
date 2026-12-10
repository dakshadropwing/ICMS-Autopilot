"""
AI Tools for KYC-status awareness — backing the Customer Support Agent's
`kyc_status` intent and the Booking Agent's post-booking heads-up.

Neither tool computes a new notion of "verified" or "blocked" — both reuse
the exact logic/queries the real system already uses:

- `get_kyc_verification_status` mirrors `GET /api/kyc/status`
  (app/api/kyc.py::kyc_status) field-for-field — same per-role required doc
  types (ROLE_REQUIRED_DOCS), same all_approved derivation, same doc list.
  (`app/services/kyc_service.py` looks like the intended single source of
  truth for this, but it is dead code — nothing in the live app imports it,
  despite its own docstring's claim — so this mirrors the endpoint that
  customers' real KYC dashboard actually calls, not the unused module.)
- `get_shipment_hold_reason` calls `release_service.evaluate_release_gate`
  — the same six-condition release gate used by shipment tracking and
  manifest/dispatch — and returns its real, persisted `failure_notes` text
  (e.g. "Customer KYC verification is pending or not approved."). This is
  deliberately a SEPARATE, owner-authenticated tool rather than added to
  `get_shipment_tracking`: `PublicReleaseGate` (app/schemas/tracking.py)
  excludes `failure_notes` on purpose, since that endpoint is also used
  anonymously. Here, ownership (shipment.customer_id == user_id) is
  verified first, the same as `get_payment_status`.
"""
from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.kyc import KYCDocument
from app.models.user import User
from app.services.shipment_service import resolve_shipment

# Mirrors app/api/kyc.py::ROLE_REQUIRED_DOCS exactly.
ROLE_REQUIRED_DOCS = {
    "pickup_executive": {"aadhaar", "pan", "driving_license"},
    "driver": {"aadhaar", "pan", "driving_license"},
    "customer": {"aadhaar", "pan"},
}


def _load_user(db: Session, user_id: Optional[int]) -> Optional[User]:
    if not user_id:
        return None
    return db.query(User).filter(User.id == user_id).first()


@tool_registry.register(
    name="get_kyc_verification_status",
    description=(
        "Check the caller's OWN real KYC verification status — which documents are approved, "
        "pending, rejected (with the real rejection reason), or not yet submitted, mirroring the "
        "customer's own KYC dashboard exactly. Cannot look up another user's KYC."
    ),
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "user_id": {"type": "integer"},
        },
        "required": ["tenant_id", "user_id"],
    },
    category="customer_support_agent",
)
def get_kyc_verification_status(tenant_id: int, user_id: int) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        user = _load_user(db, user_id)
        if not user or user.tenant_id != tenant_id:
            return {"found": False, "error": "authentication_required"}

        docs = (
            db.query(KYCDocument)
            .filter(
                KYCDocument.user_id == user.id,
                KYCDocument.is_superseded.is_(False),
            )
            .order_by(KYCDocument.created_at.desc())
            .all()
        )

        required_types = ROLE_REQUIRED_DOCS.get(user.role, {"aadhaar"})
        import datetime
        now = datetime.datetime.utcnow()

        approved_doc_types = set()
        for d in docs:
            if d.status == "approved":
                if d.expires_at and d.expires_at < now:
                    continue
                approved_doc_types.add(d.doc_type.lower())

        if user.is_verified:
            all_approved = True
        elif user.role == "customer":
            all_approved = len(approved_doc_types) > 0 or required_types.issubset(approved_doc_types)
        else:
            all_approved = required_types.issubset(approved_doc_types)

        submitted_types = {d.doc_type.lower() for d in docs}
        missing_types = sorted(required_types - submitted_types)

        return {
            "found": True,
            "all_approved": all_approved,
            "required_doc_types": sorted(required_types),
            "missing_doc_types": missing_types,
            "documents": [
                {
                    "doc_type": d.doc_type,
                    "status": d.status,
                    "rejection_reason": d.rejection_reason,
                    "submitted_at": d.created_at.isoformat() if d.created_at else None,
                }
                for d in docs
            ],
        }
    finally:
        db.close()


@tool_registry.register(
    name="get_shipment_hold_reason",
    description=(
        "Get the real, persisted reason(s) a shipment owned by the caller is being held from "
        "release/dispatch (payment, weight, destination, carrier, documents/KYC, or an open "
        "exception) — the same six-condition release gate used internally, in plain text. "
        "Requires the caller to own the shipment."
    ),
    parameters={
        "type": "object",
        "properties": {
            "reference": {"type": "string"},
            "tenant_id": {"type": "integer"},
            "user_id": {"type": "integer"},
        },
        "required": ["reference", "tenant_id", "user_id"],
    },
    category="customer_support_agent",
)
def get_shipment_hold_reason(reference: str, tenant_id: int, user_id: int) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        if not user_id:
            return {"found": False, "error": "authentication_required"}
        shipment = resolve_shipment(db, reference, tenant_id=tenant_id)
        if not shipment:
            return {"found": False, "error": "shipment_not_found"}
        if shipment.customer_id != user_id:
            return {"found": False, "error": "not_your_shipment"}

        from app.services.release_service import evaluate_release_gate
        gate = evaluate_release_gate(db, shipment)

        return {
            "found": True,
            "booking_number": shipment.booking_number,
            "is_ready_for_release": gate.is_ready_for_release,
            "is_documents_verified": gate.is_documents_verified,
            "failure_notes": gate.failure_notes,
        }
    finally:
        db.close()


@tool_registry.register(
    name="list_pending_kyc_reviews",
    description=(
        "List real KYC documents awaiting staff review for this tenant — status='pending', "
        "not superseded, oldest first, with the submitting user's name/role and how long the "
        "document has been waiting. Read-only; does not approve or reject anything."
    ),
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "limit": {"type": "integer", "description": "Max rows to return, default 20."},
        },
        "required": ["tenant_id"],
    },
    category="kyc_agent",
)
def list_pending_kyc_reviews(tenant_id: int, limit: int = 20) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        import datetime
        now = datetime.datetime.utcnow()

        rows = (
            db.query(KYCDocument)
            .join(User, KYCDocument.user_id == User.id)
            .filter(
                User.tenant_id == tenant_id,
                KYCDocument.status == "pending",
                KYCDocument.is_superseded.is_(False),
            )
            .order_by(KYCDocument.created_at.asc())
            .limit(limit)
            .all()
        )

        items = []
        for d in rows:
            waiting_hours = None
            if d.created_at:
                waiting_hours = round((now - d.created_at).total_seconds() / 3600.0, 1)
            items.append({
                "doc_id": d.id,
                "user_id": d.user_id,
                "user_name": d.user.full_name if d.user else None,
                "user_role": d.user.role if d.user else None,
                "doc_type": d.doc_type,
                "submitted_at": d.created_at.isoformat() if d.created_at else None,
                "waiting_hours": waiting_hours,
            })

        return {"success": True, "pending_count": len(items), "documents": items}
    finally:
        db.close()
