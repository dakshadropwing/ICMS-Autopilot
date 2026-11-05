"""Automated Carrier API Tracking Engine & Polling Worker.

Provides:
- Milestone ingestion with automatic normalization and deduplication
- State machine & out-of-order event protection (never regresses active status)
- Scheduled background polling worker for active carrier shipments
- Graceful failure handling with exponential backoff
- Full sync telemetry for Admin & Superadmin consoles
"""
import datetime
import hashlib
import logging
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.carriers.registry import carrier_registry
from app.models.carrier import CarrierShipment
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.services.notification_service import send_status_update

logger = logging.getLogger("icms.carrier_tracking")

# Canonical Stage Hierarchy for out-of-order protection
STAGE_HIERARCHY: Dict[str, int] = {
    "booked": 1,
    "pickup_assigned": 2,
    "picked_up": 3,
    "received_hub": 4,
    "weight_verified": 5,
    "awb_generated": 6,
    "vendor_allocated": 7,
    "dispatched": 8,
    "in_transit": 9,
    "customs_cleared": 10,
    "out_for_delivery": 11,
    "delivered": 12,
}

TERMINAL_STATUSES = {"delivered", "cancelled", "return_to_origin"}

# Normalization mapping for standard carrier event codes & keywords
CARRIER_EVENT_CODE_MAP: Dict[str, str] = {
    # DHL Express Event Codes
    "PU": "picked_up",
    "AF": "in_transit",      # Arrived Facility
    "DF": "in_transit",      # Departed Facility
    "TR": "in_transit",      # In Transit
    "CC": "customs_cleared", # Customs Clearance
    "CR": "customs_cleared", # Customs Release
    "WC": "out_for_delivery",# With Courier
    "OD": "out_for_delivery",# Out for Delivery
    "OK": "delivered",       # Delivery Successful
    "DL": "delivered",       # Delivered
    "NH": "ndr",             # Not Home / Delivery Attempt Failed
    "OH": "on_hold",         # On Hold

    # FedEx Status Codes
    "OC": "picked_up",       # Order Created / Picked Up
    "PU": "picked_up",
    "AR": "in_transit",      # Arrived at FedEx Location
    "DP": "in_transit",      # Departed FedEx Location
    "IT": "in_transit",      # In Transit
    "CC": "customs_cleared", # International Clearance Process
    "OD": "out_for_delivery",# On FedEx vehicle for delivery
    "DL": "delivered",       # Delivered
    "DE": "ndr",             # Delivery Exception

    # UPS Status Codes
    "M": "booked",           # Manifest Pickup
    "P": "picked_up",        # Pickup
    "I": "in_transit",       # In Transit
    "C": "customs_cleared",  # Customs Cleared
    "O": "out_for_delivery", # Out for Delivery
    "D": "delivered",        # Delivered
    "X": "ndr",              # Exception

    # Aramex & DPD & Atlantic text normalization keys
    "collected": "picked_up",
    "picked_up": "picked_up",
    "received_at_facility": "in_transit",
    "departed_facility": "in_transit",
    "in_transit": "in_transit",
    "linehaul_transit": "in_transit",
    "customs_cleared": "customs_cleared",
    "customs_release": "customs_cleared",
    "out_for_delivery": "out_for_delivery",
    "with_delivery_courier": "out_for_delivery",
    "delivered": "delivered",
    "delivery_completed": "delivered",
    "delivery_failed": "ndr",
    "exception": "ndr",
    "returned_to_origin": "return_to_origin",
    "cancelled": "cancelled",
}


def normalize_carrier_status(raw_status: str, event_code: Optional[str] = None) -> str:
    """Normalize raw provider status and event codes into canonical UniEx status."""
    if event_code:
        code_upper = event_code.strip().upper()
        if code_upper in CARRIER_EVENT_CODE_MAP:
            return CARRIER_EVENT_CODE_MAP[code_upper]

    raw_clean = (raw_status or "").strip().lower().replace(" ", "_").replace("-", "_")
    if raw_clean in CARRIER_EVENT_CODE_MAP:
        return CARRIER_EVENT_CODE_MAP[raw_clean]

    # Substring heuristics for rich descriptions
    if "delivered" in raw_clean or "signed by" in raw_clean or "proof of delivery" in raw_clean:
        return "delivered"
    if "out for delivery" in raw_clean or "with courier" in raw_clean or "on vehicle" in raw_clean:
        return "out_for_delivery"
    if "customs" in raw_clean and ("clear" in raw_clean or "release" in raw_clean or "complete" in raw_clean):
        return "customs_cleared"
    if "depart" in raw_clean or "transit" in raw_clean or "arrived" in raw_clean or "facility" in raw_clean:
        return "in_transit"
    if "picked up" in raw_clean or "collected" in raw_clean or "received from sender" in raw_clean:
        return "picked_up"
    if "fail" in raw_clean or "attempt" in raw_clean or "exception" in raw_clean or "delay" in raw_clean:
        return "ndr"
    if "hold" in raw_clean or "held" in raw_clean:
        return "on_hold"

    return "in_transit"


def compute_event_hash(
    carrier_code: str,
    tracking_number: str,
    raw_status: str,
    timestamp_str: str,
    location: Optional[str] = None,
    external_event_id: Optional[str] = None,
) -> str:
    """Deterministic hash to eliminate duplicate timeline events."""
    if external_event_id:
        seed = f"{carrier_code.lower()}|{tracking_number}|{external_event_id}"
    else:
        seed = f"{carrier_code.lower()}|{tracking_number}|{(raw_status or '').lower()}|{timestamp_str}|{(location or '').lower()}"
    return hashlib.sha256(seed.encode("utf-8")).hexdigest()


def ingest_carrier_tracking_milestone(
    db: Session,
    carrier_code: str,
    tracking_number: str,
    raw_status: str,
    event_code: Optional[str] = None,
    occurred_at: Optional[datetime.datetime] = None,
    location: Optional[str] = None,
    description: Optional[str] = None,
    external_event_id: Optional[str] = None,
    source: str = "Carrier API",
) -> Tuple[str, Optional[TrackingEvent]]:
    """Core automated ingestion engine.

    Normalizes, deduplicates, enforces state machine progression, updates telemetry,
    and returns ('accepted' | 'duplicate' | 'unknown_awb', event).
    """
    shipment = (
        db.query(Shipment)
        .filter(
            or_(
                Shipment.carrier_awb == tracking_number,
                Shipment.awb_number == tracking_number,
                Shipment.booking_number == tracking_number,
            )
        )
        .first()
    )

    if not shipment:
        logger.warning("AUTO_TRACKING_UNKNOWN_AWB carrier=%s tracking=%s", carrier_code, tracking_number)
        return "unknown_awb", None

    carrier_shipment = (
        db.query(CarrierShipment)
        .filter(CarrierShipment.shipment_id == shipment.id)
        .first()
    )

    when = occurred_at or datetime.datetime.utcnow()
    event_hash = compute_event_hash(
        carrier_code=carrier_code,
        tracking_number=tracking_number,
        raw_status=raw_status,
        timestamp_str=when.isoformat(),
        location=location,
        external_event_id=external_event_id,
    )

    # Check for existing duplicate event
    existing = (
        db.query(TrackingEvent)
        .filter(
            or_(
                TrackingEvent.event_hash == event_hash,
                (
                    TrackingEvent.external_event_id == external_event_id
                    if external_event_id
                    else False
                ),
            )
        )
        .first()
    )
    if existing:
        return "duplicate", existing

    canonical_status = normalize_carrier_status(raw_status, event_code)

    # Persist Tracking Event
    event = TrackingEvent(
        shipment_id=shipment.id,
        status=canonical_status,
        title=canonical_status.replace("_", " ").title(),
        source=f"{carrier_code.upper()} {source}",
        location=location or "In Transit",
        description=description or f"Checkpoint update from {carrier_code.upper()}: {raw_status}",
        carrier_code=carrier_code.lower(),
        raw_status=raw_status,
        event_hash=event_hash,
        external_event_id=external_event_id,
        timestamp=when,
    )
    db.add(event)

    # Out-of-Order & State Machine Protection:
    # Only advance shipment.status if the new milestone is strictly forward in hierarchy
    current_rank = STAGE_HIERARCHY.get(shipment.status, 0)
    new_rank = STAGE_HIERARCHY.get(canonical_status, 0)

    status_advanced = False
    if new_rank > current_rank and shipment.status not in TERMINAL_STATUSES:
        shipment.status = canonical_status
        shipment.updated_at = datetime.datetime.utcnow()
        status_advanced = True

        if canonical_status in TERMINAL_STATUSES and carrier_shipment:
            carrier_shipment.is_terminal = True
            carrier_shipment.status = canonical_status

        # Trigger customer notification if phone present
        try:
            if shipment.sender_phone:
                send_status_update(
                    phone=shipment.sender_phone,
                    booking_number=shipment.booking_number,
                    new_status=canonical_status,
                    location=location or "",
                    tenant_id=shipment.tenant_id,
                )
        except Exception as notif_err:
            logger.warning("Failed to trigger automated notification: %s", notif_err)

    # Update CarrierShipment Telemetry
    if carrier_shipment:
        carrier_shipment.carrier_raw_status = raw_status
        carrier_shipment.carrier_event_code = event_code
        carrier_shipment.last_sync_at = datetime.datetime.utcnow()
        carrier_shipment.last_successful_sync_at = datetime.datetime.utcnow()
        carrier_shipment.last_sync_status = "HEALTHY"
        carrier_shipment.last_sync_error = None
        carrier_shipment.consecutive_failures = 0
        if carrier_shipment.is_terminal:
            carrier_shipment.next_sync_at = None
        else:
            carrier_shipment.next_sync_at = datetime.datetime.utcnow() + datetime.timedelta(minutes=15)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return "duplicate", None

    db.refresh(event)
    logger.info(
        "AUTO_TRACKING_INGESTED carrier=%s awb=%s status=%s advanced=%s",
        carrier_code, tracking_number, canonical_status, status_advanced
    )
    return "accepted", event


def poll_carrier_shipment(db: Session, carrier_shipment_id: int) -> Dict[str, Any]:
    """Execute live carrier tracking poll for a single active shipment.

    Handles adapter lookup, credential validation, backoff, and ingestion.
    """
    carrier_shipment = db.query(CarrierShipment).filter(CarrierShipment.id == carrier_shipment_id).first()
    if not carrier_shipment:
        return {"success": False, "error": "Carrier shipment not found"}

    if carrier_shipment.is_terminal or (carrier_shipment.shipment and carrier_shipment.shipment.status in TERMINAL_STATUSES):
        carrier_shipment.is_terminal = True
        carrier_shipment.next_sync_at = None
        db.commit()
        return {"success": True, "skipped": True, "reason": "Shipment in terminal status"}

    tenant_id = carrier_shipment.shipment.tenant_id if carrier_shipment.shipment else None
    adapter = carrier_registry.get_for_tenant(db, tenant_id, carrier_shipment.carrier_code)
    if not adapter:
        carrier_shipment.last_sync_status = "UNSUPPORTED"
        carrier_shipment.last_sync_at = datetime.datetime.utcnow()
        carrier_shipment.last_sync_error = f"Carrier adapter {carrier_shipment.carrier_code} not registered"
        db.commit()
        return {"success": False, "error": "Adapter not registered"}

    # Credential Check: If adapter reports credentials missing, do not fake LIVE or poll endlessly
    cred_status = adapter.get_credential_status()
    caps = adapter.get_capabilities()
    if cred_status == "CREDENTIAL_REQUIRED" and not caps.health_check:
        carrier_shipment.last_sync_status = "CREDENTIAL_REQUIRED"
        carrier_shipment.last_sync_at = datetime.datetime.utcnow()
        carrier_shipment.last_sync_error = "Official carrier API credentials not configured"
        carrier_shipment.next_sync_at = datetime.datetime.utcnow() + datetime.timedelta(hours=24)
        db.commit()
        return {
            "success": False,
            "status": "CREDENTIAL_REQUIRED",
            "message": "Official carrier API credentials required",
        }

    try:
        events = adapter.get_tracking(carrier_shipment.carrier_tracking_number)
        new_events = 0

        for ev in events:
            outcome, _ = ingest_carrier_tracking_milestone(
                db=db,
                carrier_code=carrier_shipment.carrier_code,
                tracking_number=carrier_shipment.carrier_tracking_number,
                raw_status=getattr(ev, "raw_status", getattr(ev, "status", "in_transit")),
                event_code=getattr(ev, "event_code", None),
                occurred_at=ev.timestamp,
                location=ev.location,
                description=ev.description,
                external_event_id=getattr(ev, "external_event_id", None),
                source="API Poll",
            )
            if outcome == "accepted":
                new_events += 1

        carrier_shipment.last_sync_at = datetime.datetime.utcnow()
        carrier_shipment.last_successful_sync_at = datetime.datetime.utcnow()
        carrier_shipment.last_sync_status = "HEALTHY"
        carrier_shipment.last_sync_error = None
        carrier_shipment.consecutive_failures = 0
        if not carrier_shipment.is_terminal:
            carrier_shipment.next_sync_at = datetime.datetime.utcnow() + datetime.timedelta(minutes=15)

        db.commit()
        return {
            "success": True,
            "carrier_code": carrier_shipment.carrier_code,
            "tracking_number": carrier_shipment.carrier_tracking_number,
            "events_fetched": len(events),
            "new_events_added": new_events,
            "sync_status": "HEALTHY",
        }

    except Exception as exc:
        carrier_shipment.last_sync_at = datetime.datetime.utcnow()
        carrier_shipment.consecutive_failures = (carrier_shipment.consecutive_failures or 0) + 1
        carrier_shipment.last_sync_status = "DEGRADED"
        carrier_shipment.last_sync_error = str(exc)

        # Exponential Backoff (15m, 30m, 60m, up to 4 hours)
        backoff_minutes = min(15 * (2 ** min(carrier_shipment.consecutive_failures, 4)), 240)
        carrier_shipment.next_sync_at = datetime.datetime.utcnow() + datetime.timedelta(minutes=backoff_minutes)
        db.commit()

        logger.error(
            "AUTO_TRACKING_POLL_ERROR carrier=%s awb=%s failures=%s err=%s",
            carrier_shipment.carrier_code, carrier_shipment.carrier_tracking_number,
            carrier_shipment.consecutive_failures, exc
        )
        return {
            "success": False,
            "error": str(exc),
            "consecutive_failures": carrier_shipment.consecutive_failures,
            "next_sync_in_minutes": backoff_minutes,
        }


def poll_active_shipments_batch(db: Session, limit: int = 50) -> Dict[str, Any]:
    """Scheduled worker job: queries active non-terminal shipments and polls carrier APIs."""
    now = datetime.datetime.utcnow()
    candidates = (
        db.query(CarrierShipment)
        .join(Shipment, CarrierShipment.shipment_id == Shipment.id)
        .filter(
            CarrierShipment.is_terminal == False,
            Shipment.status.notin_(list(TERMINAL_STATUSES)),
            CarrierShipment.last_sync_status != "CREDENTIAL_REQUIRED",
            or_(
                CarrierShipment.next_sync_at <= now,
                CarrierShipment.next_sync_at == None,
            ),
        )
        .limit(limit)
        .all()
    )

    total = len(candidates)
    success_count = 0
    degraded_count = 0
    new_events_total = 0

    for item in candidates:
        res = poll_carrier_shipment(db, item.id)
        if res.get("success"):
            success_count += 1
            new_events_total += res.get("new_events_added", 0)
        else:
            degraded_count += 1

    return {
        "timestamp": now.isoformat(),
        "total_polled": total,
        "success_count": success_count,
        "degraded_count": degraded_count,
        "new_events_total": new_events_total,
    }


def get_carrier_tracking_telemetry(db: Session) -> Dict[str, Any]:
    """Telemetry report for Superadmin & Admin consoles."""
    total_tracked = db.query(CarrierShipment).count()
    active_tracked = (
        db.query(CarrierShipment)
        .filter(CarrierShipment.is_terminal == False)
        .count()
    )
    healthy_count = (
        db.query(CarrierShipment)
        .filter(
            CarrierShipment.is_terminal == False,
            CarrierShipment.last_sync_status == "HEALTHY",
        )
        .count()
    )
    degraded_count = (
        db.query(CarrierShipment)
        .filter(
            CarrierShipment.is_terminal == False,
            CarrierShipment.last_sync_status == "DEGRADED",
        )
        .count()
    )
    credential_req_count = (
        db.query(CarrierShipment)
        .filter(CarrierShipment.last_sync_status == "CREDENTIAL_REQUIRED")
        .count()
    )

    # Carrier code distribution
    carriers = (
        db.query(CarrierShipment.carrier_code)
        .distinct()
        .all()
    )
    carrier_breakdown = {}
    for (c_code,) in carriers:
        c_total = db.query(CarrierShipment).filter(CarrierShipment.carrier_code == c_code).count()
        c_active = db.query(CarrierShipment).filter(CarrierShipment.carrier_code == c_code, CarrierShipment.is_terminal == False).count()
        carrier_breakdown[c_code] = {"total": c_total, "active": c_active}

    return {
        "total_tracked_shipments": total_tracked,
        "active_tracked_shipments": active_tracked,
        "healthy_active": healthy_count,
        "degraded_active": degraded_count,
        "credential_required": credential_req_count,
        "carriers": carrier_breakdown,
        "telemetry_timestamp": datetime.datetime.utcnow().isoformat(),
    }
