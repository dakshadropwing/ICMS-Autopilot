"""
AI Tools for Doorstep Pickup Management, Failure Diagnosis, Rescheduling, and
Slot Allocation — registered conversational tool interfaces, backing the
Pickup Agent (app/ai/agents/pickup_conversation_agent.py).

SECURITY (Agent 6 hardening pass, and the later "complete the Pickup Agent"
pass): `manage_pickup` used to be entirely fabricated — no `db` parameter, no
real shipment lookup, every branch ("schedule"/"reschedule"/"cancel"/"status")
returned a hardcoded fake confirmation (a fake driver name/phone, a fake
"DISPATCHED" status). It was the one function in this file actually
registered with `tool_registry` and named in the legacy `support_agent.py`'s
tool list — though that agent is never invoked by any live route, so this was
latent, not an active exploit. No safe, existing single-service equivalent
exists for "schedule a brand-new ad-hoc pickup from a chat message", so per
the master instructions' own escape hatch ("if a mutation cannot be made safe
within the existing architecture, remove it from AI tool exposure and return
a clear, structured 'requires authorized human action' response"), it stays
unregistered and always returns an honest, structured refusal — never a
fabricated confirmation.

Every other function here now opens its own `SessionLocal()` internally
(matching `app/ai/tools/operations_tools.py::trigger_pickup_auto_assignment`'s
pattern) rather than accepting a `db: Optional[Session]` parameter — the
tool-calling path (`ToolRegistry.execute_tool`) only ever supplies
JSON-serializable arguments from a model's tool call, so a live SQLAlchemy
`Session` could never actually reach these functions through that path; the
previous `db: Optional[Session] = None` signatures were silently
unregistrable (and unregistered) for this exact reason.

`reschedule_pickup` and `assign_pickup_executive` are real, DB-backed,
tenant-scoped mutations, but were found (during the "complete the Pickup
Agent" pass) to be missing safety properties the equivalent real UI already
enforces elsewhere:
- `reschedule_pickup` had no gate against rescheduling a shipment that has
  already been physically picked up (or terminated) — fixed below with
  `_RESCHEDULABLE_STATUSES`, derived directly from the same
  `VALID_TRANSITIONS` graph `validate_status_transition` already uses, and no
  idempotency (every retry wrote a duplicate `pickup_rescheduled` tracking
  event even for an identical date/slot) — fixed below.
- `assign_pickup_executive` was missing the sender-address-present and KYC
  checks that `app/api/admin.py::assign_pickup` (the real, authoritative
  manual-assignment endpoint) already enforces, used a narrower rider-role
  set than that route's own `ASSIGNABLE_RIDER_ROLES`, and never checked
  whether the candidate executive is actually active/on duty — all fixed
  below by mirroring that route's exact checks (importing the same
  `is_shipment_kyc_completed`, not reimplementing it), plus a same-rider
  idempotency no-op.
"""

import datetime
import re
from typing import Any, Dict, Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.user import User
from app.services.kyc_helper import is_shipment_kyc_completed
from app.services.shipment_service import resolve_shipment, validate_status_transition

VALID_PICKUP_SLOTS = [
    "10:00 - 13:00",
    "13:00 - 16:00",
    "16:00 - 19:00",
]

# A pickup can only be rescheduled before it has actually happened. Derived
# directly from VALID_TRANSITIONS (shipment_service.py) — every status here
# is one from which "picked_up" is still a reachable future transition (or
# the shipment hasn't moved past "on_hold" awaiting a pickup-side fix);
# everything else means the parcel has already been collected or the
# shipment has terminated, and a date/slot reschedule no longer means
# anything real.
_RESCHEDULABLE_STATUSES = {"payment_pending", "booked", "pending", "confirmed", "pickup_assigned", "on_hold"}

# Mirrors app/api/admin.py::ASSIGNABLE_RIDER_ROLES exactly — the real,
# already-enforced role set for the authoritative manual-assignment route.
# Not a new, narrower, or broader permission model invented here.
_ASSIGNABLE_RIDER_ROLES = ("pickup_executive", "driver", "operations", "admin", "staff")


def manage_pickup(
    action: str,
    pickup_address: Optional[str] = None,
    pincode: Optional[str] = None,
    preferred_date: Optional[str] = None,
    preferred_slot: str = "Morning (10:00 AM - 01:00 PM)",
    booking_number: Optional[str] = None,
) -> Dict[str, Any]:
    """Deliberately disabled — see module docstring. This used to fabricate a
    confirmation for every action with no real shipment lookup or
    persistence at all. No safe existing single-service equivalent exists
    for "schedule a brand-new ad-hoc pickup from a chat message"; the real
    capabilities that DO exist (checking available slots, rescheduling an
    existing shipment's pickup, reading pickup status, assigning an
    executive) are the separate, real, DB-backed, registered tools below —
    use those instead. Not registered with `tool_registry`: this can't be
    dispatched by name via `execute_tool` any more, only reached by a direct
    Python import, and even then it never fabricates a result."""
    return {
        "success": False,
        "requires_human_action": True,
        "error": (
            "Pickup scheduling/cancellation via the AI assistant is not available. "
            "Please use the booking flow, the customer dashboard, or contact support "
            "to schedule, reschedule, or cancel a pickup."
        ),
    }


manage_scheduled_pickup = manage_pickup


def _load_shipment(db: Session, reference: str, tenant_id: int) -> Optional[Shipment]:
    clean = (reference or "").strip()
    if not clean:
        return None
    return resolve_shipment(db, clean, tenant_id=tenant_id)


@tool_registry.register(
    name="get_pickup_details",
    description="Look up a shipment's current pickup address, date, slot, and status by booking number, AWB, or id.",
    parameters={
        "type": "object",
        "properties": {
            "reference": {"type": "string", "description": "Booking number, AWB, invoice number, or shipment id."},
            "tenant_id": {"type": "integer"},
        },
        "required": ["reference", "tenant_id"],
    },
    category="pickup_agent",
)
def get_pickup_details(reference: str, tenant_id: int) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        shipment = _load_shipment(db, reference, tenant_id)
        if not shipment:
            return {"found": False}

        rider = (
            db.query(User).filter(User.id == shipment.assigned_rider_id).first()
            if shipment.assigned_rider_id else None
        )
        return {
            "found": True,
            "shipment_id": shipment.id,
            "booking_number": shipment.booking_number,
            "sender_name": shipment.sender_name,
            "sender_phone": shipment.sender_phone,
            "sender_address": shipment.sender_address,
            "sender_city": shipment.sender_city,
            "sender_pincode": shipment.sender_pincode,
            "pickup_date": shipment.pickup_date,
            "pickup_slot": shipment.pickup_slot,
            "status": shipment.status,
            "assigned_rider": rider.full_name if rider else None,
            "assignment_pending_reason": shipment.assignment_pending_reason,
        }
    finally:
        db.close()


@tool_registry.register(
    name="get_available_pickup_slots",
    description="List the real, fixed set of operational pickup time slots available for a pincode on a given date.",
    parameters={
        "type": "object",
        "properties": {
            "pincode": {"type": "string"},
            "target_date": {"type": "string", "description": "YYYY-MM-DD, defaults to tomorrow."},
        },
        "required": ["pincode"],
    },
    category="pickup_agent",
)
def get_available_pickup_slots(pincode: str, target_date: Optional[str] = None) -> Dict[str, Any]:
    pincode_clean = (pincode or "").strip()
    if not re.match(r"^\d{6}$", pincode_clean):
        return {"success": False, "error": f"Invalid 6-digit Indian PIN code: {pincode}"}

    if not target_date:
        target_date = (datetime.date.today() + datetime.timedelta(days=1)).isoformat()
    else:
        try:
            parsed_date = datetime.date.fromisoformat(target_date)
            if parsed_date < datetime.date.today():
                return {"success": False, "error": f"Target date {target_date} cannot be in the past."}
        except ValueError:
            return {"success": False, "error": f"Invalid date format: {target_date}. Expected YYYY-MM-DD."}

    return {
        "success": True,
        "pincode": pincode_clean,
        "date": target_date,
        "available_slots": VALID_PICKUP_SLOTS,
        "cutoff_time": "18:00 IST previous day",
    }


@tool_registry.register(
    name="get_pickup_failure_history",
    description="Read a shipment's past pickup failure/reschedule tracking events.",
    parameters={
        "type": "object",
        "properties": {
            "reference": {"type": "string"},
            "tenant_id": {"type": "integer"},
        },
        "required": ["reference", "tenant_id"],
    },
    category="pickup_agent",
)
def get_pickup_failure_history(reference: str, tenant_id: int) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        shipment = _load_shipment(db, reference, tenant_id)
        if not shipment:
            return {"found": False}

        events = (
            db.query(TrackingEvent)
            .filter(
                TrackingEvent.shipment_id == shipment.id,
                TrackingEvent.status.in_(["pickup_failed", "pickup_rescheduled"]),
            )
            .order_by(TrackingEvent.timestamp.asc())
            .all()
        )
        return {
            "found": True,
            "shipment_id": shipment.id,
            "total_attempts": len(events),
            "history": [
                {
                    "status": ev.status, "description": ev.description,
                    "location": ev.location,
                    "timestamp": ev.timestamp.isoformat() if ev.timestamp else None,
                }
                for ev in events
            ],
        }
    finally:
        db.close()


@tool_registry.register(
    name="reschedule_pickup",
    description=(
        "Reschedule a shipment's pickup date and slot. Only works while the pickup hasn't "
        "already happened (rejects shipments already picked up, dispatched, delivered, or "
        "cancelled). A reason is required. Repeating the identical date/slot is a no-op, "
        "never a duplicate reschedule."
    ),
    parameters={
        "type": "object",
        "properties": {
            "reference": {"type": "string"},
            "new_date": {"type": "string", "description": "YYYY-MM-DD"},
            "new_slot": {"type": "string"},
            "reason": {"type": "string", "description": "Required — why the pickup is being rescheduled."},
            "tenant_id": {"type": "integer"},
        },
        "required": ["reference", "new_date", "new_slot", "reason", "tenant_id"],
    },
    category="pickup_agent",
)
def reschedule_pickup(reference: str, new_date: str, new_slot: str, reason: str, tenant_id: int) -> Dict[str, Any]:
    if not (reason or "").strip():
        return {"success": False, "error": "A reason is required to reschedule a pickup."}

    try:
        parsed_date = datetime.date.fromisoformat(new_date)
        if parsed_date < datetime.date.today():
            return {"success": False, "error": f"New pickup date {new_date} cannot be in the past."}
    except ValueError:
        return {"success": False, "error": f"Invalid date format: {new_date}. Expected YYYY-MM-DD."}

    if new_slot not in VALID_PICKUP_SLOTS:
        return {"success": False, "error": f"Invalid slot '{new_slot}'. Must be one of: {VALID_PICKUP_SLOTS}"}

    db: Session = SessionLocal()
    try:
        shipment = _load_shipment(db, reference, tenant_id)
        if not shipment:
            return {"success": False, "found": False, "error": f"Shipment not found for '{reference}'."}

        if shipment.status not in _RESCHEDULABLE_STATUSES:
            return {
                "success": False,
                "error": (
                    f"Cannot reschedule — this shipment is already '{shipment.status}'. "
                    "A pickup can only be rescheduled before it has been collected."
                ),
            }

        old_date, old_slot = shipment.pickup_date, shipment.pickup_slot
        if old_date == new_date and old_slot == new_slot:
            # Idempotent no-op — a retried/duplicate request with identical
            # details must never write a second tracking event.
            return {
                "success": True, "idempotent": True,
                "shipment_id": shipment.id, "booking_number": shipment.booking_number,
                "pickup_date": shipment.pickup_date, "pickup_slot": shipment.pickup_slot,
                "status": shipment.status,
            }

        shipment.pickup_date = new_date
        shipment.pickup_slot = new_slot
        if shipment.status == "booked":
            try:
                shipment.status = validate_status_transition(shipment.status, "pickup_assigned")
            except HTTPException:
                pass

        db.add(TrackingEvent(
            shipment_id=shipment.id,
            status="pickup_rescheduled",
            location=shipment.sender_city or "Origin Hub",
            description=f"Pickup rescheduled from {old_date} ({old_slot}) to {new_date} ({new_slot}). Reason: {reason}",
            timestamp=datetime.datetime.utcnow(),
        ))
        db.commit()
        db.refresh(shipment)

        return {
            "success": True, "idempotent": False,
            "shipment_id": shipment.id, "booking_number": shipment.booking_number,
            "pickup_date": shipment.pickup_date, "pickup_slot": shipment.pickup_slot,
            "status": shipment.status,
        }
    finally:
        db.close()


def _find_executive(db: Session, reference: str, tenant_id: int) -> Optional[User]:
    """Resolve a candidate pickup executive by numeric id, phone, exact
    full-name match, or — only when that resolves to exactly ONE candidate —
    a partial-name match; tenant-scoped and role-scoped to
    `_ASSIGNABLE_RIDER_ROLES`, mirroring resolve_shipment's flexible
    by-reference lookup so staff never need to quote a raw database id.

    The partial-name fallback exists because real executive names commonly
    carry a descriptive suffix (e.g. "Karthik Raja (Pickup Exec 1)") that
    nobody would naturally type in full when referring to them by name in
    conversation — exact-only matching made name-based assignment
    unusable against exactly this kind of real data. An ambiguous partial
    match (more than one candidate) returns None rather than guessing which
    person to dispatch — never silently pick among several."""
    clean = (reference or "").strip()
    if not clean:
        return None
    q = db.query(User).filter(User.role.in_(_ASSIGNABLE_RIDER_ROLES), User.tenant_id == tenant_id)
    if clean.isdigit():
        return q.filter(User.id == int(clean)).first()
    by_phone = q.filter(User.phone == clean).first()
    if by_phone:
        return by_phone
    exact = q.filter(User.full_name.ilike(clean)).first()
    if exact:
        return exact
    candidates = q.filter(User.full_name.ilike(f"%{clean}%")).limit(2).all()
    return candidates[0] if len(candidates) == 1 else None


@tool_registry.register(
    name="assign_pickup_executive",
    description=(
        "Manually assign a specific named pickup executive/driver to a shipment. Re-checks "
        "sender address, customer KYC, the executive's eligibility (correct tenant, assignable "
        "role, active, on duty), and the shipment's status transition every time — never skips "
        "any of these checks regardless of what is requested. Reassigning the same executive "
        "already on the shipment is a no-op."
    ),
    parameters={
        "type": "object",
        "properties": {
            "reference": {"type": "string"},
            "executive_reference": {"type": "string", "description": "Executive's id, phone, or full name."},
            "tenant_id": {"type": "integer"},
        },
        "required": ["reference", "executive_reference", "tenant_id"],
    },
    category="pickup_agent",
)
def assign_pickup_executive(reference: str, executive_reference: str, tenant_id: int) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        shipment = _load_shipment(db, reference, tenant_id)
        if not shipment:
            return {"success": False, "found": False, "error": f"Shipment not found for '{reference}'."}

        # Mirrors app/api/admin.py::assign_pickup's own checks exactly, in
        # the same order — never a weaker, divergent path.
        if (
            getattr(shipment, "sender_address_pending", False)
            or not (shipment.sender_address and shipment.sender_address.strip())
            or not (shipment.sender_pincode and shipment.sender_pincode.strip())
        ):
            return {"success": False, "error": "Cannot assign a pickup executive until sender address and pincode are filled."}

        if not is_shipment_kyc_completed(db, shipment):
            return {"success": False, "error": "Customer KYC is pending or not approved. KYC must be verified before pickup assignment."}

        executive = _find_executive(db, executive_reference, tenant_id)
        if not executive:
            return {"success": False, "error": f"No eligible pickup executive/driver found matching '{executive_reference}'."}
        if not executive.is_active:
            return {"success": False, "error": f"{executive.full_name or executive.email} is not an active account."}
        if executive.role == "pickup_executive" and not executive.is_on_duty:
            return {"success": False, "error": f"{executive.full_name or executive.email} is currently off duty."}

        if shipment.assigned_rider_id == executive.id:
            # Idempotent no-op — re-requesting the same executive must never
            # write a duplicate assignment event.
            return {
                "success": True, "idempotent": True,
                "shipment_id": shipment.id, "executive_id": executive.id,
                "executive_name": executive.full_name or executive.email,
                "status": shipment.status,
            }

        try:
            shipment.status = validate_status_transition(shipment.status, "pickup_assigned")
        except HTTPException as e:
            return {"success": False, "error": str(e.detail)}

        shipment.assigned_rider_id = executive.id
        shipment.assigned_at = datetime.datetime.utcnow()
        if shipment.hub_id is None and executive.hub_id:
            shipment.hub_id = executive.hub_id

        db.add(TrackingEvent(
            shipment_id=shipment.id,
            status="pickup_assigned",
            location=shipment.sender_city or "Origin Hub",
            description=f"Assigned to pickup executive {executive.full_name or executive.email} ({executive.phone or 'N/A'}).",
            timestamp=datetime.datetime.utcnow(),
        ))
        db.commit()

        return {
            "success": True, "idempotent": False,
            "shipment_id": shipment.id, "executive_id": executive.id,
            "executive_name": executive.full_name or executive.email,
            "executive_phone": executive.phone,
            "status": shipment.status,
        }
    finally:
        db.close()
