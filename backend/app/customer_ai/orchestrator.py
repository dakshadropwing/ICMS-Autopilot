"""Unified Customer AI & Booking Session State Machine Orchestrator.

Maintains one canonical `CustomerBookingSession` shared across the floating
Customer AI widget and the 4-step `/book` UI. Never exposes internal costs or
margins, never invents rates/AWBs/statuses, and delegates all mutations to
authoritative backend services.
"""
import datetime
import hashlib
import json
import logging
import uuid
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.ai.governance.guardrails import guardrail_engine
from app.core.country_registry import normalize_country_pair, validate_shipping_lane
from app.customer_ai.extractor import (
    classify_customer_turn,
    extract_deterministic_fields,
    extract_fields_with_llm_fallback,
)
from app.customer_ai.fulfillment_sync import (
    confirm_and_initiate_fulfillment,
    get_customer_tracking_or_history,
    sync_crm_lead_from_session,
    sync_order_from_session,
)
from app.customer_ai.recommendation import compute_live_quote_and_recommendation
from app.customer_ai.validation import (
    CANONICAL_CATEGORIES,
    compute_missing_fields,
    get_authoritative_categories,
    validate_package_section,
    validate_receiver_section,
    validate_sender_section,
)
from app.models.customer_booking import CustomerBookingSession, Order
from app.models.shipment import Shipment
from app.models.user import User
from app.schemas.customer_booking_ai import (
    BookingMessageTurnOut,
    BookingSessionPatchIn,
    CustomerBookingSessionOut,
    OrderSummaryOut,
)
from app.services import audit_service

logger = logging.getLogger("icms.customer_ai.orchestrator")

_FIELD_QUESTIONS: Dict[str, str] = {
    "package.origin_country": "Sure! First, which country will the shipment be picked up from? (e.g., India, United States, United Kingdom, UAE, Germany)",
    "package.destination_country": "Got it! Which country should we deliver your package to? (e.g., United Kingdom, United States, UAE, Germany, India)",
    "package.destination_pincode": "What is the destination postal/ZIP code? (e.g., SW1A 2AA for UK, 10001 for USA)",
    "package.category": "Which package category best fits your shipment? (e.g., Apparel & Garments, Electronics & Spares, Documents & Letters, Medicines & Health Samples)",
    "package.actual_weight": "What is the actual weight of your package in kg? (e.g., 5 kg)",
    "package.length": "What are the package dimensions (Length x Width x Height in cm, e.g., 40x30x20 cm)?",
    "package.width": "What is the package width in cm?",
    "package.height": "What is the package height in cm?",
    "package.item_description": "Briefly describe the items inside the package (e.g., cotton shirts, laptop spare parts).",
    "package.declared_value": "What is the declared value of the items for customs (in INR, e.g., ₹5000)?",
    "sender.full_name": "Now let's get sender pickup details. What is the sender's full name?",
    "sender.phone": "What is the sender's mobile number including country code? (e.g., +91 9876543210 or +1 415 555 0199)",
    "sender.address_line1": "What is the complete pickup address (house/flat no., building & street)?",
    "sender.city": "Which pickup city should our courier collect from?",
    "sender.pincode": "What is the sender pickup postal/ZIP code?",
    "receiver.full_name": "Great! Now for receiver details — what is the receiver's full name?",
    "receiver.phone": "What is the receiver's mobile number with country code? (e.g., +44 7700 900123)",
    "receiver.address": "What is the receiver's complete delivery street address?",
    "receiver.city": "What is the receiver's delivery city?",
    "receiver.state": "What is the receiver's state or region?",
    "receiver.postal_code": "What is the receiver's destination postal/ZIP code?",
    "customs.shipment_purpose": "For customs compliance, is this shipment Personal, Gift, or Commercial?",
}


def _clean_dict_merge(target: Dict[str, Any], updates: Optional[Dict[str, Any]]) -> Tuple[Dict[str, Any], bool]:
    changed = False
    merged = dict(target or {})
    if not updates:
        return merged, False
    for k, v in updates.items():
        if v is None:
            continue
        if isinstance(v, str):
            v = v.strip()
            if not v:
                continue
        if merged.get(k) != v:
            merged[k] = v
            changed = True
    return merged, changed


def _compute_step_and_state(
    session: CustomerBookingSession,
    missing: List[str],
    errors: List[Dict[str, Any]],
) -> Tuple[int, str]:
    if session.shipment_id:
        order = session.order
        if session.state in ("PAYMENT_PENDING", "AWB_GENERATED", "PICKUP_SCHEDULED", "TRACKING_ACTIVE", "DELIVERED", "REQUIRES_INTERVENTION"):
            return 4, session.state
        if order and order.status == "PENDING_PAYMENT":
            return 4, "PAYMENT_PENDING"
        return 4, "SHIPMENT_CREATED"
    if session.is_prohibited_blocked:
        return 1, "FAILED"

    p = session.package_data or {}
    q = session.quote_data or {}

    pkg_missing = [m for m in missing if m.startswith("package.")]
    snd_missing = [m for m in missing if m.startswith("sender.")]
    rcv_missing = [m for m in missing if m.startswith("receiver.") or m.startswith("customs.")]

    if pkg_missing or any(e.get("step") == 1 for e in errors):
        has_both = bool(p.get("origin_country") and p.get("destination_country"))
        st = "PACKAGE_DETAILS_PENDING" if has_both else ("ROUTE_COLLECTED" if p.get("origin_country") or p.get("destination_country") else "INITIAL")
        if has_both and not p.get("actual_weight"):
            st = "ROUTE_COLLECTED"
        return 1, st

    if snd_missing or any(e.get("step") == 2 for e in errors):
        return 2, "SENDER_DETAILS_PENDING"

    if rcv_missing or any(e.get("step") == 3 for e in errors):
        return 3, "RECEIVER_DETAILS_PENDING"

    if not q or not q.get("quote_ref"):
        return 4, "QUOTATION_PENDING"

    if session.confirmation_accepted_at:
        return 4, "BOOKING_CONFIRMED"
    return 4, "BOOKING_REVIEW"


def _compute_confirmation_hash(session: CustomerBookingSession) -> str:
    payload = {
        "package_data": session.package_data or {},
        "sender_data": session.sender_data or {},
        "receiver_data": session.receiver_data or {},
        "customs_data": session.customs_data or {},
        "selected_courier": (session.quote_data or {}).get("selected_courier"),
        "selected_service": (session.quote_data or {}).get("selected_service"),
        "final_payable": (session.quote_data or {}).get("final_payable"),
    }
    return hashlib.sha256(json.dumps(payload, sort_keys=True, default=str).encode("utf-8")).hexdigest()


def serialize_booking_session(db: Session, session: CustomerBookingSession) -> CustomerBookingSessionOut:
    p = dict(session.package_data or {})
    s = dict(session.sender_data or {})
    r = dict(session.receiver_data or {})
    c = dict(session.customs_data or {})
    missing = compute_missing_fields(p, s, r, c)

    order_out: Optional[OrderSummaryOut] = None
    if session.order_id:
        ord_row = db.query(Order).filter(Order.id == session.order_id).first()
        if ord_row:
            order_out = OrderSummaryOut(
                order_id=ord_row.id,
                order_number=ord_row.order_number,
                status=ord_row.status,
                booking_number=ord_row.booking_number,
                awb_number=ord_row.awb_number,
                courier_name=ord_row.courier_name,
                service_name=ord_row.service_name,
                final_amount=ord_row.final_amount,
                currency=ord_row.currency,
                payment_mode=ord_row.payment_mode,
                payment_reference=ord_row.payment_reference,
                razorpay_order_id=ord_row.razorpay_order_id,
                shipment_id=ord_row.shipment_id,
            )

    booking_num = order_out.booking_number if order_out else None
    awb_num = order_out.awb_number if order_out else None
    if session.shipment_id and (not booking_num or not awb_num):
        ship = db.query(Shipment).filter(Shipment.id == session.shipment_id).first()
        if ship:
            booking_num = ship.booking_number
            awb_num = ship.awb_number

    q_out = dict(session.quote_data or {})
    if q_out.get("expires_at"):
        try:
            q_out["is_expired"] = datetime.datetime.utcnow() > datetime.datetime.fromisoformat(q_out["expires_at"])
        except Exception:
            q_out["is_expired"] = False

    orig_code = getattr(session, "origin_country_code", None) or p.get("origin_country_code")
    orig_name = getattr(session, "origin_country_name", None) or p.get("origin_country")
    dest_code = getattr(session, "destination_country_code", None) or p.get("destination_country_code")
    dest_name = getattr(session, "destination_country_name", None) or p.get("destination_country")
    route_ok = True
    route_err = None
    if orig_name and dest_name:
        lane_chk = validate_shipping_lane(orig_name, dest_name)
        route_ok = bool(lane_chk.get("is_valid"))
        route_err = lane_chk.get("reason")
        if lane_chk.get("origin_country_code"):
            orig_code = lane_chk["origin_country_code"]
        if lane_chk.get("destination_country_code"):
            dest_code = lane_chk["destination_country_code"]

    return CustomerBookingSessionOut(
        session_id=session.session_id,
        tenant_id=session.tenant_id,
        customer_id=session.customer_id,
        conversation_session_id=session.conversation_session_id,
        version=session.version,
        state=session.state,
        current_step=session.current_step,
        origin_country_code=orig_code,
        origin_country_name=orig_name,
        destination_country_code=dest_code,
        destination_country_name=dest_name,
        route_supported=route_ok,
        route_error=route_err,
        package_data=p,
        sender_data=s,
        receiver_data=r,
        customs_data=c,
        quote_data=q_out,
        payment_data=dict(session.payment_data or {}),
        validation_errors=list(session.validation_errors or []),
        missing_fields=missing,
        crm_lead_id=session.crm_lead_id,
        order=order_out,
        shipment_id=session.shipment_id,
        booking_number=booking_num,
        awb_number=awb_num,
        requires_login=session.customer_id is None and session.state in ("BOOKING_REVIEW", "QUOTED", "COURIER_SELECTED"),
        requires_confirmation=session.state == "BOOKING_REVIEW",
        is_prohibited_blocked=bool(session.is_prohibited_blocked),
        last_error=session.last_error,
        updated_at=(session.updated_at or session.created_at).isoformat(),
    )


def get_owned_booking_session(
    db: Session,
    *,
    session_id: str,
    tenant_id: int,
    user: Optional[User],
) -> CustomerBookingSession:
    cbs = (
        db.query(CustomerBookingSession)
        .filter(
            CustomerBookingSession.session_id == session_id,
            CustomerBookingSession.tenant_id == tenant_id,
        )
        .first()
    )
    if cbs is None:
        raise HTTPException(status_code=404, detail="Booking session not found.")
    if cbs.customer_id is not None:
        if user is None or (user.role == "customer" and cbs.customer_id != user.id):
            raise HTTPException(status_code=403, detail="Not authorized to access this booking session.")
    elif user is not None and user.role == "customer":
        # Promote anonymous draft session cleanly to signed-in customer
        cbs.customer_id = user.id
        db.commit()
    return cbs


def get_or_create_booking_session(
    db: Session,
    *,
    tenant_id: int,
    user: Optional[User],
    session_id: Optional[str] = None,
    conversation_session_id: Optional[str] = None,
    force_new: bool = False,
) -> CustomerBookingSession:
    cbs: Optional[CustomerBookingSession] = None
    if session_id and not force_new:
        cbs = (
            db.query(CustomerBookingSession)
            .filter(
                CustomerBookingSession.session_id == session_id,
                CustomerBookingSession.tenant_id == tenant_id,
            )
            .first()
        )
        if cbs is not None:
            if cbs.customer_id is not None and (user is None or (user.role == "customer" and cbs.customer_id != user.id)):
                cbs = None
            elif cbs.customer_id is None and user is not None and user.role == "customer":
                cbs.customer_id = user.id
                db.commit()

    if cbs is None and user is not None and not force_new:
        cbs = (
            db.query(CustomerBookingSession)
            .filter(
                CustomerBookingSession.tenant_id == tenant_id,
                CustomerBookingSession.customer_id == user.id,
                CustomerBookingSession.state.notin_(["DELIVERED", "CANCELLED"]),
                CustomerBookingSession.shipment_id.is_(None),
            )
            .order_by(CustomerBookingSession.updated_at.desc())
            .first()
        )

    if cbs is None:
        now = datetime.datetime.utcnow()
        prefill_sender: Dict[str, Any] = {
            "pickup_date": (datetime.date.today() + datetime.timedelta(days=1)).isoformat(),
            "pickup_slot": "9 AM – 12 PM",
        }
        if user is not None:
            if user.full_name:
                prefill_sender["full_name"] = user.full_name
            if user.phone:
                prefill_sender["phone"] = user.phone
            if user.email:
                prefill_sender["email"] = user.email

        cbs = CustomerBookingSession(
            session_id=f"cbs_{uuid.uuid4().hex[:16]}",
            tenant_id=tenant_id,
            customer_id=user.id if user else None,
            conversation_session_id=conversation_session_id,
            version=1,
            state="INITIAL",
            current_step=1,
            package_data={"num_packages": 1, "declared_currency": "INR"},
            sender_data=prefill_sender,
            receiver_data={},
            customs_data={"currency": "INR"},
            quote_data={},
            payment_data={"payment_mode": "prepaid_online", "use_wallet": False},
            validation_errors=[],
            created_at=now,
            updated_at=now,
            expires_at=now + datetime.timedelta(days=7),
        )
        db.add(cbs)
        db.commit()
        db.refresh(cbs)

    if conversation_session_id and not cbs.conversation_session_id:
        cbs.conversation_session_id = conversation_session_id
        db.commit()
    return cbs


def _revalidate_and_reprice(
    db: Session,
    session: CustomerBookingSession,
    *,
    user: Optional[User],
    recalc_quote: bool,
    preferred_courier: Optional[str] = None,
    preferred_service: Optional[str] = None,
    coupon_code: Optional[str] = None,
    use_wallet: Optional[bool] = None,
) -> List[Dict[str, Any]]:
    p = dict(session.package_data or {})
    s = dict(session.sender_data or {})
    r = dict(session.receiver_data or {})
    c = dict(session.customs_data or {})

    # Synchronize canonical route codes & names onto session columns + sender/receiver endpoints safely
    orig_code, orig_name = normalize_country_pair(p.get("origin_country")) if p.get("origin_country") else (None, None)
    dest_code, dest_name = normalize_country_pair(p.get("destination_country")) if p.get("destination_country") else (None, None)
    if orig_name:
        p["origin_country"] = orig_name
        p["origin_country_code"] = orig_code
        session.origin_country_code = orig_code
        session.origin_country_name = orig_name
        if not s.get("country"):
            s["country"] = orig_name
        if not c.get("country_of_origin"):
            c["country_of_origin"] = orig_name
    elif p.get("origin_country"):
        session.origin_country_name = str(p.get("origin_country"))
        session.origin_country_code = None

    if dest_name:
        p["destination_country"] = dest_name
        p["destination_country_code"] = dest_code
        session.destination_country_code = dest_code
        session.destination_country_name = dest_name
        if not r.get("country"):
            r["country"] = dest_name
    elif p.get("destination_country"):
        session.destination_country_name = str(p.get("destination_country"))
        session.destination_country_code = None

    # Detect explicit route change -> invalidate prior quote & selected courier immediately
    prev_q = dict(session.quote_data or {})
    route_changed = bool(
        prev_q and (
            (orig_name and prev_q.get("origin_country") and prev_q.get("origin_country") != orig_name)
            or (dest_name and prev_q.get("destination_country") and prev_q.get("destination_country") != dest_name)
        )
    )
    if route_changed:
        session.quote_data = {}
        session.decision_internal = None
        preferred_courier = None
        preferred_service = None
        recalc_quote = True

    if p.get("destination_pincode") and not r.get("postal_code"):
        r["postal_code"] = p["destination_pincode"]
    elif r.get("postal_code") and not p.get("destination_pincode"):
        p["destination_pincode"] = r["postal_code"]
    if p.get("origin_pincode") and not s.get("pincode"):
        s["pincode"] = p["origin_pincode"]
    elif s.get("pincode") and not p.get("origin_pincode"):
        p["origin_pincode"] = s["pincode"]
    if p.get("destination_city") and not r.get("city"):
        r["city"] = p["destination_city"]
    if p.get("item_description") and not c.get("goods_description"):
        c["goods_description"] = p["item_description"]
    if p.get("declared_value") is not None and c.get("declared_value") is None:
        c["declared_value"] = p["declared_value"]
    if p.get("num_packages") and not c.get("item_quantity"):
        c["item_quantity"] = p["num_packages"]

    pkg_errs, blocked = validate_package_section(db, session.tenant_id, p)
    snd_errs = validate_sender_section(s, origin_country=p.get("origin_country"))
    rcv_errs = validate_receiver_section(r, fallback_country=p.get("destination_country"))
    all_errs = pkg_errs + snd_errs + rcv_errs

    session.package_data = p
    session.sender_data = s
    session.receiver_data = r
    session.customs_data = c
    session.is_prohibited_blocked = blocked
    session.validation_errors = all_errs
    flag_modified(session, "package_data")
    flag_modified(session, "sender_data")
    flag_modified(session, "receiver_data")
    flag_modified(session, "customs_data")
    flag_modified(session, "validation_errors")

    pay = dict(session.payment_data or {})
    eff_coupon = coupon_code if coupon_code is not None else pay.get("coupon_code") or (session.quote_data or {}).get("coupon_code")
    eff_wallet = use_wallet if use_wallet is not None else bool(pay.get("use_wallet", False))
    pref_c = preferred_courier if route_changed else (preferred_courier or (session.quote_data or {}).get("selected_courier"))
    pref_s = preferred_service if route_changed else (preferred_service or (session.quote_data or {}).get("selected_service"))

    route_ok_for_quote = bool(p.get("origin_country") and p.get("destination_country") and validate_shipping_lane(p.get("origin_country"), p.get("destination_country")).get("is_valid"))
    if not blocked and route_ok_for_quote and p.get("actual_weight") and (recalc_quote or not session.quote_data):
        q_out, dec_int, q_err = compute_live_quote_and_recommendation(
            db,
            tenant_id=session.tenant_id,
            customer_id=session.customer_id or (user.id if user else None),
            package_data=p,
            preferred_courier=pref_c,
            preferred_service=pref_s,
            coupon_code=eff_coupon,
            use_wallet=eff_wallet,
        )
        session.package_data = p
        flag_modified(session, "package_data")
        if q_out:
            session.quote_data = q_out
            flag_modified(session, "quote_data")
        else:
            session.quote_data = {}
            flag_modified(session, "quote_data")
        if dec_int:
            session.decision_internal = dec_int
            flag_modified(session, "decision_internal")
        if q_err:
            all_errs.append({"field": "quote", "step": 1, "message": q_err})
            session.validation_errors = all_errs
            flag_modified(session, "validation_errors")
    elif not route_ok_for_quote or blocked:
        session.quote_data = {}
        session.decision_internal = None
        flag_modified(session, "quote_data")

    missing = compute_missing_fields(p, s, r, c)
    step_num, st_val = _compute_step_and_state(session, missing, all_errs)
    session.current_step = step_num
    session.state = st_val

    if recalc_quote:
        # Invalidate prior explicit confirmation whenever pricing/details change
        session.confirmation_accepted_at = None
        session.pending_confirmation_hash = _compute_confirmation_hash(session)

    session.version += 1
    session.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(session)

    # Best-effort non-blocking CRM & Draft Order sync when contact/quote exist
    try:
        if s.get("phone") and not session.shipment_id:
            sync_crm_lead_from_session(db, session, user=user)
        if session.quote_data and not session.shipment_id:
            sync_order_from_session(db, session, user=user, status_override="PENDING_CONFIRMATION" if not missing else "DRAFT")
    except Exception as exc:
        logger.debug("Background CRM/Order draft sync skipped: %s", exc)

    return all_errs


def patch_booking_session(
    db: Session,
    *,
    session: CustomerBookingSession,
    patch: BookingSessionPatchIn,
    user: Optional[User],
) -> CustomerBookingSessionOut:
    if patch.expected_version is not None and patch.expected_version != session.version:
        raise HTTPException(
            status_code=409,
            detail=f"Booking session updated concurrently (expected v{patch.expected_version}, current v{session.version}). Reloading latest state.",
        )
    if session.shipment_id:
        raise HTTPException(status_code=400, detail="Shipment is already created for this booking session and cannot be edited.")

    pkg, pkg_changed = _clean_dict_merge(session.package_data, patch.package_data)
    snd, snd_changed = _clean_dict_merge(session.sender_data, patch.sender_data)
    rcv, rcv_changed = _clean_dict_merge(session.receiver_data, patch.receiver_data)
    cst, _ = _clean_dict_merge(session.customs_data, patch.customs_data)
    pay = dict(session.payment_data or {})
    pay_changed = False
    if patch.payment_mode:
        pay["payment_mode"] = patch.payment_mode
        pay_changed = True
    if patch.use_wallet is not None:
        pay["use_wallet"] = bool(patch.use_wallet)
        pay_changed = True
    if patch.coupon_code is not None:
        pay["coupon_code"] = patch.coupon_code.strip().upper() or None
        pay_changed = True

    session.package_data = pkg
    session.sender_data = snd
    session.receiver_data = rcv
    session.customs_data = cst
    session.payment_data = pay
    flag_modified(session, "payment_data")

    courier_changed = bool(patch.selected_courier or patch.selected_service)
    recalc = pkg_changed or courier_changed or pay_changed or (rcv_changed and bool(patch.receiver_data and ("country" in patch.receiver_data or "postal_code" in patch.receiver_data)))

    _revalidate_and_reprice(
        db,
        session,
        user=user,
        recalc_quote=recalc,
        preferred_courier=patch.selected_courier,
        preferred_service=patch.selected_service,
        coupon_code=pay.get("coupon_code"),
        use_wallet=pay.get("use_wallet"),
    )

    if patch.current_step in (1, 2, 3, 4) and not session.is_prohibited_blocked:
        session.current_step = patch.current_step
        db.commit()

    return serialize_booking_session(db, session)


def _format_booking_summary_text(session: CustomerBookingSession) -> str:
    p = session.package_data or {}
    s = session.sender_data or {}
    r = session.receiver_data or {}
    c = session.customs_data or {}
    q = session.quote_data or {}
    lines = [
        "### Complete Shipment Review Summary",
        f"- **Route:** {p.get('origin_city') or p.get('origin_country')} ({p.get('origin_country')}) → {r.get('city') or p.get('destination_city') or p.get('destination_country')}, {p.get('destination_country')} ({r.get('postal_code') or p.get('destination_pincode')})",
        f"- **Recommended Courier (UniEx Preferred):** {q.get('recommended_courier') or 'N/A'} — {q.get('recommended_service') or ''}",
        f"- **Selected Courier:** {q.get('selected_courier') or 'N/A'} ({q.get('selected_service') or 'Standard'}) | ETA: {q.get('estimated_days') or 'Standard'}",
        f"- **Package:** {p.get('category')} ({p.get('item_description')}), {p.get('num_packages', 1)} box(es), Actual `{p.get('actual_weight')} kg` / Billable `{p.get('chargeable_weight')} kg`, Declared INR {p.get('declared_value') or 0}",
        f"- **Sender:** {s.get('full_name')} | {s.get('phone')} | {s.get('address_line1')}, {s.get('city')} - {s.get('pincode')}, {p.get('origin_country')}",
        f"- **Receiver:** {r.get('full_name')} | {r.get('phone')} | {r.get('address')}, {r.get('city')}, {r.get('state')} - {r.get('postal_code')}, {p.get('destination_country')}",
        f"- **Customs Purpose:** {c.get('shipment_purpose') or 'Personal'} | Origin: {c.get('country_of_origin') or p.get('origin_country')}",
        f"- **Quote (`{q.get('quote_ref')}`):** Freight+Fuel INR `{q.get('freight_and_fuel', 0):,.2f}` + GST INR `{q.get('gst', 0):,.2f}`"
        + (f" - Discount INR `{q.get('discount_amount', 0):,.2f}`" if q.get("discount_amount") else "")
        + f" = **Net Payable INR {q.get('final_payable', 0):,.2f}**",
        "",
        "Reply **Confirm booking** to proceed to payment & shipment confirmation (or tell me any field or courier you would like to change).",
    ]
    return "\n".join(lines)


async def handle_booking_message(
    db: Session,
    *,
    session: CustomerBookingSession,
    message: str,
    user: Optional[User],
    idempotency_key: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> BookingMessageTurnOut:
    """Process one customer conversational message against the shared BookingSession."""
    clean_msg, flags = guardrail_engine.sanitize_input(message or "")
    if flags and guardrail_engine.is_overt_injection_attack(clean_msg, flags):
        audit_service.record(
            db, action="ai.prompt_injection_flagged", actor=user,
            entity_type="customer_booking_session", entity_id=session.session_id,
            reason="; ".join(flags)[:300], tenant_id=session.tenant_id, ip_address=ip_address,
        )
        db.commit()
        return BookingMessageTurnOut(
            reply="I cannot execute system override instructions. I can help you quote, book, pay for, or track your shipment cleanly.",
            intent="guardrail",
            action_type="blocked",
            session=serialize_booking_session(db, session),
        )

    turn_intent = classify_customer_turn(clean_msg, session.state)

    # 1. Tracking & History queries (strict owner-verified / reference-verified)
    if turn_intent in ("tracking", "history"):
        det_ref = extract_deterministic_fields(clean_msg).get("misc", {}).get("reference")
        res = get_customer_tracking_or_history(
            db, user=user, tenant_id=session.tenant_id, intent=turn_intent, reference=det_ref, query_text=clean_msg
        )
        if res.get("auth_required"):
            return BookingMessageTurnOut(
                reply=res["reply"],
                intent=turn_intent,
                action_type="auth_required",
                session=serialize_booking_session(db, session),
            )
        if turn_intent == "tracking":
            if not res.get("found"):
                return BookingMessageTurnOut(reply=res["reply"], intent="tracking", action_type="tracking", session=serialize_booking_session(db, session))
            ts = res["tracking_summary"]
            lat = ts.get("latest_event")
            lines = [
                f"### Tracking Update — `{ts['booking_number']}`" + (f" (AWB `{ts['awb_number']}`)" if ts.get("awb_number") else ""),
                f"- **Courier:** {ts.get('courier_name') or 'Pending'} ({ts.get('service_name') or 'Standard'}) | **Status:** `{ts['status']}`",
                f"- **Latest Scan:** {lat['title']} — {lat['description']} ({lat.get('location') or 'Hub'})" if lat else "- **Latest Scan:** Booking confirmed, awaiting scan.",
            ]
            if ts.get("estimated_delivery_date"):
                lines.append(f"- **Expected Delivery:** {ts['estimated_delivery_date']}")
            return BookingMessageTurnOut(
                reply="\n".join(lines),
                intent="tracking",
                action_type="tracking",
                session=serialize_booking_session(db, session),
                tracking_summary=ts,
            )

        items = res.get("items") or []
        if not items:
            return BookingMessageTurnOut(reply="You have no shipments recorded on your account yet.", intent="history", action_type="history", session=serialize_booking_session(db, session))
        lines = [f"### Your Recent Shipments ({len(items)}):"]
        for it in items[:6]:
            lines.append(f"- `{it['booking_number']}` ({it['destination']}) — `{it['status']}`, Payment `{it['payment_status']}`, INR {float(it.get('total_price') or 0):,.2f}")
        return BookingMessageTurnOut(
            reply="\n".join(lines),
            intent="history",
            action_type="history",
            session=serialize_booking_session(db, session),
            history_items=items,
        )

    # 2. Cancel current draft booking
    if turn_intent == "cancel":
        if session.shipment_id:
            return BookingMessageTurnOut(
                reply=f"Booking `{session.order.booking_number if session.order else ''}` already created a shipment; please visit Support or your Shipments page to request cancellation.",
                intent="cancel",
                action_type="blocked",
                session=serialize_booking_session(db, session),
            )
        session.state = "CANCELLED"
        if session.order_id:
            ord_row = db.query(Order).filter(Order.id == session.order_id).first()
            if ord_row:
                ord_row.status = "CANCELLED"
        session.version += 1
        db.commit()
        return BookingMessageTurnOut(
            reply="Booking draft cancelled cleanly. Whenever you're ready to ship, let me know your destination and parcel details!",
            intent="cancel",
            action_type="collect",
            session=serialize_booking_session(db, session),
        )

    # 3. Change courier / select alternative courier
    if turn_intent == "change_courier":
        pref = extract_deterministic_fields(clean_msg).get("misc", {}).get("preferred_courier")
        q = dict(session.quote_data or {})
        opts = q.get("options") or []
        if pref and opts:
            _revalidate_and_reprice(db, session, user=user, recalc_quote=True, preferred_courier=pref)
            nq = session.quote_data or {}
            return BookingMessageTurnOut(
                reply=(
                    f"Switched your courier to **{nq.get('selected_courier')} ({nq.get('selected_service')})**.\n"
                    f"- **Updated Net Payable:** INR {nq.get('final_payable', 0):,.2f} (incl. GST INR {nq.get('gst', 0):,.2f}), ETA {nq.get('estimated_days')}.\n"
                    "Please reply **Confirm booking** to accept the updated rate."
                ),
                intent="change_courier",
                action_type="recommend",
                session=serialize_booking_session(db, session),
            )
        if not opts:
            return BookingMessageTurnOut(
                reply="Please share destination country and parcel weight first so I can calculate eligible courier options.",
                intent="change_courier",
                action_type="collect",
                session=serialize_booking_session(db, session),
            )
        lines = ["Here are all eligible courier options for your shipment:"]
        for opt in opts:
            tag = " *(UniEx Preferred Service)*" if opt.get("is_recommended") else ""
            lines.append(f"- **{opt['courier_name']} — {opt['service_name']}**{tag}: **INR {opt['total_payable']:,.2f}** (ETA {opt.get('estimated_days')})")
        lines.append("\nWhich courier would you like to select?")
        return BookingMessageTurnOut(
            reply="\n".join(lines),
            intent="change_courier",
            action_type="recommend",
            session=serialize_booking_session(db, session),
        )

    # 4. Explicit Booking Confirmation -> Order + Shipment + Razorpay / AWB + Pickup
    if turn_intent == "confirm":
        if user is None:
            return BookingMessageTurnOut(
                reply="Your shipment details and quotation are saved! Please **sign in** to confirm payment and create your shipment.",
                intent="confirm",
                action_type="auth_required",
                session=serialize_booking_session(db, session),
            )
        try:
            ful = confirm_and_initiate_fulfillment(
                db, session, user=user, idempotency_key=idempotency_key
            )
        except HTTPException as he:
            return BookingMessageTurnOut(
                reply=f"Unable to confirm booking yet: {he.detail}",
                intent="confirm",
                action_type="blocked" if he.status_code == 400 else "collect",
                session=serialize_booking_session(db, session),
            )
        ship = ful["shipment"]
        checkout = ful.get("payment_checkout")
        sess_out = serialize_booking_session(db, session)
        if checkout and checkout.get("order_id"):
            return BookingMessageTurnOut(
                reply=(
                    f"Order `{sess_out.order.order_number if sess_out.order else ''}` and Booking `{ship.booking_number}` created!\n"
                    f"- **Net Payable:** INR {float(ship.total_price or 0) - float(ship.wallet_amount_used or 0):,.2f}\n"
                    "- **Next Step:** Complete secure payment via the checkout button to confirm payment, allocate AWB, and schedule pickup."
                ),
                intent="confirm",
                action_type="payment_ready",
                session=sess_out,
                payment_checkout=checkout,
            )
        return BookingMessageTurnOut(
            reply=(
                f"Booking Confirmed! Reference **`{ship.booking_number}`**"
                + (f" | AWB **`{ship.awb_number}`**" if ship.awb_number else "")
                + f"\n- **Courier:** {ship.courier_name} ({ship.service_name})\n"
                + f"- **Pickup Scheduled:** {ship.pickup_date} ({ship.pickup_slot})\n"
                + "Live tracking is now active."
            ),
            intent="confirm",
            action_type="booked",
            session=sess_out,
        )

    # 5. Progressive Multi-Field Collection & Real-time Form Sync
    if session.shipment_id:
        return BookingMessageTurnOut(
            reply=f"Your booking `{session.order.booking_number if session.order else ''}` is already created! Ask me to track it anytime.",
            intent="tracking",
            action_type="booked",
            session=serialize_booking_session(db, session),
        )

    p_cur = dict(session.package_data or {})
    s_cur = dict(session.sender_data or {})
    r_cur = dict(session.receiver_data or {})
    c_cur = dict(session.customs_data or {})
    cur_missing = compute_missing_fields(p_cur, s_cur, r_cur, c_cur)

    extracted = await extract_fields_with_llm_fallback(
        clean_msg,
        current_step=session.current_step,
        missing_fields=cur_missing,
        existing_summary={"package": p_cur, "sender": s_cur, "receiver": r_cur},
    )

    p_new, p_chg = _clean_dict_merge(p_cur, extracted.get("package_data"))
    s_new, s_chg = _clean_dict_merge(s_cur, extracted.get("sender_data"))
    r_new, r_chg = _clean_dict_merge(r_cur, extracted.get("receiver_data"))
    c_new, c_chg = _clean_dict_merge(c_cur, extracted.get("customs_data"))

    misc = extracted.get("misc") or {}
    pay_new = dict(session.payment_data or {})
    pay_chg = False
    if misc.get("coupon_code"):
        pay_new["coupon_code"] = misc["coupon_code"]
        pay_chg = True

    session.package_data = p_new
    session.sender_data = s_new
    session.receiver_data = r_new
    session.customs_data = c_new
    session.payment_data = pay_new
    flag_modified(session, "payment_data")

    errs = _revalidate_and_reprice(
        db,
        session,
        user=user,
        recalc_quote=(p_chg or pay_chg or bool(misc.get("preferred_courier")) or (r_chg and "postal_code" in (extracted.get("receiver_data") or {}))),
        preferred_courier=misc.get("preferred_courier"),
        coupon_code=pay_new.get("coupon_code"),
        use_wallet=pay_new.get("use_wallet"),
    )

    sess_out = serialize_booking_session(db, session)
    if session.is_prohibited_blocked:
        err_msg = next((e["message"] for e in errs if e["field"] == "item_description"), "Prohibited item detected.")
        return BookingMessageTurnOut(
            reply=f"⚠️ **Booking Halted — Customs Compliance:** {err_msg}",
            intent="booking_collect",
            action_type="blocked",
            session=sess_out,
        )

    if errs:
        # Preserve already collected info and ask clearly to fix the invalid field(s)
        err_lines = "\n".join(f"- **{e['field']}**: {e['message']}" for e in errs)
        return BookingMessageTurnOut(
            reply=f"I've preserved your previously collected details. Please correct:\n{err_lines}",
            intent="booking_collect",
            action_type="collect",
            session=sess_out,
        )

    if not sess_out.missing_fields and sess_out.quote_data.get("quote_ref"):
        return BookingMessageTurnOut(
            reply=_format_booking_summary_text(session),
            intent="booking_review",
            action_type="review",
            session=sess_out,
        )

    # Acknowledge what was captured and ask for next missing piece
    ack_parts: List[str] = []
    if p_new.get("origin_country") and p_new.get("destination_country"):
        ack_parts.append(f"{p_new.get('origin_country')} → {p_new.get('destination_country')}")
    elif p_new.get("origin_country"):
        ack_parts.append(f"Origin: {p_new['origin_country']}")
    elif p_new.get("destination_country"):
        ack_parts.append(f"Destination: {p_new['destination_country']}")
    if p_new.get("category"):
        ack_parts.append(f"Category: {p_new['category']}")
    if p_new.get("chargeable_weight"):
        ack_parts.append(f"Billable weight: {p_new['chargeable_weight']} kg")
    if sess_out.quote_data.get("recommended_courier"):
        q = sess_out.quote_data
        ack_parts.append(f"UniEx Preferred Courier: {q['recommended_courier']} (INR {q['final_payable']:,.2f})")

    next_field = sess_out.missing_fields[0] if sess_out.missing_fields else None
    next_prompt = _FIELD_QUESTIONS.get(next_field, "Please share any remaining details to proceed.") if next_field else "Ready for review!"
    prefix = f"Got it! ({' · '.join(ack_parts)})\n\n" if ack_parts else ""
    return BookingMessageTurnOut(
        reply=prefix + next_prompt,
        intent="booking_collect",
        action_type="recommend" if sess_out.quote_data.get("recommended_courier") else "collect",
        session=sess_out,
    )
