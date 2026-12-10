"""
AI Tools for Real-Time Tracking, Carrier Milestone Lookup, and Tracking Event Updates.
Provides registered conversational tracking tools and DB-backed domain operational tools.

SECURITY (Agent 6 hardening pass): `track_shipment` used to (a) look up a
shipment with no `tenant_id` filter at all, using loose `ILIKE '%...%'`
substring matching that could match a different tenant's booking number, and
(b) fabricate a fully-invented "found" record — fake AWB, fake carrier, fake
timestamped milestones — whenever no real shipment matched. Both are fixed:
the lookup now goes through the same `resolve_shipment` exact-match,
tenant-scoped helper every other AI tool in this codebase already uses, and
a no-match now returns an honest `{"found": False}`, never a fabricated
"found": True. `add_tracking_milestone` lacked `tenant_id` and wrote
`shipment.status` with no state-machine validation; both are fixed below.
"""

from typing import Dict, Any, Optional, List
from fastapi import HTTPException
from sqlalchemy.orm import Session
import datetime

from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.schemas.ai import ToolCallResult
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.services.shipment_service import resolve_shipment, validate_status_transition


@tool_registry.register(
    name="track_shipment",
    description="Look up real-time tracking status, carrier milestones, origin/destination, and delivery ETA for a shipment using Booking Number (e.g. 'BK-...') or AWB Number (e.g. 'UNX-...').",
    parameters={
        "type": "object",
        "properties": {
            "tracking_id": {
                "type": "string",
                "description": "Booking reference or AWB tracking number (e.g. 'BK-2026-0801', 'UNX-994821', or numeric AWB).",
            },
            "tenant_id": {"type": "integer"},
        },
        "required": ["tracking_id", "tenant_id"],
    },
    category="customer_support",
)
def track_shipment(tracking_id: str, tenant_id: int) -> Dict[str, Any]:
    query_id = tracking_id.strip()
    db: Session = SessionLocal()

    try:
        shipment = resolve_shipment(db, query_id, tenant_id=tenant_id)

        if shipment:
            events = (
                db.query(TrackingEvent)
                .filter(TrackingEvent.shipment_id == shipment.id)
                .order_by(TrackingEvent.timestamp.desc())
                .all()
            )
            event_list = [
                {
                    "status": e.status,
                    "location": e.location or "En Route",
                    "description": e.description or "Shipment scanned at sorting facility",
                    "timestamp": e.timestamp.strftime("%Y-%m-%d %H:%M:%S") if e.timestamp else "",
                }
                for e in events
            ]

            return {
                "found": True,
                "booking_number": shipment.booking_number,
                "awb_number": shipment.awb_number or "Assigned at Export Hub",
                "status": shipment.status.upper(),
                "sender_city": shipment.sender_city or "Mumbai Hub",
                "receiver_country": shipment.receiver_country,
                "receiver_name": shipment.receiver_name,
                "courier_name": shipment.courier_name or "UniEx Express Priority",
                "service_name": shipment.service_name or "Air Express",
                "chargeable_weight_kg": shipment.chargeable_weight or shipment.actual_weight,
                "estimated_delivery": shipment.estimated_days or "3-5 business days",
                "tracking_history": event_list,
                "latest_checkpoint": event_list[0] if event_list else {
                    "status": shipment.status,
                    "location": "Origin Cargo Hub",
                    "description": "Shipment processed and scheduled for flight dispatch",
                },
            }

        # No real match in this tenant — report honestly, never fabricate.
        return {"found": False}

    finally:
        db.close()


def get_tracking_timeline(
    tenant_id: int,
    booking_number: Optional[str] = None,
    shipment_id: Optional[int] = None,
    db: Optional[Session] = None,
) -> ToolCallResult:
    """
    Retrieves chronological milestone tracking history for a shipment.
    `tenant_id` is required (no default) — tenant-scoped lookup.
    """
    if not db:
        return ToolCallResult(
            tool_name="get_tracking_timeline",
            success=False,
            error="Database session is required.",
        )

    query = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)
    if shipment_id:
        query = query.filter(Shipment.id == shipment_id)
    elif booking_number:
        query = query.filter(Shipment.booking_number == booking_number)
    else:
        return ToolCallResult(
            tool_name="get_tracking_timeline",
            success=False,
            error="Either booking_number or shipment_id must be provided.",
        )

    shipment = query.first()
    if not shipment:
        return ToolCallResult(
            tool_name="get_tracking_timeline",
            success=False,
            error="Shipment not found.",
        )

    events = db.query(TrackingEvent).filter(
        TrackingEvent.shipment_id == shipment.id
    ).order_by(TrackingEvent.timestamp.asc()).all()

    timeline = []
    for ev in events:
        timeline.append({
            "event_id": ev.id,
            "status": ev.status,
            "location": ev.location,
            "description": ev.description,
            "timestamp": ev.timestamp.isoformat() if ev.timestamp else None,
        })

    return ToolCallResult(
        tool_name="get_tracking_timeline",
        success=True,
        data={
            "shipment_id": shipment.id,
            "booking_number": shipment.booking_number,
            "awb_number": shipment.awb_number,
            "current_status": shipment.status,
            "courier": shipment.courier_name,
            "total_events": len(timeline),
            "timeline": timeline,
        },
    )


def add_tracking_milestone(
    shipment_id: int,
    status: str,
    tenant_id: int,
    location: Optional[str] = None,
    description: Optional[str] = None,
    db: Optional[Session] = None,
) -> ToolCallResult:
    """
    Appends a new tracking milestone to a shipment. `tenant_id` is required
    (no default) — tenant-scoped lookup. The new status is validated against
    the real state machine before being written (never a stage-skipping or
    backward transition), and a milestone identical to the shipment's most
    recent event is treated as a duplicate/retry and not re-inserted.
    """
    if not db:
        return ToolCallResult(
            tool_name="add_tracking_milestone",
            success=False,
            error="Database session is required.",
        )

    shipment = db.query(Shipment).filter(Shipment.id == shipment_id, Shipment.tenant_id == tenant_id).first()
    if not shipment:
        return ToolCallResult(
            tool_name="add_tracking_milestone",
            success=False,
            error=f"Shipment {shipment_id} not found.",
        )

    try:
        canonical_status = validate_status_transition(shipment.status, status)
    except HTTPException as e:
        return ToolCallResult(tool_name="add_tracking_milestone", success=False, error=str(e.detail))

    last_event = (
        db.query(TrackingEvent)
        .filter(TrackingEvent.shipment_id == shipment.id)
        .order_by(TrackingEvent.timestamp.desc(), TrackingEvent.id.desc())
        .first()
    )
    if last_event and last_event.status == canonical_status and canonical_status == shipment.status:
        # Same status as both the shipment's current state and its own most
        # recent event — a retried/duplicate call, not a new milestone.
        return ToolCallResult(
            tool_name="add_tracking_milestone", success=True,
            data={"event_id": last_event.id, "shipment_id": shipment.id, "status": shipment.status, "duplicate": True},
        )

    event = TrackingEvent(
        shipment_id=shipment.id,
        status=canonical_status,
        location=location or shipment.receiver_city or "In Transit",
        description=description or f"Status updated to {canonical_status}.",
        timestamp=datetime.datetime.utcnow(),
    )
    db.add(event)
    shipment.status = canonical_status
    db.commit()
    db.refresh(event)

    return ToolCallResult(
        tool_name="add_tracking_milestone",
        success=True,
        data={
            "event_id": event.id,
            "shipment_id": shipment.id,
            "status": shipment.status,
            "timestamp": event.timestamp.isoformat(),
        },
    )


get_shipment_tracking_timeline = get_tracking_timeline
record_tracking_milestone = add_tracking_milestone
