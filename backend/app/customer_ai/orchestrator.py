"""Unified Customer AI & Booking Session State Machine Orchestrator.

Maintains one canonical `CustomerBookingSession` shared across the floating
Customer AI widget and the 4-step `/book` UI. Never exposes internal costs or
margins, never invents rates/AWBs/statuses, and delegates all mutations to
authoritative backend services.
"""
import asyncio
import datetime
import hashlib
import json
import logging
import time
import uuid
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.ai.governance.guardrails import guardrail_engine
from app.core import redis_state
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
    compute_confirmation_hash,
    compute_missing_fields,
    compute_next_chat_slot,
    get_authoritative_categories,
    validate_email_address,
    validate_extracted_updates,
    validate_package_section,
    validate_person_name,
    validate_phone_number,
    validate_receiver_section,
    validate_sender_section,
)
from app.models.customer_booking import CustomerBookingSession, Order
from app.models.shipment import Shipment
from app.models.user import User
from app.schemas.customer_booking_ai import (
    AutocorrectionOut,
    BookingMessageTurnOut,
    BookingSessionPatchIn,
    CustomerBookingSessionOut,
    OrderSummaryOut,
    RejectedFieldOut,
)
from app.services import address_validation_service, audit_service

logger = logging.getLogger("icms.customer_ai.orchestrator")

_FIELD_QUESTIONS: Dict[str, str] = {
    "sender.full_name": "Let's start with **Step 1: Sender & Pickup Details (India)**. What is the sender's full name?",
    "sender.phone": "What is the sender's **10-digit Indian mobile number**? (e.g., `+91 9876543210`)",
    "sender.email": "What is the sender's **email address** for booking updates and receipts? (e.g., `name@example.com`)",
    "sender.pincode": "What is the **6-digit Indian pickup PIN code**? (e.g., `411001` or `600032`)",
    "sender.address_line1": "What is **Pickup Address Line 1** (house/flat no., building, street)?",
    "sender.address_line2": "Optional **Pickup Address Line 2** (landmark/apartment/saved address), or reply `skip` to continue.",
    "sender.city": "Which Indian **pickup city** should our courier collect from?",
    "sender.state": "Which **Indian State or Union Territory** is this pickup in? (e.g., `Maharashtra`, `Tamil Nadu`)",
    "package.origin_country": "Which country will the shipment be picked up from? (Default is `India`)",
    "package.destination_country": "Now for **Step 2: Receiver & Delivery Destination** — which international country are you shipping to? (e.g., `United States`, `United Kingdom`, `UAE`, `Singapore`)",
    "receiver.full_name": "What is the **receiver / consignee's full name**?",
    "receiver.phone": "What is the **receiver's phone number** including country dial code? (e.g., `+1 415 555 0199` or `+44 7700 900123`)",
    "receiver.email": "Optional **receiver email address** for delivery tracking alerts, or reply `skip` to continue:",
    "receiver.address": "What is the **delivery street address** (house/apt no. & street)?",
    "receiver.city": "Which **destination city** is the delivery going to?",
    "receiver.state": "What is the destination **State / Province / Region**?",
    "receiver.postal_code": "What is the destination **Postal / ZIP code**? (e.g., `10001` for US, `SW1A 2AA` for UK)",
    "package.destination_pincode": "What is the destination **Postal / ZIP code**? (e.g., `10001` for US, `SW1A 2AA` for UK)",
    "package.category": "Now for **Step 3: Package & Carrier Specifications** — are you shipping **Documents** (`Document & Parcels`) or **Goods/Parcel** (e.g., `Apparel & Textiles`, `Electronics & Spares`, `Medicines`, `Personal Effects`)?",
    "package.item_description": "**What are you shipping?** Briefly describe the items inside the package (e.g., `cotton shirts`, `documents`, `laptop spare parts`).",
    "package.actual_weight": "What is the package **weight in KG** (e.g., `2.5 kg`)? Or say **`don't know weight`** for a 1 kg advance estimate.",
    "package.dimensions": "Optional box dimensions **L × W × H in cm** (e.g., `40x30x20 cm`), or reply `skip` to continue.",
    "package.length": "What are the package dimensions (Length x Width x Height in cm, e.g., `40x30x20 cm`)?",
    "package.width": "What is the package width in cm?",
    "package.height": "What is the package height in cm?",
    "package.declared_value": "What is the **declared value** of the items for customs (in INR between `1` and `25,000`, e.g., `5000`)?",
    "customs.shipment_purpose": "For customs compliance, is this shipment **Personal**, **Gift**, or **Commercial**?",
    "quote.selected_courier": "Here are your live courier rates — which shipping service would you like to select?",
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

    snd_missing = [m for m in missing if m.startswith("sender.")]
    rcv_missing = [m for m in missing if m.startswith("receiver.") or m == "package.destination_country"]
    pkg_missing = [m for m in missing if (m.startswith("package.") and m != "package.destination_country") or m.startswith("customs.")]

    if snd_missing or any(e.get("step") == 1 for e in errors):
        return 1, "SENDER_DETAILS_PENDING"

    if rcv_missing or any(e.get("step") == 2 for e in errors):
        return 2, "RECEIVER_DETAILS_PENDING"

    if pkg_missing or any(e.get("step") == 3 for e in errors):
        st = "PACKAGE_DETAILS_PENDING" if p.get("destination_country") else "INITIAL"
        return 3, st

    if not q or not q.get("quote_ref"):
        return 3, "QUOTATION_PENDING"

    if session.confirmation_accepted_at:
        return 4, "BOOKING_CONFIRMED"
    return 4, "BOOKING_REVIEW"


def _compute_confirmation_hash(session: CustomerBookingSession) -> str:
    return compute_confirmation_hash(session)


def _session_lock_key(session_id: str) -> str:
    return f"booking_session:lock:{session_id}"


def _acquire_sync_session_lock(session_id: str) -> str:
    key = _session_lock_key(session_id)
    for _ in range(3):
        if redis_state.acquire_lock(key, ttl_seconds=10):
            return key
        time.sleep(0.05)
    raise HTTPException(status_code=409, detail="Booking session is busy with another update. Please retry.")


async def _acquire_async_session_lock(session_id: str) -> str:
    key = _session_lock_key(session_id)
    for _ in range(3):
        if redis_state.acquire_lock(key, ttl_seconds=10):
            return key
        await asyncio.sleep(0.05)
    raise HTTPException(status_code=409, detail="Booking session is busy with another update. Please retry.")


def _release_session_lock(key: str) -> None:
    redis_state.delete_key(key)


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
            if user.full_name and validate_person_name(user.full_name, side="sender")[0]:
                prefill_sender["full_name"] = user.full_name.strip()
            if user.phone and validate_phone_number(user.phone, country="India", side="sender")[0]:
                prefill_sender["phone"] = user.phone.strip()
            if user.email and validate_email_address(user.email, required=True, side="sender")[0]:
                prefill_sender["email"] = user.email.strip().lower()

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
    extra_validation_errors: Optional[List[Dict[str, Any]]] = None,
) -> List[Dict[str, Any]]:
    p = dict(session.package_data or {})
    s = dict(session.sender_data or {})
    r = dict(session.receiver_data or {})
    c = dict(session.customs_data or {})

    if not p.get("origin_country") and (s.get("pincode") or s.get("city") or s.get("full_name") or p.get("destination_country")):
        p["origin_country"] = "India"
        p["origin_country_code"] = "IN"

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
    all_errs = pkg_errs + snd_errs + rcv_errs + list(extra_validation_errors or [])

    session.package_data = p
    session.sender_data = s
    session.receiver_data = r
    session.customs_data = c
    session.is_prohibited_blocked = bool(session.is_prohibited_blocked or blocked)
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
            all_errs.append({"field": "quote", "step": 3, "message": q_err})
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

    new_hash = _compute_confirmation_hash(session)
    if recalc_quote or (session.pending_confirmation_hash and session.pending_confirmation_hash != new_hash):
        # Invalidate prior explicit confirmation whenever pricing/details change
        session.confirmation_accepted_at = None
    session.pending_confirmation_hash = new_hash

    session.version += 1
    session.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(session)

    # Best-effort non-blocking CRM & Draft Order sync when contact/quote exist
    try:
        if (s.get("phone") or (user and user.phone)) and not session.shipment_id:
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
    lock_key = _acquire_sync_session_lock(session.session_id)
    try:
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
    finally:
        _release_session_lock(lock_key)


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
    allow_llm: bool = True,
) -> BookingMessageTurnOut:
    """Process one customer conversational message against the shared BookingSession."""
    lock_key = await _acquire_async_session_lock(session.session_id)
    try:
        return await _handle_booking_message_locked(
            db,
            session=session,
            message=message,
            user=user,
            idempotency_key=idempotency_key,
            ip_address=ip_address,
            allow_llm=allow_llm,
        )
    finally:
        _release_session_lock(lock_key)


async def _handle_booking_message_locked(
    db: Session,
    *,
    session: CustomerBookingSession,
    message: str,
    user: Optional[User],
    idempotency_key: Optional[str] = None,
    ip_address: Optional[str] = None,
    allow_llm: bool = True,
) -> BookingMessageTurnOut:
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
        cur_missing_for_confirm = compute_missing_fields(
            dict(session.package_data or {}),
            dict(session.sender_data or {}),
            dict(session.receiver_data or {}),
            dict(session.customs_data or {}),
        )
        if cur_missing_for_confirm or session.state not in ("BOOKING_REVIEW", "BOOKING_CONFIRMED", "COURIER_SELECTED"):
            next_s = cur_missing_for_confirm[0] if cur_missing_for_confirm else None
            msg_hint = _FIELD_QUESTIONS.get(next_s, "Please review your booking summary before confirming.") if next_s else "Please review your booking summary before confirming."
            return BookingMessageTurnOut(
                reply=f"Let's complete and review all required details first before creating your booking.\n\n{msg_hint}",
                intent="booking_collect",
                action_type="collect",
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
    cur_next_slot = compute_next_chat_slot(p_cur, s_cur, r_cur, c_cur, session.quote_data)
    ordered_missing = ([cur_next_slot] + [m for m in cur_missing if m != cur_next_slot]) if cur_next_slot else cur_missing

    extracted = await extract_fields_with_llm_fallback(
        clean_msg,
        current_step=session.current_step,
        missing_fields=ordered_missing,
        existing_summary={"package": p_cur, "sender": s_cur, "receiver": r_cur},
        allow_llm=allow_llm,
    )

    accepted_updates, rejected_raw, prohibited_hit = validate_extracted_updates(
        db,
        session.tenant_id,
        current_pkg=p_cur,
        current_sender=s_cur,
        current_receiver=r_cur,
        current_customs=c_cur,
        candidate_updates=extracted,
    )

    # Best-effort address verification (matching /book validateAddressViaAPI, non-blocking on network errors)
    cand_snd_merged = {**s_cur, **(accepted_updates.get("sender_data") or {})}
    if (
        (accepted_updates.get("sender_data") or {}).get("address_line1")
        and cand_snd_merged.get("city")
        and cand_snd_merged.get("pincode")
    ):
        try:
            s_addr_res = await asyncio.to_thread(
                address_validation_service.validate_address,
                cand_snd_merged["address_line1"],
                cand_snd_merged.get("city") or "",
                cand_snd_merged.get("state") or "",
                cand_snd_merged.get("pincode") or "",
                "India",
            )
            if s_addr_res and s_addr_res.get("is_valid") is False:
                accepted_updates["sender_data"].pop("address_line1", None)
                rejected_raw.append({
                    "field": "sender.address_line1",
                    "label": "Pickup Address",
                    "submitted_value": cand_snd_merged["address_line1"],
                    "reason": s_addr_res.get("message") or "Pickup address could not be verified.",
                    "expected_format": "Valid Indian street address matching city and PIN",
                    "example": "42 MG Road, Camp",
                })
        except Exception as exc:
            logger.debug("Sender chat address validation skipped: %s", exc)

    cand_rcv_merged = {**r_cur, **(accepted_updates.get("receiver_data") or {})}
    cand_dest = (accepted_updates.get("package_data") or {}).get("destination_country") or p_cur.get("destination_country")
    if (
        (accepted_updates.get("receiver_data") or {}).get("address")
        and cand_rcv_merged.get("city")
        and (cand_rcv_merged.get("postal_code") or p_cur.get("destination_pincode"))
        and cand_dest
    ):
        try:
            r_addr_res = await asyncio.to_thread(
                address_validation_service.validate_address,
                cand_rcv_merged["address"],
                cand_rcv_merged.get("city") or "",
                cand_rcv_merged.get("state") or "",
                cand_rcv_merged.get("postal_code") or p_cur.get("destination_pincode") or "",
                str(cand_dest),
            )
            if r_addr_res and r_addr_res.get("is_valid") is False:
                accepted_updates["receiver_data"].pop("address", None)
                rejected_raw.append({
                    "field": "receiver.address",
                    "label": "Delivery Street Address",
                    "submitted_value": cand_rcv_merged["address"],
                    "reason": r_addr_res.get("message") or "Delivery address could not be verified.",
                    "expected_format": "Valid destination street address",
                    "example": "221B Baker Street",
                })
        except Exception as exc:
            logger.debug("Receiver chat address validation skipped: %s", exc)

    # Track per-field retry counts in Redis state (reset on valid acceptance, surface help tip at >= 3 failures)
    for sec_prefix, sec_key in (("sender.", "sender_data"), ("receiver.", "receiver_data"), ("package.", "package_data"), ("customs.", "customs_data")):
        for fk in (accepted_updates.get(sec_key) or {}).keys():
            redis_state.delete_key(f"booking_session:retry:{session.session_id}:{sec_prefix}{fk}")
    escalated_retry_tip = ""
    if rejected_raw:
        max_retry_field = None
        max_retries = 0
        for rej in rejected_raw:
            cnt = int(redis_state.incr_float(f"booking_session:retry:{session.session_id}:{rej['field']}", 1.0, ttl_seconds=1800))
            if cnt >= 3 and cnt > max_retries:
                max_retries = cnt
                max_retry_field = rej
        if max_retry_field is not None:
            ex = f" (`{max_retry_field['example']}`)" if max_retry_field.get("example") else ""
            escalated_retry_tip = (
                f"\n\nTip: Trouble with **{max_retry_field['label']}**? "
                f"Expected: {max_retry_field['expected_format']}{ex} — or type `talk to support` for assistance."
            )

    p_new, p_chg = _clean_dict_merge(p_cur, accepted_updates.get("package_data"))
    s_new, s_chg = _clean_dict_merge(s_cur, accepted_updates.get("sender_data"))
    r_new, r_chg = _clean_dict_merge(r_cur, accepted_updates.get("receiver_data"))
    c_new, _ = _clean_dict_merge(c_cur, accepted_updates.get("customs_data"))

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
    if prohibited_hit:
        session.is_prohibited_blocked = True
    flag_modified(session, "payment_data")

    rejected_field_names = {r["field"] for r in rejected_raw}
    autocorr_models = [
        AutocorrectionOut(**a)
        for a in (extracted.get("autocorrections") or [])
        if a.get("field") not in rejected_field_names
    ]
    rejected_models = [RejectedFieldOut(**r) for r in rejected_raw]
    extra_errs = [
        {
            "field": r["field"],
            "step": 1 if r["field"].startswith("sender.") else (2 if r["field"].startswith("receiver.") or r["field"] == "package.destination_country" else 3),
            "message": r["reason"],
            "example": r.get("example"),
        }
        for r in rejected_raw
    ]

    errs = _revalidate_and_reprice(
        db,
        session,
        user=user,
        recalc_quote=(
            p_chg
            or pay_chg
            or bool(misc.get("preferred_courier"))
            or (r_chg and "postal_code" in (accepted_updates.get("receiver_data") or {}))
        ),
        preferred_courier=misc.get("preferred_courier"),
        coupon_code=pay_new.get("coupon_code"),
        use_wallet=pay_new.get("use_wallet"),
        extra_validation_errors=extra_errs,
    )

    sess_out = serialize_booking_session(db, session)
    if session.is_prohibited_blocked:
        err_msg = next((e["message"] for e in errs if "item_description" in str(e.get("field", ""))), "Prohibited item detected.")
        return BookingMessageTurnOut(
            reply=f"⚠️ **Booking Halted — Customs Compliance:** {err_msg}",
            intent="booking_collect",
            action_type="blocked",
            session=sess_out,
            autocorrections=autocorr_models,
            rejected_fields=rejected_models,
        )

    blocking_errs = [
        e for e in errs
        if e.get("field") != "quote" or not sess_out.missing_fields or bool(misc.get("preferred_courier")) or turn_intent == "pricing_info"
    ]
    if rejected_models or blocking_errs:
        notes_prefix = ""
        if autocorr_models:
            notes_prefix = " · ".join(f'Corrected `{a.original}` → `{a.corrected}`' for a in autocorr_models) + "\n\n"
        if rejected_models:
            err_lines = "\n".join(
                f"- **{r.label}** (`{r.submitted_value}`): {r.reason}\n  Expected: *{r.expected_format}*"
                + (f" (e.g., `{r.example}`)" if r.example else "")
                for r in rejected_models
            )
            reprompt = f"\n\nPlease re-enter **{rejected_models[0].label}** to continue.{escalated_retry_tip}"
            return BookingMessageTurnOut(
                reply=f"{notes_prefix}That entry could not be saved (your valid details are preserved):\n{err_lines}{reprompt}",
                intent="booking_collect",
                action_type="validation_error",
                session=sess_out,
                autocorrections=autocorr_models,
                rejected_fields=rejected_models,
            )
        err_lines = "\n".join(f"- **{e['field']}**: {e['message']}" for e in blocking_errs)
        return BookingMessageTurnOut(
            reply=f"{notes_prefix}I've preserved your valid details. Please correct:\n{err_lines}",
            intent="booking_collect",
            action_type="validation_error",
            session=sess_out,
            autocorrections=autocorr_models,
            rejected_fields=rejected_models,
        )

    if not sess_out.missing_fields and sess_out.quote_data.get("quote_ref"):
        corr_banner = (
            " · ".join(f'Corrected `{a.original}` → `{a.corrected}`' for a in autocorr_models) + "\n\n"
            if autocorr_models
            else ""
        )
        return BookingMessageTurnOut(
            reply=corr_banner + _format_booking_summary_text(session),
            intent="booking_review",
            action_type="review",
            session=sess_out,
            autocorrections=autocorr_models,
        )

    # Acknowledge what was captured (including autocorrection transparency) and prompt next sequential slot
    ack_parts: List[str] = []
    if s_chg:
        if accepted_updates["sender_data"].get("full_name"):
            ack_parts.append(f"Sender: {s_new['full_name']}")
        if accepted_updates["sender_data"].get("city"):
            ack_parts.append(f"Pickup City: {s_new['city']}")
    if r_chg and accepted_updates["receiver_data"].get("full_name"):
        ack_parts.append(f"Receiver: {r_new['full_name']}")
    if p_new.get("origin_country") and p_new.get("destination_country") and p_chg:
        ack_parts.append(f"{p_new.get('origin_country')} → {p_new.get('destination_country')}")
    if p_chg and p_new.get("category"):
        ack_parts.append(f"Category: {p_new['category']}")
    if p_chg and p_new.get("weight_pending"):
        ack_parts.append("Estimated weight: 1.0 kg advance estimate")
    elif p_chg and p_new.get("chargeable_weight"):
        ack_parts.append(f"Billable weight: {p_new['chargeable_weight']} kg")
    if sess_out.quote_data.get("recommended_courier"):
        q = sess_out.quote_data
        ack_parts.append(f"UniEx Preferred Courier: {q['recommended_courier']} (INR {q['final_payable']:,.2f})")

    next_slot = compute_next_chat_slot(p_new, s_new, r_new, c_new, sess_out.quote_data)
    next_prompt = _FIELD_QUESTIONS.get(next_slot, "Please share any remaining details to proceed.") if next_slot else "Ready for review!"
    corr_prefix = (" · ".join(f'Corrected `{a.original}` → `{a.corrected}`' for a in autocorr_models) + "\n") if autocorr_models else ""
    ack_prefix = f"Got it! ({' · '.join(ack_parts)})\n\n" if ack_parts else ""
    return BookingMessageTurnOut(
        reply=corr_prefix + ack_prefix + next_prompt,
        intent="booking_collect",
        action_type="recommend" if sess_out.quote_data.get("recommended_courier") else "collect",
        session=sess_out,
        autocorrections=autocorr_models,
    )
