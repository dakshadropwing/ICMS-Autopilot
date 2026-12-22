"""Authoritative Deterministic Tools for the Operations & Logistics Agent.

Covers:
1. Staff-assisted shipment booking (`resolve_customer_for_ops_booking`,
   `quote_and_validate_ops_booking`, `create_ops_booking_with_pickup`)
2. Fleet / pickup executive management (`list_pickup_executives_status`,
   `toggle_pickup_executive_status`)
3. Authoritative IST day-end reporting & closure (`get_day_end_report_summary`,
   `close_day_end_snapshot`)

All business mutations delegate directly to authoritative domain services and
enforce tenant scoping, server-side RBAC, confirmation validation, idempotency,
and AuditLog trails.
"""
import datetime
import json
import re
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.ai.governance.confirmation import (
    issue_pending_confirmation,
    mark_confirmation_consumed,
    validate_pending_confirmation,
)
from app.ai.tools.registry import tool_registry
from app.core.idempotency import get_cached_idempotency_response, save_idempotency_response
from app.database import SessionLocal
from app.models.idempotency import IdempotencyRecord
from app.models.shipment import Shipment
from app.models.user import User
from app.schemas.shipment import ShipmentCreate
from app.services import audit_service, day_end_service, fleet_service
from app.services.day_end_service import DAY_END_ALLOWED_ROLES, DayEndServiceError
from app.services.fleet_service import FleetServiceError, _check_actor_fleet_permission
from app.services.pricing_service import calculate_pricing, select_courier_option
from app.services.shipment_service import (
    _resolve_pricing,
    build_pricing_request,
    create_shipment,
    validate_customer_receiver_address,
    validate_customer_sender_address,
)

STAFF_BOOKING_ROLES = ("superadmin", "admin", "operations", "hub_manager", "crm")
SUPPORTED_OPS_PAYMENT_MODES = ("prepaid_online", "cash_on_pickup", "approved_credit")

_ALLOWED_BOOKING_FIELDS = {
    "customer_id",
    "sender_name",
    "sender_phone",
    "sender_email",
    "sender_address",
    "sender_pincode",
    "sender_city",
    "sender_state",
    "sender_address_pending",
    "receiver_name",
    "receiver_phone",
    "receiver_email",
    "receiver_address",
    "receiver_pincode",
    "receiver_city",
    "receiver_state",
    "receiver_country",
    "receiver_address_pending",
    "actual_weight",
    "weight_pending",
    "length",
    "width",
    "height",
    "category",
    "description",
    "item_description",
    "declared_value",
    "special_instructions",
    "insurance",
    "insurance_value",
    "boxes",
    "courier_name",
    "service_name",
    "service_tier",
    "carrier_code",
    "pickup_date",
    "pickup_slot",
    "coupon_code",
    "payment_mode",
}

_SENSITIVE_PRICE_OVERRIDE_KEYS = {
    "base_price",
    "fuel_surcharge",
    "remote_area_surcharge",
    "medicine_surcharge",
    "electronics_surcharge",
    "gst",
    "total_price",
    "estimated_days",
}


def _authorize_staff(
    db: Session,
    *,
    actor_user_id: int,
    tenant_id: int,
    allowed_roles: Tuple[str, ...],
) -> Tuple[Optional[User], Optional[str]]:
    actor = db.query(User).filter(User.id == actor_user_id).first()
    if not actor or not actor.is_active:
        return None, "Caller account is inactive or does not exist."
    role = (actor.role or "").lower()
    if role not in allowed_roles:
        return None, f"Role '{actor.role}' is not permitted to perform this operation."
    if role != "superadmin" and actor.tenant_id != tenant_id:
        return None, "Cross-tenant operation is forbidden."
    return actor, None


def _mask_email(email: Optional[str]) -> Optional[str]:
    if not email or "@" not in email:
        return None
    local, domain = email.split("@", 1)
    if len(local) <= 2:
        masked_local = local[0] + "***" if local else "***"
    else:
        masked_local = local[:2] + "***"
    return f"{masked_local}@{domain}"


def _mask_phone(phone: Optional[str]) -> Optional[str]:
    digits = re.sub(r"\D", "", phone or "")
    if not digits:
        return None
    if len(digits) <= 4:
        return "****"
    return "*" * max(4, len(digits) - 4) + digits[-4:]


def _masked_candidate_dict(user: User) -> Dict[str, Any]:
    data = _safe_customer_dict(user)
    data["email"] = _mask_email(data.get("email"))
    data["phone"] = _mask_phone(data.get("phone"))
    return data


def _safe_customer_dict(user: User) -> Dict[str, Any]:
    credit_limit = float(getattr(user, "credit_limit", 0.0) or 0.0)
    credit_used = float(getattr(user, "credit_used", 0.0) or 0.0)
    is_approved = bool(getattr(user, "is_credit_approved", False))
    expiry = getattr(user, "credit_expiry", None)
    credit_expired = bool(expiry and expiry < datetime.datetime.utcnow())
    available = max(0.0, round(credit_limit - credit_used, 2)) if (is_approved and not credit_expired) else 0.0
    return {
        "id": user.id,
        "tenant_id": user.tenant_id,
        "full_name": user.full_name,
        "email": user.email,
        "phone": user.phone,
        "is_active": bool(user.is_active),
        "is_credit_approved": is_approved,
        "credit_limit": credit_limit,
        "credit_used": credit_used,
        "credit_available": available,
        "credit_expiry": expiry.isoformat() if expiry else None,
        "credit_expired": credit_expired,
    }


def _normalize_payment_mode(raw_mode: Optional[str]) -> Optional[str]:
    norm = (raw_mode or "prepaid_online").strip().lower()
    if norm in ("cash_on_pickup", "pay_on_pickup", "cash", "cod"):
        return "cash_on_pickup"
    if norm in ("approved_credit", "credit", "monthly_credit"):
        return "approved_credit"
    if norm in ("prepaid_online", "prepaid", "online"):
        return "prepaid_online"
    return None


def _validate_customer_payment_eligibility(
    customer: User,
    *,
    payment_mode: str,
    total_price: float,
    sender_pincode: Optional[str],
    sender_address_pending: bool = False,
) -> Optional[str]:
    if not customer.is_active:
        return "Customer account is inactive."

    if payment_mode == "approved_credit":
        if not getattr(customer, "is_credit_approved", False):
            return (
                "Customer does not have an approved monthly credit facility. "
                "Choose prepaid_online or cash_on_pickup instead."
            )
        expiry = getattr(customer, "credit_expiry", None)
        if expiry and expiry < datetime.datetime.utcnow():
            return (
                f"Customer credit facility expired on {expiry.strftime('%Y-%m-%d')}. "
                "Renew credit before booking on credit."
            )
        limit = float(getattr(customer, "credit_limit", 0.0) or 0.0)
        used = float(getattr(customer, "credit_used", 0.0) or 0.0)
        available = max(0.0, round(limit - used, 2))
        if total_price > available:
            return (
                f"Credit limit exceeded. Available balance: ₹{available:,.2f}, "
                f"booking total: ₹{total_price:,.2f}."
            )

    if payment_mode == "cash_on_pickup":
        if not sender_address_pending:
            pin = (sender_pincode or "").strip()
            if not re.fullmatch(r"\d{6}", pin):
                return "Cash on Pickup requires a valid 6-digit Indian pickup PIN code."

    return None


def _confirmation_already_consumed(db: Session, confirmation_id: Optional[str], agent_action: str) -> bool:
    if not confirmation_id:
        return False
    key = f"ops_confirm:{agent_action}:{confirmation_id}"
    return bool(db.query(IdempotencyRecord).filter(IdempotencyRecord.key == key).first())


def _record_confirmation_consumed(
    db: Session,
    *,
    actor_user_id: int,
    confirmation_id: Optional[str],
    agent_action: str,
    response_data: Dict[str, Any],
) -> None:
    if not confirmation_id:
        return
    key = f"ops_confirm:{agent_action}:{confirmation_id}"
    if db.query(IdempotencyRecord).filter(IdempotencyRecord.key == key).first():
        return
    rec = IdempotencyRecord(
        key=key,
        user_id=actor_user_id,
        endpoint=f"confirm:{agent_action}",
        request_hash=str(confirmation_id),
        response_status=200,
        response_body=json.dumps(response_data, default=str),
    )
    db.add(rec)
    db.commit()


def _canonical_ops_booking_payload(
    *,
    customer_id: int,
    fields: Dict[str, Any],
    auto_assign_pickup: bool,
    quoted_total: Optional[float] = None,
) -> Dict[str, Any]:
    clean = {k: fields[k] for k in sorted(fields) if k in _ALLOWED_BOOKING_FIELDS and fields[k] is not None}
    return {
        "customer_id": int(customer_id),
        "auto_assign_pickup": bool(auto_assign_pickup),
        "quoted_total": round(float(quoted_total), 2) if quoted_total is not None else None,
        "fields": clean,
    }


@tool_registry.register(
    name="resolve_customer_for_ops_booking",
    description=(
        "Resolve an active customer account within the authenticated tenant by customer ID, email, phone, "
        "or full name for staff-assisted booking. Returns candidates when ambiguous and never selects blindly."
    ),
    parameters={
        "type": "object",
        "properties": {
            "query": {"type": "string", "description": "Customer ID, email, phone number, or full name."},
            "tenant_id": {"type": "integer"},
            "actor_user_id": {"type": "integer"},
        },
        "required": ["query", "tenant_id", "actor_user_id"],
    },
    category="ops_logistics_agent",
)
def resolve_customer_for_ops_booking(
    query: str,
    tenant_id: int,
    actor_user_id: int,
) -> Dict[str, Any]:
    raw_query = (query or "").strip()
    if not raw_query:
        return {"success": False, "found": False, "error": "Customer lookup query is required."}

    db: Session = SessionLocal()
    try:
        _, auth_err = _authorize_staff(
            db, actor_user_id=actor_user_id, tenant_id=tenant_id, allowed_roles=STAFF_BOOKING_ROLES
        )
        if auth_err:
            return {"success": False, "found": False, "error": auth_err}

        base_q = db.query(User).filter(
            User.tenant_id == tenant_id,
            User.role == "customer",
            User.is_active.is_(True),
        )

        # Direct customer ID lookup
        if re.fullmatch(r"\d+", raw_query) and len(raw_query) <= 8:
            cid = int(raw_query)
            exact = base_q.filter(User.id == cid).first()
            if not exact:
                return {
                    "success": True,
                    "found": False,
                    "ambiguous": False,
                    "error": f"No active customer #{cid} found in this tenant.",
                }
            return {
                "success": True,
                "found": True,
                "ambiguous": False,
                "customer": _safe_customer_dict(exact),
            }

        customers = base_q.order_by(User.id.asc()).all()
        low_q = raw_query.lower()
        digits_q = re.sub(r"\D", "", raw_query)

        # 1. Exact email match
        exact_email = [c for c in customers if (c.email or "").strip().lower() == low_q]
        if len(exact_email) == 1:
            return {
                "success": True,
                "found": True,
                "ambiguous": False,
                "customer": _safe_customer_dict(exact_email[0]),
            }

        # 2. Exact / last-10-digit phone match
        if len(digits_q) >= 7:
            phone_matches = []
            for c in customers:
                c_digits = re.sub(r"\D", "", c.phone or "")
                if not c_digits:
                    continue
                if c_digits == digits_q or (
                    len(digits_q) >= 10 and len(c_digits) >= 10 and c_digits[-10:] == digits_q[-10:]
                ):
                    phone_matches.append(c)
            if len(phone_matches) == 1:
                return {
                    "success": True,
                    "found": True,
                    "ambiguous": False,
                    "customer": _safe_customer_dict(phone_matches[0]),
                }
            if len(phone_matches) > 1:
                return {
                    "success": True,
                    "found": False,
                    "ambiguous": True,
                    "match_count": len(phone_matches),
                    "candidates": [_masked_candidate_dict(c) for c in phone_matches[:5]],
                    "message": "Multiple customers share that phone number. Ask which customer ID to select.",
                }

        # Require at least 2 characters for non-ID substring lookups to block bulk enumeration
        if len(raw_query) < 2:
            return {
                "success": True,
                "found": False,
                "ambiguous": False,
                "error": "Please enter at least 2 characters, a customer ID, or a full email/phone.",
            }

        # 3. Name or email substring matches
        matches = [
            c
            for c in customers
            if low_q in (c.full_name or "").lower() or low_q in (c.email or "").lower()
        ]
        if not matches:
            return {
                "success": True,
                "found": False,
                "ambiguous": False,
                "error": f"No active customer found matching '{raw_query}' in this tenant.",
            }
        if len(matches) > 1:
            return {
                "success": True,
                "found": False,
                "ambiguous": True,
                "match_count": len(matches),
                "candidates": [_masked_candidate_dict(c) for c in matches[:5]],
                "message": "Multiple customers match that query. Ask the operator to select a specific customer ID or email.",
            }
        return {
            "success": True,
            "found": True,
            "ambiguous": False,
            "customer": _safe_customer_dict(matches[0]),
        }
    finally:
        db.close()


@tool_registry.register(
    name="quote_and_validate_ops_booking",
    description=(
        "Validate customer eligibility (including B2B credit / cash-on-pickup), validate sender & receiver "
        "addresses/postal codes, fetch authoritative carrier quotes from the pricing engine, and generate "
        "a structured preview + confirmation token prior to shipment creation."
    ),
    parameters={
        "type": "object",
        "properties": {
            "customer_id": {"type": "integer"},
            "sender_details": {"type": "object"},
            "receiver_details": {"type": "object"},
            "weight_kg": {"type": "number"},
            "package_description": {"type": "string"},
            "payment_mode": {"type": "string", "default": "prepaid_online"},
            "carrier_preference": {"type": "string"},
            "service_tier": {"type": "string"},
            "category": {"type": "string", "default": "parcel"},
            "length_cm": {"type": "number"},
            "width_cm": {"type": "number"},
            "height_cm": {"type": "number"},
            "declared_value": {"type": "number"},
            "coupon_code": {"type": "string"},
            "pickup_date": {"type": "string"},
            "pickup_slot": {"type": "string"},
            "auto_assign_pickup": {"type": "boolean", "default": True},
            "tenant_id": {"type": "integer"},
            "actor_user_id": {"type": "integer"},
            "session_id": {"type": "string", "default": "default"},
        },
        "required": [
            "customer_id",
            "sender_details",
            "receiver_details",
            "weight_kg",
            "package_description",
            "tenant_id",
            "actor_user_id",
        ],
    },
    category="ops_logistics_agent",
)
def quote_and_validate_ops_booking(
    customer_id: int,
    sender_details: Dict[str, Any],
    receiver_details: Dict[str, Any],
    weight_kg: float,
    package_description: str,
    tenant_id: int,
    actor_user_id: int,
    payment_mode: str = "prepaid_online",
    carrier_preference: Optional[str] = None,
    service_tier: Optional[str] = None,
    category: str = "parcel",
    length_cm: Optional[float] = None,
    width_cm: Optional[float] = None,
    height_cm: Optional[float] = None,
    declared_value: Optional[float] = None,
    coupon_code: Optional[str] = None,
    pickup_date: Optional[str] = None,
    pickup_slot: Optional[str] = None,
    auto_assign_pickup: bool = True,
    session_id: str = "default",
) -> Dict[str, Any]:
    if not (package_description or "").strip():
        return {"success": False, "error": "package_description is required."}

    try:
        parsed_weight = float(weight_kg)
    except (TypeError, ValueError):
        return {"success": False, "error": "Invalid package weight: must be a positive number in kg."}

    if parsed_weight <= 0 or parsed_weight > 30.0:
        return {
            "success": False,
            "error": f"Invalid package weight ({parsed_weight} kg). Weight must be > 0 kg and <= 30 kg.",
        }

    norm_payment = _normalize_payment_mode(payment_mode)
    if not norm_payment:
        return {
            "success": False,
            "error": (
                f"Unsupported payment_mode '{payment_mode}'. "
                f"Allowed values: {', '.join(SUPPORTED_OPS_PAYMENT_MODES)}."
            ),
        }

    s = sender_details or {}
    r = receiver_details or {}
    if not (s.get("name") or s.get("sender_name")):
        return {"success": False, "error": "sender_details.name is required."}
    if not (r.get("name") or r.get("receiver_name")):
        return {"success": False, "error": "receiver_details.name is required."}

    raw_payload: Dict[str, Any] = {
        "customer_id": customer_id,
        "sender_name": s.get("name") or s.get("sender_name"),
        "sender_phone": s.get("phone") or s.get("sender_phone"),
        "sender_email": s.get("email") or s.get("sender_email"),
        "sender_address": s.get("address") or s.get("sender_address"),
        "sender_city": s.get("city") or s.get("sender_city"),
        "sender_state": s.get("state") or s.get("sender_state"),
        "sender_pincode": s.get("pincode") or s.get("sender_pincode"),
        "sender_address_pending": bool(s.get("address_pending") or s.get("sender_address_pending", False)),
        "receiver_name": r.get("name") or r.get("receiver_name"),
        "receiver_phone": r.get("phone") or r.get("receiver_phone"),
        "receiver_email": r.get("email") or r.get("receiver_email"),
        "receiver_address": r.get("address") or r.get("receiver_address"),
        "receiver_city": r.get("city") or r.get("receiver_city"),
        "receiver_state": r.get("state") or r.get("receiver_state"),
        "receiver_pincode": r.get("pincode") or r.get("postal_code") or r.get("receiver_pincode"),
        "receiver_country": r.get("country") or r.get("receiver_country"),
        "receiver_address_pending": bool(r.get("address_pending") or r.get("receiver_address_pending", False)),
        "actual_weight": parsed_weight,
        "category": category or "parcel",
        "item_description": package_description.strip(),
        "description": package_description.strip(),
        "length": length_cm,
        "width": width_cm,
        "height": height_cm,
        "declared_value": declared_value,
        "coupon_code": coupon_code,
        "pickup_date": pickup_date,
        "pickup_slot": pickup_slot,
        "payment_mode": norm_payment,
        "service_tier": service_tier,
        "carrier_code": carrier_preference,
        "courier_name": carrier_preference,
    }

    db: Session = SessionLocal()
    try:
        _, auth_err = _authorize_staff(
            db, actor_user_id=actor_user_id, tenant_id=tenant_id, allowed_roles=STAFF_BOOKING_ROLES
        )
        if auth_err:
            return {"success": False, "error": auth_err}

        customer = (
            db.query(User)
            .filter(User.id == customer_id, User.tenant_id == tenant_id, User.is_active.is_(True))
            .first()
        )
        if not customer:
            return {"success": False, "error": f"Active customer #{customer_id} not found in this tenant."}

        try:
            req = ShipmentCreate(**{k: v for k, v in raw_payload.items() if v is not None})
        except ValidationError as exc:
            return {"success": False, "error": f"validation_failed: {exc}"}

        try:
            validate_customer_sender_address(req)
            validate_customer_receiver_address(req)
        except HTTPException as exc:
            return {"success": False, "error": str(exc.detail)}

        # Compute authoritative pricing options
        pincode = (req.receiver_pincode or "").strip() or None
        pricing_req = build_pricing_request(req, customer_id=customer_id, pincode=pincode)
        quote = calculate_pricing(pricing_req, db, tenant_id=tenant_id)
        if not quote.options:
            return {
                "success": False,
                "error": f"No courier service is available for {req.receiver_country} at {req.actual_weight} kg.",
            }

        try:
            p_info = _resolve_pricing(
                req,
                db,
                customer_id=customer_id,
                tenant_id=tenant_id,
                allow_admin_carrier_override=bool(carrier_preference),
            )
        except HTTPException as exc:
            return {"success": False, "error": str(exc.detail)}

        total_price = float(p_info["total_price"])
        pay_err = _validate_customer_payment_eligibility(
            customer,
            payment_mode=norm_payment,
            total_price=total_price,
            sender_pincode=req.sender_pincode,
            sender_address_pending=bool(req.sender_address_pending),
        )
        if pay_err:
            return {"success": False, "error": pay_err}

        options_out: List[Dict[str, Any]] = []
        for opt in quote.options:
            options_out.append({
                "carrier_code": opt.carrier_code,
                "courier_name": opt.courier_name,
                "service_name": opt.service_name,
                "service_tier": opt.service_tier,
                "estimated_days": opt.estimated_days,
                "base_rate": round(float(opt.base_rate), 2),
                "fuel_surcharge": round(float(opt.fuel_surcharge), 2),
                "gst": round(float(opt.gst), 2),
                "total_inr": round(float(opt.total), 2),
            })

        # Ensure chosen carrier fields match resolved selection if preferred
        selected_opt, _ = select_courier_option(
            quote.options,
            courier_name=req.courier_name,
            service_name=req.service_name,
            service_tier=req.service_tier,
            carrier_code=req.carrier_code,
        )

        booking_fields = {k: v for k, v in raw_payload.items() if k in _ALLOWED_BOOKING_FIELDS and v is not None}
        if selected_opt:
            booking_fields["carrier_code"] = selected_opt.carrier_code
            booking_fields["courier_name"] = selected_opt.courier_name
            booking_fields["service_name"] = selected_opt.service_name
            booking_fields["service_tier"] = selected_opt.service_tier

        canonical = _canonical_ops_booking_payload(
            customer_id=customer_id,
            fields=booking_fields,
            auto_assign_pickup=auto_assign_pickup,
            quoted_total=total_price,
        )
        confirmation_record = issue_pending_confirmation(
            user_id=actor_user_id,
            tenant_id=tenant_id,
            session_id=session_id,
            agent_type="ops_logistics",
            action="create_ops_booking",
            payload=canonical,
        )

        return {
            "success": True,
            "customer": _safe_customer_dict(customer),
            "payment_mode": norm_payment,
            "chargeable_weight_kg": round(float(p_info["chargeable_weight"]), 3),
            "volumetric_weight_kg": round(float(p_info["vol_weight"]), 3),
            "selected_quote": {
                "courier_name": p_info["recommended_courier_name"],
                "carrier_code": p_info["recommended_carrier_code"],
                "service_name": p_info["service_name"],
                "service_tier": p_info["service_tier"],
                "estimated_days": p_info["estimated_days"],
                "base_price": round(float(p_info["base_price"]), 2),
                "fuel_surcharge": round(float(p_info["fuel_surcharge"]), 2),
                "remote_surcharge": round(float(p_info["remote_surcharge"]), 2),
                "medicine_surcharge": round(float(p_info["medicine_surcharge"]), 2),
                "electronics_surcharge": round(float(p_info["electronics_surcharge"]), 2),
                "gst": round(float(p_info["gst"]), 2),
                "total_price": round(total_price, 2),
            },
            "available_options": options_out,
            "booking_payload": {
                "customer_id": customer_id,
                "auto_assign_pickup": bool(auto_assign_pickup),
                "expected_quoted_total": round(total_price, 2),
                "fields": booking_fields,
            },
            "confirmation_record": confirmation_record,
        }
    finally:
        db.close()


@tool_registry.register(
    name="create_ops_booking_with_pickup",
    description=(
        "Execute a staff-assisted shipment booking using a previously issued confirmation record, verifying "
        "authoritative pricing, idempotency, credit/cash eligibility, optional pickup auto-assignment, and audit logging."
    ),
    parameters={
        "type": "object",
        "properties": {
            "booking_payload": {"type": "object"},
            "confirmation_record": {"type": "object"},
            "tenant_id": {"type": "integer"},
            "actor_user_id": {"type": "integer"},
            "session_id": {"type": "string", "default": "default"},
            "idempotency_key": {"type": "string"},
        },
        "required": ["booking_payload", "confirmation_record", "tenant_id", "actor_user_id"],
    },
    category="ops_logistics_agent",
)
def create_ops_booking_with_pickup(
    booking_payload: Dict[str, Any],
    confirmation_record: Dict[str, Any],
    tenant_id: int,
    actor_user_id: int,
    session_id: str = "default",
    idempotency_key: Optional[str] = None,
) -> Dict[str, Any]:
    if not isinstance(booking_payload, dict):
        return {"success": False, "error": "booking_payload must be a dictionary."}

    raw_fields = booking_payload.get("fields") if isinstance(booking_payload.get("fields"), dict) else booking_payload
    if any(k in raw_fields for k in _SENSITIVE_PRICE_OVERRIDE_KEYS):
        return {
            "success": False,
            "error": "quote_tampering_rejected: Client-supplied pricing overrides are forbidden; prices come strictly from pricing_service.",
        }

    customer_id = booking_payload.get("customer_id") or raw_fields.get("customer_id")
    if not customer_id:
        return {"success": False, "error": "customer_id is required in booking_payload."}
    customer_id = int(customer_id)

    auto_assign = bool(booking_payload.get("auto_assign_pickup", True))
    expected_total = booking_payload.get("expected_quoted_total")
    clean_fields = {k: v for k, v in raw_fields.items() if k in _ALLOWED_BOOKING_FIELDS and v is not None}

    canonical = _canonical_ops_booking_payload(
        customer_id=customer_id,
        fields=clean_fields,
        auto_assign_pickup=auto_assign,
        quoted_total=expected_total,
    )
    body_bytes = json.dumps(canonical, sort_keys=True, default=str).encode("utf-8")

    db: Session = SessionLocal()
    try:
        actor, auth_err = _authorize_staff(
            db, actor_user_id=actor_user_id, tenant_id=tenant_id, allowed_roles=STAFF_BOOKING_ROLES
        )
        if auth_err or actor is None:
            return {"success": False, "error": auth_err or "Unauthorized caller."}

        if idempotency_key:
            try:
                cached = get_cached_idempotency_response(
                    db, actor_user_id, "tool:create_ops_booking_with_pickup", idempotency_key, body_bytes=body_bytes
                )
            except HTTPException as exc:
                return {"success": False, "error": str(exc.detail)}
            if cached is not None:
                _, cached_data = cached
                if isinstance(cached_data, dict):
                    return {**cached_data, "idempotent_replay": True}
                return {"success": True, "idempotent_replay": True, "data": cached_data}

        conf_id = confirmation_record.get("confirmation_id") if isinstance(confirmation_record, dict) else None
        if _confirmation_already_consumed(db, conf_id, "create_ops_booking"):
            return {
                "success": False,
                "error": "This pending confirmation has already been executed.",
            }

        conf_ok, conf_err = validate_pending_confirmation(
            confirmation_record,
            user_id=actor_user_id,
            tenant_id=tenant_id,
            session_id=session_id,
            agent_type="ops_logistics",
            action="create_ops_booking",
            payload=canonical,
        )
        if not conf_ok:
            return {"success": False, "error": f"confirmation_required: {conf_err}"}

        customer = (
            db.query(User)
            .filter(User.id == customer_id, User.tenant_id == tenant_id, User.is_active.is_(True))
            .first()
        )
        if not customer:
            return {"success": False, "error": f"Active customer #{customer_id} not found in this tenant."}

        # Guard weight & payment mode cleanly
        if clean_fields.get("actual_weight") is None or float(clean_fields.get("actual_weight") or 0) <= 0:
            return {"success": False, "error": "Invalid package weight: actual_weight must be > 0."}

        norm_payment = _normalize_payment_mode(clean_fields.get("payment_mode"))
        if not norm_payment:
            return {"success": False, "error": "Invalid payment_mode."}
        clean_fields["payment_mode"] = norm_payment

        try:
            req = ShipmentCreate(**clean_fields)
            validate_customer_sender_address(req)
            validate_customer_receiver_address(req)
        except (ValidationError, HTTPException) as exc:
            detail = exc.detail if isinstance(exc, HTTPException) else str(exc)
            return {"success": False, "error": f"validation_failed: {detail}"}

        # Verify authoritative price hasn't drifted or been fabricated
        try:
            live_p = _resolve_pricing(
                req,
                db,
                customer_id=customer_id,
                tenant_id=tenant_id,
                allow_admin_carrier_override=bool(req.carrier_code),
            )
        except HTTPException as exc:
            return {"success": False, "error": str(exc.detail)}

        if expected_total is not None and abs(float(live_p["total_price"]) - float(expected_total)) > 0.01:
            return {
                "success": False,
                "error": (
                    f"quote_mismatch: Authoritative rate (₹{live_p['total_price']:.2f}) differs from "
                    f"quoted total (₹{float(expected_total):.2f}). Re-quote before booking."
                ),
            }

        # Re-verify customer credit/payment eligibility at confirmation time (prevents TOCTOU exhaustion/expiry)
        pay_err = _validate_customer_payment_eligibility(
            customer,
            payment_mode=norm_payment,
            total_price=float(live_p["total_price"]),
            sender_pincode=req.sender_pincode,
            sender_address_pending=bool(req.sender_address_pending),
        )
        if pay_err:
            return {"success": False, "error": pay_err}

        try:
            shipment_out = create_shipment(
                db,
                req,
                customer_id=customer_id,
                tenant_id=tenant_id,
                allow_admin_carrier_override=bool(req.carrier_code),
                auto_assign=auto_assign,
            )
        except HTTPException as exc:
            return {"success": False, "error": str(exc.detail)}

        shipment_row = db.query(Shipment).filter(Shipment.id == shipment_out.id).first()
        assigned_rider_id = shipment_row.assigned_rider_id if shipment_row else None
        hub_id = shipment_row.hub_id if shipment_row else None
        assignment_pending_reason = shipment_row.assignment_pending_reason if shipment_row else None

        rider_name = None
        if assigned_rider_id:
            rider = db.query(User).filter(User.id == assigned_rider_id).first()
            rider_name = (rider.full_name or rider.email) if rider else None

        audit_service.record(
            db,
            action="ops_booking.ai_create",
            actor=actor,
            entity_type="shipment",
            entity_id=shipment_out.id,
            new_value={
                "booking_number": shipment_out.booking_number,
                "customer_id": customer_id,
                "payment_mode": shipment_out.payment_mode,
                "total_price": shipment_out.total_price,
                "auto_assign_pickup": auto_assign,
                "assigned_rider_id": assigned_rider_id,
                "hub_id": hub_id,
            },
            tenant_id=tenant_id,
            commit=True,
        )

        result = {
            "success": True,
            "idempotent_replay": False,
            "shipment_id": shipment_out.id,
            "booking_number": shipment_out.booking_number,
            "awb_number": shipment_out.booking_number,
            "customer_id": shipment_out.customer_id,
            "courier_name": shipment_out.courier_name,
            "service_name": shipment_out.service_name,
            "total_price": shipment_out.total_price,
            "payment_mode": shipment_out.payment_mode,
            "status": shipment_out.status,
            "assigned_rider_id": assigned_rider_id,
            "assigned_rider_name": rider_name,
            "hub_id": hub_id,
            "assignment_pending_reason": assignment_pending_reason,
            "confirmation_record": mark_confirmation_consumed(confirmation_record),
        }

        _record_confirmation_consumed(
            db,
            actor_user_id=actor_user_id,
            confirmation_id=conf_id,
            agent_action="create_ops_booking",
            response_data=result,
        )
        if idempotency_key:
            save_idempotency_response(
                db,
                actor_user_id,
                "tool:create_ops_booking_with_pickup",
                idempotency_key,
                body_bytes,
                200,
                result,
            )

        return result
    finally:
        db.close()


@tool_registry.register(
    name="list_pickup_executives_status",
    description=(
        "List pickup executives and drivers within the authenticated tenant with filters for hub, role, "
        "active status, and on-duty status, including active open-pickup job counts."
    ),
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "actor_user_id": {"type": "integer"},
            "hub_id": {"type": "integer"},
            "role": {"type": "string"},
            "is_active": {"type": "boolean"},
            "is_on_duty": {"type": "boolean"},
        },
        "required": ["tenant_id", "actor_user_id"],
    },
    category="ops_logistics_agent",
)
def list_pickup_executives_status(
    tenant_id: int,
    actor_user_id: int,
    hub_id: Optional[int] = None,
    role: Optional[str] = None,
    is_active: Optional[bool] = None,
    is_on_duty: Optional[bool] = None,
) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        actor = db.query(User).filter(User.id == actor_user_id).first()
        try:
            _check_actor_fleet_permission(db, actor, tenant_id)
            effective_hub_id = hub_id
            if actor is not None and (actor.role or "").lower() == "hub_manager" and actor.hub_id is not None:
                if hub_id is not None and int(hub_id) != int(actor.hub_id):
                    return {
                        "success": False,
                        "error": "Hub managers can only view executives assigned to their hub.",
                    }
                effective_hub_id = actor.hub_id
            executives = fleet_service.list_executives(
                db,
                tenant_id=tenant_id,
                hub_id=effective_hub_id,
                role=role,
                is_active=is_active,
                is_on_duty=is_on_duty,
            )
            return {
                "success": True,
                "count": len(executives),
                "executives": executives,
            }
        except FleetServiceError as exc:
            return {"success": False, "error": exc.detail}
    finally:
        db.close()


@tool_registry.register(
    name="toggle_pickup_executive_status",
    description=(
        "Preview impact (open assigned pickups) or execute activation/deactivation of a pickup executive "
        "or driver. Always requires a non-mutating preview first and explicit confirmation on execution."
    ),
    parameters={
        "type": "object",
        "properties": {
            "executive_id": {"type": "integer"},
            "is_active": {"type": "boolean"},
            "tenant_id": {"type": "integer"},
            "actor_user_id": {"type": "integer"},
            "is_on_duty": {"type": "boolean"},
            "resolution": {"type": "string", "enum": ["unassign", "reassign", "keep_manual"]},
            "reassign_to_executive_id": {"type": "integer"},
            "reason": {"type": "string"},
            "confirm": {"type": "boolean", "default": False},
            "confirmation_record": {"type": "object"},
            "session_id": {"type": "string", "default": "default"},
        },
        "required": ["executive_id", "is_active", "tenant_id", "actor_user_id"],
    },
    category="ops_logistics_agent",
)
def toggle_pickup_executive_status(
    executive_id: int,
    is_active: bool,
    tenant_id: int,
    actor_user_id: int,
    is_on_duty: Optional[bool] = None,
    resolution: Optional[str] = None,
    reassign_to_executive_id: Optional[int] = None,
    reason: Optional[str] = None,
    confirm: bool = False,
    confirmation_record: Optional[Dict[str, Any]] = None,
    session_id: str = "default",
) -> Dict[str, Any]:
    canonical = {
        "executive_id": int(executive_id),
        "is_active": bool(is_active),
        "is_on_duty": bool(is_on_duty) if is_on_duty is not None else None,
        "resolution": resolution,
        "reassign_to_executive_id": reassign_to_executive_id,
    }

    db: Session = SessionLocal()
    try:
        actor = db.query(User).filter(User.id == actor_user_id).first()
        if not confirm:
            try:
                preview = fleet_service.preview_executive_status_change(
                    db,
                    actor=actor,
                    tenant_id=tenant_id,
                    executive_id=executive_id,
                    is_active=is_active,
                    is_on_duty=is_on_duty,
                )
            except FleetServiceError as exc:
                return {"success": False, "error": exc.detail}

            record = issue_pending_confirmation(
                user_id=actor_user_id,
                tenant_id=tenant_id,
                session_id=session_id,
                agent_type="ops_logistics",
                action="toggle_executive_status",
                payload=canonical,
            )
            return {
                "success": True,
                "mode": "preview",
                **preview,
                "confirmation_record": record,
            }

        conf_id = confirmation_record.get("confirmation_id") if isinstance(confirmation_record, dict) else None
        if _confirmation_already_consumed(db, conf_id, "toggle_executive_status"):
            return {"success": False, "error": "This pending confirmation has already been executed."}

        conf_ok, conf_err = validate_pending_confirmation(
            confirmation_record,
            user_id=actor_user_id,
            tenant_id=tenant_id,
            session_id=session_id,
            agent_type="ops_logistics",
            action="toggle_executive_status",
            payload=canonical,
        )
        if not conf_ok:
            return {"success": False, "error": f"confirmation_required: {conf_err}"}

        try:
            res = fleet_service.set_executive_active_status(
                db,
                actor=actor,
                tenant_id=tenant_id,
                executive_id=executive_id,
                is_active=is_active,
                is_on_duty=is_on_duty,
                resolution=resolution,
                reassign_to_executive_id=reassign_to_executive_id,
                reason=reason or "Executive status toggled via Operations & Logistics Agent",
                require_resolution_when_open=True,
                commit=True,
            )
        except FleetServiceError as exc:
            return {"success": False, "error": exc.detail}

        out = {
            "success": True,
            "mode": "executed",
            "executive": res["executive"],
            "is_active": res["is_active"],
            "is_on_duty": res["is_on_duty"],
            "revoked_sessions_count": res["revoked_sessions_count"],
            "impact_summary": res["impact_summary"],
            "confirmation_record": mark_confirmation_consumed(confirmation_record),
        }
        _record_confirmation_consumed(
            db,
            actor_user_id=actor_user_id,
            confirmation_id=conf_id,
            agent_action="toggle_executive_status",
            response_data=out,
        )
        return out
    finally:
        db.close()


@tool_registry.register(
    name="get_day_end_report_summary",
    description=(
        "Retrieve authoritative IST day-end financial and operational KPIs, cash reconciliation anomalies, "
        "NDR/pending pickup breakdown, EOD health score, closure blockers, and optional historical closures."
    ),
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "actor_user_id": {"type": "integer"},
            "date": {"type": "string", "description": "IST calendar date YYYY-MM-DD (defaults to today IST)."},
            "include_history": {"type": "boolean", "default": False},
            "history_limit": {"type": "integer", "default": 7},
        },
        "required": ["tenant_id", "actor_user_id"],
    },
    category="ops_logistics_agent",
)
def get_day_end_report_summary(
    tenant_id: int,
    actor_user_id: int,
    date: Optional[str] = None,
    include_history: bool = False,
    history_limit: int = 7,
) -> Dict[str, Any]:
    target_date = None
    if date:
        try:
            target_date = datetime.date.fromisoformat(date.strip())
        except ValueError:
            return {"success": False, "error": f"Invalid IST date '{date}'. Expected YYYY-MM-DD."}
        if target_date > day_end_service.get_ist_today():
            return {
                "success": False,
                "error": f"Cannot query day-end report for future IST date {target_date.isoformat()}.",
            }

    db: Session = SessionLocal()
    try:
        _, auth_err = _authorize_staff(
            db, actor_user_id=actor_user_id, tenant_id=tenant_id, allowed_roles=DAY_END_ALLOWED_ROLES
        )
        if auth_err:
            return {"success": False, "error": auth_err}

        report = day_end_service.compute_day_end_summary(db, date=target_date, tenant_id=tenant_id)
        eval_res = day_end_service.evaluate_day_end_flags_and_health(report)
        res: Dict[str, Any] = {
            "success": True,
            "report": report,
            "health_score": eval_res["health_score"],
            "flags": eval_res["flags"],
            "blockers": eval_res["blockers"],
        }
        if include_history:
            res["history"] = day_end_service.get_day_end_history(
                db, tenant_id=tenant_id, limit=max(1, min(int(history_limit or 7), 100))
            )
        return res
    finally:
        db.close()


@tool_registry.register(
    name="close_day_end_snapshot",
    description=(
        "Preview EOD closure readiness/blockers or persist an immutable Day-End closure snapshot for an IST date. "
        "Requires explicit confirmation on execution."
    ),
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "actor_user_id": {"type": "integer"},
            "date": {"type": "string", "description": "IST calendar date YYYY-MM-DD (defaults to today IST)."},
            "notes": {"type": "string"},
            "reject_on_warnings": {"type": "boolean", "default": False},
            "confirm": {"type": "boolean", "default": False},
            "confirmation_record": {"type": "object"},
            "session_id": {"type": "string", "default": "default"},
        },
        "required": ["tenant_id", "actor_user_id"],
    },
    category="ops_logistics_agent",
)
def close_day_end_snapshot(
    tenant_id: int,
    actor_user_id: int,
    date: Optional[str] = None,
    notes: Optional[str] = None,
    reject_on_warnings: bool = False,
    confirm: bool = False,
    confirmation_record: Optional[Dict[str, Any]] = None,
    session_id: str = "default",
) -> Dict[str, Any]:
    if date:
        try:
            target_date = datetime.date.fromisoformat(date.strip())
        except ValueError:
            return {"success": False, "error": f"Invalid IST date '{date}'. Expected YYYY-MM-DD."}
    else:
        target_date = day_end_service.get_ist_today()

    canonical = {
        "date": target_date.isoformat(),
        "reject_on_warnings": bool(reject_on_warnings),
    }

    db: Session = SessionLocal()
    try:
        actor, auth_err = _authorize_staff(
            db, actor_user_id=actor_user_id, tenant_id=tenant_id, allowed_roles=DAY_END_ALLOWED_ROLES
        )
        if auth_err or actor is None:
            return {"success": False, "error": auth_err or "Unauthorized caller."}

        if not confirm:
            if target_date > day_end_service.get_ist_today():
                return {
                    "success": False,
                    "error": f"Cannot close day-end report for future IST date {target_date.isoformat()}.",
                }
            report = day_end_service.compute_day_end_summary(db, date=target_date, tenant_id=tenant_id)
            eval_res = day_end_service.evaluate_day_end_flags_and_health(report)
            record = issue_pending_confirmation(
                user_id=actor_user_id,
                tenant_id=tenant_id,
                session_id=session_id,
                agent_type="ops_logistics",
                action="close_day_end",
                payload=canonical,
            )
            return {
                "success": True,
                "mode": "preview",
                "date": target_date.isoformat(),
                "is_closed": report["is_closed"],
                "health_score": eval_res["health_score"],
                "flags": eval_res["flags"],
                "blockers": eval_res["blockers"],
                "report": report,
                "confirmation_record": record,
            }

        conf_id = confirmation_record.get("confirmation_id") if isinstance(confirmation_record, dict) else None
        if _confirmation_already_consumed(db, conf_id, "close_day_end"):
            return {"success": False, "error": "This pending confirmation has already been executed."}

        conf_ok, conf_err = validate_pending_confirmation(
            confirmation_record,
            user_id=actor_user_id,
            tenant_id=tenant_id,
            session_id=session_id,
            agent_type="ops_logistics",
            action="close_day_end",
            payload=canonical,
        )
        if not conf_ok:
            return {"success": False, "error": f"confirmation_required: {conf_err}"}

        try:
            closure = day_end_service.execute_day_end_closure(
                db,
                date=target_date,
                tenant_id=tenant_id,
                actor=actor,
                notes=notes,
                reject_on_warnings=reject_on_warnings,
                commit=True,
            )
        except DayEndServiceError as exc:
            return {"success": False, "error": exc.detail}

        out = {
            **closure,
            "mode": "executed",
            "confirmation_record": mark_confirmation_consumed(confirmation_record),
        }
        _record_confirmation_consumed(
            db,
            actor_user_id=actor_user_id,
            confirmation_id=conf_id,
            agent_action="close_day_end",
            response_data=out,
        )
        return out
    finally:
        db.close()
