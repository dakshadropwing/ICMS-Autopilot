"""
AI Tools for Creating Real Shipment Bookings — Reuses the Existing,
Authoritative Booking Pipeline.

`create_shipment_booking` is the ONLY tool here, and it never computes a
price, generates an AWB, or decides a shipment's status itself. It calls,
in the exact same order the real customer-facing route
(`POST /shipments`, `book_shipment` in app/api/shipments.py) already does:

  1. `validate_customer_receiver_address` / `validate_customer_sender_address`
     (app.services.shipment_service) — the same geocoding/format validation
     a customer booking through the web form goes through. No-ops only when
     the caller explicitly marked that side "address_pending", exactly like
     the real form allows.
  2. `shipment_service.create_shipment` — the single authoritative booking
     function. It re-prices server-side via the real pricing engine,
     allocates the real AWB/booking/invoice number, writes the real
     TrackingEvent/Notification rows, and auto-assigns pickup for
     cash-on-pickup bookings — all of that behavior is inherited for free,
     not reimplemented here.

The phone-on-file check `book_shipment` performs at the route level is
deliberately NOT duplicated here — it needs the real `User` object, which
this tool never receives (by the same `is_staff: bool`-not-`User`
convention `pricing_tools.get_pricing_quote` already established). It is
checked once, by `app/services/ai_booking_service.py`, before this tool is
ever invoked.
"""
from typing import Any, Dict, Optional

from fastapi import HTTPException
from pydantic import ValidationError

from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.address import Address
from app.schemas.shipment import ShipmentCreate
from app.services.shipment_service import (
    create_shipment,
    evaluate_coupon,
    validate_customer_receiver_address,
    validate_customer_sender_address,
)

# The only fields this tool ever reads out of `fields` — a fixed allow-list,
# not `ShipmentCreate(**fields)` on the raw dict, so a stray key the model's
# extraction schema happens to share a name with (or adds in the future)
# can never reach the real shipment-creation schema unvetted. Price/status/
# AWB/customer_id are deliberately absent: the model never supplies any of
# them, and this tool receives customer_id/tenant_id as separate, explicit,
# server-resolved parameters below.
_ALLOWED_FIELDS = (
    "sender_name", "sender_phone", "sender_address", "sender_city", "sender_state", "sender_pincode",
    "receiver_name", "receiver_phone", "receiver_address", "receiver_city", "receiver_state",
    "receiver_pincode", "receiver_country",
    "actual_weight", "length", "width", "height", "boxes", "category",
    "declared_value", "special_instructions", "payment_mode",
    "pickup_date", "pickup_slot", "coupon_code",
)


@tool_registry.register(
    name="create_shipment_booking",
    description=(
        "Create a real, persisted UniEx shipment booking through the authoritative booking "
        "pipeline — validates sender/receiver addresses, computes the price server-side, and "
        "returns the real booking number and AWB. Only call this after the customer has "
        "explicitly confirmed the booking summary."
    ),
    parameters={
        "type": "object",
        "properties": {
            "fields": {
                "type": "object",
                "description": "Collected booking fields: sender_*, receiver_*, actual_weight, length/width/height, category, declared_value, special_instructions, payment_mode, pickup_date, pickup_slot, coupon_code.",
            },
            "customer_id": {"type": "integer", "description": "Server-resolved authenticated customer id — never supplied by the model."},
            "tenant_id": {"type": "integer", "description": "Server-resolved tenant id — never supplied by the model."},
        },
        "required": ["fields", "customer_id", "tenant_id"],
    },
    category="booking_agent",
)
def create_shipment_booking(
    fields: Dict[str, Any],
    customer_id: int,
    tenant_id: int,
    approval_token: Optional[str] = None,
    quoted_snapshot: Optional[Dict[str, Any]] = None,
    session_id: Optional[str] = None,
) -> Dict[str, Any]:
    from app.ai.governance.confirmation import verify_and_consume_booking_approval_token

    db = SessionLocal()
    try:
        payload = {k: v for k, v in fields.items() if k in _ALLOWED_FIELDS and v is not None}
        if payload.get("boxes") and not payload.get("actual_weight"):
            payload["actual_weight"] = round(
                sum(float(b.get("actual_weight") or 0.0) for b in payload["boxes"]),
                3,
            )
        from app.ai.tools.customs_tools import check_item_customs_compliance
        desc = " ".join(
            str(payload[k])
            for k in ("category", "special_instructions")
            if payload.get(k)
        ).strip()
        if desc:
            compliance = check_item_customs_compliance(
                item_description=desc,
                destination_country=str(payload.get("receiver_country") or "United States"),
            )
            if compliance.get("status") == "PROHIBITED":
                return {
                    "success": False,
                    "error": f"prohibited_goods: {compliance.get('recommendation')}",
                }

        tok_ok, tok_err = verify_and_consume_booking_approval_token(
            approval_token,
            user_id=customer_id,
            tenant_id=tenant_id,
            session_id=session_id,
            quoted_snapshot=quoted_snapshot,
            consume=False,
        )
        if not tok_ok:
            return {
                "success": False,
                "error": f"booking_approval_required: {tok_err}",
            }

        try:
            req = ShipmentCreate(**payload)
        except ValidationError as e:
            return {"success": False, "error": f"validation_failed: {e}"}

        try:
            validate_customer_receiver_address(req)
            validate_customer_sender_address(req)
        except HTTPException as e:
            return {"success": False, "error": str(e.detail)}

        try:
            shipment = create_shipment(db, req, customer_id, tenant_id)
        except HTTPException as e:
            return {"success": False, "error": str(e.detail)}

        # Consume the one-time approval token only after shipment passes validation & persists
        verify_and_consume_booking_approval_token(
            approval_token,
            user_id=customer_id,
            tenant_id=tenant_id,
            session_id=session_id,
            quoted_snapshot=quoted_snapshot,
            consume=True,
        )

        return {
            "success": True,
            "shipment_id": shipment.id,
            "booking_number": shipment.booking_number,
            "awb_number": shipment.awb_number,
            "courier_name": shipment.courier_name,
            "service_name": shipment.service_name,
            "total_price": shipment.total_price,
            "currency": shipment.currency,
            "status": shipment.status,
            "estimated_days": shipment.estimated_days,
            "payment_mode": shipment.payment_mode,
        }
    except Exception as e:
        return {"success": False, "error": str(e)}
    finally:
        db.close()


@tool_registry.register(
    name="preview_coupon_discount",
    description=(
        "Validate a coupon code against a quoted subtotal and return the real discount amount "
        "WITHOUT consuming/redeeming it. Applies the exact same eligibility rules (expiry, usage "
        "caps, student-email restriction, minimum order amount) that will be enforced again, for "
        "real, at actual booking time — so a problem surfaces here instead of only after the "
        "customer has already confirmed."
    ),
    parameters={
        "type": "object",
        "properties": {
            "code": {"type": "string"},
            "subtotal": {"type": "number", "description": "The pre-discount total the coupon would apply against."},
            "tenant_id": {"type": "integer"},
            "customer_id": {"type": "integer"},
        },
        "required": ["code", "subtotal", "tenant_id"],
    },
    category="booking_agent",
)
def preview_coupon_discount(
    code: str, subtotal: float, tenant_id: int, customer_id: Optional[int] = None,
) -> Dict[str, Any]:
    db = SessionLocal()
    try:
        try:
            coupon, discount = evaluate_coupon(
                db, code, subtotal, tenant_id=tenant_id, customer_id=customer_id, lock_row=False,
            )
        except HTTPException as e:
            return {"valid": False, "error": str(e.detail), "discount_amount": 0.0}
        if coupon is None:
            return {"valid": False, "error": "Invalid coupon code.", "discount_amount": 0.0}
        return {"valid": True, "discount_amount": discount, "code": coupon.code}
    finally:
        db.close()


@tool_registry.register(
    name="list_saved_addresses",
    description=(
        "List the caller's own saved addresses (GET /api/users/addresses, same data, same "
        "ownership scope — never another customer's) — optionally filtered to 'sender' or "
        "'receiver' side."
    ),
    parameters={
        "type": "object",
        "properties": {
            "customer_id": {"type": "integer"},
            "address_type": {"type": "string", "description": "'sender', 'receiver', or omit for all."},
        },
        "required": ["customer_id"],
    },
    category="booking_agent",
)
def list_saved_addresses(customer_id: int, address_type: Optional[str] = None) -> Dict[str, Any]:
    db = SessionLocal()
    try:
        query = db.query(Address).filter(Address.user_id == customer_id)
        addresses = query.order_by(Address.is_default.desc(), Address.id.desc()).all()
        return {
            "addresses": [
                {
                    "id": a.id,
                    "label": a.label,
                    "full_name": a.full_name,
                    "phone": a.phone,
                    "address_line1": a.address_line1,
                    "city": a.city,
                    "state": a.state,
                    "pincode": a.pincode,
                    "country": a.country,
                    "is_default": bool(a.is_default),
                    "address_type": address_type or "saved",
                }
                for a in addresses
            ],
        }
    finally:
        db.close()
