"""Alerts for shipments that end up with neither a hub nor a pickup executive.

A shipment is *unassigned* when, once routing has run, it has no active hub in its
tenant and no active pickup executive / driver. UX-53 routing (hub by pincode, then
rider assignment, then proximity fallback) only *finishes* at the end of
`auto_assign_pickup`, and it flushes half-routed states on the way (hub cleared before a
rider is picked), so detection is explicit rather than a flush hook:

  * `sync_shipment` is called at routing completion and after manual assignment changes;
  * `scan_unassigned_shipments` is a scheduled safety net for paths that never call it
    (deactivated hub or rider, shipment edits) and skips shipments still inside the
    grace window, so routing that has not run yet cannot raise a premature alert.

One open alert exists per unassigned episode. It suppresses duplicates; assigning a hub
or rider resolves it, and a later loss of assignment opens (and notifies) a new one.
Delivery failures are retried by the scheduler with exponential backoff.
"""
import datetime
import json
import logging
from typing import Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.models.hub import Hub
from app.models.notification import Notification
from app.models.shipment import Shipment
from app.models.unassigned_alert import UnassignedShipmentAlert
from app.models.user import User
from app.services import audit_service

logger = logging.getLogger("icms.unassigned_alerts")

# Statuses in which a pickup still needs a hub or rider. payment_pending shipments have not
# been routed yet; anything past pickup no longer needs one.
ROUTABLE_STATUSES = ("booked", "confirmed", "pickup_assigned")
RIDER_ROLES = ("pickup_executive", "driver")
ADMIN_ROLES = ("admin",)
FALLBACK_RECIPIENT_ROLES = ("operations",)

GRACE_MINUTES = 5
MAX_DELIVERY_ATTEMPTS = 6
BACKOFF_MINUTES = (5, 10, 20, 40, 80)  # then capped at the last value


def snapshot_assignment(shipment: Shipment) -> Dict[str, Optional[int]]:
    return {"hub_id": shipment.hub_id, "assigned_rider_id": shipment.assigned_rider_id}


def action_url_for(shipment: Shipment) -> str:
    """Admin navigation path: the shipments list filtered to this AWB, opening its detail."""
    awb = shipment.awb_number or shipment.booking_number or str(shipment.id)
    return f"/shipments?awb={awb}&focus={shipment.id}"


def has_valid_assignment(db: Session, shipment: Shipment) -> bool:
    if shipment.hub_id:
        hub = db.query(Hub).filter(Hub.id == shipment.hub_id).first()
        if hub and hub.is_active and hub.tenant_id in (shipment.tenant_id, None):
            return True
    if shipment.assigned_rider_id:
        rider = db.query(User).filter(User.id == shipment.assigned_rider_id).first()
        if rider and rider.is_active and rider.role in RIDER_ROLES:
            return True
    return False


def needs_assignment(shipment: Shipment) -> bool:
    return (shipment.status or "") in ROUTABLE_STATUSES


def unassigned_reason(db: Session, shipment: Shipment) -> Optional[str]:
    """Why it is unassigned, when known."""
    if shipment.assignment_pending_reason:
        return shipment.assignment_pending_reason
    if shipment.hub_id:
        hub = db.query(Hub).filter(Hub.id == shipment.hub_id).first()
        if hub and not hub.is_active:
            return f"Assigned hub {hub.name} is inactive and no pickup executive is assigned"
    if shipment.assigned_rider_id:
        return "Assigned pickup executive is inactive or not eligible and no hub is assigned"
    if not (shipment.sender_pincode or "").strip():
        return "No pickup pincode on the shipment, so hub routing could not run"
    return None


def _open_alert(db: Session, shipment_id: int) -> Optional[UnassignedShipmentAlert]:
    return (
        db.query(UnassignedShipmentAlert)
        .filter(UnassignedShipmentAlert.shipment_id == shipment_id, UnassignedShipmentAlert.status == "open")
        .first()
    )


def _record_assignment_change(db: Session, shipment: Shipment, before: Optional[dict], source: str, actor) -> None:
    after = snapshot_assignment(shipment)
    if before is not None and before != after:
        audit_service.record(
            db, action="shipment.assignment_changed", actor=actor,
            entity_type="shipment", entity_id=shipment.id,
            old_value=before, new_value=after, reason=source,
        )


def sync_shipment(
    db: Session,
    shipment: Shipment,
    *,
    source: str,
    before: Optional[dict] = None,
    actor=None,
    now: Optional[datetime.datetime] = None,
) -> Optional[UnassignedShipmentAlert]:
    """Reconcile the alert state of one shipment whose routing/assignment is settled.

    Returns the open alert if the shipment is unassigned, else None. Flushes but never
    commits: it lands atomically with the caller's change.
    """
    now = now or datetime.datetime.utcnow()
    _record_assignment_change(db, shipment, before, source, actor)

    open_alert = _open_alert(db, shipment.id)
    assigned = has_valid_assignment(db, shipment)

    if assigned or not needs_assignment(shipment):
        if open_alert:
            open_alert.status = "resolved"
            open_alert.resolved_at = now
            open_alert.resolution = "assigned" if assigned else f"status:{shipment.status}"
            audit_service.record(
                db, action="unassigned_alert.resolved", actor=actor,
                entity_type="shipment", entity_id=shipment.id,
                old_value={"alert_id": open_alert.id},
                new_value={"resolution": open_alert.resolution, **snapshot_assignment(shipment)},
            )
        return None

    reason = unassigned_reason(db, shipment)
    if open_alert:
        # Still unassigned: keep the one alert, refresh what we know, never re-notify.
        open_alert.shipment_status = shipment.status
        if reason:
            open_alert.reason = reason
        return open_alert

    alert = UnassignedShipmentAlert(
        tenant_id=shipment.tenant_id,
        shipment_id=shipment.id,
        status="open",
        awb=shipment.awb_number or shipment.booking_number,
        shipment_status=shipment.status,
        reason=reason,
        action_url=action_url_for(shipment),
        source=source,
        delivery_status="pending",
        created_at=now,
    )
    db.add(alert)
    db.flush()
    audit_service.record(
        db, action="unassigned_alert.created", actor=actor,
        entity_type="shipment", entity_id=shipment.id,
        new_value={"alert_id": alert.id, "awb": alert.awb, "status": alert.shipment_status,
                   "reason": reason, "source": source},
    )
    deliver_alert(db, alert, now=now)
    return alert


def _recipients(db: Session, tenant_id: int) -> List[User]:
    for roles in (ADMIN_ROLES, FALLBACK_RECIPIENT_ROLES):
        users = db.query(User).filter(
            User.tenant_id == tenant_id, User.role.in_(roles), User.is_active.is_(True)
        ).all()
        if users:
            return users
    return []


def _send_in_app(db: Session, alert: UnassignedShipmentAlert, user: User) -> None:
    """The delivery channel: an in-app notification that links to the shipment."""
    reason = alert.reason or "Reason not recorded"
    db.add(Notification(
        user_id=user.id,
        title="Shipment needs a hub or pickup executive",
        message=(
            f"Shipment {alert.awb} (status: {alert.shipment_status}) has no hub or pickup executive. "
            f"Reason: {reason}. Open {alert.action_url} to assign one."
        ),
        type="shipment_unassigned",
        reference_id=alert.awb,
        action_url=alert.action_url,
    ))


def deliver_alert(db: Session, alert: UnassignedShipmentAlert, now: Optional[datetime.datetime] = None) -> bool:
    """One delivery attempt to every admin not yet notified. Records the outcome for audit."""
    now = now or datetime.datetime.utcnow()
    notified = set(json.loads(alert.notified_user_ids or "[]"))
    alert.delivery_attempts = (alert.delivery_attempts or 0) + 1
    alert.last_attempt_at = now
    error: Optional[str] = None
    try:
        recipients = _recipients(db, alert.tenant_id)
        if not recipients:
            raise RuntimeError("No active admin or operations user to notify")
        with db.begin_nested():
            for user in recipients:
                if user.id in notified:
                    continue
                _send_in_app(db, alert, user)
                notified.add(user.id)
    except Exception as exc:  # delivery must never break the assignment that triggered it
        error = str(exc)[:500]
        logger.warning("Unassigned alert %s delivery failed: %s", alert.id, exc)

    alert.notified_user_ids = json.dumps(sorted(notified))
    if error is None:
        alert.delivery_status = "delivered"
        alert.last_error = None
        alert.next_attempt_at = None
    elif alert.delivery_attempts >= MAX_DELIVERY_ATTEMPTS:
        alert.delivery_status = "abandoned"
        alert.last_error = error
        alert.next_attempt_at = None
    else:
        alert.delivery_status = "failed"
        alert.last_error = error
        delay = BACKOFF_MINUTES[min(alert.delivery_attempts - 1, len(BACKOFF_MINUTES) - 1)]
        alert.next_attempt_at = now + datetime.timedelta(minutes=delay)
    audit_service.record(
        db, action="unassigned_alert.delivery_attempt",
        entity_type="shipment", entity_id=alert.shipment_id,
        new_value={"alert_id": alert.id, "attempt": alert.delivery_attempts,
                   "outcome": alert.delivery_status, "error": error,
                   "next_attempt_at": alert.next_attempt_at},
    )
    db.flush()
    return error is None


def retry_pending_alerts(db: Session, now: Optional[datetime.datetime] = None, limit: int = 100) -> int:
    """Scheduler entry: retry failed deliveries whose backoff has elapsed. Returns attempts made."""
    now = now or datetime.datetime.utcnow()
    due = (
        db.query(UnassignedShipmentAlert)
        .filter(
            UnassignedShipmentAlert.status == "open",
            UnassignedShipmentAlert.delivery_status.in_(("pending", "failed")),
            (UnassignedShipmentAlert.next_attempt_at.is_(None)) | (UnassignedShipmentAlert.next_attempt_at <= now),
        )
        .order_by(UnassignedShipmentAlert.id)
        .limit(limit)
        .all()
    )
    for alert in due:
        deliver_alert(db, alert, now=now)
    db.commit()
    return len(due)


def scan_unassigned_shipments(
    db: Session, now: Optional[datetime.datetime] = None, grace_minutes: int = GRACE_MINUTES, limit: int = 500,
) -> int:
    """Scheduler safety net: reconcile shipments whose assignment was lost outside routing."""
    now = now or datetime.datetime.utcnow()
    cutoff = now - datetime.timedelta(minutes=grace_minutes)
    candidates = (
        db.query(Shipment)
        .filter(Shipment.status.in_(ROUTABLE_STATUSES), Shipment.updated_at <= cutoff)
        .order_by(Shipment.id)
        .limit(limit)
        .all()
    )
    raised = 0
    for shipment in candidates:
        had_open = _open_alert(db, shipment.id) is not None
        alert = sync_shipment(db, shipment, source="sweep", now=now)
        if alert and not had_open:
            raised += 1
    # also resolve open alerts whose shipment was assigned without passing a checkpoint
    for alert in db.query(UnassignedShipmentAlert).filter(UnassignedShipmentAlert.status == "open").all():
        shipment = db.query(Shipment).filter(Shipment.id == alert.shipment_id).first()
        if shipment is not None:
            sync_shipment(db, shipment, source="sweep", now=now)
    db.commit()
    return raised
