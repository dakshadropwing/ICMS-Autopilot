import datetime
import json
import logging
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
from app.models.hub import Hub
from app.schemas.shipment import ShipmentCreate, ShipmentOut, ReceiverAddressUpdate, SenderAddressUpdate
from app.schemas.pricing import PricingRequest, BoxDim
from app.schemas.tracking import (
    PublicNdr,
    PublicReleaseGate,
    PublicTrackingEvent,
    PublicTrackingOut,
)
from app.services import notification_service, audit_service
from app.services.pricing_service import calculate_pricing, select_courier_option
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


def evaluate_coupon(db: Session, code: str, subtotal: float, tenant_id: Optional[int] = None, customer_id: Optional[int] = None, lock_row: bool = True):
    """Validate a coupon and compute its discount WITHOUT consuming it.

    Kept separate from `_redeem_coupon` so a caller can price a basket with the
    discount applied (the pricing engine itself ignores `coupon_code`) without
    incrementing the usage counter — that happens once, at booking.

    Returns (coupon, discount_amount) or (None, 0.0). Raises 422 when the coupon
    is invalid/expired/exhausted.
    """
    if not code:
        return None, 0.0

    q = (
        db.query(Coupon)
        .filter(Coupon.code == code.strip().upper(), Coupon.is_active.is_(True))
    )
    if tenant_id is not None:
        q = q.filter((Coupon.tenant_id == tenant_id) | (Coupon.tenant_id.is_(None)))
    if lock_row:
        q = q.with_for_update(nowait=False)
    coupon = q.first()
    if not coupon:
        raise HTTPException(status_code=422, detail="Invalid coupon code.")
    if getattr(coupon, "archived_at", None) is not None or (getattr(coupon, "lifecycle_status", None) or "").lower() in ("draft", "pending_approval", "disabled", "archived"):
        raise HTTPException(status_code=422, detail="This promo campaign is not currently active.")
    now = datetime.datetime.utcnow()
    if coupon.valid_from and coupon.valid_from.replace(tzinfo=None) > now:
        raise HTTPException(status_code=422, detail="This coupon is not valid yet.")
    if coupon.valid_until and coupon.valid_until.replace(tzinfo=None) < now:
        raise HTTPException(status_code=422, detail="This coupon has expired.")
    if coupon.max_uses and coupon.usage_count >= coupon.max_uses:
        raise HTTPException(status_code=422, detail="This coupon is fully redeemed.")
    budget_cap = getattr(coupon, "campaign_budget", None)
    budget_used = float(getattr(coupon, "budget_spent", 0.0) or 0.0)
    if budget_cap is not None and budget_used >= float(budget_cap):
        raise HTTPException(status_code=422, detail="This campaign budget has been exhausted.")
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

    # Student promo code verification check
    eligible = (getattr(coupon, "eligible_for", None) or "").strip().lower()
    if ("student" in eligible or "student" in (coupon.code or "").lower()) and customer_id is not None:
        from app.models.user import User
        from app.api.coupons import is_student_email
        cust = db.query(User).filter(User.id == customer_id).first()
        if cust and cust.email and not is_student_email(cust.email):
            raise HTTPException(
                status_code=422,
                detail="This promo code is restricted to students with an official academic email (.edu, .ac.in, etc.)."
            )

    if (coupon.discount_type or "percentage") == "percentage":
        discount = subtotal * (coupon.discount_value / 100.0)
    else:
        discount = coupon.discount_value
    if coupon.max_discount_amount:
        discount = min(discount, coupon.max_discount_amount)
    if budget_cap is not None:
        discount = min(discount, max(0.0, float(budget_cap) - budget_used))
    discount = round(min(discount, subtotal), 2)
    return coupon, discount


def _redeem_coupon(db: Session, code: str, subtotal: float, tenant_id: Optional[int] = None, customer_id: Optional[int] = None):
    """Validate and CONSUME a coupon (increments `usage_count`).

    Tenant-scoped, enforces the global and per-customer caps. The redemption
    ledger row is written by the caller once the shipment id exists.

    Returns (code, discount_amount, coupon_id) or (None, 0.0, None).
    """
    coupon, discount = evaluate_coupon(
        db, code, subtotal, tenant_id=tenant_id, customer_id=customer_id, lock_row=True,
    )
    if coupon is None:
        return None, 0.0, None
    coupon.usage_count = (coupon.usage_count or 0) + 1
    if hasattr(coupon, "budget_spent"):
        coupon.budget_spent = round(float(getattr(coupon, "budget_spent", 0.0) or 0.0) + float(discount or 0.0), 2)
    return coupon.code, discount, coupon.id


def build_pricing_request(
    req: ShipmentCreate,
    customer_id: Optional[int] = None,
    pincode: Optional[str] = None,
) -> PricingRequest:
    """Build the PricingRequest for a booking — the ONE place it is derived.

    Previously this logic was inlined in `_resolve_pricing` with its own keyword
    lists for medicine/electronics, no `is_food_herbal` at all, and a hardcoded
    `declared_value=0.0`. That made the booking re-price disagree with the quote
    the customer approved (the quote included 1.5% insurance on the declared
    value; the booking silently dropped it).

    Category flags are intentionally NOT re-derived here: `category` is passed
    through and the pricing engine's own `_is_medicine` / `_is_electronics` /
    `_is_food_herbal` / `_is_commercial` helpers derive them, so there is exactly
    one keyword list in the system instead of three.
    """
    return PricingRequest(
        destination_country=req.receiver_country,
        destination_postal_code=(pincode if pincode is not None else (req.receiver_pincode or "").strip()) or "",
        boxes=req.boxes,
        actual_weight=req.actual_weight,
        length=req.length,
        width=req.width,
        height=req.height,
        category=req.category,
        # The engine ORs these with its category keywords; passing the raw
        # category is enough and keeps quote/booking consistent.
        declared_value=float(req.declared_value or 0.0),
        customer_id=customer_id,
    )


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
    if coupon and hasattr(coupon, "budget_spent"):
        coupon.budget_spent = round(max(0.0, float(getattr(coupon, "budget_spent", 0.0) or 0.0) - float(red.discount_amount or 0.0)), 2)
    db.delete(red)


def _resolve_pricing(
    req: ShipmentCreate,
    db: Session,
    customer_id: int = None,
    tenant_id: Optional[int] = None,
    allow_admin_carrier_override: bool = False,
):
    """Compute the authoritative price for a booking, server-side.

    Enforces mandatory postal code validation and calculates volumetric/chargeable
    weights and remote/medicine/electronics surcharges. Also resolves 3PL carrier
    routing and assignment status according to pricing config.

    IMPORTANT: We intentionally do NOT fall back to hardcoded postal codes when the
    customer didn't supply one. The live quote on the book page sends an empty
    postal code in that case, resolving pricing via country-level zone only.
    Using a fallback postcode here would match a POSTCODE_PREFIX zone with
    different slabs — producing a price mismatch vs what the customer saw.
    """
    from app.services.postal_verification_service import verify_postal_code
    from app.services.pricing_service import get_pricing_config

    pincode = (req.receiver_pincode or "").strip() or None

    if pincode:
        postal_res = verify_postal_code(req.receiver_country, pincode)
        if not postal_res.get("is_valid", False):
            raise HTTPException(
                status_code=400,
                detail=postal_res.get("message", "Invalid destination Postal/ZIP code format."),
            )

    pricing_req = build_pricing_request(req, customer_id=customer_id, pincode=pincode)
    quote = calculate_pricing(pricing_req, db, tenant_id=tenant_id)

    if not quote.options:
        raise HTTPException(
            status_code=422,
            detail=(
                f"No courier service is available for {req.receiver_country} "
                f"at {req.actual_weight} kg."
            ),
        )

    # Resolve exactly the vendor/service shown by the quote. Tier-only selection
    # remains supported for legacy clients.
    chosen, matched = select_courier_option(
        quote.options,
        courier_name=req.courier_name,
        service_name=req.service_name,
        service_tier=req.service_tier,
        carrier_code=req.carrier_code,
    )
    if not matched or chosen is None:
        raise HTTPException(
            status_code=422,
            detail=(
                "The selected vendor and service are no longer available for this route and weight. "
                "Refresh the quote and choose an available option."
            ),
        )

    # 3PL Carrier Assignment Policy
    cfg = get_pricing_config(db, tenant_id=tenant_id)
    from app.services.vendor_assignment_service import auto_assignment_opted_in
    configured_mode = (getattr(cfg, "carrier_assignment_mode", None) or "auto").strip().lower()
    # Manual unless a tenant's "auto" is backed by the platform opt-in flag (off by default).
    assign_mode = "auto" if auto_assignment_opted_in(configured_mode) else "manual"

    resolved_service_tier = chosen.service_tier or req.service_tier or "STANDARD"
    recommended_carrier_code = chosen.carrier_code
    recommended_courier_name = chosen.courier_name

    admin_carrier_override = (
        allow_admin_carrier_override
        and req.carrier_code
        and req.carrier_code.strip().upper() not in {"UNIEX", "UNIEX EXPRESS", "PLATFORM", "PORTAL", "SELF", "AUTO", "NONE", "NULL"}
        and req.carrier_code.strip().upper() not in {"ECONOMY", "STANDARD", "EXPRESS", "ECONOMY SAVER", "STANDARD AIR", "EXPRESS PRIORITY"}
    )
    if admin_carrier_override:
        # Staff explicitly assigned this vendor in the admin booking flow.
        carrier_code = req.carrier_code
        courier_name = chosen.courier_name
        assignment_status = "admin_assigned"
    else:
        # Manual assignment only: all bookings remain pending for admin review.
        # Auto-assignment is completely disabled across the platform.
        carrier_code = None
        courier_name = "Pending Admin Assignment"
        assignment_status = "pending_admin_approval"

    return {
        "courier_name": courier_name,
        "service_name": chosen.service_name,
        "service_tier": resolved_service_tier,
        "carrier_code": carrier_code,
        "recommended_carrier_code": recommended_carrier_code,
        "recommended_courier_name": recommended_courier_name,
        "carrier_assignment_status": assignment_status,
        "base_price": chosen.base_rate,
        "fuel_surcharge": chosen.fuel_surcharge,
        "remote_surcharge": chosen.remote_area_surcharge,
        "medicine_surcharge": chosen.medicine_surcharge,
        "electronics_surcharge": chosen.electronics_surcharge,
        "is_remote": quote.is_remote,
        "gst": chosen.gst,
        "total_price": chosen.total,
        "estimated_days": chosen.estimated_days,
        "vol_weight": quote.volumetric_weight,
        "chargeable_weight": quote.chargeable_weight,
    }


import math
from app.services.address_validation_service import validate_address


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate the great-circle distance between two points on the Earth in kilometers."""
    R = 6371.0  # Earth radius in km
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)
    a = math.sin(delta_phi / 2.0) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2.0) ** 2
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return R * c


def _is_suspicious_input(val: str) -> bool:
    """Detect obvious script injection or database exploit strings in address fields."""
    if not val:
        return False
    low = val.lower()
    patterns = ["<script", "javascript:", "onload=", "onerror=", "--", ";drop ", "exec(", "union select"]
    return any(p in low for p in patterns)


def validate_customer_receiver_address(req: ShipmentCreate) -> None:
    """Enforce a complete, deliverable receiver address for self-service bookings.
    If receiver_address_pending is True, skip detailed street address/phone validation
    as it will be fulfilled by Ops.
    """
    if getattr(req, "receiver_address_pending", False):
        return

    errors = []
    addr_str = (req.receiver_address or "").strip()
    if not addr_str or len(addr_str) < 5:
        errors.append("receiver_address (full street address) is required.")
    elif len(addr_str) > 250:
        errors.append("receiver_address exceeds maximum length of 250 characters.")
    elif _is_suspicious_input(addr_str):
        errors.append("receiver_address contains invalid or prohibited characters.")

    city_str = (req.receiver_city or "").strip()
    if not city_str or len(city_str) < 2:
        errors.append("receiver_city is required.")
    elif len(city_str) > 100 or _is_suspicious_input(city_str):
        errors.append("receiver_city format is invalid.")

    state_str = (req.receiver_state or "").strip()
    if not state_str or len(state_str) < 2:
        if city_str and len(city_str) >= 2:
            req.receiver_state = city_str
        else:
            errors.append("receiver_state is required.")
    elif len(state_str) > 100 or _is_suspicious_input(state_str):
        errors.append("receiver_state format is invalid.")

    phone_str = (req.receiver_phone or "").strip()
    if not phone_str or len(phone_str) < 5:
        errors.append("receiver_phone is required.")
    elif len(phone_str) > 25:
        errors.append("receiver_phone exceeds maximum length of 25 characters.")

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

    # Geocode & validate address with Google Maps / OpenStreetMap fallback
    val_res = validate_address(
        address_line1=addr_str,
        city=req.receiver_city or "",
        state=req.receiver_state or "",
        postal_code=pincode,
        country=req.receiver_country or "",
    )
    if not val_res.get("is_valid", False):
        raise HTTPException(status_code=422, detail=val_res.get("message", "Could not verify receiver address."))

    if req.receiver_lat is None and val_res.get("latitude") is not None:
        req.receiver_lat = val_res.get("latitude")
    if req.receiver_lng is None and val_res.get("longitude") is not None:
        req.receiver_lng = val_res.get("longitude")


def validate_customer_sender_address(req: ShipmentCreate) -> None:
    """Enforce a complete pickup (sender) address for self-service bookings.
    If sender_address_pending is True, skip detailed address/phone validation
    as it will be fulfilled by Ops.
    """
    if getattr(req, "sender_address_pending", False):
        return

    errors = []
    addr_str = (req.sender_address or "").strip()
    if not addr_str or len(addr_str) < 5:
        errors.append("sender_address (full street address) is required.")
    elif len(addr_str) > 250:
        errors.append("sender_address exceeds maximum length of 250 characters.")
    elif _is_suspicious_input(addr_str):
        errors.append("sender_address contains invalid or prohibited characters.")

    city_str = (req.sender_city or "").strip()
    if not city_str or len(city_str) < 2:
        errors.append("sender_city is required.")
    elif len(city_str) > 100 or _is_suspicious_input(city_str):
        errors.append("sender_city format is invalid.")

    state_str = (req.sender_state or "").strip()
    if not state_str or len(state_str) < 2:
        if city_str and len(city_str) >= 2:
            req.sender_state = city_str
        else:
            errors.append("sender_state is required.")
    elif len(state_str) > 100 or _is_suspicious_input(state_str):
        errors.append("sender_state format is invalid.")

    phone_str = (req.sender_phone or "").strip()
    if not phone_str or len(phone_str) < 5:
        errors.append("sender_phone is required.")
    elif len(phone_str) > 25:
        errors.append("sender_phone exceeds maximum length of 25 characters.")

    pincode = (req.sender_pincode or "").strip()
    if not pincode:
        errors.append("sender_pincode is required.")
    elif not re.fullmatch(r"\d{6}", pincode):
        errors.append("sender_pincode must be a valid 6-digit Indian PIN code.")

    if errors:
        raise HTTPException(status_code=422, detail=" ".join(errors))

    # Authoritative geocode & address resolution
    val_res = validate_address(
        address_line1=addr_str,
        city=req.sender_city or "",
        state=req.sender_state or "",
        postal_code=pincode,
        country="India",
    )
    if not val_res.get("is_valid", False):
        raise HTTPException(status_code=422, detail=val_res.get("message", "Could not verify sender pickup address."))

    if req.sender_lat is None and val_res.get("latitude") is not None:
        req.sender_lat = val_res.get("latitude")
    if req.sender_lng is None and val_res.get("longitude") is not None:
        req.sender_lng = val_res.get("longitude")


def route_shipment_to_hub(db: Session, shipment: Shipment) -> Optional[Hub]:
    """Tier 1: Pincode-to-Hub Routing.

    Evaluates origin pincode against active hubs:
    1. Exact match on Hub.pincode
    2. Comma-separated list match on Hub.serviceable_pincodes
    3. Fallback: If no hub has configured serviceable_pincodes, allows regional prefix/city match.

    If matched:
      - Sets shipment.hub_id = hub.id
      - Adds TrackingEvent(title="HUB_ALLOCATED")
      - Returns the matched Hub
    If no match:
      - Sets shipment.hub_id = None
      - Returns None
    """
    pincode_clean = (shipment.sender_pincode or "").strip()
    if not pincode_clean:
        return None

    # Query active hubs for the tenant
    hub_q = db.query(Hub).filter(Hub.is_active.is_(True))
    if shipment.tenant_id is not None:
        hub_q = hub_q.filter((Hub.tenant_id == shipment.tenant_id) | (Hub.tenant_id.is_(None)))
    active_hubs = hub_q.all()

    if not active_hubs:
        shipment.hub_id = None
        return None

    matched_hub = None

    # Rule 1 & 2: Explicit pincode or serviceable_pincodes match
    for h in active_hubs:
        hub_pin = (h.pincode or "").strip()
        if hub_pin and hub_pin == pincode_clean:
            matched_hub = h
            break
        if h.serviceable_pincodes:
            serv = [p.strip() for p in h.serviceable_pincodes.split(",") if p.strip()]
            if pincode_clean in serv:
                matched_hub = h
                break

    # Rule 3: If no explicit match, check if any hub in the tenant has configured serviceable_pincodes.
    # If any hub has configured serviceable_pincodes, coverage is strictly geofenced: unlisted pincodes have NO hub.
    any_has_serviceable = any(bool(h.serviceable_pincodes and h.serviceable_pincodes.strip()) for h in active_hubs)
    if not matched_hub and not any_has_serviceable:
        for h in active_hubs:
            hub_pin = (h.pincode or "").strip()
            city_match = (h.city or "").strip().lower() == (shipment.sender_city or "").strip().lower()
            if (hub_pin and len(pincode_clean) >= 3 and hub_pin[:3] == pincode_clean[:3]) and city_match:
                matched_hub = h
                break

    if matched_hub:
        shipment.hub_id = matched_hub.id
        existing_event = (
            db.query(TrackingEvent)
            .filter(
                TrackingEvent.shipment_id == shipment.id,
                TrackingEvent.title == "HUB_ALLOCATED",
            )
            .first()
        )
        if not existing_event:
            db.add(TrackingEvent(
                shipment_id=shipment.id,
                status=shipment.status or "booked",
                title="HUB_ALLOCATED",
                source="System (Hub Routing)",
                location=matched_hub.city or shipment.sender_city or "India",
                description=f"Shipment routed to {matched_hub.name} based on pincode {pincode_clean}.",
                timestamp=datetime.datetime.utcnow(),
            ))
        return matched_hub
    else:
        shipment.hub_id = None
        return None


def assign_rider_for_hub(db: Session, hub: Hub, shipment: Shipment, force: bool = False) -> Optional[User]:
    """Assigns the optimal on-duty pickup executive belonging to the specified hub."""
    if shipment.assigned_rider_id and not force:
        return db.query(User).filter(User.id == shipment.assigned_rider_id).first()

    from app.services.status_guard import is_shipment_address_pending, is_shipment_payment_pending
    from app.services.kyc_helper import is_shipment_kyc_completed

    addr_pending, addr_reason = is_shipment_address_pending(shipment)
    if addr_pending:
        shipment.assignment_pending_reason = addr_reason or "Address details required before rider assignment"
        return None

    if not is_shipment_kyc_completed(db, shipment):
        shipment.assignment_pending_reason = "Customer KYC verification required before rider assignment"
        return None

    pay_pending, pay_reason = is_shipment_payment_pending(shipment, "pickup_assigned")
    if pay_pending:
        shipment.assignment_pending_reason = pay_reason or "Payment required before rider assignment"
        return None

    # Geocode sender if needed
    if (shipment.sender_lat is None or shipment.sender_lng is None) and shipment.sender_address and shipment.sender_pincode:
        try:
            val_res = validate_address(
                address_line1=shipment.sender_address,
                city=shipment.sender_city or "",
                state=shipment.sender_state or "",
                postal_code=shipment.sender_pincode,
                country="India",
            )
            if val_res.get("latitude") is not None:
                shipment.sender_lat = val_res.get("latitude")
            if val_res.get("longitude") is not None:
                shipment.sender_lng = val_res.get("longitude")
        except Exception:
            pass

    # Query active, on-duty riders belonging to this hub
    rider_q = db.query(User).filter(
        User.role == "pickup_executive",
        User.is_active.is_(True),
        User.is_on_duty.is_(True),
        User.hub_id == hub.id,
    )
    if shipment.tenant_id is not None:
        rider_q = rider_q.filter((User.tenant_id == shipment.tenant_id) | (User.tenant_id.is_(None)))
    execs = rider_q.all()

    if not execs:
        shipment.assignment_pending_reason = f"No available pickup executive on duty in {hub.name}"
        return None

    open_statuses = ["pickup_assigned", "assigned", "driver_assigned"]
    today_start = datetime.datetime.combine(datetime.date.today(), datetime.time.min)

    load_counts = dict(
        db.query(Shipment.assigned_rider_id, func.count(Shipment.id))
        .filter(
            Shipment.assigned_rider_id.in_([e.id for e in execs]),
            Shipment.status.in_(open_statuses),
        )
        .group_by(Shipment.assigned_rider_id)
        .all()
    )

    today_counts = dict(
        db.query(Shipment.assigned_rider_id, func.count(Shipment.id))
        .filter(
            Shipment.assigned_rider_id.in_([e.id for e in execs]),
            Shipment.assigned_at >= today_start,
        )
        .group_by(Shipment.assigned_rider_id)
        .all()
    )

    def rider_sort_key(r: User):
        open_c = load_counts.get(r.id, 0)
        r_dist = 999999.0
        if (
            r.current_lat is not None
            and r.current_lng is not None
            and shipment.sender_lat is not None
            and shipment.sender_lng is not None
        ):
            r_dist = _haversine_km(shipment.sender_lat, shipment.sender_lng, r.current_lat, r.current_lng)
        today_c = today_counts.get(r.id, 0)
        return (open_c, r_dist, today_c, r.id)

    best_rider = min(execs, key=rider_sort_key)
    shipment.assigned_rider_id = best_rider.id
    shipment.assigned_at = datetime.datetime.utcnow()
    shipment.status = "pickup_assigned"
    shipment.hub_id = hub.id
    shipment.assignment_pending_reason = None

    db.add(TrackingEvent(
        shipment_id=shipment.id,
        status="pickup_assigned",
        title="Pickup Executive Assigned",
        source="System (Auto-Assign)",
        location=hub.city or shipment.sender_city or "India",
        description=f"Automatically assigned to {best_rider.full_name or best_rider.email} at {hub.name} based on workload and proximity.",
        timestamp=datetime.datetime.utcnow(),
    ))

    try:
        from app.services.notification_service import send_rider_assigned_notification
        send_rider_assigned_notification(shipment.sender_phone, shipment.booking_number, best_rider.full_name or "Rider", best_rider.phone, tenant_id=shipment.tenant_id)
    except Exception:
        pass

    return best_rider


def assign_rider_proximity_fallback(db: Session, shipment: Shipment, force: bool = False) -> Optional[User]:
    """Tier 2: Fallback Proximity Rider Assignment.

    Triggered when no physical hub covers the shipment's origin pincode.
    Bypasses hub allocation (hub_id=None) and assigns the nearest available, on-duty rider
    based on geographic coordinates (Haversine formula).
    """
    if shipment.assigned_rider_id and not force:
        return db.query(User).filter(User.id == shipment.assigned_rider_id).first()

    from app.services.status_guard import is_shipment_address_pending, is_shipment_payment_pending
    from app.services.kyc_helper import is_shipment_kyc_completed

    addr_pending, addr_reason = is_shipment_address_pending(shipment)
    if addr_pending:
        shipment.assignment_pending_reason = addr_reason or "Address details required before rider assignment"
        return None

    if not is_shipment_kyc_completed(db, shipment):
        shipment.assignment_pending_reason = "Customer KYC verification required before rider assignment"
        return None

    pay_pending, pay_reason = is_shipment_payment_pending(shipment, "pickup_assigned")
    if pay_pending:
        shipment.assignment_pending_reason = pay_reason or "Payment required before rider assignment"
        return None

    # Geocode sender if coordinates are missing
    if (shipment.sender_lat is None or shipment.sender_lng is None) and shipment.sender_address and shipment.sender_pincode:
        try:
            val_res = validate_address(
                address_line1=shipment.sender_address,
                city=shipment.sender_city or "",
                state=shipment.sender_state or "",
                postal_code=shipment.sender_pincode,
                country="India",
            )
            if val_res.get("latitude") is not None:
                shipment.sender_lat = val_res.get("latitude")
            if val_res.get("longitude") is not None:
                shipment.sender_lng = val_res.get("longitude")
        except Exception:
            pass

    # Query active, on-duty pickup executives across the platform
    rider_q = db.query(User).filter(
        User.role == "pickup_executive",
        User.is_active.is_(True),
        User.is_on_duty.is_(True),
    )
    if shipment.tenant_id is not None:
        rider_q = rider_q.filter((User.tenant_id == shipment.tenant_id) | (User.tenant_id.is_(None)))
    eligible_riders = rider_q.all()

    if not eligible_riders:
        shipment.hub_id = None
        shipment.status = "booked"
        shipment.assignment_pending_reason = "No hub covers pincode and no nearby riders available"
        db.add(TrackingEvent(
            shipment_id=shipment.id,
            status="booked",
            title="Pickup Assignment Pending",
            source="System (Proximity Fallback)",
            location=shipment.sender_city or "India",
            description="No hub covers pincode and no nearby riders available.",
            timestamp=datetime.datetime.utcnow(),
        ))
        return None

    open_statuses = ["pickup_assigned", "assigned", "driver_assigned"]
    today_start = datetime.datetime.combine(datetime.date.today(), datetime.time.min)

    load_counts = dict(
        db.query(Shipment.assigned_rider_id, func.count(Shipment.id))
        .filter(
            Shipment.assigned_rider_id.in_([r.id for r in eligible_riders]),
            Shipment.status.in_(open_statuses),
        )
        .group_by(Shipment.assigned_rider_id)
        .all()
    )

    today_counts = dict(
        db.query(Shipment.assigned_rider_id, func.count(Shipment.id))
        .filter(
            Shipment.assigned_rider_id.in_([r.id for r in eligible_riders]),
            Shipment.assigned_at >= today_start,
        )
        .group_by(Shipment.assigned_rider_id)
        .all()
    )

    def proximity_key(r: User):
        open_c = load_counts.get(r.id, 0)
        dist = 999999.0
        if (
            r.current_lat is not None
            and r.current_lng is not None
            and shipment.sender_lat is not None
            and shipment.sender_lng is not None
        ):
            dist = _haversine_km(shipment.sender_lat, shipment.sender_lng, r.current_lat, r.current_lng)
        today_c = today_counts.get(r.id, 0)
        return (open_c, dist, today_c, r.id)

    best_rider = min(eligible_riders, key=proximity_key)

    shipment.hub_id = None
    shipment.assigned_rider_id = best_rider.id
    shipment.assigned_at = datetime.datetime.utcnow()
    shipment.status = "pickup_assigned"
    shipment.assignment_pending_reason = None

    db.add(TrackingEvent(
        shipment_id=shipment.id,
        status="pickup_assigned",
        title="Pickup Executive Assigned",
        source="System (Proximity Fallback)",
        location=shipment.sender_city or "India",
        description=f"Assigned to {best_rider.full_name or best_rider.email} via proximity fallback (no hub covers pincode {shipment.sender_pincode}).",
        timestamp=datetime.datetime.utcnow(),
    ))

    try:
        from app.services.notification_service import send_rider_assigned_notification
        send_rider_assigned_notification(shipment.sender_phone, shipment.booking_number, best_rider.full_name or "Rider", best_rider.phone, tenant_id=shipment.tenant_id)
    except Exception:
        pass

    return best_rider


def auto_assign_pickup(db: Session, shipment: Shipment, force: bool = False) -> Optional[User]:
    """Run UX-53 routing, then audit any hub / pickup-executive change (the UX-118 alert check is queued inside routing).

    Routing is only complete here, after hub routing, rider assignment and the proximity
    fallback have all had their say, so this is the single point where "no hub and no rider"
    means unassigned (earlier flushes can briefly hold a half-routed state).
    """
    from app.services import assignment_alert_service

    before = assignment_alert_service.snapshot_assignment(shipment)
    rider = _route_and_assign_pickup(db, shipment, force=force)
    assignment_alert_service.record_assignment_change(db, shipment, before, "routing")
    return rider


def _route_and_assign_pickup(db: Session, shipment: Shipment, force: bool = False) -> Optional[User]:
    """Unified two-tier routing and dispatch entry point:
    1. Tier 1: Pincode-to-Hub Routing via route_shipment_to_hub.
       - If Hub found:
         * If hub.dispatch_mode == 'manual': retains in hub queue for Hub Manager manual assignment.
         * If hub.dispatch_mode == 'automated': runs assign_rider_for_hub.
         * If automated assignment finds no rider in hub, attempts proximity fallback.
    2. Tier 2: Fallback Proximity Rider Assignment via assign_rider_proximity_fallback.
       - If no hub covers pincode, bypasses hub allocation (hub_id=None).
       - Selects nearest on-duty rider by geographic coordinates (Haversine).
    """
    if shipment.assigned_rider_id and not force:
        return db.query(User).filter(User.id == shipment.assigned_rider_id).first()

    # UX-118: once this routing commits, alert admins if it left the shipment
    # with neither a hub nor a pickup executive.
    from app.services.assignment_alert_service import queue_assignment_check
    queue_assignment_check(db, shipment, source="routing")

    # Step 1: Pincode-to-Hub Routing
    hub = route_shipment_to_hub(db, shipment)

    if hub:
        mode = getattr(hub, "dispatch_mode", "automated") or "automated"
        if mode == "manual":
            # Retain in hub queue for Hub Manager manual assignment
            shipment.hub_id = hub.id
            shipment.assigned_rider_id = None
            shipment.status = "booked"
            shipment.assignment_pending_reason = f"Awaiting Hub Manager manual rider assignment for {hub.name}"

            # Notify Hub Manager(s) of this hub
            hub_mgrs = db.query(User).filter(
                User.hub_id == hub.id,
                User.role == "hub_manager",
                User.is_active.is_(True),
            ).all()
            for mgr in hub_mgrs:
                db.add(Notification(
                    user_id=mgr.id,
                    title="New Unassigned Shipment at Hub",
                    message=f"Shipment {shipment.booking_number} routed to {hub.name} awaits manual rider dispatch.",
                    type="shipment",
                    reference_id=shipment.booking_number,
                ))
            return None
        else:
            # Automated mode within hub
            rider = assign_rider_for_hub(db, hub, shipment, force=force)
            if rider:
                return rider
            # Fallback to nearest proximity rider if hub has no on-duty riders
            fallback_rider = assign_rider_proximity_fallback(db, shipment, force=force)
            if fallback_rider:
                shipment.hub_id = hub.id
                return fallback_rider
            shipment.hub_id = hub.id
            shipment.assignment_pending_reason = f"No available pickup executive on duty in {hub.name} or nearby"
            return None
    else:
        # Step 2: Fallback Proximity Rider Assignment (No Hub covers pincode)
        return assign_rider_proximity_fallback(db, shipment, force=force)


def create_shipment(
    db: Session,
    req: ShipmentCreate,
    customer_id: int,
    tenant_id: int,
    allow_admin_carrier_override: bool = False,
    auto_assign: bool = True,
) -> ShipmentOut:
    # Price, surcharges, and weights are computed server-side — never taken from
    # the client. `build_pricing_request` (used by _resolve_pricing) is the single
    # place the booking's pricing inputs are derived, so this re-price matches the
    # quote the customer was shown as long as the same inputs were quoted.
    p_info = _resolve_pricing(
        req,
        db,
        customer_id=customer_id,
        tenant_id=tenant_id,
        allow_admin_carrier_override=allow_admin_carrier_override,
    )
    courier_name = p_info["courier_name"]
    service_name = p_info["service_name"]
    service_tier = p_info["service_tier"]
    carrier_code = p_info["carrier_code"]
    recommended_carrier_code = p_info["recommended_carrier_code"]
    recommended_courier_name = p_info["recommended_courier_name"]
    carrier_assignment_status = p_info["carrier_assignment_status"]
    base_price = p_info["base_price"]
    fuel_surcharge = p_info["fuel_surcharge"]
    remote_surcharge = p_info["remote_surcharge"]
    medicine_surcharge = p_info["medicine_surcharge"]
    electronics_surcharge = p_info["electronics_surcharge"]
    is_remote = p_info["is_remote"]
    gst = p_info["gst"]
    total_price = p_info["total_price"]
    estimated_days = p_info["estimated_days"]
    vol_weight = p_info["vol_weight"]
    chargeable_weight = p_info["chargeable_weight"]

    coupon_code, discount_amount, _coupon_id = _redeem_coupon(db, req.coupon_code, total_price, tenant_id=tenant_id, customer_id=customer_id)
    if discount_amount:
        total_price = round(total_price - discount_amount, 2)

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

    raw_mode = (req.payment_mode or "prepaid_online").strip().lower()
    is_cash = raw_mode in ("cash_on_pickup", "pay_on_pickup")
    is_credit = raw_mode in ("approved_credit", "credit", "monthly_credit")

    customer = db.query(User).filter(User.id == customer_id).first()
    if is_credit:
        if not customer:
            raise HTTPException(status_code=400, detail="Customer account not found for credit booking.")
        if not getattr(customer, "is_credit_approved", False):
            raise HTTPException(
                status_code=400,
                detail="Customer does not have an approved monthly credit facility. Please contact administration or choose another payment method."
            )
        expiry = getattr(customer, "credit_expiry", None)
        if expiry and expiry < datetime.datetime.utcnow():
            raise HTTPException(
                status_code=400,
                detail=f"Customer credit facility expired on {expiry.strftime('%Y-%m-%d')}. Credit bookings cannot be placed until the account is renewed."
            )
        limit = float(getattr(customer, "credit_limit", 0.0) or 0.0)
        used = float(getattr(customer, "credit_used", 0.0) or 0.0)
        available = max(0.0, round(limit - used, 2))
        if total_price > available:
            raise HTTPException(
                status_code=400,
                detail=f"Credit limit exceeded. Available balance: ₹{available:,.2f}, booking total: ₹{total_price:,.2f}."
            )
        customer.credit_used = round(used + total_price, 2)

    boxes_json = req.boxes_detail
    if not boxes_json and req.boxes:
        boxes_json = json.dumps([b.model_dump() for b in req.boxes])

    item_desc = req.item_description or req.description

    shipment = Shipment(
        tenant_id=tenant_id,
        booking_number=awb_num,
        awb_number=awb_num,
        customer_id=customer_id,
        sender_name=req.sender_name or "Shipper",
        sender_phone=req.sender_phone,
        sender_email=req.sender_email,
        sender_address=req.sender_address,
        sender_pincode=req.sender_pincode,
        sender_city=req.sender_city,
        sender_state=req.sender_state,
        sender_lat=req.sender_lat,
        sender_lng=req.sender_lng,
        receiver_name=req.receiver_name or ("Consignee (Pending Ops)" if getattr(req, "receiver_address_pending", False) else "Consignee"),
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
        service_tier=service_tier,
        carrier_code=carrier_code,
        recommended_carrier_code=recommended_carrier_code,
        recommended_courier_name=recommended_courier_name,
        carrier_assignment_status=carrier_assignment_status,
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
        sender_address_pending=bool(getattr(req, "sender_address_pending", False)),
        weight_pending=bool(getattr(req, "weight_pending", False)),
        # total_price above was already computed against the estimate weight
        # (schema validator floors it at MINIMUM_ESTIMATE_WEIGHT_KG when
        # weight_pending) — freeze that as the advance so a later reprice in
        # update_shipment_measurements() has a fixed baseline to bill against,
        # rather than comparing against a total_price that's since moved.
        advance_amount=total_price if getattr(req, "weight_pending", False) else None,
        balance_due=0.0,
        status="booked" if (is_cash or is_credit) else "payment_pending",
        payment_mode="approved_credit" if is_credit else ("cash_on_pickup" if is_cash else (req.payment_mode or "prepaid_online")),
        # Credit facility bookings are immediately confirmed on credit account.
        payment_status="credit_account" if is_credit else "pending",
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

    if is_credit:
        event = TrackingEvent(
            shipment_id=shipment.id,
            status="booked",
            title="Booking Confirmed (Monthly Credit Facility)",
            source="Admin / B2B Portal",
            location="India",
            description=f"Shipment booked against approved monthly credit account. Amount ₹{total_price:,.2f} charged to ledger.",
            timestamp=datetime.datetime.utcnow(),
        )
        db.add(event)
        if auto_assign:
            auto_assign_pickup(db, shipment)

        notif = Notification(
            user_id=customer_id,
            title="Shipment Booked on Credit",
            message=f"Your booking {shipment.booking_number} with approved Monthly Credit was created successfully.",
            type="shipment",
            reference_id=shipment.booking_number,
        )
        db.add(notif)
    elif is_cash:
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
        if auto_assign:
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
                tenant_id=shipment.tenant_id,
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
        if current_user_or_id.role == "hub_manager" and getattr(current_user_or_id, "hub_id", None):
            q = q.filter(Shipment.hub_id == current_user_or_id.hub_id)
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


def resolve_shipment(db: Session, query: str, tenant_id: Optional[int] = None, allow_internal_id: bool = True) -> Optional[Shipment]:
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
    if allow_internal_id and needle.isdigit():
        return _apply_tenant(db.query(Shipment).filter(Shipment.id == int(needle))).first()
    return None


def get_public_tracking(db: Session, query: str, tenant_id: Optional[int] = None, current_user: Optional[Any] = None, include_release_gate: bool = True) -> PublicTrackingOut:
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
        release_gate=gate_out if include_release_gate else None,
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
    from app.services.pricing_service import get_pricing_config

    config = get_pricing_config(db, tenant_id=shipment.tenant_id)
    divisor = config.volumetric_divisor or 5000.0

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
            b_vol = (box.length * box.width * box.height) / divisor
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
            computed_volumetric = round((shipment.length * shipment.width * shipment.height) / divisor, 2)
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
    if booked_weight > 0 and (chargeable > booked_weight * 1.10) or shipment.weight_pending:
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
                destination_postal_code=shipment.receiver_pincode,
                boxes=boxes,
                actual_weight=shipment.actual_weight,
                length=shipment.length,
                width=shipment.width,
                height=shipment.height,
                declared_value=float(shipment.declared_value or 0),
                category=shipment.category,
                is_food_herbal=is_food,
                is_medicine=is_med,
                is_electronics=is_elec,
            )
            reprice_resp = calculate_pricing(reprice_req, db, tenant_id=shipment.tenant_id)
            # PricingResponse exposes `.options` (List[CourierOption]) and each
            # option exposes `.total` / `.base_rate`. The previous code read
            # `.carriers` / `.total_price` / `.base_price`, which raised
            # AttributeError that the outer except swallowed — so repricing NEVER
            # ran and under-declared weights were silently never re-charged.
            from app.services.pricing_service import select_courier_option
            chosen, _matched = select_courier_option(
                reprice_resp.options,
                courier_name=shipment.courier_name,
                service_name=shipment.service_name,
                service_tier=shipment.service_tier,
                carrier_code=shipment.carrier_code or shipment.recommended_carrier_code,
            )
            if chosen:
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
    "booked": {"pickup_assigned", "picked_up", "received_hub", "weight_verified", "cancelled"},
    "pending": {"pickup_assigned", "picked_up", "received_hub", "weight_verified", "cancelled", "booked", "confirmed"},
    "confirmed": {"pickup_assigned", "picked_up", "received_hub", "weight_verified", "cancelled"},
    "pickup_assigned": {"picked_up", "pickup_assigned", "received_hub", "weight_verified", "ndr", "on_hold", "cancelled"},
    "picked_up": {"received_hub", "weight_verified", "manifested", "dispatched", "in_transit", "on_hold", "ndr", "cancelled"},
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

    if shipment.receiver_address_locked and data.receiver_address_locked is not False:
        raise HTTPException(
            status_code=400,
            detail="Consignee / Receiver address is locked. Unlock the address before making modifications."
        )

    if data.receiver_address_locked is not None:
        shipment.receiver_address_locked = data.receiver_address_locked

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

    if shipment.receiver_address and shipment.receiver_pincode:
        try:
            val_res = validate_address(
                address_line1=shipment.receiver_address,
                city=shipment.receiver_city or "",
                state=shipment.receiver_state or "",
                postal_code=shipment.receiver_pincode,
                country=shipment.receiver_country or "",
            )
            if val_res.get("latitude") is not None:
                shipment.receiver_lat = val_res.get("latitude")
            if val_res.get("longitude") is not None:
                shipment.receiver_lng = val_res.get("longitude")
        except Exception:
            pass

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

    if shipment.sender_address_locked and data.sender_address_locked is not False:
        raise HTTPException(
            status_code=400,
            detail="Sender / Origin address is locked. Unlock the address before making modifications."
        )

    if data.sender_address_locked is not None:
        shipment.sender_address_locked = data.sender_address_locked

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

    if shipment.sender_address and shipment.sender_pincode:
        try:
            val_res = validate_address(
                address_line1=shipment.sender_address,
                city=shipment.sender_city or "",
                state=shipment.sender_state or "",
                postal_code=shipment.sender_pincode,
                country="India",
            )
            if val_res.get("latitude") is not None:
                shipment.sender_lat = val_res.get("latitude")
            if val_res.get("longitude") is not None:
                shipment.sender_lng = val_res.get("longitude")
        except Exception:
            pass

    shipment.sender_address_pending = False
    shipment.updated_at = datetime.datetime.utcnow()

    if shipment.status == "booked" and not shipment.assigned_rider_id:
        auto_assign_pickup(db, shipment)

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
            "sender_address_locked": shipment.sender_address_locked,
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


def set_address_lock(
    db: Session,
    shipment_id: int,
    address_type: str,
    locked: bool,
    actor: User,
    tenant_id: Optional[int] = None,
) -> Shipment:
    """Admin / Ops: lock or unlock sender/receiver addresses against modifications."""
    q = db.query(Shipment).filter(Shipment.id == shipment_id)
    if tenant_id is not None and actor.role != "superadmin":
        q = q.filter(Shipment.tenant_id == tenant_id)
    shipment = q.first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")

    target = (address_type or "").lower().strip()
    if target in ("sender", "both"):
        shipment.sender_address_locked = locked
    if target in ("receiver", "both"):
        shipment.receiver_address_locked = locked

    shipment.updated_at = datetime.datetime.utcnow()

    state_desc = "Locked" if locked else "Unlocked"
    action_type = target.capitalize()

    audit_service.record(
        db,
        action=f"shipment.address_{state_desc.lower()}",
        actor=actor,
        entity_type="shipment",
        entity_id=shipment.id,
        old_value={},
        new_value={
            "sender_address_locked": shipment.sender_address_locked,
            "receiver_address_locked": shipment.receiver_address_locked,
        },
        reason=f"{action_type} address {state_desc.lower()} by {actor.full_name or actor.email}",
    )

    db.add(TrackingEvent(
        shipment_id=shipment.id,
        status=shipment.status,
        title=f"{action_type} Address {state_desc}",
        source="Operations",
        location="Operations Desk",
        description=f"{action_type} address has been {state_desc.lower()} by {actor.full_name or actor.email}.",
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


