import datetime
import json
import random
import re
import string
from sqlalchemy.orm import Session
from fastapi import HTTPException, status
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.notification import Notification
from app.models.coupon import Coupon
from app.schemas.shipment import ShipmentCreate, ShipmentOut
from app.schemas.pricing import PricingRequest
from app.schemas.tracking import (
    PublicNdr,
    PublicReleaseGate,
    PublicTrackingEvent,
    PublicTrackingOut,
)
from app.services import notification_service
from app.services.pricing_service import calculate_pricing
from typing import List, Optional


def generate_booking_number() -> str:
    today = datetime.date.today().strftime("%Y%m%d")
    suffix = "".join(random.choices(string.digits, k=4))
    return f"ICMS-{today}-{suffix}"


def generate_invoice_number() -> str:
    year = datetime.date.today().year
    suffix = "".join(random.choices(string.digits, k=5))
    return f"INV-{year}-{suffix}"


def generate_awb_number() -> str:
    """Internal AWB reference.

    The spec requires "Every AWB must be unique. Duplicate AWB must be blocked
    and enforced at database level." There was previously no generator at all -
    `awb_number` was only ever set by hand, and the label PDF fell back to
    printing the booking number in its place.
    """
    today = datetime.date.today().strftime("%y%m%d")
    suffix = "".join(random.choices(string.digits, k=6))
    return f"AWB-{today}-{suffix}"


def _unique(db: Session, model, column, generator, attempts: int = 25) -> str:
    """Generate a value that is not already taken."""
    for _ in range(attempts):
        candidate = generator()
        if not db.query(model).filter(column == candidate).first():
            return candidate
    raise HTTPException(
        status_code=500,
        detail="Could not allocate a unique identifier; please retry.",
    )


def allocate_awb(db: Session) -> str:
    return _unique(db, Shipment, Shipment.awb_number, generate_awb_number)


def _redeem_coupon(db: Session, code: str, subtotal: float):
    """Validate, apply and CONSUME a coupon.

    `usage_count` was never incremented anywhere, so a single-use coupon could
    be redeemed without limit, and no record of the discount was kept against
    the booking.

    Returns (code, discount_amount) or (None, 0.0).
    """
    if not code:
        return None, 0.0

    coupon = (
        db.query(Coupon)
        .filter(Coupon.code == code.strip().upper(), Coupon.is_active.is_(True))
        .with_for_update(nowait=False)
        .first()
    )
    if not coupon:
        raise HTTPException(status_code=422, detail="Invalid coupon code.")
    if coupon.valid_until and coupon.valid_until < datetime.datetime.utcnow():
        raise HTTPException(status_code=422, detail="This coupon has expired.")
    if coupon.max_uses and coupon.usage_count >= coupon.max_uses:
        raise HTTPException(status_code=422, detail="This coupon is fully redeemed.")
    if coupon.min_order_amount and subtotal < coupon.min_order_amount:
        raise HTTPException(
            status_code=422,
            detail="Order must be at least INR {0:.2f} to use this coupon.".format(
                coupon.min_order_amount),
        )

    if (coupon.discount_type or "percentage") == "percentage":
        discount = subtotal * (coupon.discount_value / 100.0)
    else:
        discount = coupon.discount_value
    if coupon.max_discount_amount:
        discount = min(discount, coupon.max_discount_amount)
    discount = round(min(discount, subtotal), 2)

    coupon.usage_count = (coupon.usage_count or 0) + 1
    return coupon.code, discount


def _resolve_pricing(req: ShipmentCreate, db: Session):
    """Compute the authoritative price for a booking, server-side.

    The client chooses a courier; it does not get to state the amount. Prices
    used to arrive in the request body and were persisted verbatim, so any
    caller could book at a price of their choosing. We recompute from the same
    engine that produced the quote and select the option the client asked for,
    falling back to the cheapest available.

    Returns (courier_name, service_name, base_price, fuel_surcharge, gst,
             total_price, estimated_days, volumetric_weight, chargeable_weight).
    """
    quote = calculate_pricing(PricingRequest(
        destination_country=req.receiver_country,
        boxes=req.boxes,
        actual_weight=req.actual_weight,
        length=req.length,
        width=req.width,
        height=req.height,
        category=req.category,
        is_commercial=bool(req.category and req.category.lower() == "commercial"),
        declared_value=req.declared_value or 0.0,
    ), db)

    if not quote.options:
        raise HTTPException(
            status_code=422,
            detail=(
                f"No courier service is available for {req.receiver_country} "
                f"at {req.actual_weight} kg."
            ),
        )

    chosen = None
    if req.courier_name:
        wanted = req.courier_name.strip().lower()
        for opt in quote.options:
            if opt.courier_name.strip().lower() == wanted:
                if req.service_name:
                    if opt.service_name.strip().lower() == req.service_name.strip().lower():
                        chosen = opt
                        break
                else:
                    chosen = opt
                    break

    # options are sorted cheapest-first by the pricing engine
    if chosen is None:
        chosen = quote.options[0]

    return (
        chosen.courier_name,
        chosen.service_name,
        chosen.base_rate,
        chosen.fuel_surcharge,
        chosen.gst,
        chosen.total,
        chosen.estimated_days,
        quote.volumetric_weight,
        quote.chargeable_weight,
    )


def create_shipment(db: Session, req: ShipmentCreate, customer_id: int) -> ShipmentOut:
    # Price and weights are computed server-side — never taken from the client.
    (courier_name, service_name, base_price, fuel_surcharge, gst,
     total_price, estimated_days, vol_weight, chargeable_weight) = _resolve_pricing(req, db)

    coupon_code, discount_amount = _redeem_coupon(db, req.coupon_code, total_price)
    if discount_amount:
        total_price = round(total_price - discount_amount, 2)

    # A real date derived from the lane's transit estimate, so delivery can be
    # sorted and SLA-reported on. `estimated_days` stays as the display string.
    eta_date = None
    if estimated_days:
        digits = [int(x) for x in re.findall(r"\d+", estimated_days)]
        if digits:
            eta_date = datetime.date.today() + datetime.timedelta(days=max(digits))

    booking_number = generate_booking_number()
    while db.query(Shipment).filter(Shipment.booking_number == booking_number).first():
        booking_number = generate_booking_number()

    invoice_num = _unique(db, Shipment, Shipment.invoice_number,
                          generate_invoice_number)

    # Normalize boxes detail. ShipmentCreate now carries a typed `boxes` list;
    # the old getattr(req, 'boxes') branch was dead because Pydantic v2 drops
    # unknown keys, so it could never be anything but None.
    boxes_json = req.boxes_detail
    if not boxes_json and req.boxes:
        boxes_json = json.dumps([b.model_dump() for b in req.boxes])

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
        courier_name=courier_name,
        service_name=service_name,
        base_price=base_price,
        fuel_surcharge=fuel_surcharge,
        gst=gst,
        total_price=total_price,
        estimated_days=estimated_days,
        estimated_delivery_date=eta_date,
        coupon_code=coupon_code,
        discount_amount=discount_amount or None,
        invoice_number=invoice_num,
        pickup_date=req.pickup_date,
        pickup_slot=req.pickup_slot,
        status="booked",
        payment_mode=req.payment_mode or "prepaid_online",
        # Always starts unpaid. Only the payment flow may advance this.
        payment_status="pending",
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


def _mask_name(name: Optional[str]) -> Optional[str]:
    """Jo** D** — enough to confirm the parcel, not enough to identify."""
    if not name:
        return None
    parts = []
    for word in str(name).split():
        parts.append(word[:2] + "*" * max(len(word) - 2, 1) if len(word) > 1
                     else word + "*")
    return " ".join(parts)


def resolve_shipment(db: Session, query: str) -> Optional[Shipment]:
    """Find a shipment by booking number, AWB, invoice number, or numeric id.

    Tracking previously worked only on `booking_number`, so a customer holding
    an AWB from the carrier had no way to look their parcel up.
    """
    if not query:
        return None
    needle = query.strip()

    shipment = (
        db.query(Shipment)
        .filter(Shipment.booking_number == needle)
        .first()
    )
    if shipment:
        return shipment

    shipment = db.query(Shipment).filter(Shipment.awb_number == needle).first()
    if shipment:
        return shipment

    shipment = db.query(Shipment).filter(Shipment.invoice_number == needle).first()
    if shipment:
        return shipment

    # Bare digits are treated as an internal shipment id last, so a numeric
    # booking or AWB can never be shadowed by an id collision.
    if needle.isdigit():
        return db.query(Shipment).filter(Shipment.id == int(needle)).first()
    return None


def get_public_tracking(db: Session, query: str) -> PublicTrackingOut:
    """Public tracking view — deliberately excludes PII, pricing and payment ids."""
    shipment = resolve_shipment(db, query)
    if not shipment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Shipment not found"
        )

    events = sorted(
        shipment.tracking_events or [],
        key=lambda e: (e.timestamp or datetime.datetime.min, e.id),
    )

    # Six-point release gate (spec 7.1), booleans only.
    from app.services.release_service import evaluate_release_gate
    gate = evaluate_release_gate(db, shipment)
    gate_out = PublicReleaseGate(
        is_payment_verified=gate.is_payment_verified,
        is_weight_verified=gate.is_weight_verified,
        is_destination_valid=gate.is_destination_valid,
        is_carrier_assigned=gate.is_carrier_assigned,
        is_documents_verified=gate.is_documents_verified,
        is_no_exception_hold=gate.is_no_exception_hold,
        is_ready_for_release=gate.is_ready_for_release,
    )

    ndr_out = None
    if shipment.ndr_reports:
        latest = shipment.ndr_reports[-1]
        ndr_out = PublicNdr(
            reason=latest.reason,
            action_taken=latest.action_taken,
            attempt_number=latest.attempt_number,
            rescheduled_date=latest.rescheduled_date,
            logged_at=latest.logged_at,
        )

    pod = shipment.pod

    return PublicTrackingOut(
        release_gate=gate_out,
        ndr=ndr_out,
        is_delivered=bool(pod),
        delivered_at=pod.delivered_at if pod else None,
        has_signature=bool(pod and pod.signature_url),
        has_photo=bool(pod and pod.photo_url),
        booking_number=shipment.booking_number,
        status=shipment.status or "booked",
        origin_city=shipment.sender_city,
        destination_city=shipment.receiver_city,
        destination_country=shipment.receiver_country,
        receiver_name_masked=_mask_name(shipment.receiver_name),
        chargeable_weight=shipment.chargeable_weight,
        courier_name=shipment.courier_name,
        estimated_days=shipment.estimated_days,
        awb_number=shipment.awb_number,
        events=[PublicTrackingEvent.model_validate(e) for e in events],
    )


def get_shipment_by_booking_number(db: Session, booking_number: str) -> ShipmentOut:
    shipment = db.query(Shipment).filter(Shipment.booking_number == booking_number).first()
    if not shipment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shipment not found")
    return ShipmentOut.model_validate(shipment)
