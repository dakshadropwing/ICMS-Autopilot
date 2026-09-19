"""Carrier webhook ingestion.

Normalises inbound tracking checkpoints from carriers onto the UNIEX status
lifecycle and appends them to a shipment's timeline.

Two properties matter here:

  * Authentication - the endpoint is public by necessity, so each carrier has
    a shared secret and requests are HMAC-verified. Without that anyone could
    post a "delivered" checkpoint for any AWB.
  * Idempotency - carriers retry aggressively. Every checkpoint is hashed on
    (carrier, awb, raw status, timestamp) and the hash is unique, so a replay
    is a no-op rather than a duplicate timeline entry.

Spec 5.5: "Tracking history must never be silently overwritten." Ingestion
therefore only ever appends.
"""
import datetime
import hashlib
import hmac
import json
import logging
from typing import Optional, Tuple

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent

logger = logging.getLogger("icms.carrier")

# Carrier checkpoint vocabulary -> UNIEX lifecycle status.
STATUS_MAP = {
    "picked_up": "picked_up", "pickup": "picked_up", "collected": "picked_up",
    "in_transit": "in_transit", "transit": "in_transit",
    "departed": "dispatched", "dispatched": "dispatched",
    "arrived": "arrived_destination", "arrival": "arrived_destination",
    "customs": "customs_cleared", "customs_cleared": "customs_cleared",
    "clearance_delay": "on_hold", "held": "on_hold", "hold": "on_hold",
    "out_for_delivery": "out_for_delivery", "with_courier": "out_for_delivery",
    "delivered": "delivered", "pod": "delivered",
    "exception": "ndr", "failed_attempt": "ndr", "ndr": "ndr",
    "returned": "return_to_origin", "return": "return_to_origin",
    "cancelled": "cancelled",
}


def carrier_secret(carrier: str) -> Optional[str]:
    """Shared secret for a carrier, from CARRIER_WEBHOOK_SECRETS JSON."""
    try:
        secrets_map = json.loads(settings.CARRIER_WEBHOOK_SECRETS or "{}")
    except ValueError:
        logger.error("CARRIER_WEBHOOK_SECRETS is not valid JSON")
        return None
    return secrets_map.get(carrier.lower())


def verify_signature(carrier: str, raw_body: bytes, signature: str) -> bool:
    """HMAC-SHA256 of the raw request body, compared in constant time."""
    secret = carrier_secret(carrier)
    if not secret:
        # Fail CLOSED in production: an unsigned/unverifiable webhook must not be
        # accepted just because no secret is registered. Only dev/test may bypass
        # (and the webhook route already 404s when the secret is missing — this
        # keeps the check safe if it is ever reused elsewhere).
        if settings.is_production:
            return False
        return True
    expected = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, (signature or "").strip().lower())


def normalise_status(raw: str) -> str:
    key = (raw or "").strip().lower().replace(" ", "_").replace("-", "_")
    return STATUS_MAP.get(key, "in_transit")


def _hash_event(carrier: str, awb: str, raw_status: str, when: str) -> str:
    payload = "|".join([carrier.lower(), awb, (raw_status or "").lower(), when or ""])
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def ingest_checkpoint(
    db: Session,
    carrier: str,
    awb: str,
    raw_status: str,
    occurred_at: Optional[datetime.datetime] = None,
    location: Optional[str] = None,
    description: Optional[str] = None,
) -> Tuple[str, Optional[TrackingEvent]]:
    """Append one carrier checkpoint.

    Returns (outcome, event) where outcome is "accepted", "duplicate" or
    "unknown_awb".
    """
    shipment = (
        db.query(Shipment)
        .filter(
            (Shipment.awb_number == awb) |
            (Shipment.carrier_awb == awb) |
            (Shipment.booking_number == awb)
        )
        .first()
    )
    if not shipment:
        logger.info("CARRIER_UNKNOWN_AWB carrier=%s awb=%s", carrier, awb)
        return "unknown_awb", None

    when = occurred_at or datetime.datetime.utcnow()
    event_hash = _hash_event(carrier, awb, raw_status, when.isoformat())

    existing = (
        db.query(TrackingEvent)
        .filter(TrackingEvent.event_hash == event_hash)
        .first()
    )
    if existing:
        return "duplicate", existing

    status = normalise_status(raw_status)
    event = TrackingEvent(
        shipment_id=shipment.id,
        status=status,
        title=status.replace("_", " ").title(),
        source="Carrier Webhook",
        location=location,
        description=description or "Checkpoint from {0}.".format(carrier.upper()),
        carrier_code=carrier.lower(),
        raw_status=raw_status,
        event_hash=event_hash,
        timestamp=when,
    )
    db.add(event)

    # Advance the shipment forward only. The event (history) is always appended,
    # but the shipment's own status is never walked backward by a late / out-of-
    # order carrier scan, and never moved once terminal. Only *known* stage
    # regressions are blocked (mirrors the carrier worker's STAGE_HIERARCHY);
    # unknown/side statuses (on_hold, ndr, …) still apply so tracking isn't stalled.
    from app.services.carrier_tracking_worker import STAGE_HIERARCHY, TERMINAL_STATUSES
    cur_status = shipment.status or ""
    cur_rank = STAGE_HIERARCHY.get(cur_status)
    new_rank = STAGE_HIERARCHY.get(status)
    is_regression = cur_rank is not None and new_rank is not None and new_rank < cur_rank
    if cur_status not in TERMINAL_STATUSES and not is_regression:
        shipment.status = status
        shipment.updated_at = datetime.datetime.utcnow()

    try:
        db.commit()
    except IntegrityError:
        # Concurrent delivery of the same checkpoint; the unique hash won.
        db.rollback()
        return "duplicate", None

    db.refresh(event)
    logger.info("CARRIER_CHECKPOINT carrier=%s awb=%s status=%s",
                carrier, awb, status)
    return "accepted", event
