"""
AI Tools for the Operations & Shipment Agent.

Every function here is a read/classify operation against the real existing
service layer, with exactly ONE narrow, already-idempotent invocation
(`trigger_pickup_auto_assignment`, which calls the real
`shipment_service.auto_assign_pickup` with `force=False` — never bypassing
its own built-in duplicate-prevention) and one notification-only write
(`create_operational_flag`, which creates real `Notification` rows, nothing
else).

Deliberately NOT implemented here, by design (see
app/ai/agents/operations_agent.py's module docstring for the full
reasoning):
- No direct `shipment.status` mutation tool. The existing codebase itself
  enforces `validate_status_transition` inconsistently (several routes write
  `shipment.status` directly); an AI-exposed status-set tool would make that
  gap worse, not better.
- No NDR logging / POD submission tool — those are field-executive actions
  tied to a physical delivery attempt, not something a conversational staff
  tool should trigger remotely.
- No manifest dispatch / carrier booking / release-gate override tool —
  these are exactly the "shipment-release overrides" the master instructions
  classify as RED/management-approval-only.

`tenant_id` is always a required, explicit parameter sourced from
server-side request context (the authenticated staff user's own
`tenant_id`, via `app/core/deps.py::get_tenant_id`) — the model never
supplies or influences it.
"""
import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.cash import Exception_
from app.models.delivery import NonDeliveryReport
from app.models.notification import Notification
from app.models.user import User
from app.services.release_service import evaluate_release_gate
from app.services.shipment_service import auto_assign_pickup, resolve_shipment

# Reused as-is from app/api/operations.py — the real, already-enforced
# staff-role tuple for shipment-adjacent operations endpoints. Not a new
# permission model.
OPS_ROLES = ("superadmin", "admin", "pickup_executive", "operations", "finance", "hub_manager")

# Deterministic NDR -> recommended-next-action rule table. Every value here
# is a real `NdrAction` enum member (app/models/delivery.py) — this never
# invents a new action category, it only maps real reasons to real actions.
_NDR_RECOMMENDATION_RULES = {
    "customer_unavailable": "retry_delivery",
    "phone_unreachable": "contact_customer",
    "wrong_address": "contact_customer",
    "customer_refused": "return_to_origin",
    "payment_issue": "contact_customer",
    "customs_issue": "escalate",
    "restricted_item": "escalate",
    "other": "contact_customer",
}


def _load_shipment(db: Session, reference: str, tenant_id: int):
    clean = (reference or "").strip()
    if not clean:
        return None
    return resolve_shipment(db, clean, tenant_id=tenant_id)


@tool_registry.register(
    name="get_shipment_operations_summary",
    description="Get a full internal operations view of a shipment: status, release-gate readiness, open exceptions, assignment, and recent tracking history.",
    parameters={
        "type": "object",
        "properties": {
            "reference": {"type": "string"},
            "tenant_id": {"type": "integer"},
        },
        "required": ["reference", "tenant_id"],
    },
    category="operations_agent",
)
def get_shipment_operations_summary(reference: str, tenant_id: int) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        shipment = _load_shipment(db, reference, tenant_id)
        if not shipment:
            return {"found": False}

        gate = evaluate_release_gate(db, shipment)
        open_exceptions = (
            db.query(Exception_)
            .filter(Exception_.shipment_id == shipment.id, Exception_.status == "open")
            .all()
        )
        recent_events = sorted(
            shipment.tracking_events or [],
            key=lambda e: (e.timestamp or datetime.datetime.min, e.id),
            reverse=True,
        )[:5]
        rider = (
            db.query(User).filter(User.id == shipment.assigned_rider_id).first()
            if shipment.assigned_rider_id else None
        )

        return {
            "found": True,
            "shipment_id": shipment.id,
            "booking_number": shipment.booking_number,
            "awb_number": shipment.awb_number,
            "status": shipment.status,
            "assignment_pending_reason": shipment.assignment_pending_reason,
            "assigned_rider": rider.full_name if rider else None,
            "hub_id": shipment.hub_id,
            "courier_name": shipment.courier_name,
            "payment_status": shipment.payment_status,
            "release_gate": {
                "is_payment_verified": gate.is_payment_verified,
                "is_weight_verified": gate.is_weight_verified,
                "is_destination_valid": gate.is_destination_valid,
                "is_carrier_assigned": gate.is_carrier_assigned,
                "is_documents_verified": gate.is_documents_verified,
                "is_no_exception_hold": gate.is_no_exception_hold,
                "is_ready_for_release": (
                    gate.is_payment_verified and gate.is_weight_verified and gate.is_destination_valid
                    and gate.is_carrier_assigned and gate.is_documents_verified and gate.is_no_exception_hold
                ),
                "is_overridden": gate.is_overridden,
                "failure_notes": gate.failure_notes,
            },
            "open_exceptions": [
                {"type": e.exception_type, "severity": e.severity, "title": e.title}
                for e in open_exceptions
            ],
            "recent_tracking_events": [
                {
                    "status": e.status, "location": e.location,
                    "description": e.description,
                    "timestamp": e.timestamp.isoformat() if e.timestamp else None,
                }
                for e in recent_events
            ],
        }
    finally:
        db.close()


@tool_registry.register(
    name="classify_ndr_and_recommend_action",
    description="Read a shipment's non-delivery report history and recommend (never execute) a next action from the existing NDR action set.",
    parameters={
        "type": "object",
        "properties": {
            "reference": {"type": "string"},
            "tenant_id": {"type": "integer"},
        },
        "required": ["reference", "tenant_id"],
    },
    category="operations_agent",
)
def classify_ndr_and_recommend_action(reference: str, tenant_id: int) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        shipment = _load_shipment(db, reference, tenant_id)
        if not shipment:
            return {"found": False}

        reports: List[NonDeliveryReport] = (
            db.query(NonDeliveryReport)
            .filter(NonDeliveryReport.shipment_id == shipment.id)
            .order_by(NonDeliveryReport.attempt_number.desc())
            .all()
        )
        if not reports:
            return {"found": True, "has_ndr": False}

        latest = reports[0]
        recommended = (
            "return_to_origin" if latest.attempt_number >= 3
            else _NDR_RECOMMENDATION_RULES.get(latest.reason, "contact_customer")
        )
        return {
            "found": True,
            "has_ndr": True,
            "attempt_count": len(reports),
            "latest_attempt_number": latest.attempt_number,
            "latest_reason": latest.reason,
            "latest_action_taken": latest.action_taken,
            "latest_logged_at": latest.logged_at.isoformat() if latest.logged_at else None,
            "recommended_next_action": recommended,
        }
    finally:
        db.close()


@tool_registry.register(
    name="trigger_pickup_auto_assignment",
    description="Invoke the existing, idempotent pickup auto-assignment algorithm for a shipment (never force-reassigns an already-assigned pickup).",
    parameters={
        "type": "object",
        "properties": {
            "reference": {"type": "string"},
            "tenant_id": {"type": "integer"},
            "actor_user_id": {"type": "integer"},
        },
        "required": ["reference", "tenant_id", "actor_user_id"],
    },
    category="operations_agent",
)
def trigger_pickup_auto_assignment(reference: str, tenant_id: int, actor_user_id: int) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        shipment = _load_shipment(db, reference, tenant_id)
        if not shipment:
            return {"success": False, "found": False}

        already_assigned = bool(shipment.assigned_rider_id)
        # force=False always — this is the one invariant that makes this
        # tool safe to expose: it can never override an existing assignment.
        rider = auto_assign_pickup(db, shipment, force=False)
        db.commit()
        db.refresh(shipment)

        if already_assigned:
            return {
                "success": True, "already_assigned": True,
                "rider_name": rider.full_name if rider else None,
            }
        if rider:
            return {
                "success": True, "already_assigned": False,
                "rider_name": rider.full_name, "status": shipment.status,
            }
        return {
            "success": True, "already_assigned": False, "rider_name": None,
            "reason": shipment.assignment_pending_reason or "No eligible pickup executive available right now.",
        }
    except Exception as e:
        return {"success": False, "error": str(e)}
    finally:
        db.close()


@tool_registry.register(
    name="create_operational_flag",
    description="Flag a shipment for other operations staff to review, via a real in-app notification — never a shipment mutation.",
    parameters={
        "type": "object",
        "properties": {
            "reference": {"type": "string"},
            "tenant_id": {"type": "integer"},
            "note": {"type": "string"},
            "actor_user_id": {"type": "integer"},
        },
        "required": ["reference", "tenant_id", "note"],
    },
    category="operations_agent",
)
def create_operational_flag(reference: str, tenant_id: int, note: str, actor_user_id: Optional[int] = None) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        shipment = _load_shipment(db, reference, tenant_id)
        if not shipment:
            return {"success": False, "found": False}

        # No arbitrary cap: an unordered LIMIT silently excludes recipients
        # once a tenant has more than the cap's worth of ops/hub_manager
        # staff, with no defined rule for which ones get dropped — a real
        # bug, not just a safety margin. A tenant's real ops/hub_manager
        # headcount is never large enough to make "notify all of them" a
        # performance concern.
        recipients = (
            db.query(User)
            .filter(User.tenant_id == tenant_id, User.role.in_(("operations", "hub_manager")), User.is_active.is_(True))
            .all()
        )
        if not recipients:
            return {"success": False, "error": "no_operations_staff_found"}

        for staff in recipients:
            db.add(Notification(
                user_id=staff.id,
                title=f"Shipment {shipment.booking_number} flagged for review",
                message=note[:500],
                type="shipment",
                reference_id=shipment.booking_number,
            ))
        db.commit()
        return {"success": True, "notified_count": len(recipients)}
    except Exception as e:
        return {"success": False, "error": str(e)}
    finally:
        db.close()
