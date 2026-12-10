"""
Agent tools for shipment lifecycle lookup, status queries, and operational exception checks.

SECURITY (Agent 6 hardening pass): `update_shipment_status` and
`assign_carrier_awb` below used to accept a bare `shipment_id` with no
`tenant_id` and no state-machine validation — a cross-tenant write and an
illegal-transition write were both possible. Neither function is registered
with `tool_registry` and neither is referenced by any live agent (verified:
`website_assistant.py`'s tool list is pricing/serviceability-only; the one
legacy agent that names other tools in this package, `support_agent.py`, is
never invoked by any HTTP route) — so this was latent, not an active
exploit. Both are now hardened anyway, consistent with "never allow an
LLM-generated argument alone to authorize an operation": `tenant_id` is a
required parameter with no default, every lookup is tenant-scoped, and every
status write goes through the real `validate_status_transition` state
machine instead of writing `shipment.status` directly.
"""
from typing import Optional, Dict, Any, List
from fastapi import HTTPException
from sqlalchemy.orm import Session
import datetime

from app.schemas.ai import ToolCallResult
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.services.shipment_service import validate_status_transition


def get_shipment_details(
    shipment_id: Optional[int] = None,
    booking_number: Optional[str] = None,
    awb_number: Optional[str] = None,
    db: Optional[Session] = None,
    tenant_id: Optional[int] = None,
) -> ToolCallResult:
    """
    Retrieves full shipment record by ID, booking number, or carrier AWB.
    """
    if not db:
        return ToolCallResult(
            tool_name="get_shipment_details",
            success=False,
            error="Database session is required.",
        )

    query = db.query(Shipment)
    if tenant_id is not None:
        query = query.filter(Shipment.tenant_id == tenant_id)
    if shipment_id:
        query = query.filter(Shipment.id == shipment_id)
    elif booking_number:
        query = query.filter(Shipment.booking_number == booking_number)
    elif awb_number:
        query = query.filter(Shipment.awb_number == awb_number)
    else:
        return ToolCallResult(
            tool_name="get_shipment_details",
            success=False,
            error="Must provide shipment_id, booking_number, or awb_number.",
        )

    shipment = query.first()
    if not shipment:
        return ToolCallResult(
            tool_name="get_shipment_details",
            success=False,
            error="Shipment not found.",
        )

    return ToolCallResult(
        tool_name="get_shipment_details",
        success=True,
        data={
            "id": shipment.id,
            "booking_number": shipment.booking_number,
            "customer_id": shipment.customer_id,
            "status": shipment.status,
            "awb_number": shipment.awb_number,
            "courier_name": shipment.courier_name,
            "service_name": shipment.service_name,
            "sender_name": shipment.sender_name,
            "sender_city": shipment.sender_city,
            "receiver_name": shipment.receiver_name,
            "receiver_city": shipment.receiver_city,
            "receiver_country": shipment.receiver_country,
            "actual_weight": shipment.actual_weight,
            "volumetric_weight": shipment.volumetric_weight,
            "chargeable_weight": shipment.chargeable_weight,
            "total_price": shipment.total_price,
            "pickup_date": shipment.pickup_date,
            "pickup_slot": shipment.pickup_slot,
            "created_at": shipment.created_at.isoformat() if shipment.created_at else None,
        },
    )


def find_stuck_shipments(
    unassigned_hours: int = 12,
    no_awb_hours: int = 24,
    no_tracking_hours: int = 48,
    db: Optional[Session] = None,
    tenant_id: Optional[int] = None,
) -> ToolCallResult:
    """
    Identifies shipments that are stalled in the operational lifecycle.
    """
    if not db:
        return ToolCallResult(
            tool_name="find_stuck_shipments",
            success=False,
            error="Database session is required.",
        )

    now = datetime.datetime.utcnow()
    stuck_list = []

    # 1. Booked but unassigned
    cutoff_unassigned = now - datetime.timedelta(hours=unassigned_hours)
    unassigned_q = db.query(Shipment).filter(
        Shipment.status == "booked",
        Shipment.created_at <= cutoff_unassigned,
    )
    if tenant_id is not None:
        unassigned_q = unassigned_q.filter(Shipment.tenant_id == tenant_id)
    unassigned = unassigned_q.all()
    for s in unassigned:
        stuck_list.append({
            "shipment_id": s.id,
            "booking_number": s.booking_number,
            "status": s.status,
            "issue": f"Booked > {unassigned_hours}h ago without pickup assignment/confirmation",
            "hours_stuck": round((now - s.created_at).total_seconds() / 3600.0, 1),
            "severity": "high" if (now - s.created_at).total_seconds() > 86400 else "medium",
        })

    # 2. Picked up without AWB
    cutoff_awb = now - datetime.timedelta(hours=no_awb_hours)
    picked_q = db.query(Shipment).filter(
        Shipment.status == "picked_up",
        Shipment.awb_number == None,
        Shipment.updated_at <= cutoff_awb,
    )
    if tenant_id is not None:
        picked_q = picked_q.filter(Shipment.tenant_id == tenant_id)
    picked_no_awb = picked_q.all()
    for s in picked_no_awb:
        stuck_list.append({
            "shipment_id": s.id,
            "booking_number": s.booking_number,
            "status": s.status,
            "issue": f"Picked up > {no_awb_hours}h ago without carrier AWB generation",
            "hours_stuck": round((now - (s.updated_at or s.created_at)).total_seconds() / 3600.0, 1),
            "severity": "high",
        })

    return ToolCallResult(
        tool_name="find_stuck_shipments",
        success=True,
        data={
            "total_stuck": len(stuck_list),
            "stuck_shipments": stuck_list,
        },
    )


def update_shipment_status(
    shipment_id: int,
    new_status: str,
    tenant_id: int,
    db: Optional[Session] = None,
) -> ToolCallResult:
    """Updates shipment status — tenant-scoped, validated against the real
    state machine. `tenant_id` is required (no default) so a caller can never
    reach another tenant's shipment by omission; the new status is always
    checked against `validate_status_transition` so this can never set an
    illegal or stage-skipping status, matching the same guarantee the
    human-facing `PATCH /shipments/{id}/status` route already enforces."""
    if not db:
        return ToolCallResult(tool_name="update_shipment_status", success=False, error="Database session required.")
    shipment = db.query(Shipment).filter(Shipment.id == shipment_id, Shipment.tenant_id == tenant_id).first()
    if not shipment:
        return ToolCallResult(tool_name="update_shipment_status", success=False, error="Shipment not found.")
    try:
        canonical_status = validate_status_transition(shipment.status, new_status)
    except HTTPException as e:
        return ToolCallResult(tool_name="update_shipment_status", success=False, error=str(e.detail))
    shipment.status = canonical_status
    shipment.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(shipment)
    return ToolCallResult(tool_name="update_shipment_status", success=True, data={"shipment_id": shipment.id, "status": shipment.status})


def assign_carrier_awb(
    shipment_id: int,
    awb_number: str,
    tenant_id: int,
    courier_name: Optional[str] = None,
    db: Optional[Session] = None,
) -> ToolCallResult:
    """Assigns carrier AWB and tracking identifier to shipment — tenant-scoped,
    rejects a value that collides with another shipment's AWB rather than
    silently overwriting the unique-index guarantee `allocate_awb` otherwise
    protects."""
    if not db:
        return ToolCallResult(tool_name="assign_carrier_awb", success=False, error="Database session required.")
    shipment = db.query(Shipment).filter(Shipment.id == shipment_id, Shipment.tenant_id == tenant_id).first()
    if not shipment:
        return ToolCallResult(tool_name="assign_carrier_awb", success=False, error="Shipment not found.")
    collision = db.query(Shipment).filter(Shipment.awb_number == awb_number, Shipment.id != shipment_id).first()
    if collision:
        return ToolCallResult(tool_name="assign_carrier_awb", success=False, error=f"AWB '{awb_number}' is already assigned to another shipment.")
    shipment.awb_number = awb_number
    if courier_name:
        shipment.courier_name = courier_name
    shipment.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(shipment)
    return ToolCallResult(tool_name="assign_carrier_awb", success=True, data={"shipment_id": shipment.id, "awb_number": shipment.awb_number})
