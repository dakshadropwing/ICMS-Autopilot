"""Field executive run sheet.

Backs the delivery executive portal described in README
"Pickup Executive & Field Operations Portal".

The POD, NDR and cash-on-pickup WRITE endpoints already exist in
`fulfilment.py` and are reachable by field roles. What was missing was a READ
endpoint a rider could call: `/api/admin/shipments/pending-pickups` only
covers the pickup leg (booked/pending), and `/api/operations/shipments` is
restricted to superadmin/operations.

Scoping note: `shipments` has no `assigned_executive_id` column, and
`PATCH /api/admin/shipments/{id}/assign-pickup` records only a free-text
`executive_name` in a tracking note. There is therefore no way to attribute a
shipment to a specific rider. This run sheet is deliberately BRANCH-WIDE --
every field user sees the same shared pool -- rather than pretending to filter
by rider. Per-rider scoping needs that column first.
"""
import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session, selectinload, joinedload

from app.core.deps import get_db, require_role
from app.core.timeutils import ist_today_start_utc
from app.models.delivery import NonDeliveryReport
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.user import User
from app.services.cash_service import CASH_MODES

router = APIRouter(prefix="/field", tags=["field"])

FIELD_ROLES = ("superadmin", "admin", "pickup_executive", "operations", "driver")

# The pickup leg: awaiting collection from the sender. "confirmed" is the
# legacy status written by admin assign-pickup, so it belongs here too.
PICKUP_STATUSES = ("booked", "pending", "confirmed", "pickup_assigned")

# The delivery leg: landed abroad and moving to the consignee. "ndr" is
# included because a failed attempt has to come back onto the run sheet for
# the re-attempt -- otherwise the rider loses the job.
#
# But "ndr" is written by BOTH a failed pickup and a failed delivery, and the
# two need opposite contact details. A shipment that was never picked up is
# still a pickup job; routing it to the delivery leg would hand the rider the
# consignee's overseas address for a re-attempt at the sender's door. The two
# are separated by whether a `picked_up` event was ever recorded.
DELIVERY_STATUSES = ("customs_cleared", "out_for_delivery", "ndr")
NDR_STATUS = "ndr"

# Collected at the hub, not yet inward-scanned. Drives the handover tab.
HANDOVER_STATUSES = ("picked_up",)


class RunSheetJob(BaseModel):
    """One card on the rider's run sheet.

    Flattened deliberately: the rider's device should not have to join
    shipment + cash + POD + NDR to render a card.
    """
    id: int
    booking_number: str
    awb_number: Optional[str] = None
    status: str
    leg: str                       # pickup | handover | delivery

    # Whoever the rider actually has to meet for THIS leg.
    contact_name: str
    contact_phone: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    pincode: Optional[str] = None
    country: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None

    # The other party, for context on the card.
    counterparty_name: Optional[str] = None

    pickup_date: Optional[str] = None
    pickup_slot: Optional[str] = None
    actual_weight: Optional[float] = None
    chargeable_weight: Optional[float] = None
    category: Optional[str] = None
    special_instructions: Optional[str] = None

    # Pickup OTP Authorization
    is_pickup_otp_verified: bool = False
    whatsapp_pickup_status: Optional[str] = "NOT_CONFIGURED"

    # Cash control (spec 7.3). amount_due is only meaningful when is_cash.
    is_cash: bool = False
    amount_due: Optional[float] = None
    is_cash_collected: bool = False
    currency: str = "INR"

    payment_mode: Optional[str] = None
    payment_status: Optional[str] = None

    is_pod_recorded: bool = False
    ndr_attempts: int = 0
    last_ndr_reason: Optional[str] = None
    rescheduled_date: Optional[datetime.date] = None

    # Weight audit: booked (at booking time) vs measured (at doorstep weighing)
    booked_weight: Optional[float] = None
    measured_weight: Optional[float] = None
    is_weight_mismatched: bool = False

    # Photos & Handover verification
    package_photo_url: Optional[str] = None
    scale_photo_url: Optional[str] = None
    handover_photo_url: Optional[str] = None
    pickup_notes: Optional[str] = None

    created_at: Optional[datetime.datetime] = None
    updated_at: Optional[datetime.datetime] = None


class RunSheetOut(BaseModel):
    pickups: List[RunSheetJob]
    handovers: List[RunSheetJob]
    deliveries: List[RunSheetJob]
    generated_at: datetime.datetime


class FieldSummaryOut(BaseModel):
    pending_pickups: int
    awaiting_handover: int
    pending_deliveries: int
    cash_to_collect: float
    cash_collected_today: float
    delivered_today: int
    ndr_open: int


def _is_cash(shipment: Shipment) -> bool:
    return (shipment.payment_mode or "").lower() in CASH_MODES


def _picked_up_ids(db: Session, shipments) -> set:
    """Which of these shipments have ever had a `picked_up` event."""
    ids = [s.id for s in shipments]
    if not ids:
        return set()
    rows = (
        db.query(TrackingEvent.shipment_id)
        .filter(TrackingEvent.shipment_id.in_(ids))
        .filter(TrackingEvent.status == "picked_up")
        .distinct()
        .all()
    )
    return {row[0] for row in rows}


def _to_job(shipment: Shipment, leg: str) -> RunSheetJob:
    """Build a card. `leg` decides WHOSE contact details the rider sees."""
    ndrs = sorted(
        shipment.ndr_reports or [],
        key=lambda n: n.logged_at or datetime.datetime.min,
    )
    last_ndr = ndrs[-1] if ndrs else None
    cash_collected = any(
        txn.is_otp_verified for txn in (shipment.cash_transactions or [])
    )
    is_cash = _is_cash(shipment)

    if leg == "delivery":
        contact_name = shipment.receiver_name
        contact_phone = shipment.receiver_phone
        address = shipment.receiver_address
        city = shipment.receiver_city
        pincode = shipment.receiver_pincode
        latitude = shipment.receiver_lat
        longitude = shipment.receiver_lng
        counterparty = shipment.sender_name
    else:
        contact_name = shipment.sender_name
        contact_phone = shipment.sender_phone
        address = shipment.sender_address
        city = shipment.sender_city
        pincode = shipment.sender_pincode
        latitude = shipment.sender_lat
        longitude = shipment.sender_lng
        counterparty = shipment.receiver_name

    return RunSheetJob(
        id=shipment.id,
        booking_number=shipment.booking_number,
        awb_number=shipment.awb_number,
        status=shipment.status,
        leg=leg,
        contact_name=contact_name,
        contact_phone=contact_phone,
        address=address,
        city=city,
        pincode=pincode,
        country=shipment.receiver_country,
        latitude=latitude,
        longitude=longitude,
        counterparty_name=counterparty,
        pickup_date=shipment.pickup_date,
        pickup_slot=shipment.pickup_slot,
        actual_weight=shipment.actual_weight,
        chargeable_weight=shipment.chargeable_weight,
        category=shipment.category,
        special_instructions=shipment.special_instructions,
        is_pickup_otp_verified=bool(shipment.is_pickup_otp_verified),
        whatsapp_pickup_status=shipment.whatsapp_pickup_status or "NOT_CONFIGURED",
        is_cash=is_cash,
        amount_due=shipment.total_price if is_cash else None,
        is_cash_collected=cash_collected,
        currency=shipment.currency or "INR",
        payment_mode=shipment.payment_mode,
        payment_status=shipment.payment_status,
        is_pod_recorded=shipment.pod is not None,
        ndr_attempts=len(ndrs),
        last_ndr_reason=last_ndr.reason if last_ndr else None,
        rescheduled_date=last_ndr.rescheduled_date if last_ndr else None,
        booked_weight=shipment.booked_chargeable_weight or shipment.chargeable_weight,
        measured_weight=shipment.measured_chargeable_weight,
        is_weight_mismatched=bool(
            shipment.booked_chargeable_weight
            and shipment.measured_chargeable_weight
            and shipment.measured_chargeable_weight > shipment.booked_chargeable_weight * 1.10
        ),
        package_photo_url=shipment.package_photo_url,
        scale_photo_url=shipment.scale_photo_url,
        handover_photo_url=shipment.handover_photo_url,
        pickup_notes=shipment.pickup_notes,
        created_at=shipment.created_at,
        updated_at=shipment.updated_at,
    )


def _fetch(db: Session, statuses, limit: int, tenant_id: int, rider_id: Optional[int] = None) -> List[Shipment]:
    q = (
        db.query(Shipment)
        .options(
            selectinload(Shipment.ndr_reports),
            selectinload(Shipment.cash_transactions),
            joinedload(Shipment.pod),
            joinedload(Shipment.customer),
        )
        .filter(
            Shipment.status.in_(statuses),
            Shipment.tenant_id == tenant_id,
        )
    )
    if rider_id is not None:
        q = q.filter(Shipment.assigned_rider_id == rider_id)
    return q.order_by(Shipment.created_at.desc()).limit(limit).all()


@router.get("/run-sheet", response_model=RunSheetOut)
def get_run_sheet(
    limit: int = Query(default=100, ge=1, le=300),
    assigned_only: bool = Query(default=False, description="When true, only return shipments assigned to the current user."),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
):
    """Branch-wide run sheet for the logged-in field executive.

    Scoped to the current user's tenant. Three buckets so the portal can tab
    between them without re-querying: pickups (collect from sender), handovers
    (inward-scan at the hub) and deliveries (hand to consignee, POD or NDR).

    Pass `assigned_only=true` to see only shipments assigned to the current user.
    """
    if not current_user.tenant_id:
        from fastapi import HTTPException as _HTTPException, status as _status
        raise _HTTPException(
            status_code=_status.HTTP_400_BAD_REQUEST,
            detail="User account is not associated with a tenant.",
        )
    tenant_id = current_user.tenant_id
    rider_id = current_user.id if assigned_only else None

    pickups = [_to_job(s, "pickup") for s in _fetch(db, PICKUP_STATUSES, limit, tenant_id, rider_id=rider_id)]
    handovers = [_to_job(s, "handover") for s in _fetch(db, HANDOVER_STATUSES, limit, tenant_id, rider_id=rider_id)]

    # Split the ndr rows back onto the leg they actually failed on.
    delivery_rows = _fetch(db, DELIVERY_STATUSES, limit, tenant_id, rider_id=rider_id)
    collected = _picked_up_ids(
        db, [s for s in delivery_rows if s.status == NDR_STATUS])
    deliveries = []
    for s in delivery_rows:
        if s.status == NDR_STATUS and s.id not in collected:
            pickups.append(_to_job(s, "pickup"))
        else:
            deliveries.append(_to_job(s, "delivery"))

    return RunSheetOut(
        pickups=pickups,
        handovers=handovers,
        deliveries=deliveries,
        generated_at=datetime.datetime.utcnow(),
    )


@router.get("/summary", response_model=FieldSummaryOut)
def get_field_summary(
    mine: bool = Query(default=False, description="When true, filter summary counters by assigned rider."),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
):
    """Day counters for the portal header. Scoped to the current user's tenant."""
    if not current_user.tenant_id:
        from fastapi import HTTPException as _HTTPException, status as _status
        raise _HTTPException(
            status_code=_status.HTTP_400_BAD_REQUEST,
            detail="User account is not associated with a tenant.",
        )
    tenant_id = current_user.tenant_id
    day_start = ist_today_start_utc()
    rider_id = current_user.id if mine else None

    pickups = _fetch(db, PICKUP_STATUSES, 300, tenant_id, rider_id=rider_id)
    handovers = _fetch(db, HANDOVER_STATUSES, 300, tenant_id, rider_id=rider_id)

    # Mirror the run sheet's leg split so the tab badges and these counters
    # cannot disagree.
    delivery_rows = _fetch(db, DELIVERY_STATUSES, 300, tenant_id, rider_id=rider_id)
    collected = _picked_up_ids(
        db, [s for s in delivery_rows if s.status == NDR_STATUS])
    deliveries = [s for s in delivery_rows
                  if s.status != NDR_STATUS or s.id in collected]
    pickups = pickups + [s for s in delivery_rows
                         if s.status == NDR_STATUS and s.id not in collected]

    # Cash still owed on the pickup leg only: cash is collected at pickup
    # (spec 7.3 is cash-on-PICKUP), so a delivery-leg job never owes cash here.
    cash_to_collect = 0.0
    for s in pickups:
        if _is_cash(s) and not any(
                t.is_otp_verified for t in (s.cash_transactions or [])):
            cash_to_collect += s.total_price or 0.0

    # Attributed to THIS rider -- unlike the run sheet, cash is per-collector.
    collected_today = 0.0
    from app.models.cash import CashTransaction
    for txn in (
        db.query(CashTransaction)
        .filter(CashTransaction.collector_id == current_user.id)
        .filter(CashTransaction.collected_at >= day_start)
        .all()
    ):
        collected_today += txn.amount or 0.0

    del_query = db.query(Shipment).filter(
        Shipment.tenant_id == tenant_id,
        Shipment.status == "delivered",
        Shipment.updated_at >= day_start,
    )
    if rider_id:
        del_query = del_query.filter(Shipment.assigned_rider_id == rider_id)
    delivered_today = del_query.count()

    ndr_open = (
        db.query(NonDeliveryReport)
        .join(Shipment, NonDeliveryReport.shipment_id == Shipment.id)
        .filter(
            Shipment.tenant_id == tenant_id,
            NonDeliveryReport.logged_at >= day_start,
        )
        .count()
    )

    return FieldSummaryOut(
        pending_pickups=len(pickups),
        awaiting_handover=len(handovers),
        pending_deliveries=len(deliveries),
        cash_to_collect=round(cash_to_collect, 2),
        cash_collected_today=round(collected_today, 2),
        delivered_today=delivered_today,
        ndr_open=ndr_open,
    )


# Roles that can accept a cash handover from a rider.
HUB_MANAGER_ROLES = ("hub_manager", "operations", "admin", "superadmin", "branch_manager")


class HubManagerOut(BaseModel):
    id: int
    full_name: Optional[str] = None
    email: str
    role: str

    model_config = {"from_attributes": True}


@router.get("/hub-managers", response_model=List[HubManagerOut])
def list_hub_managers(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
):
    """Return active users who can accept a cash handover in this tenant."""
    if not current_user.tenant_id:
        from fastapi import HTTPException as _HTTPException, status as _status
        raise _HTTPException(
            status_code=_status.HTTP_400_BAD_REQUEST,
            detail="User account is not associated with a tenant.",
        )
    return (
        db.query(User)
        .filter(
            User.role.in_(list(HUB_MANAGER_ROLES)),
            User.is_active.is_(True),
            User.tenant_id == current_user.tenant_id,
        )
        .order_by(User.full_name.asc())
        .all()
    )


class HubInwardRequest(BaseModel):
    booking_number: str
    hub_id: Optional[int] = None
    hub_notes: Optional[str] = None
    actual_weight: Optional[float] = None
    photo_data: Optional[str] = None
    handover_photo_url: Optional[str] = None
    seal_number: Optional[str] = None


@router.post("/hub-inward")
def mark_hub_inward(
    req: HubInwardRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
):
    """Mark a collected parcel as received at operations hub with scale weight and photo verification."""
    from fastapi import HTTPException as _HTTPException
    shipment = db.query(Shipment).filter(
        Shipment.booking_number == req.booking_number,
        Shipment.tenant_id == current_user.tenant_id
    ).first()
    if not shipment:
        raise _HTTPException(404, f"Shipment {req.booking_number} not found.")

    # Enforce the state machine: a parcel already in transit / delivered must not
    # be dragged back to "received_hub" by a stray hub-inward scan.
    from app.services.shipment_service import validate_status_transition
    validate_status_transition(shipment.status, "received_hub")

    shipment.status = "received_hub"
    target_hub_id = req.hub_id or current_user.hub_id
    if target_hub_id:
        shipment.hub_id = target_hub_id
    if req.actual_weight is not None and req.actual_weight > 0:
        shipment.verified_scale_weight = req.actual_weight
        shipment.actual_weight = req.actual_weight
        booked_w = shipment.chargeable_weight or shipment.actual_weight or 1.0
        shipment.weight_mismatch_pct = round(abs(req.actual_weight - booked_w) / booked_w * 100.0, 2)

    handover_photo = req.handover_photo_url or req.photo_data
    if handover_photo:
        shipment.handover_photo_url = handover_photo
        if not shipment.package_photo_url:
            shipment.package_photo_url = handover_photo
    if req.hub_notes:
        shipment.pickup_notes = f"{shipment.pickup_notes + ' · ' if shipment.pickup_notes else ''}[Hub Inward] {req.hub_notes}"
        
    shipment.updated_at = datetime.datetime.utcnow()

    desc_parts = []
    if req.actual_weight:
        desc_parts.append(f"Scale Weight: {req.actual_weight:.2f} kg")
    if req.seal_number:
        desc_parts.append(f"Seal #{req.seal_number}")
    if req.hub_notes:
        desc_parts.append(req.hub_notes)
    
    desc = " · ".join(desc_parts) if desc_parts else f"Handed over by {current_user.full_name or current_user.email} at hub counter."

    db.add(TrackingEvent(
        shipment_id=shipment.id,
        status="received_hub",
        title="Received & Verified at Operations Hub",
        source="Hub Inward Counter",
        location=f"Hub #{current_user.hub_id or 1}",
        description=desc,
        timestamp=datetime.datetime.utcnow(),
    ))
    if target_hub_id:
        from app.services import hub_inventory_service
        hub_inventory_service.record_inward_custody(
            db,
            tenant_id=shipment.tenant_id,
            hub_id=target_hub_id,
            shipment=shipment,
            scanner=current_user,
            notes=req.hub_notes,
            scan_type="inward",
            commit=False,
        )
    db.commit()

    # Audit log
    try:
        from app.services import audit_service
        audit_service.record(
            db,
            action="HUB_INWARD_RECEIVED",
            actor=current_user,
            entity_type="shipment",
            entity_id=shipment.id,
            new_value={
                "status": "received_hub",
                "actual_weight": req.actual_weight,
                "seal_number": req.seal_number,
                "has_photo": bool(req.photo_data),
                "hub_notes": req.hub_notes,
            },
            commit=True,
        )
    except Exception:
        pass

    # Customer notification
    try:
        from app.models.notification import Notification
        if shipment.customer_id:
            db.add(Notification(
                user_id=shipment.customer_id,
                tenant_id=shipment.tenant_id,
                title="Shipment Received at Operations Hub",
                message=f"Your shipment {shipment.booking_number} has arrived safely at the operations hub for processing.",
                type="shipment_update",
                reference_id=shipment.booking_number,
            ))
            db.commit()
    except Exception:
        pass

    return {"success": True, "shipment_id": shipment.id, "status": "received_hub"}


class PickupExceptionRequest(BaseModel):
    reason: str
    remarks: Optional[str] = None
    rescheduled_date: Optional[str] = None


@router.post("/pickup-exception/{shipment_id}")
def record_pickup_exception(
    shipment_id: int,
    req: PickupExceptionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
):
    """First-mile pickup exception (BE1). Logs pickup failure without delivery NDR titles."""
    from fastapi import HTTPException as _HTTPException
    shipment = db.query(Shipment).filter(
        Shipment.id == shipment_id,
        Shipment.tenant_id == current_user.tenant_id
    ).first()
    if not shipment:
        raise _HTTPException(404, "Shipment not found.")

    desc = f"Pickup Attempt Exception: {req.reason}."
    if req.remarks:
        desc += f" Remarks: {req.remarks}"

    db.add(TrackingEvent(
        shipment_id=shipment.id,
        status="pickup_assigned",
        title="Pickup Attempt Unsuccessful",
        source="Rider App",
        location="Sender Doorstep",
        description=desc,
        timestamp=datetime.datetime.utcnow(),
    ))
    db.commit()
    return {"success": True, "shipment_id": shipment.id, "status": shipment.status, "reason": req.reason}
