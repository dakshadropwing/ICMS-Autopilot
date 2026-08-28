import datetime
import json
import random
import string
from sqlalchemy.orm import Session
from fastapi import HTTPException, status
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.notification import Notification
from app.schemas.shipment import ShipmentCreate, ShipmentOut
from app.services import notification_service
from typing import List


def generate_booking_number() -> str:
    today = datetime.date.today().strftime("%Y%m%d")
    suffix = "".join(random.choices(string.digits, k=4))
    return f"ICMS-{today}-{suffix}"


def generate_invoice_number() -> str:
    year = datetime.date.today().year
    suffix = "".join(random.choices(string.digits, k=5))
    return f"INV-{year}-{suffix}"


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
    while db.query(Shipment).filter(Shipment.booking_number == booking_number).first():
        booking_number = generate_booking_number()

    invoice_num = generate_invoice_number()

    # Normalize boxes detail
    boxes_json = req.boxes_detail
    req_boxes = getattr(req, 'boxes', None)
    if not boxes_json and req_boxes:
        if isinstance(req_boxes, list):
            boxes_json = json.dumps(req_boxes)
        elif isinstance(req_boxes, str):
            boxes_json = req_boxes

    item_desc = req.item_description or req.description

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
        sender_lat=req.sender_lat,
        sender_lng=req.sender_lng,
        receiver_name=req.receiver_name,
        receiver_phone=req.receiver_phone,
        receiver_email=req.receiver_email,
        receiver_address=req.receiver_address,
        receiver_city=req.receiver_city,
        receiver_state=req.receiver_state,
        receiver_pincode=req.receiver_pincode,
        receiver_country=req.receiver_country,
        receiver_lat=req.receiver_lat,
        receiver_lng=req.receiver_lng,
        actual_weight=req.actual_weight,
        length=req.length,
        width=req.width,
        height=req.height,
        volumetric_weight=vol_weight,
        chargeable_weight=chargeable_weight,
        category=req.category,
        description=req.description or item_desc,
        item_description=item_desc,
        declared_value=req.declared_value,
        special_instructions=req.special_instructions,
        insurance=req.insurance,
        insurance_value=req.insurance_value,
        boxes_detail=boxes_json,
        courier_name=req.courier_name,
        service_name=req.service_name,
        base_price=req.base_price,
        fuel_surcharge=req.fuel_surcharge,
        gst=req.gst,
        total_price=req.total_price,
        estimated_days=req.estimated_days,
        invoice_number=invoice_num,
        pickup_date=req.pickup_date,
        pickup_slot=req.pickup_slot,
        status="booked",
        payment_mode=req.payment_mode or "prepaid_online",
        payment_status=req.payment_status or "pending",
        payment_id=req.payment_id,
        payment_reference=req.payment_reference,
    )
    db.add(shipment)
    db.flush()

    # Add initial tracking event
    event = TrackingEvent(
        shipment_id=shipment.id,
        status="booked",
        title="Booking Confirmed",
        source="Customer App",
        location="India",
        description="Shipment booked successfully. Awaiting pickup scheduled.",
        timestamp=datetime.datetime.utcnow(),
    )
    db.add(event)

    # In-app notification
    notif = Notification(
        user_id=customer_id,
        title="Shipment Booked",
        message=f"Your booking {shipment.booking_number} to {shipment.receiver_country} was created successfully.",
        type="shipment",
        reference_id=shipment.booking_number,
    )
    db.add(notif)

    db.commit()
    db.refresh(shipment)

    # Trigger booking confirmation notification (non-blocking — SMS/WhatsApp)
    try:
        notification_service.send_booking_confirmation(
            phone=req.sender_phone,
            booking_number=shipment.booking_number,
            courier_name=shipment.courier_name or "TBD",
            total_price=shipment.total_price or 0.0,
            receiver_country=shipment.receiver_country,
        )
    except Exception:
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
