import datetime
import random
import string
from sqlalchemy.orm import Session
from fastapi import HTTPException, status
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.schemas.shipment import ShipmentCreate, ShipmentOut
from app.services import notification_service
from typing import List


def generate_booking_number() -> str:
    today = datetime.date.today().strftime("%Y%m%d")
    suffix = "".join(random.choices(string.digits, k=4))
    return f"ICMS-{today}-{suffix}"


def create_shipment(db: Session, req: ShipmentCreate, customer_id: int) -> ShipmentOut:
    # Calculate weights
    vol_weight = None
    chargeable_weight = None
    if req.length and req.width and req.height:
        vol_weight = round((req.length * req.width * req.height) / 5000.0, 3)
        chargeable_weight = round(max(req.actual_weight, vol_weight), 3)
    else:
        chargeable_weight = req.actual_weight

    booking_number = generate_booking_number()
    # Ensure uniqueness
    while db.query(Shipment).filter(Shipment.booking_number == booking_number).first():
        booking_number = generate_booking_number()

    shipment = Shipment(
        booking_number=booking_number,
        customer_id=customer_id,
        sender_name=req.sender_name,
        sender_phone=req.sender_phone,
        sender_email=req.sender_email,
        sender_address=req.sender_address,
        sender_pincode=req.sender_pincode,
        sender_city=req.sender_city,
        sender_state=req.sender_state,
        receiver_name=req.receiver_name,
        receiver_phone=req.receiver_phone,
        receiver_address=req.receiver_address,
        receiver_city=req.receiver_city,
        receiver_country=req.receiver_country,
        actual_weight=req.actual_weight,
        length=req.length,
        width=req.width,
        height=req.height,
        volumetric_weight=vol_weight,
        chargeable_weight=chargeable_weight,
        category=req.category,
        description=getattr(req, 'description', None),
        special_instructions=getattr(req, 'special_instructions', None),
        insurance=getattr(req, 'insurance', False),
        insurance_value=getattr(req, 'insurance_value', None),
        courier_name=req.courier_name,
        service_name=req.service_name,
        base_price=getattr(req, 'base_price', None),
        fuel_surcharge=getattr(req, 'fuel_surcharge', None),
        gst=getattr(req, 'gst', None),
        total_price=req.total_price,
        estimated_days=req.estimated_days,
        pickup_date=req.pickup_date,
        pickup_slot=req.pickup_slot,
        status="booked",
        payment_status="pending",
    )
    db.add(shipment)
    db.flush()

    # Add initial tracking event
    event = TrackingEvent(
        shipment_id=shipment.id,
        status="booked",
        location="India",
        description="Shipment booked successfully. Awaiting pickup.",
        timestamp=datetime.datetime.utcnow(),
    )
    db.add(event)
    db.commit()
    db.refresh(shipment)

    # Trigger booking confirmation notification (non-blocking — stub/live)
    try:
        notification_service.send_booking_confirmation(
            phone=req.sender_phone,
            booking_number=shipment.booking_number,
            courier_name=shipment.courier_name or "TBD",
            total_price=shipment.total_price or 0.0,
            receiver_country=shipment.receiver_country,
        )
    except Exception:  # never let notification failure break booking
        pass

    return ShipmentOut.model_validate(shipment)


def get_user_shipments(db: Session, customer_id: int) -> List[ShipmentOut]:
    shipments = db.query(Shipment).filter(Shipment.customer_id == customer_id).order_by(Shipment.created_at.desc()).all()
    return [ShipmentOut.model_validate(s) for s in shipments]


def get_shipment_by_id(db: Session, shipment_id: int, customer_id: int) -> ShipmentOut:
    shipment = db.query(Shipment).filter(Shipment.id == shipment_id, Shipment.customer_id == customer_id).first()
    if not shipment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shipment not found")
    return ShipmentOut.model_validate(shipment)


def get_shipment_by_booking_number(db: Session, booking_number: str) -> ShipmentOut:
    shipment = db.query(Shipment).filter(Shipment.booking_number == booking_number).first()
    if not shipment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shipment not found")
    return ShipmentOut.model_validate(shipment)
