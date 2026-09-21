import datetime
import json
import random
import re
import string
from sqlalchemy import or_, func
from sqlalchemy.orm import Session, selectinload, joinedload
from fastapi import HTTPException, status
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.notification import Notification
from app.models.coupon import Coupon
from app.models.user import User
from app.schemas.shipment import ShipmentCreate, ShipmentOut, ReceiverAddressUpdate, SenderAddressUpdate
from app.schemas.pricing import PricingRequest, BoxDim
from app.schemas.tracking import (
    PublicNdr,
    PublicReleaseGate,
    PublicTrackingEvent,
    PublicTrackingOut,
)
from app.services import notification_service, audit_service
from app.services.pricing_service import calculate_pricing
from typing import List, Optional, Any


def generate_awb_number() -> str:
    """Unified Air Waybill (AWB) reference.
    
    Acts as the single authoritative booking identifier, tracking number,
    and legal consignment reference across the entire UniEx platform.
    Generated immediately upon booking.
    """
    today = datetime.date.today().strftime("%y%m%d")
    suffix = "".join(random.choices(string.digits, k=6))
    return f"AWB-{today}-{suffix}"


def generate_booking_number() -> str:
    """Unified booking identifier is the AWB number."""
    return generate_awb_number()


def generate_invoice_number() -> str:
    """Unified invoice identifier matches the AWB number format."""
    return generate_awb_number()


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


def _redeem_coupon(db: Session, code: str, subtotal: float, tenant_id: Optional[int] = None, customer_id: Optional[int] = None):
    """Validate, apply and CONSUME a coupon.

    `usage_count` was never incremented anywhere, so a single-use coupon could
    be redeemed without limit, and no record of the discount was kept against
    the booking.

    Tenant-scoped: only the booking tenant's own coupons (or global/null
    coupons) are redeemable — a coupon belonging to another tenant must not be
    usable here (the redemption path previously matched on code alone).

    Also enforces a per-customer cap (`max_uses_per_user`) via the redemption
    ledger.

    Returns (code, discount_amount, coupon_id) or (None, 0.0, None).
    """
    if not code:
        return None, 0.0, None

    q = (
        db.query(Coupon)
        .filter(Coupon.code == code.strip().upper(), Coupon.is_active.is_(True))
    )
    if tenant_id is not None:
        q = q.filter((Coupon.tenant_id == tenant_id) | (Coupon.tenant_id.is_(None)))
    coupon = q.with_for_update(nowait=False).first()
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

    # Per-customer cap via the redemption ledger.
    if getattr(coupon, "max_uses_per_user", None) and customer_id is not None:
        from app.models.coupon import CouponRedemption
        used_by_user = (
            db.query(CouponRedemption)
            .filter(
                CouponRedemption.coupon_id == coupon.id,
                CouponRedemption.user_id == customer_id,
            )
            .count()
        )
        if used_by_user >= coupon.max_uses_per_user:
            raise HTTPException(
                status_code=422,
                detail="You have already used this coupon the maximum number of times.",
            )

    if (coupon.discount_type or "percentage") == "percentage":
        discount = subtotal * (coupon.discount_value / 100.0)
    else:
        discount = coupon.discount_value
    if coupon.max_discount_amount:
        discount = min(discount, coupon.max_discount_amount)
    discount = round(min(discount, subtotal), 2)

    coupon.usage_count = (coupon.usage_count or 0) + 1
    return coupon.code, discount, coupon.id


def release_coupon_for_shipment(db: Session, shipment) -> None:
    """Release a coupon use held by a shipment that is being cancelled, so an
    abandoned/cancelled booking doesn't permanently consume the code. Deletes
    the ledger row and decrements the coupon's usage_count. Does NOT commit."""
    from app.models.coupon import Coupon, CouponRedemption
    red = (
        db.query(CouponRedemption)
        .filter(CouponRedemption.shipment_id == shipment.id)
        .first()
    )
    if not red:
        return
    coupon = db.query(Coupon).filter(Coupon.id == red.coupon_id).with_for_update().first()
    if coupon and coupon.usage_count:
        coupon.usage_count = max(0, (coupon.usage_count or 0) - 1)
    db.delete(red)


def _resolve_pricing(req: ShipmentCreate, db: Session, customer_id: int = None):
    """Compute the authoritative price for a booking, server-side.

    Enforces mandatory postal code validation and calculates volumetric/chargeable
    weights and remote/medicine/electronics surcharges.

    IMPORTANT: We intentionally do NOT fall back to hardcoded postal codes when the
    customer didn't supply one. The live quote on the book page sends an empty
    postal code in that case, resolving pricing via country-level zone only.
    Using a fallback postcode here would match a POSTCODE_PREFIX zone with
    different slabs — producing a price mismatch vs what the customer saw.
    """
    from app.services.postal_verification_service import verify_postal_code

    pincode = (req.receiver_pincode or "").strip() or None

    if pincode:
        postal_res = verify_postal_code(req.receiver_country, pincode)
        if not postal_res.get("is_valid", False):
            raise HTTPException(
                status_code=400,
                detail=postal_res.get("message", "Invalid destination Postal/ZIP code format."),
            )

    # Derive category flags from the category string, matching the frontend
    # CATEGORIES definition so the server re-price produces the same surcharges
    # the live quote showed (medicine +₹450, electronics +₹350, etc.)
    cat_lower = (req.category or "").lower()
    is_medicine   = "medicine" in cat_lower or "health" in cat_lower or "pharma" in cat_lower
    is_electronics = "electronic" in cat_lower or "spare" in cat_lower or "circuit" in cat_lower or "battery" in cat_lower

    quote = calculate_pricing(PricingRequest(
        destination_country=req.receiver_country,
        destination_postal_code=pincode or "",
        boxes=req.boxes,
        actual_weight=req.actual_weight,
        length=req.length,
        width=req.width,
        height=req.height,
        category=req.category,
        is_commercial=bool(req.category and req.category.lower() == "commercial"),
        is_medicine=is_medicine,
        is_electronics=is_electronics,
        # declared_value intentionally omitted here — it drives insurance, which
        # was not included in the live quote shown to the customer.
        declared_value=0.0,
        # Pass customer_id so customer-level pricing rules & discounts are applied,
        # ensuring the authoritative server price matches the live quote the customer saw.
        customer_id=customer_id,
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
        chosen.remote_area_surcharge,
        chosen.medicine_surcharge,
        chosen.electronics_surcharge,
        quote.is_remote,
        chosen.gst,
        chosen.total,
        chosen.estimated_days,
        quote.volumetric_weight,
        quote.chargeable_weight,
    )


def validate_customer_receiver_address(req: ShipmentCreate, db: Session = None) -> None:
    """Enforce a complete, deliverable receiver address for self-service bookings.
    If receiver_address_pending is True, skip detailed street address/phone validation
    as it will be fulfilled by Ops.
    """
    if getattr(req, "receiver_address_pending", False):
        return

    errors = []
    if not req.receiver_address or len(req.receiver_address.strip()) < 5:
        errors.append("receiver_address (full street address) is required.")
    if not req.receiver_city or len(req.receiver_city.strip()) < 2:
        errors.append("receiver_city is required.")
    if not req.receiver_state or len(req.receiver_state.strip()) < 2:
        if req.receiver_city and len(req.receiver_city.strip()) >= 2:
            req.receiver_state = req.receiver_city
        else:
            errors.append("receiver_state is required.")
    if not req.receiver_phone or len((req.receiver_phone or "").strip()) < 5:
        errors.append("receiver_phone is required.")

    pincode = (req.receiver_pincode or "").strip()
    if not pincode:
        errors.append("receiver_pincode is required.")
    else:
        from app.services.postal_verification_service import verify_postal_code
        postal_res = verify_postal_code(req.receiver_country, pincode)
        if not postal_res.get("is_valid", False):
            errors.append(postal_res.get("message", "Invalid destination Postal/ZIP code format."))

    if errors:
        raise HTTPException(status_code=422, detail=" ".join(errors))

    # Strong (Google) validation — the receiver is always international. This is
    # the authoritative server-side gate (spec §18/§19): the client can't book a
    # receiver address that Google marks INVALID by calling the API directly.
    # Fingerprint cache + saved-address reuse mean a repeated address costs 0
    # Google calls; when the feature is disabled/unavailable we fail open.
    if db is not None:
        from app.services import google_address_validation_service as gav
        region = _region_code_for(req.receiver_country)
        verdict = gav.validate_address(
            db,
            line=(req.receiver_address or "").strip(),
            city=(req.receiver_city or "").strip(),
            state=(req.receiver_state or "").strip(),
            pincode=pincode,
            country=(req.receiver_country or "").strip(),
            region_code=region,
        )
        status = verdict.get("status")
        # Stamp the verdict onto the request so create_shipment can persist it.
        req.__dict__["_receiver_verification_status"] = status
        req.__dict__["_receiver_address_fingerprint"] = verdict.get("fingerprint")
        # Policy: block only a clearly INVALID address; allow VERIFIED /
        # PARTIALLY_VERIFIED / NEEDS_CORRECTION (the app warns) and UNAVAILABLE.
        if status == gav.INVALID:
            raise HTTPException(
                status_code=422,
                detail="We couldn't verify this delivery address. Please check the address details.",
            )


# Minimal country-name → ISO-3166-1 alpha-2 region hints for the addresses
# customers ship to most. Google Address Validation works without a region but
# is markedly more accurate with one. Unknown names fall through to None.
_REGION_CODES = {
    "united states": "US", "usa": "US", "united kingdom": "GB", "uk": "GB",
    "canada": "CA", "australia": "AU", "new zealand": "NZ", "germany": "DE",
    "france": "FR", "italy": "IT", "spain": "ES", "netherlands": "NL",
    "united arab emirates": "AE", "uae": "AE", "singapore": "SG", "japan": "JP",
    "saudi arabia": "SA", "ireland": "IE", "sweden": "SE", "austria": "AT",
    "poland": "PL", "romania": "RO",
}


def _region_code_for(country: str) -> Optional[str]:
    return _REGION_CODES.get((country or "").strip().lower())


def validate_customer_sender_address(req: ShipmentCreate, db: Session = None) -> None:
    """Enforce a complete pickup (sender) address for self-service bookings.
    If sender_address_pending is True, skip detailed address/phone validation
    as it will be fulfilled by Ops.

    The sender is always in India, so we additionally cross-check the PIN code
    against India Post (cached) and reject a clear state mismatch — the
    authoritative server-side counterpart to the app's inline check.
    """
    if getattr(req, "sender_address_pending", False):
        return

    errors = []
    if not req.sender_address or len(req.sender_address.strip()) < 5:
        errors.append("sender_address (full street address) is required.")
    if not req.sender_city or len(req.sender_city.strip()) < 2:
        errors.append("sender_city is required.")
    if not req.sender_state or len(req.sender_state.strip()) < 2:
        if req.sender_city and len(req.sender_city.strip()) >= 2:
            req.sender_state = req.sender_city
        else:
            errors.append("sender_state is required.")
    if not req.sender_phone or len((req.sender_phone or "").strip()) < 5:
        errors.append("sender_phone is required.")

    pincode = (req.sender_pincode or "").strip()
    if not pincode:
        errors.append("sender_pincode is required.")
    elif not re.fullmatch(r"\d{6}", pincode):
        errors.append("sender_pincode must be a valid 6-digit Indian PIN code.")

    if errors:
        raise HTTPException(status_code=422, detail=" ".join(errors))

    # PIN ↔ state consistency (India Post, cached, fail-open). Autofill a blank
    # state; reject only a definite mismatch so offline/unknown never blocks.
    if db is not None and re.fullmatch(r"\d{6}", pincode):
        from app.services import pincode_service
        from app.services.address_normalize import canonical_indian_state
        res = pincode_service.lookup_pincode(db, pincode)
        if res.get("status") == "found":
            expected_state = res.get("state")
            if expected_state:
                if not (req.sender_state or "").strip():
                    req.sender_state = expected_state
                elif canonical_indian_state(req.sender_state) != canonical_indian_state(expected_state):
                    raise HTTPException(
                        status_code=422,
                        detail=f"This PIN code belongs to {expected_state}. Please check the sender state.",
                    )
        elif res.get("status") == "not_found":
            raise HTTPException(
                status_code=422,
                detail="Please enter a valid 6-digit sender PIN code.",
            )


def auto_assign_pickup(db: Session, shipment: Shipment) -> None:
    """Auto-assign the least-busy pickup executive the moment a shipment
    reaches 'booked' status, instead of requiring an ops coordinator to
    manually click "assign" (mirrors the load-ranking heuristic already
    exposed at GET /admin/pickup-partners/suggest — same judgment call,
    just applied automatically). Call this right after setting
    `shipment.status = "booked"`, before commit.

    Silently no-ops if a rider is already assigned, or if the tenant has no
    active pickup executive — an ops person can still assign manually then.
    """
    if shipment.assigned_rider_id:
        return

    execs = db.query(User).filter(
        User.role == "pickup_executive",
        User.is_active.is_(True),
    )
    if shipment.tenant_id is not None:
        execs = execs.filter((User.tenant_id == shipment.tenant_id) | (User.tenant_id.is_(None)))
    execs = execs.all()
    if not execs:
        return

    open_statuses = ["pickup_assigned", "assigned", "driver_assigned"]
    load_counts = dict(
        db.query(Shipment.assigned_rider_id, func.count(Shipment.id))
        .filter(
            Shipment.tenant_id == shipment.tenant_id,
            Shipment.assigned_rider_id.in_([e.id for e in execs]),
            Shipment.status.in_(open_statuses),
        )
        .group_by(Shipment.assigned_rider_id)
        .all()
    )
    best = min(execs, key=lambda e: (load_counts.get(e.id, 0), e.full_name or "", e.id))

    shipment.assigned_rider_id = best.id
    shipment.assigned_at = datetime.datetime.utcnow()
    shipment.status = "pickup_assigned"

    db.add(TrackingEvent(
        shipment_id=shipment.id,
        status="pickup_assigned",
        title="Pickup Executive Assigned",
        source="System (Auto-Assign)",
        location="India",
        description=f"Automatically assigned to {best.full_name or best.email} based on current workload.",
        timestamp=datetime.datetime.utcnow(),
    ))


def create_shipment(db: Session, req: ShipmentCreate, customer_id: int, tenant_id: int) -> ShipmentOut:
    # Price, surcharges, and weights are computed server-side — never taken from the client.
    (courier_name, service_name, base_price, fuel_surcharge, remote_surcharge,
     medicine_surcharge, electronics_surcharge, is_remote, gst,
     total_price, estimated_days, vol_weight, chargeable_weight) = _resolve_pricing(req, db, customer_id=customer_id)

    coupon_code, discount_amount, _coupon_id = _redeem_coupon(db, req.coupon_code, total_price, tenant_id=tenant_id, customer_id=customer_id)
    if discount_amount:
        total_price = round(total_price - discount_amount, 2)

    MAX_BOOKING_AMOUNT = 25000.0
    if total_price > MAX_BOOKING_AMOUNT:
        raise HTTPException(
            status_code=400,
            detail=f"Single booking amount (₹{total_price:,.2f}) exceeds maximum allowable limit of ₹25,000. Please contact support for high-value or commercial cargo shipments."
        )

    # A real date derived from the lane's transit estimate, so delivery can be
    # sorted and SLA-reported on. `estimated_days` stays as the display string.
    eta_date = None
    if estimated_days:
        digits = [int(x) for x in re.findall(r"\d+", estimated_days)]
        if digits:
            eta_date = datetime.date.today() + datetime.timedelta(days=max(digits))

    awb_num = allocate_awb(db)
    booking_number = awb_num
    invoice_num = awb_num

    boxes_json = req.boxes_detail
    if not boxes_json and req.boxes:
        boxes_json = json.dumps([b.model_dump() for b in req.boxes])

    item_desc = req.item_description or req.description

    shipment = Shipment(
        tenant_id=tenant_id,
        booking_number=awb_num,
        awb_number=awb_num,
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
        remote_area_surcharge=remote_surcharge,
        medicine_surcharge=medicine_surcharge,
        electronics_surcharge=electronics_surcharge,
        is_remote_area=is_remote,
        gst=gst,
        total_price=total_price,
        estimated_days=estimated_days,
        estimated_delivery_date=eta_date,
        coupon_code=coupon_code,
        discount_amount=discount_amount or None,
        invoice_number=invoice_num,
        pickup_date=req.pickup_date,
        pickup_slot=req.pickup_slot,
        receiver_address_pending=bool(getattr(req, "receiver_address_pending", False)),
        receiver_address_verification_status=req.__dict__.get("_receiver_verification_status"),
        receiver_address_fingerprint=req.__dict__.get("_receiver_address_fingerprint"),
        receiver_address_validated_at=(
            datetime.datetime.utcnow()
            if req.__dict__.get("_receiver_verification_status") else None
        ),
        sender_address_pending=bool(getattr(req, "sender_address_pending", False)),
        weight_pending=bool(getattr(req, "weight_pending", False)),
        # total_price above was already computed against the estimate weight
        # (schema validator floors it at MINIMUM_ESTIMATE_WEIGHT_KG when
        # weight_pending) — freeze that as the advance so a later reprice in
        # update_shipment_measurements() has a fixed baseline to bill against,
        # rather than comparing against a total_price that's since moved.
        advance_amount=total_price if getattr(req, "weight_pending", False) else None,
        balance_due=0.0,
        status="booked" if (req.payment_mode == "cash_on_pickup") else "payment_pending",
        payment_mode=req.payment_mode or "prepaid_online",
        # Always starts unpaid. Only the payment flow may advance this.
        payment_status="pending",
    )
    db.add(shipment)
    db.flush()

    # Record the coupon redemption in the ledger now that the shipment id exists
    # (unique on (coupon_id, shipment_id); released if the booking is cancelled).
    if _coupon_id:
        from app.models.coupon import CouponRedemption
        db.add(CouponRedemption(
            coupon_id=_coupon_id,
            user_id=customer_id,
            shipment_id=shipment.id,
            tenant_id=tenant_id,
            discount_amount=discount_amount or 0.0,
        ))

    is_cash = (req.payment_mode == "cash_on_pickup")

    if is_cash:
        # Add initial tracking event for cash on pickup
        event = TrackingEvent(
            shipment_id=shipment.id,
            status="booked",
            title="Booking Confirmed (Cash on Pickup)",
            source="Customer App",
            location="India",
            description="Shipment booked with Cash on Pickup. Awaiting doorstep collection.",
            timestamp=datetime.datetime.utcnow(),
        )
        db.add(event)
        auto_assign_pickup(db, shipment)

        # In-app notification
        notif = Notification(
            user_id=customer_id,
            title="Shipment Booked",
            message=f"Your booking {shipment.booking_number} with Cash on Pickup was created successfully.",
            type="shipment",
            reference_id=shipment.booking_number,
        )
        db.add(notif)
    else:
        # Initial tracking event for pending payment
        event = TrackingEvent(
            shipment_id=shipment.id,
            status="payment_pending",
            title="Payment Pending",
            source="Customer App",
            location="India",
            description="Booking created. Awaiting payment to confirm shipment and schedule pickup.",
            timestamp=datetime.datetime.utcnow(),
        )
        db.add(event)

        # In-app notification
        notif = Notification(
            user_id=customer_id,
            title="Payment Pending",
            message=f"Your booking {shipment.booking_number} is awaiting payment. Complete payment to confirm pickup.",
            type="shipment",
            reference_id=shipment.booking_number,
        )
        db.add(notif)

    db.commit()
    db.refresh(shipment)

    # Trigger booking confirmation notification only for cash on pickup bookings immediately
    if is_cash:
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


def get_user_shipments(
    db: Session,
    customer_id: int,
    status: Optional[str] = None,
    search: Optional[str] = None,
    limit: Optional[int] = None,
    skip: Optional[int] = None,
    date_from: Optional[datetime.date] = None,
    date_to: Optional[datetime.date] = None,
) -> List[ShipmentOut]:
    q = db.query(Shipment).filter(Shipment.customer_id == customer_id)
    if status and status.lower() != "all" and status.lower() != "":
        st = status.lower().strip()
        if st == "active":
            active_statuses = [
                "payment_pending", "pending", "booked", "confirmed", "pickup_assigned", "assigned",
                "driver_assigned", "picked_up", "received_hub", "weight_verified",
                "manifested", "dispatched", "in_transit", "customs_delay",
                "customs_issue", "customs_hold", "on_hold", "customs_cleared",
                "out_for_delivery", "ndr",
            ]
            q = q.filter(Shipment.status.in_(active_statuses))
        else:
            q = q.filter(Shipment.status == st)

    if search and search.strip():
        s = f"%{search.strip()}%"
        q = q.filter(
            or_(
                Shipment.booking_number.ilike(s),
                Shipment.awb_number.ilike(s),
                Shipment.receiver_name.ilike(s),
                Shipment.receiver_country.ilike(s),
                Shipment.receiver_city.ilike(s),
                Shipment.courier_name.ilike(s),
            )
        )

    if date_from:
        q = q.filter(Shipment.created_at >= date_from)
    if date_to:
        q = q.filter(Shipment.created_at <= date_to + datetime.timedelta(days=1))

    q = q.options(
        selectinload(Shipment.tracking_events),
        joinedload(Shipment.customer),
    ).order_by(Shipment.created_at.desc())
    if skip is not None and skip > 0:
        q = q.offset(skip)
    if limit is not None and limit > 0:
        q = q.limit(limit)

    shipments = q.all()
    return [ShipmentOut.model_validate(s) for s in shipments]


def get_shipment_by_id(db: Session, shipment_id: int, current_user_or_id) -> ShipmentOut:
    q = db.query(Shipment).filter(Shipment.id == shipment_id)
    if isinstance(current_user_or_id, User):
        if current_user_or_id.role == "customer":
            q = q.filter(Shipment.customer_id == current_user_or_id.id)
        if current_user_or_id.role != "superadmin":
            q = q.filter(Shipment.tenant_id == current_user_or_id.tenant_id)
    elif isinstance(current_user_or_id, int):
        q = q.filter(Shipment.customer_id == current_user_or_id)
    shipment = q.first()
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


def resolve_shipment(db: Session, query: str, tenant_id: Optional[int] = None) -> Optional[Shipment]:
    """Find a shipment by booking number, AWB, invoice number, or numeric id.

    Tracking previously worked only on `booking_number`, so a customer holding
    an AWB from the carrier had no way to look their parcel up.
    """
    if not query:
        return None
    needle = query.strip()
    
    def _apply_tenant(q):
        return q.filter(Shipment.tenant_id == tenant_id) if tenant_id is not None else q

    shipment = _apply_tenant(
        db.query(Shipment)
        .filter(Shipment.booking_number == needle)
    ).first()
    if shipment:
        return shipment

    shipment = _apply_tenant(db.query(Shipment).filter(Shipment.awb_number == needle)).first()
    if shipment:
        return shipment

    shipment = _apply_tenant(db.query(Shipment).filter(Shipment.invoice_number == needle)).first()
    if shipment:
        return shipment

    # Bare digits are treated as an internal shipment id last, so a numeric
    # booking or AWB can never be shadowed by an id collision.
    if needle.isdigit():
        return _apply_tenant(db.query(Shipment).filter(Shipment.id == int(needle))).first()
    return None


def get_public_tracking(db: Session, query: str, tenant_id: Optional[int] = None, current_user: Optional[Any] = None) -> PublicTrackingOut:
    """Public tracking view — deliberately excludes PII, pricing and payment ids."""
    shipment = resolve_shipment(db, query, tenant_id=tenant_id)
    if not shipment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Shipment not found"
        )

    # Determine ownership
    is_owner = None
    if current_user:
        is_staff = getattr(current_user, "role", "") in ("admin", "superadmin", "operations", "field_executive", "hub_manager")
        is_owner = bool(
            is_staff
            or (shipment.customer_id is not None and shipment.customer_id == getattr(current_user, "id", None))
            or (shipment.sender_email and (shipment.sender_email.lower() == (getattr(current_user, "email", "") or "").lower()))
        )

    # Ensure AWB is allocated if shipment was created without one
    if not shipment.awb_number:
        try:
            shipment.awb_number = allocate_awb(db)
            db.commit()
            db.refresh(shipment)
        except Exception:
            pass

    raw_events = sorted(
        shipment.tracking_events or [],
        key=lambda e: (e.timestamp or datetime.datetime.min, e.id),
    )
    events = []
    for e in raw_events:
        if events:
            last = events[-1]
            if last.status == e.status and (last.title == e.title or last.description == e.description):
                time_diff = abs((e.timestamp - last.timestamp).total_seconds()) if (e.timestamp and last.timestamp) else 0
                if time_diff < 180:
                    continue
        events.append(e)
    if not events:
        events = [
            TrackingEvent(
                id=1,
                shipment_id=shipment.id,
                status=shipment.status or "booked",
                title=(shipment.status or "booked").replace("_", " ").title(),
                source="System",
                location=shipment.sender_city or "Origin Hub",
                description="Shipment registered and confirmed in network.",
                timestamp=shipment.created_at or datetime.datetime.utcnow(),
            )
        ]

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
        id=shipment.id,
        customer_id=shipment.customer_id,
        is_owner=is_owner,
        release_gate=gate_out,
        ndr=ndr_out,
        is_delivered=bool(pod),
        delivered_at=pod.delivered_at if pod else None,
        has_signature=bool(pod and pod.signature_url),
        has_photo=bool(pod and pod.photo_url),
        booking_number=shipment.booking_number,
        status=shipment.status or "booked",
        origin_city=shipment.sender_city,
        origin_country="India",
        destination_city=shipment.receiver_city,
        destination_country=shipment.receiver_country,
        receiver_country=shipment.receiver_country,
        receiver_name_masked=_mask_name(shipment.receiver_name),
        chargeable_weight=shipment.chargeable_weight or shipment.actual_weight,
        actual_weight=shipment.actual_weight or shipment.chargeable_weight,
        courier_name=shipment.courier_name,
        estimated_days=shipment.estimated_days,
        awb_number=shipment.awb_number,
        events=[PublicTrackingEvent.model_validate(e) for e in events],
        tracking_events=[PublicTrackingEvent.model_validate(e) for e in events],
    )


def get_shipment_by_booking_number(db: Session, booking_number: str) -> ShipmentOut:
    shipment = db.query(Shipment).filter(Shipment.booking_number == booking_number).first()
    if not shipment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shipment not found")
    if not shipment.awb_number:
        try:
            shipment.awb_number = allocate_awb(db)
            db.commit()
            db.refresh(shipment)
        except Exception:
            pass
    return ShipmentOut.model_validate(shipment)


def update_shipment_measurements(db: Session, shipment: Shipment, data, user) -> Shipment:
    """Update shipment weight and dimensions, recalculate chargeable weight, and flag weight mismatches."""
    from app.models.cash import Exception_
    from app.services.release_service import evaluate_release_gate

    booked_weight = shipment.chargeable_weight or shipment.actual_weight or 0.0

    # Preserve original booked weight on first measurement only
    if shipment.booked_chargeable_weight is None:
        shipment.booked_chargeable_weight = booked_weight

    shipment.actual_weight = data.actual_weight

    computed_volumetric = data.volumetric_weight
    if data.boxes and len(data.boxes) > 0:
        box_vol = 0.0
        boxes_list = []
        for box in data.boxes:
            b_vol = (box.length * box.width * box.height) / 5000.0
            box_vol += b_vol
            boxes_list.append({
                "length": box.length,
                "width": box.width,
                "height": box.height,
                "actual_weight": box.actual_weight,
                "volumetric_weight": round(b_vol, 2),
            })
        if computed_volumetric is None or computed_volumetric <= 0:
            computed_volumetric = round(box_vol, 2)
        shipment.boxes_detail = json.dumps(boxes_list)
    elif computed_volumetric is None:
        if shipment.length and shipment.width and shipment.height:
            computed_volumetric = round((shipment.length * shipment.width * shipment.height) / 5000.0, 2)
        else:
            computed_volumetric = 0.0

    shipment.volumetric_weight = computed_volumetric

    chargeable = data.chargeable_weight
    if chargeable is None or chargeable <= 0:
        chargeable = max(shipment.actual_weight or 0.0, 0.0)

    shipment.chargeable_weight = chargeable
    now = data.measured_at or datetime.datetime.utcnow()

    # Record the doorstep-measured values separately so both booked and measured
    # weights remain available for audits and the run-sheet card.
    shipment.measured_actual_weight = data.actual_weight
    shipment.measured_chargeable_weight = chargeable
    shipment.measured_at = now

    # Mismatch detection (threshold: 10%)
    if booked_weight > 0 and (chargeable > booked_weight * 1.10):
        db.add(Exception_(
            exception_type="weight_mismatch",
            severity="medium",
            shipment_id=shipment.id,
            title=f"Weight Mismatch on {shipment.booking_number}",
            detail=f"Measured chargeable weight ({chargeable:.2f} kg) exceeds booked weight ({booked_weight:.2f} kg) by >10%. Notes: {data.notes or 'N/A'}",
        ))

        # P1-E: Server-side repricing — recalculate the total price based on the
        # actual/chargeable weight while strictly preserving customer add-ons and carrier choice.
        old_price = shipment.total_price
        try:
            boxes = None
            if shipment.boxes_detail:
                try:
                    raw_b = json.loads(shipment.boxes_detail)
                    boxes = [
                        BoxDim(
                            length=b.get("length"),
                            width=b.get("width"),
                            height=b.get("height"),
                            actual_weight=b.get("actual_weight") or 0.0,
                        )
                        for b in raw_b
                    ]
                except Exception:
                    pass

            is_food = (shipment.category or "").lower() == "food" or "food" in (shipment.description or "").lower()
            is_med = (shipment.medicine_surcharge or 0) > 0 or (shipment.category or "").lower() == "medicine"
            is_elec = (shipment.electronics_surcharge or 0) > 0 or (shipment.category or "").lower() == "electronics"

            reprice_req = PricingRequest(
                origin_pincode=shipment.sender_pincode or "600001",
                destination_country=shipment.receiver_country or "India",
                destination_postal_code=shipment.receiver_pincode or shipment.destination_pincode,
                boxes=boxes,
                actual_weight=shipment.actual_weight,
                length=shipment.length,
                width=shipment.width,
                height=shipment.height,
                declared_value=float(shipment.declared_value or 0),
                category=shipment.category or shipment.shipment_type,
                is_food_herbal=is_food,
                is_medicine=is_med,
                is_electronics=is_elec,
            )
            reprice_resp = calculate_pricing(reprice_req, db)
            # PricingResponse exposes `.options` (List[CourierOption]) and each
            # option exposes `.total` / `.base_rate`. The previous code read
            # `.carriers` / `.total_price` / `.base_price`, which raised
            # AttributeError that the outer except swallowed — so repricing NEVER
            # ran and under-declared weights were silently never re-charged.
            if reprice_resp.options:
                # Strictly preserve the customer's booked courier service choice
                matched = next(
                    (c for c in reprice_resp.options if (shipment.courier_name or "").lower() in c.courier_name.lower() or c.courier_name.lower() in (shipment.courier_name or "").lower()),
                    None
                )
                chosen = matched or reprice_resp.options[0]
                new_total = chosen.total
                # Preserve the customer's original coupon discount (stored in ₹)
                # so repricing for weight doesn't quietly strip their discount.
                existing_discount = round(shipment.discount_amount or 0.0, 2)
                if existing_discount:
                    new_total = round(max(new_total - existing_discount, 0.0), 2)
                shipment.total_price = new_total
                shipment.base_price = chosen.base_rate
                shipment.fuel_surcharge = chosen.fuel_surcharge
                if chosen.remote_area_surcharge:
                    shipment.remote_area_surcharge = chosen.remote_area_surcharge
                if chosen.medicine_surcharge:
                    shipment.medicine_surcharge = chosen.medicine_surcharge
                if chosen.electronics_surcharge:
                    shipment.electronics_surcharge = chosen.electronics_surcharge
                if chosen.gst:
                    shipment.gst = chosen.gst

                # weight_pending shipments were only ever charged advance_amount
                # (the estimate at booking time) — the gap between that and the
                # now-corrected total_price is what's actually still owed.
                # Regular (non-weight_pending) shipments are unaffected: this
                # repricing already silently overwrites total_price for them too
                # with no payment reconciliation, a pre-existing gap out of scope
                # here — this only closes it for the new advance/balance flow.
                if shipment.weight_pending and shipment.advance_amount is not None:
                    shipment.balance_due = round(max(0.0, new_total - shipment.advance_amount), 2)

                import logging as _log
                _log.getLogger("icms.shipment").info(
                    "REPRICE %s: %.2f → %.2f (carrier: %s, chargeable %.2f kg, was booked %.2f kg)",
                    shipment.booking_number, old_price or 0, new_total, chosen.courier_name, chargeable, booked_weight,
                )
        except Exception as _exc:
            import logging as _log
            _log.getLogger("icms.shipment").warning(
                "Repricing failed for %s after weight mismatch: %s", shipment.booking_number, _exc
            )

    if shipment.status != "picked_up":
        shipment.status = "weight_verified"
    shipment.updated_at = now

    desc = f"Verified at pickup — actual {shipment.actual_weight:.2f} kg, volumetric {shipment.volumetric_weight or 0:.2f} kg, chargeable {shipment.chargeable_weight:.2f} kg (booked {booked_weight:.2f} kg)."
    if data.notes:
        desc += f" Notes: {data.notes}"

    db.add(TrackingEvent(
        shipment_id=shipment.id,
        status="weight_verified",
        title="Weight & Dimensions Verified",
        source="Rider App",
        location="Pickup Location",
        description=desc,
        timestamp=now,
    ))

    db.commit()
    evaluate_release_gate(db, shipment)
    db.refresh(shipment)
    return shipment


VALID_TRANSITIONS = {
    "payment_pending": {"booked", "confirmed", "cancelled"},
    "booked": {"pickup_assigned", "picked_up", "cancelled"},
    "pending": {"pickup_assigned", "picked_up", "cancelled", "booked", "confirmed"},
    "confirmed": {"pickup_assigned", "picked_up", "cancelled"},
    "pickup_assigned": {"picked_up", "pickup_assigned", "received_hub", "weight_verified", "ndr", "on_hold", "cancelled"},
    "picked_up": {"received_hub", "weight_verified", "on_hold", "ndr", "cancelled"},
    "received_hub": {"weight_verified", "awb_generated", "vendor_allocated", "manifested", "dispatched", "in_transit", "on_hold", "cancelled"},
    "weight_verified": {"docs_verified", "awb_generated", "vendor_allocated", "manifested", "dispatched", "in_transit", "received_hub", "on_hold", "cancelled"},
    "docs_verified": {"awb_generated", "vendor_allocated", "manifested", "dispatched", "in_transit", "on_hold", "cancelled"},
    "awb_generated": {"manifested", "vendor_allocated", "dispatched", "in_transit", "on_hold", "cancelled"},
    "vendor_allocated": {"manifested", "dispatched", "in_transit", "on_hold", "cancelled"},
    "manifested": {"dispatched", "in_transit", "on_hold", "cancelled"},
    "dispatched": {"in_transit", "arrived_destination", "customs_cleared", "on_hold", "cancelled"},
    "in_transit": {"arrived_destination", "customs_cleared", "out_for_delivery", "on_hold", "cancelled"},
    "arrived_destination": {"customs_cleared", "out_for_delivery", "on_hold", "cancelled"},
    "customs_cleared": {"out_for_delivery", "delivered", "ndr", "on_hold", "cancelled"},
    "out_for_delivery": {"delivered", "ndr", "return_to_origin", "on_hold"},
    "ndr": {"out_for_delivery", "return_to_origin", "on_hold", "cancelled"},
    "on_hold": {"pickup_assigned", "picked_up", "received_hub", "weight_verified", "awb_generated", "manifested", "dispatched", "in_transit", "arrived_destination", "customs_cleared", "out_for_delivery", "delivered", "cancelled"},
    "delivered": set(),
    "return_to_origin": set(),
    "cancelled": set(),
}


# Map the several status vocabularies used across the codebase (the
# ShipmentStatus enum's canonical values, camelCase inputs, and legacy names)
# onto the single vocabulary the transition graph above is keyed on. Without
# this an enum value like "hub_received" was not a graph key, so
# validate_status_transition silently skipped ALL checks from that state.
_STATUS_ALIASES = {
    "assigned": "pickup_assigned",
    "pickupassigned": "pickup_assigned",
    "hub_received": "received_hub",
    "awb_assigned": "awb_generated",
    "carrier_handed_over": "vendor_allocated",
    "customs_in_transit": "in_transit",
    "held_customs": "on_hold",
    "customs_hold": "on_hold",
    "customs_issue": "on_hold",
    "customs_delay": "on_hold",
    "exception": "on_hold",
    "returned": "return_to_origin",
    "rto": "return_to_origin",
    "rto_initiated": "return_to_origin",
    "undelivered_attempted": "ndr",
    "in_review": "docs_verified",
}


def _normalize_status(s: str) -> str:
    s = (s or "").strip().lower().replace(" ", "_").replace("-", "_")
    return _STATUS_ALIASES.get(s, s)


def validate_status_transition(current_status: str, new_status: str) -> str:
    """Validate status transition and return canonical new status string."""
    norm_current = _normalize_status(current_status)
    norm_new = _normalize_status(new_status)

    if norm_current == norm_new:
        return norm_new

    # Terminal state check
    if norm_current in ("delivered", "return_to_origin", "cancelled"):
        raise HTTPException(
            status_code=400,
            detail=f"Cannot change status of a completed/terminal shipment ('{current_status}')."
        )

    allowed = VALID_TRANSITIONS.get(norm_current)
    if allowed is not None and norm_new not in allowed:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid transition from '{current_status}' to '{new_status}'. Stage skipping and backward transitions are prohibited."
        )
    return norm_new


def update_receiver_address(
    db: Session,
    shipment_id: int,
    data: ReceiverAddressUpdate,
    actor: User,
    tenant_id: Optional[int] = None,
) -> Shipment:
    """Admin / Ops fulfillment: update or complete the destination receiver address."""
    q = db.query(Shipment).filter(Shipment.id == shipment_id)
    if tenant_id is not None and actor.role != "superadmin":
        q = q.filter(Shipment.tenant_id == tenant_id)
    shipment = q.first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")

    old_address = {
        "receiver_name": shipment.receiver_name,
        "receiver_address": shipment.receiver_address,
        "receiver_city": shipment.receiver_city,
        "receiver_state": shipment.receiver_state,
        "receiver_pincode": shipment.receiver_pincode,
        "receiver_country": shipment.receiver_country,
        "receiver_phone": shipment.receiver_phone,
        "receiver_email": shipment.receiver_email,
        "receiver_address_pending": shipment.receiver_address_pending,
    }

    if data.receiver_name:
        shipment.receiver_name = data.receiver_name.strip()
    if data.receiver_phone is not None:
        shipment.receiver_phone = data.receiver_phone.strip() if data.receiver_phone else None
    if data.receiver_email is not None:
        shipment.receiver_email = data.receiver_email.strip() if data.receiver_email else None
    if data.receiver_address:
        shipment.receiver_address = data.receiver_address.strip()
    if data.receiver_city:
        shipment.receiver_city = data.receiver_city.strip()
    if data.receiver_state:
        shipment.receiver_state = data.receiver_state.strip()
    if data.receiver_pincode:
        shipment.receiver_pincode = data.receiver_pincode.strip()
    if data.receiver_country:
        shipment.receiver_country = data.receiver_country.strip()

    shipment.receiver_address_pending = False
    shipment.updated_at = datetime.datetime.utcnow()

    # Log audit event
    audit_service.record(
        db,
        action="shipment.update_receiver_address",
        actor=actor,
        entity_type="shipment",
        entity_id=shipment.id,
        old_value=old_address,
        new_value={
            "receiver_name": shipment.receiver_name,
            "receiver_address": shipment.receiver_address,
            "receiver_city": shipment.receiver_city,
            "receiver_state": shipment.receiver_state,
            "receiver_pincode": shipment.receiver_pincode,
            "receiver_country": shipment.receiver_country,
            "receiver_phone": shipment.receiver_phone,
            "receiver_email": shipment.receiver_email,
            "receiver_address_pending": False,
        },
        reason="Admin/Ops updated receiver destination address",
    )

    db.add(TrackingEvent(
        shipment_id=shipment.id,
        status=shipment.status,
        title="Destination Address Updated",
        source="Operations",
        location=shipment.receiver_city or "Destination",
        description=f"Receiver address confirmed & updated by {actor.full_name or actor.email}.",
        timestamp=datetime.datetime.utcnow(),
    ))

    db.commit()
    db.refresh(shipment)
    return shipment


def update_sender_address(
    db: Session,
    shipment_id: int,
    data: SenderAddressUpdate,
    actor: User,
    tenant_id: Optional[int] = None,
) -> Shipment:
    """Admin / Ops fulfillment: update or complete the pickup (sender) address."""
    q = db.query(Shipment).filter(Shipment.id == shipment_id)
    if tenant_id is not None and actor.role != "superadmin":
        q = q.filter(Shipment.tenant_id == tenant_id)
    shipment = q.first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")

    old_address = {
        "sender_name": shipment.sender_name,
        "sender_address": shipment.sender_address,
        "sender_city": shipment.sender_city,
        "sender_state": shipment.sender_state,
        "sender_pincode": shipment.sender_pincode,
        "sender_phone": shipment.sender_phone,
        "sender_email": shipment.sender_email,
        "sender_address_pending": shipment.sender_address_pending,
    }

    if data.sender_name:
        shipment.sender_name = data.sender_name.strip()
    if data.sender_phone is not None:
        shipment.sender_phone = data.sender_phone.strip() if data.sender_phone else None
    if data.sender_email is not None:
        shipment.sender_email = data.sender_email.strip() if data.sender_email else None
    if data.sender_address:
        shipment.sender_address = data.sender_address.strip()
    if data.sender_city:
        shipment.sender_city = data.sender_city.strip()
    if data.sender_state:
        shipment.sender_state = data.sender_state.strip()
    if data.sender_pincode:
        shipment.sender_pincode = data.sender_pincode.strip()

    shipment.sender_address_pending = False
    shipment.updated_at = datetime.datetime.utcnow()

    audit_service.record(
        db,
        action="shipment.update_sender_address",
        actor=actor,
        entity_type="shipment",
        entity_id=shipment.id,
        old_value=old_address,
        new_value={
            "sender_name": shipment.sender_name,
            "sender_address": shipment.sender_address,
            "sender_city": shipment.sender_city,
            "sender_state": shipment.sender_state,
            "sender_pincode": shipment.sender_pincode,
            "sender_phone": shipment.sender_phone,
            "sender_email": shipment.sender_email,
            "sender_address_pending": False,
        },
        reason="Admin/Ops updated sender pickup address",
    )

    db.add(TrackingEvent(
        shipment_id=shipment.id,
        status=shipment.status,
        title="Pickup Address Updated",
        source="Operations",
        location=shipment.sender_city or "Origin",
        description=f"Sender address confirmed & updated by {actor.full_name or actor.email}.",
        timestamp=datetime.datetime.utcnow(),
    ))

    db.commit()
    db.refresh(shipment)
    return shipment


def record_cash_balance_payment(
    db: Session,
    shipment_id: int,
    amount: float,
    actor: User,
    tenant_id: Optional[int] = None,
    notes: Optional[str] = None,
) -> Shipment:
    """Staff-recorded settlement of a shipment's outstanding balance_due, collected
    in cash (at delivery, pickup, or over the counter) rather than online.

    Mirrors vendor_bill_service.record_bill_payment's overpayment guard — a cash
    collection cannot exceed what's actually owed, so a fat-fingered amount can't
    silently push balance_due negative.
    """
    from app.models.shipment_balance_payment import ShipmentBalancePayment

    q = db.query(Shipment).filter(Shipment.id == shipment_id)
    if tenant_id is not None and actor.role != "superadmin":
        q = q.filter(Shipment.tenant_id == tenant_id)
    shipment = q.first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")

    balance = round(float(shipment.balance_due or 0.0), 2)
    if balance <= 0:
        raise HTTPException(status_code=400, detail="No outstanding balance on this shipment.")

    amt = round(float(amount), 2)
    if amt <= 0:
        raise HTTPException(status_code=400, detail="Amount must be greater than zero.")
    if amt > balance + 0.01:
        raise HTTPException(
            status_code=400,
            detail=f"Amount ({amt}) exceeds the outstanding balance of {balance} on this shipment.",
        )

    db.add(ShipmentBalancePayment(
        shipment_id=shipment.id,
        amount=amt,
        method="cash",
        status="paid",
        recorded_by_user_id=actor.id,
        notes=notes,
        paid_at=datetime.datetime.utcnow(),
    ))
    shipment.balance_due = round(max(0.0, balance - amt), 2)

    db.add(TrackingEvent(
        shipment_id=shipment.id,
        status=shipment.status,
        title="Balance Payment Received",
        source="Operations",
        location=shipment.receiver_city or shipment.sender_city or "India",
        description=f"₹{amt:,.2f} collected in cash by {actor.full_name or actor.email}.",
        timestamp=datetime.datetime.utcnow(),
    ))

    db.commit()
    db.refresh(shipment)
    return shipment


