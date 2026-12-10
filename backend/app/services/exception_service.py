"""Real, persisted Exception_ lifecycle — list/inspect/assign/escalate/resolve.

Backs both the plain REST admin workspace (`app/api/exceptions.py`) and the
QA/Exception Agent's registered tools (`app/ai/tools/exception_tools.py`) — a
single implementation, never a parallel one. Every mutation re-validates the
exception's CURRENT persisted state (never trusts caller-supplied prior
state), is idempotent for a repeated identical request, and `resolve_exception`
re-runs `app.services.release_service.evaluate_release_gate` against the
linked shipment afterward so resolving one exception never auto-releases a
shipment on a flipped hold-flag alone — all six real gate conditions are
independently revalidated, exactly as they would be for any other change to
that shipment.

Tenant scoping: `Exception_` itself carries no `tenant_id` column — every real
creation site (`app/api/fulfilment.py`, `app/services/cash_service.py`,
`app/services/shipment_service.py`) always sets `shipment_id` (a
`CashTransaction.shipment_id` is itself `nullable=False`, so a
cash-sourced exception's shipment is always resolvable too), so tenant
isolation is enforced by joining through `Shipment.tenant_id` rather than by
inventing a column that would duplicate it.

Approval gating: "appropriate human approval for restricted/high-impact
resolutions" is enforced as a real RBAC distinction on the existing staff
`User.role` column (`HIGH_IMPACT_RESOLVE_ROLES`), not a fabricated
approval-queue table — this schema has none, and inventing one here would be
exactly the kind of invented workflow the task explicitly warns against.
"""
import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.cash import Exception_
from app.models.shipment import Shipment
from app.models.user import User
from app.services import audit_service
from app.services.release_service import evaluate_release_gate

# Staff who may view, assign, escalate, and resolve low/medium severity
# exceptions. Mirrors app/api/operations.py::OPS_ROLES minus
# pickup_executive — exception triage is an ops-coordination function, not a
# field-execution one.
EXCEPTION_STAFF_ROLES = ("superadmin", "admin", "operations", "hub_manager", "finance")

HIGH_IMPACT_SEVERITIES = ("high", "critical")

# Resolving a high/critical exception, or being the target of an escalation,
# requires a more senior role than plain "operations" — real human approval
# for restricted/high-impact resolutions.
HIGH_IMPACT_RESOLVE_ROLES = ("superadmin", "admin", "hub_manager", "finance")


class ExceptionServiceError(Exception):
    def __init__(self, message: str, code: str = "error"):
        super().__init__(message)
        self.message = message
        self.code = code


def _base_query(db: Session, tenant_id: int):
    return (
        db.query(Exception_)
        .join(Shipment, Exception_.shipment_id == Shipment.id)
        .filter(Shipment.tenant_id == tenant_id)
    )


def list_exceptions(
    db: Session,
    *,
    tenant_id: int,
    status: Optional[str] = None,
    severity: Optional[str] = None,
    exception_type: Optional[str] = None,
    assigned_to_id: Optional[int] = None,
    limit: int = 50,
    offset: int = 0,
) -> List[Exception_]:
    q = _base_query(db, tenant_id)
    if status:
        q = q.filter(Exception_.status == status)
    if severity:
        q = q.filter(Exception_.severity == severity)
    if exception_type:
        q = q.filter(Exception_.exception_type == exception_type)
    if assigned_to_id:
        q = q.filter(Exception_.assigned_to_id == assigned_to_id)
    return q.order_by(Exception_.created_at.desc()).offset(offset).limit(limit).all()


def get_exception(db: Session, *, tenant_id: int, exception_id: int) -> Optional[Exception_]:
    return _base_query(db, tenant_id).filter(Exception_.id == exception_id).first()


def _resolve_staff(db: Session, *, tenant_id: int, reference: str) -> Optional[User]:
    """Flexible id/email/exact-name/partial-name lookup, tenant-scoped —
    mirrors `app/ai/tools/pickup_tools.py::_find_executive`'s shape so staff
    never need to quote a raw database id.

    The partial-name fallback exists because real staff names commonly carry
    a descriptive suffix (e.g. "Arun Prakash (Admin)") that nobody would
    naturally type in full when referring to them by name in conversation —
    exact-only matching made name-based assign/escalate unusable against
    exactly this kind of real data. An ambiguous partial match (more than one
    candidate) returns None rather than guessing who to hand the exception
    to — never silently pick among several."""
    clean = (reference or "").strip()
    if not clean:
        return None
    q = db.query(User).filter(User.tenant_id == tenant_id)
    if clean.isdigit():
        return q.filter(User.id == int(clean)).first()
    by_email = q.filter(User.email == clean).first()
    if by_email:
        return by_email
    exact = q.filter(User.full_name.ilike(clean)).first()
    if exact:
        return exact
    candidates = q.filter(User.full_name.ilike(f"%{clean}%")).limit(2).all()
    return candidates[0] if len(candidates) == 1 else None


def assign_exception(
    db: Session, *, tenant_id: int, exception_id: int, assignee_reference: str, actor: User,
) -> Exception_:
    if actor.role not in EXCEPTION_STAFF_ROLES:
        raise ExceptionServiceError("Not authorized to assign exceptions.", code="forbidden")

    exc = get_exception(db, tenant_id=tenant_id, exception_id=exception_id)
    if exc is None:
        raise ExceptionServiceError(f"Exception {exception_id} not found.", code="not_found")
    if exc.status != "open":
        raise ExceptionServiceError(
            f"Exception {exception_id} is already '{exc.status}' — cannot assign a resolved exception.",
            code="stale_state",
        )

    assignee = _resolve_staff(db, tenant_id=tenant_id, reference=assignee_reference)
    if not assignee:
        raise ExceptionServiceError(f"No staff member found matching '{assignee_reference}'.", code="not_found")
    if assignee.role not in EXCEPTION_STAFF_ROLES:
        raise ExceptionServiceError(
            f"{assignee.full_name or assignee.email} ({assignee.role}) is not an eligible exception handler.",
            code="invalid_assignee",
        )

    if exc.assigned_to_id == assignee.id:
        return exc  # idempotent no-op — a repeated identical assignment writes no new audit row.

    old_value = {"assigned_to_id": exc.assigned_to_id}
    exc.assigned_to_id = assignee.id
    exc.assigned_at = datetime.datetime.utcnow()

    audit_service.record(
        db, action="exception.assigned", actor=actor,
        entity_type="exception", entity_id=exc.id,
        old_value=old_value, new_value={"assigned_to_id": assignee.id},
        reason=f"Assigned to {assignee.full_name or assignee.email}",
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(exc)
    return exc


def escalate_exception(
    db: Session, *, tenant_id: int, exception_id: int, escalate_to_reference: str, reason: str, actor: User,
) -> Exception_:
    if actor.role not in EXCEPTION_STAFF_ROLES:
        raise ExceptionServiceError("Not authorized to escalate exceptions.", code="forbidden")
    if not (reason or "").strip():
        raise ExceptionServiceError("A reason is required to escalate an exception.", code="invalid_input")

    exc = get_exception(db, tenant_id=tenant_id, exception_id=exception_id)
    if exc is None:
        raise ExceptionServiceError(f"Exception {exception_id} not found.", code="not_found")
    if exc.status != "open":
        raise ExceptionServiceError(
            f"Exception {exception_id} is already '{exc.status}' — cannot escalate a resolved exception.",
            code="stale_state",
        )

    escalatee = _resolve_staff(db, tenant_id=tenant_id, reference=escalate_to_reference)
    if not escalatee:
        raise ExceptionServiceError(f"No staff member found matching '{escalate_to_reference}'.", code="not_found")
    if escalatee.role not in HIGH_IMPACT_RESOLVE_ROLES:
        raise ExceptionServiceError(
            f"{escalatee.full_name or escalatee.email} ({escalatee.role}) is not an eligible escalation target — "
            "escalate to a hub manager, finance, admin, or superadmin.",
            code="invalid_escalation_target",
        )

    if exc.escalated_to_id == escalatee.id and exc.escalation_reason == reason:
        return exc  # idempotent no-op

    old_value = {"escalated_to_id": exc.escalated_to_id, "escalation_reason": exc.escalation_reason,
                 "severity": exc.severity}
    exc.escalated_to_id = escalatee.id
    exc.escalated_at = datetime.datetime.utcnow()
    exc.escalation_reason = reason
    # Escalating is a real signal this needs senior attention, so it also
    # raises severity to at least "high" — never silently downgrades an
    # existing "critical" — so it surfaces correctly in severity-filtered
    # views and so the high-impact resolve approval gate below applies to it.
    if exc.severity not in HIGH_IMPACT_SEVERITIES:
        exc.severity = "high"

    audit_service.record(
        db, action="exception.escalated", actor=actor,
        entity_type="exception", entity_id=exc.id,
        old_value=old_value,
        new_value={"escalated_to_id": escalatee.id, "escalation_reason": reason, "severity": exc.severity},
        reason=reason, tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(exc)
    return exc


def resolve_exception(
    db: Session, *, tenant_id: int, exception_id: int, resolution_note: str, actor: User,
) -> Dict[str, Any]:
    if actor.role not in EXCEPTION_STAFF_ROLES:
        raise ExceptionServiceError("Not authorized to resolve exceptions.", code="forbidden")
    if not (resolution_note or "").strip():
        raise ExceptionServiceError("A resolution note is required to resolve an exception.", code="invalid_input")

    exc = get_exception(db, tenant_id=tenant_id, exception_id=exception_id)
    if exc is None:
        raise ExceptionServiceError(f"Exception {exception_id} not found.", code="not_found")

    if exc.status == "resolved":
        # Idempotent — a retried/duplicate resolve request must never write a
        # second audit entry or re-trigger the release-gate side effect.
        return {"exception": exc, "already_resolved": True, "release_gate": None}

    if exc.severity in HIGH_IMPACT_SEVERITIES and actor.role not in HIGH_IMPACT_RESOLVE_ROLES:
        raise ExceptionServiceError(
            f"Resolving a '{exc.severity}' severity exception requires a hub manager, finance, admin, "
            "or superadmin to approve — escalate it or ask a senior staff member to resolve.",
            code="approval_required",
        )

    old_value = {"status": exc.status, "resolved_by_id": exc.resolved_by_id, "resolution_note": exc.resolution_note}
    exc.status = "resolved"
    exc.resolved_by_id = actor.id
    exc.resolved_at = datetime.datetime.utcnow()
    exc.resolution_note = resolution_note

    audit_service.record(
        db, action="exception.resolved", actor=actor,
        entity_type="exception", entity_id=exc.id,
        old_value=old_value,
        new_value={"status": "resolved", "resolved_by_id": actor.id, "resolution_note": resolution_note},
        reason=resolution_note, tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(exc)

    release_gate = None
    if exc.shipment_id:
        shipment = db.query(Shipment).filter(Shipment.id == exc.shipment_id).first()
        if shipment is not None:
            # Re-validate ALL six real release-gate conditions independently
            # — resolving THIS exception must never itself release a
            # shipment that still fails payment/weight/destination/carrier/
            # documents, or still has ANOTHER open exception.
            release_gate = evaluate_release_gate(db, shipment)

    return {"exception": exc, "already_resolved": False, "release_gate": release_gate}


def create_carrier_exception_ticket(
    db: Session,
    *,
    shipment: Shipment,
    carrier_code: str,
    reason: str,
    actor: Optional[User] = None,
) -> Exception_:
    """Create (or reuse open) high-severity carrier_failure exception ticket instead of
    fabricating fake AWB/tracking numbers when a carrier is non-live or fails.
    """
    existing = (
        db.query(Exception_)
        .filter(
            Exception_.shipment_id == shipment.id,
            Exception_.exception_type == "carrier_failure",
            Exception_.status == "open",
        )
        .first()
    )
    clean_reason = (reason or "Carrier integration unavailable").strip()
    shipment.assignment_pending_reason = clean_reason[:500]
    if existing is not None:
        existing.detail = clean_reason
        db.flush()
        evaluate_release_gate(db, shipment, commit=False)
        return existing

    code_label = (carrier_code or "unknown").upper()
    exc = Exception_(
        exception_type="carrier_failure",
        severity="high",
        status="open",
        shipment_id=shipment.id,
        title=f"Carrier booking failed ({code_label}) for {shipment.booking_number}",
        detail=clean_reason,
    )
    db.add(exc)
    db.flush()
    if actor is not None:
        audit_service.record(
            db,
            action="exception.carrier_failure",
            actor=actor,
            entity_type="exception",
            entity_id=exc.id,
            new_value={"shipment_id": shipment.id, "carrier_code": code_label, "reason": clean_reason},
            reason=clean_reason,
            tenant_id=shipment.tenant_id,
        )
    evaluate_release_gate(db, shipment, commit=False)
    return exc
