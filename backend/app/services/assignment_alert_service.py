"""UX-118: alert admins when a shipment has neither a hub nor a pickup executive.

Detection runs in two places so no assignment code path can slip past it:
  * right after routing / hub-unassign, via `queue_assignment_check`, which
    defers the check until the caller's transaction commits and then runs it
    in a separate session — an alert failure can never roll back a booking;
  * on the background scheduler (`scan_unassigned_shipments`), which catches
    shipments that became unassigned through any other path and retries
    deliveries that failed.

De-duplication: at most one open ShipmentAssignmentAlert per shipment. It is
resolved when a hub or executive is assigned; a later unassignment opens a
new alert (and a new notification).
"""
import datetime
import json
import logging
from typing import Iterable, Optional

from sqlalchemy import event
from sqlalchemy.orm import Session, sessionmaker

from app.models.audit_log import AuditLog
from app.models.notification import Notification
from app.models.shipment import Shipment
from app.models.shipment_assignment_alert import ShipmentAssignmentAlert
from app.models.user import User

logger = logging.getLogger(__name__)

# Only shipments still waiting for pickup need a hub or pickup executive; once
# picked up, an empty assignment is not something an admin has to fix.
PRE_PICKUP_STATUSES = ("booked", "pickup_assigned")
ALERT_RECIPIENT_ROLES = ("admin", "operations")
MAX_DELIVERY_ATTEMPTS = 5
SCAN_BATCH_LIMIT = 500

_PENDING_KEY = "_ux118_assignment_check_ids"


def is_unassigned(shipment: Shipment) -> bool:
    return (
        shipment.hub_id is None
        and shipment.assigned_rider_id is None
        and (shipment.status or "booked") in PRE_PICKUP_STATUSES
    )


def customer_side_blocker(db: Session, shipment: Shipment) -> Optional[str]:
    """Return why routing is deliberately holding this shipment, if the hold
    is on the customer's side (address, KYC, payment) — the same gates the
    rider-assignment code applies. An admin can't resolve these by assigning,
    so they don't raise this alert; once cleared, the shipment is checked
    like any other."""
    from app.services.kyc_helper import is_shipment_kyc_completed
    from app.services.status_guard import is_shipment_address_pending, is_shipment_payment_pending

    addr_pending, addr_reason = is_shipment_address_pending(shipment)
    if addr_pending:
        return addr_reason or "Address details pending"
    if not is_shipment_kyc_completed(db, shipment):
        return "Customer KYC verification pending"
    pay_pending, pay_reason = is_shipment_payment_pending(shipment, "pickup_assigned")
    if pay_pending:
        return pay_reason or "Payment pending"
    return None


def _audit(db: Session, shipment: Shipment, action: str, reason: str, payload: dict) -> None:
    db.add(AuditLog(
        tenant_id=shipment.tenant_id,
        actor_id=None,
        actor_email="system",
        actor_role="system",
        action=action,
        entity_type="shipment",
        entity_id=str(shipment.id),
        new_value=json.dumps(payload, default=str),
        reason=reason,
    ))


def _shipment_link(shipment: Shipment) -> str:
    return f"/shipments?q={shipment.booking_number}"


def _deliver(db: Session, shipment: Shipment, alert: ShipmentAssignmentAlert) -> None:
    """Notify the tenant's active admin/operations users in-app.

    In-app delivery is a row per recipient. The failure that can actually
    happen here is a tenant with no active recipient (e.g. its only admin was
    deactivated); that is recorded on the alert and retried by the scan."""
    now = datetime.datetime.utcnow()
    alert.attempts = (alert.attempts or 0) + 1
    alert.last_attempt_at = now

    recipients = db.query(User).filter(
        User.tenant_id == shipment.tenant_id,
        User.role.in_(ALERT_RECIPIENT_ROLES),
        User.is_active.is_(True),
    ).all()

    if not recipients:
        alert.delivery_status = "failed"
        alert.last_error = f"No active {'/'.join(ALERT_RECIPIENT_ROLES)} user in tenant {shipment.tenant_id}"
        logger.warning(
            "UX-118 alert %s for shipment %s not delivered (attempt %s/%s): %s",
            alert.id, shipment.booking_number, alert.attempts, MAX_DELIVERY_ATTEMPTS, alert.last_error,
        )
        _audit(db, shipment, "SHIPMENT_UNASSIGNED_ALERT_FAILED", alert.last_error, {
            "alert_id": alert.id, "attempt": alert.attempts,
        })
        return

    awb = shipment.awb_number or shipment.carrier_awb
    ref = f"{shipment.booking_number}" + (f" (AWB {awb})" if awb else "")
    reason = alert.reason or "Reason not recorded by routing"
    message = (
        f"Shipment {ref} is '{shipment.status or 'booked'}' with no hub and no pickup executive assigned. "
        f"Reason: {reason}. Open the shipment to assign a hub or pickup executive."
    )
    link = _shipment_link(shipment)
    for user in recipients:
        db.add(Notification(
            user_id=user.id,
            title="Shipment needs a hub or pickup executive",
            message=message,
            type="shipment",
            reference_id=shipment.booking_number,
            link=link,
        ))

    alert.delivery_status = "sent"
    alert.last_error = None
    alert.notified_at = now
    alert.recipient_count = len(recipients)
    _audit(db, shipment, "SHIPMENT_UNASSIGNED_ALERT_SENT", reason, {
        "alert_id": alert.id,
        "attempt": alert.attempts,
        "recipient_ids": [u.id for u in recipients],
        "status": shipment.status,
        "link": link,
    })


def check_shipment_assignment(db: Session, shipment_id: int, source: str = "scan") -> str:
    """Raise, retry, suppress or resolve the alert for one shipment.

    Returns what happened, for logging and tests: one of missing, assigned,
    resolved, gated, duplicate, gave_up, sent, failed. Does not commit."""
    shipment = db.get(Shipment, shipment_id)
    if shipment is None:
        return "missing"

    open_alert = (
        db.query(ShipmentAssignmentAlert)
        .filter(
            ShipmentAssignmentAlert.shipment_id == shipment.id,
            ShipmentAssignmentAlert.resolved_at.is_(None),
        )
        .order_by(ShipmentAssignmentAlert.id.desc())
        .first()
    )

    if not is_unassigned(shipment):
        if open_alert is None:
            return "assigned"
        open_alert.resolved_at = datetime.datetime.utcnow()
        _audit(db, shipment, "SHIPMENT_UNASSIGNED_ALERT_RESOLVED", "Hub or pickup executive assigned", {
            "alert_id": open_alert.id,
            "hub_id": shipment.hub_id,
            "assigned_rider_id": shipment.assigned_rider_id,
            "status": shipment.status,
        })
        return "resolved"

    if customer_side_blocker(db, shipment):
        return "gated"

    if open_alert is not None:
        if open_alert.delivery_status == "sent":
            return "duplicate"
        if (open_alert.attempts or 0) >= MAX_DELIVERY_ATTEMPTS:
            return "gave_up"
        _deliver(db, shipment, open_alert)
        return open_alert.delivery_status

    alert = ShipmentAssignmentAlert(
        tenant_id=shipment.tenant_id,
        shipment_id=shipment.id,
        reason=shipment.assignment_pending_reason,
        source=source,
        delivery_status="pending",
        attempts=0,
    )
    db.add(alert)
    db.flush()
    _deliver(db, shipment, alert)
    return alert.delivery_status


def run_checks(db: Session, shipment_ids: Iterable[int], source: str) -> dict:
    """Check each shipment in its own commit so one failure can't undo the rest."""
    results: dict = {}
    for sid in shipment_ids:
        try:
            outcome = check_shipment_assignment(db, sid, source=source)
            db.commit()
        except Exception as exc:
            db.rollback()
            outcome = "error"
            logger.exception("UX-118 assignment check failed for shipment %s: %s", sid, exc)
        results[outcome] = results.get(outcome, 0) + 1
    return results


def scan_unassigned_shipments(db: Session) -> dict:
    """Scheduler entry point: unassigned pre-pickup shipments, plus every open
    alert (so alerts whose shipment has since been assigned get resolved)."""
    candidate_ids = [
        row[0]
        for row in db.query(Shipment.id)
        .filter(
            Shipment.hub_id.is_(None),
            Shipment.assigned_rider_id.is_(None),
            Shipment.status.in_(PRE_PICKUP_STATUSES),
        )
        .order_by(Shipment.created_at.asc())
        .limit(SCAN_BATCH_LIMIT)
        .all()
    ]
    open_alert_ids = [
        row[0]
        for row in db.query(ShipmentAssignmentAlert.shipment_id)
        .filter(ShipmentAssignmentAlert.resolved_at.is_(None))
        .all()
    ]
    ids = list(dict.fromkeys(candidate_ids + open_alert_ids))
    return run_checks(db, ids, source="scan")


def _run_queued_checks(session: Session) -> None:
    ids = session.info.pop(_PENDING_KEY, None)
    if not ids:
        return
    # A fresh session on the same engine: the committing session can't emit
    # SQL from inside after_commit, and this keeps any alert failure out of
    # the caller's (already committed) transaction.
    alert_session = sessionmaker(bind=session.get_bind())()
    try:
        run_checks(alert_session, ids, source=session.info.pop(_PENDING_KEY + "_source", "routing"))
    except Exception as exc:
        logger.exception("UX-118 post-commit assignment checks failed: %s", exc)
    finally:
        alert_session.close()


def queue_assignment_check(db: Session, shipment: Shipment, source: str = "routing") -> None:
    """Check this shipment once the caller's transaction commits.

    Nothing runs if the transaction rolls back; the scheduler scan is the
    backstop for anything missed."""
    if shipment is None or shipment.id is None:
        return
    pending = db.info.get(_PENDING_KEY)
    if pending is None:
        pending = []
        db.info[_PENDING_KEY] = pending
        db.info[_PENDING_KEY + "_source"] = source
        event.listen(db, "after_commit", _run_queued_checks, once=True)
    if shipment.id not in pending:
        pending.append(shipment.id)


def snapshot_assignment(shipment: Shipment) -> dict:
    return {"hub_id": shipment.hub_id, "assigned_rider_id": shipment.assigned_rider_id}


def record_assignment_change(db: Session, shipment: Shipment, before: Optional[dict], source: str, actor=None) -> None:
    """Audit a change of hub / pickup executive (no-op when nothing changed or `before` is None)."""
    from app.services import audit_service

    after = snapshot_assignment(shipment)
    if before is not None and before != after:
        audit_service.record(
            db, action="shipment.assignment_changed", actor=actor,
            entity_type="shipment", entity_id=shipment.id,
            old_value=before, new_value=after, reason=source,
        )
