"""
AI Tools for Transit Damage/Loss/Delay Claims — backing the Customer
Support Agent's `file_claim`/`claim_status` intents
(app/ai/agents/customer_support_agent.py).

Replaces a previous `register_damage_or_loss_claim` here that always
returned a fabricated success response (`"status": "UNDER_INVESTIGATION"`,
an invented claim number from a timestamp hash, a claimed-but-never-sent
"evidence upload instructions" email) with zero real database interaction.
It was dead code in practice — only `app/ai/agents/support_agent.py`
referenced it, and nothing imports or instantiates that module outside its
own file and the agents package's own re-export, so it was never actually
reachable through any live route. `file_shipment_claim` below reuses the
exact same checks and pipeline as `POST /api/claims` (app/api/claims.py):
ownership, duplicate-active-claim prevention, the real claim-type enum, and
a real, persisted `Claim` row + customer notification — never a fabricated
claim number, status, or "email sent" claim. `evidence_urls` is
deliberately not collectable conversationally (a customer can't usefully
paste photo URLs mid-chat) — a filed claim starts with none, same as the
real schema allows, and the customer can still add them later from their
dashboard's claim detail view.
"""
import datetime
import logging
import random
from typing import Any, Dict, Optional

from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.claim import Claim
from app.models.notification import Notification
from app.services.shipment_service import resolve_shipment

logger = logging.getLogger("icms.ai.tools.claim_tools")

# Mirrors app/api/claims.py::file_claim's own valid_types set exactly.
VALID_CLAIM_TYPES = ("DAMAGED", "LOST", "DELAYED", "PILFERED", "WRONG_DELIVERY")


def _generate_claim_number(db) -> str:
    """Mirrors app/api/claims.py::_generate_claim_number exactly — kept as a
    separate copy rather than imported, since that one lives in the API
    layer, not a service module this tool can cleanly depend on."""
    today_str = datetime.datetime.utcnow().strftime("%Y%m%d")
    for _ in range(10):
        rand_suffix = f"{random.randint(1000, 9999)}"
        num = f"CLM-{today_str}-{rand_suffix}"
        if not db.query(Claim).filter(Claim.claim_number == num).first():
            return num
    return f"CLM-{today_str}-{int(datetime.datetime.utcnow().timestamp())}"


@tool_registry.register(
    name="file_shipment_claim",
    description=(
        "File a real, persisted damage/loss/delay/pilferage/wrong-delivery claim for a shipment "
        "the caller owns, through the exact same checks as POST /api/claims (ownership, "
        "duplicate-active-claim prevention, valid claim type, amount > 0, description >= 10 "
        "chars). Never fabricates a claim number or outcome."
    ),
    parameters={
        "type": "object",
        "properties": {
            "reference": {"type": "string", "description": "Booking number or AWB of the affected shipment."},
            "claim_type": {"type": "string", "enum": list(VALID_CLAIM_TYPES)},
            "amount_claimed": {"type": "number"},
            "description": {"type": "string"},
            "tenant_id": {"type": "integer"},
            "user_id": {"type": "integer"},
        },
        "required": ["reference", "claim_type", "amount_claimed", "description", "tenant_id", "user_id"],
    },
    category="customer_support_agent",
)
def file_shipment_claim(
    reference: str,
    claim_type: str,
    amount_claimed: float,
    description: str,
    tenant_id: int,
    user_id: int,
) -> Dict[str, Any]:
    db = SessionLocal()
    try:
        shipment = resolve_shipment(db, reference, tenant_id=tenant_id)
        if not shipment:
            return {"success": False, "error": "shipment_not_found"}
        # Same ownership gate as POST /api/claims — a customer may only ever
        # claim their own shipment.
        if shipment.customer_id != user_id:
            return {"success": False, "error": "not_your_shipment"}

        norm_type = (claim_type or "").strip().upper()
        if norm_type not in VALID_CLAIM_TYPES:
            return {"success": False, "error": f"invalid_claim_type: must be one of {', '.join(VALID_CLAIM_TYPES)}"}

        try:
            amount = float(amount_claimed)
        except (TypeError, ValueError):
            amount = 0.0
        if amount <= 0:
            return {"success": False, "error": "amount_claimed must be greater than 0"}

        if not description or len(description.strip()) < 10:
            return {"success": False, "error": "description must be at least 10 characters"}

        existing = db.query(Claim).filter(
            Claim.shipment_id == shipment.id,
            Claim.status.in_(["SUBMITTED", "UNDER_REVIEW", "APPROVED"]),
        ).first()
        if existing:
            return {
                "success": False,
                "error": f"An active claim ({existing.claim_number}) is already pending for this shipment.",
            }

        claim_number = _generate_claim_number(db)
        claim = Claim(
            tenant_id=tenant_id,
            claim_number=claim_number,
            shipment_id=shipment.id,
            customer_id=shipment.customer_id,
            claim_type=norm_type,
            status="SUBMITTED",
            amount_claimed=round(amount, 2),
            currency="INR",
            description=description.strip(),
            evidence_urls=[],
        )
        db.add(claim)
        db.flush()
        db.add(Notification(
            user_id=claim.customer_id,
            title="Claim Filed Successfully",
            message=f"Claim {claim_number} filed for shipment {shipment.booking_number}. Our claims team will review your case.",
            type="shipment",
            reference_id=claim_number,
        ))
        db.commit()
        logger.info("Claim filed via AI agent: %s for shipment %s by user %s", claim_number, shipment.booking_number, user_id)

        return {
            "success": True,
            "claim_number": claim_number,
            "claim_id": claim.id,
            "booking_number": shipment.booking_number,
            "claim_type": norm_type,
            "amount_claimed": claim.amount_claimed,
            "status": claim.status,
        }
    finally:
        db.close()


@tool_registry.register(
    name="get_claim_status",
    description="Check the real status of an existing claim — the caller's own, or any in their tenant for staff.",
    parameters={
        "type": "object",
        "properties": {
            "claim_number": {"type": "string"},
            "tenant_id": {"type": "integer"},
            "user_id": {"type": "integer"},
            "is_staff": {"type": "boolean"},
        },
        "required": ["claim_number", "tenant_id", "user_id"],
    },
    category="customer_support_agent",
)
def get_claim_status(claim_number: str, tenant_id: int, user_id: int, is_staff: bool = False) -> Dict[str, Any]:
    db = SessionLocal()
    try:
        claim = (
            db.query(Claim)
            .filter(Claim.claim_number == (claim_number or "").strip().upper(), Claim.tenant_id == tenant_id)
            .first()
        )
        if not claim:
            return {"found": False}
        if not is_staff and claim.customer_id != user_id:
            return {"found": False}
        return {
            "found": True,
            "claim_number": claim.claim_number,
            "status": claim.status,
            "claim_type": claim.claim_type,
            "amount_claimed": claim.amount_claimed,
            "amount_approved": claim.amount_approved,
            "resolution_notes": claim.resolution_notes,
        }
    finally:
        db.close()
