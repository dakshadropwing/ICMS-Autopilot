import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List
from app.core.deps import get_db, get_current_user, require_role
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.user import User
from app.schemas.shipment import (
    ShipmentCreate,
    ShipmentOut,
    StatusUpdate,
    TrackingEventCreate,
    TrackingEventOut,
    AWBUpdate,
)
from app.services.shipment_service import create_shipment, get_user_shipments, get_shipment_by_id
from app.services.email_service import send_booking_confirmation, send_status_update

router = APIRouter(prefix="/shipments", tags=["shipments"])

ADMIN_OPS_ROLES = ("superadmin", "operations")

STATUS_DESCRIPTIONS = {
    "pending": "Shipment is pending confirmation.",
    "confirmed": "Shipment has been confirmed.",
    "picked_up": "Shipment has been picked up.",
    "in_transit": "Shipment is in transit.",
    "out_for_delivery": "Shipment is out for delivery.",
    "delivered": "Shipment has been delivered.",
    "cancelled": "Shipment has been cancelled.",
}


def _get_shipment_or_404(db: Session, shipment_id: int) -> Shipment:
    shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    if not shipment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shipment not found")
    return shipment


# ── Customer endpoints ────────────────────────────────────────────────────────

@router.post("", response_model=ShipmentOut, status_code=201)
def book_shipment(
    req: ShipmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    shipment = create_shipment(db, req, current_user.id)
    # Send confirmation email (no-op if EMAIL_ENABLED=false)
    if current_user.email:
        send_booking_confirmation(
            to_email=current_user.email,
            customer_name=current_user.full_name or current_user.email,
            booking_number=shipment.booking_number,
            receiver_name=shipment.receiver_name,
            receiver_country=shipment.receiver_country,
            courier_name=shipment.courier_name,
            estimated_days=shipment.estimated_days,
            total_price=shipment.total_price,
            pickup_date=shipment.pickup_date,
        )
    return shipment


@router.get("", response_model=List[ShipmentOut])
def list_shipments(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return get_user_shipments(db, current_user.id)


# Public tracking endpoint — must be defined before /{shipment_id} to avoid clash
@router.get("/track/{booking_number}", response_model=ShipmentOut, tags=["tracking"])
def track_by_booking_number(
    booking_number: str,
    db: Session = Depends(get_db),
):
    """Public endpoint: returns shipment + tracking events for a booking number."""
    shipment = db.query(Shipment).filter(Shipment.booking_number == booking_number).first()
    if not shipment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shipment not found")
    return ShipmentOut.model_validate(shipment)


@router.get("/{shipment_id}", response_model=ShipmentOut)
def get_shipment(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return get_shipment_by_id(db, shipment_id, current_user.id)


# ── Admin / Operations endpoints ──────────────────────────────────────────────

@router.patch("/{shipment_id}/status", response_model=ShipmentOut)
def update_shipment_status(
    shipment_id: int,
    body: StatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_OPS_ROLES)),
):
    """Update shipment status and auto-create a tracking event."""
    shipment = _get_shipment_or_404(db, shipment_id)
    shipment.status = body.status.value
    shipment.updated_at = datetime.datetime.utcnow()

    description = STATUS_DESCRIPTIONS.get(body.status.value, f"Status updated to {body.status.value}.")
    event = TrackingEvent(
        shipment_id=shipment.id,
        status=body.status.value,
        description=description,
        timestamp=datetime.datetime.utcnow(),
    )
    db.add(event)
    db.commit()
    db.refresh(shipment)

    # Notify customer by email (no-op if EMAIL_ENABLED=false)
    customer = db.query(User).filter(User.id == shipment.customer_id).first()
    if customer and customer.email:
        send_status_update(
            to_email=customer.email,
            customer_name=customer.full_name or customer.email,
            booking_number=shipment.booking_number,
            new_status=body.status.value,
            receiver_name=shipment.receiver_name,
            receiver_country=shipment.receiver_country,
        )

    return ShipmentOut.model_validate(shipment)


@router.post("/{shipment_id}/tracking", response_model=TrackingEventOut, status_code=201)
def add_tracking_event(
    shipment_id: int,
    body: TrackingEventCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_OPS_ROLES)),
):
    """Manually add a tracking event to a shipment."""
    _get_shipment_or_404(db, shipment_id)
    event = TrackingEvent(
        shipment_id=shipment_id,
        status=body.status,
        location=body.location,
        description=body.description,
        timestamp=datetime.datetime.utcnow(),
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    return TrackingEventOut.model_validate(event)


@router.patch("/{shipment_id}/awb", response_model=ShipmentOut)
def update_awb(
    shipment_id: int,
    body: AWBUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_OPS_ROLES)),
):
    """Update AWB number and courier name for a shipment."""
    shipment = _get_shipment_or_404(db, shipment_id)
    shipment.awb_number = body.awb_number
    if body.courier_name is not None:
        shipment.courier_name = body.courier_name
    shipment.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(shipment)
    return ShipmentOut.model_validate(shipment)
