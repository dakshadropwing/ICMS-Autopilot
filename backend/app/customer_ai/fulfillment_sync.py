"""CRM Lead Sync, Order ORM Sync, Payment Capture Finalization, Shipment, AWB, Pickup & Tracking.

Strictly reuses UniEx authoritative services:
- crm_service (lead deduplication & activity trail)
- shipment_service (create_shipment, allocate_awb, auto_assign_pickup, get_public_tracking)
- payment_service (create_order / verify_and_capture / Razorpay webhook)
- wallet_service (wallet debit / balance lookup)
"""
import datetime
import logging
import random
import string
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.services.notification_service import normalize_phone_e164
from app.models.cash import Exception_
from app.models.crm import CRMActivity, CRMLead
from app.models.customer_booking import CustomerBookingSession, Order
from app.models.payment import Payment
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.user import User
from app.schemas.crm import LeadCreate
from app.schemas.shipment import ShipmentCreate
from app.services import crm_service, payment_service, shipment_service, wallet_service

logger = logging.getLogger("icms.customer_ai.fulfillment")


def _unique_order_number(db: Session) -> str:
    today = datetime.date.today().strftime("%Y%m%d")
    for _ in range(25):
        cand = f"ORD-{today}-{''.join(random.choices(string.digits, k=4))}"
        if not db.query(Order).filter(Order.order_number == cand).first():
            return cand
    return f"ORD-{today}-{''.join(random.choices(string.ascii_uppercase + string.digits, k=6))}"


def sync_crm_lead_from_session(
    db: Session,
    session: CustomerBookingSession,
    *,
    user: Optional[User] = None,
    converted: bool = False,
    shipment: Optional[Shipment] = None,
    order: Optional[Order] = None,
) -> Optional[CRMLead]:
    """Create or update a single deduplicated CRMLead tied to this booking session."""
    s_data = dict(session.sender_data or {})
    p_data = dict(session.package_data or {})
    q_data = dict(session.quote_data or {})

    raw_phone = s_data.get("phone") or (user.phone if user else None)
    norm_phone = normalize_phone_e164(raw_phone) or (str(raw_phone).strip() if raw_phone else None)
    raw_email = (s_data.get("email") or (user.email if user else "")).strip().lower() or None
    full_name = s_data.get("full_name") or (user.full_name if user else None)

    if not norm_phone and not raw_email:
        return None
    if not norm_phone:
        # CRMLead.phone is NOT NULL; only create/sync once a phone is available
        return None

    lead: Optional[CRMLead] = None
    if session.crm_lead_id:
        lead = db.query(CRMLead).filter(
            CRMLead.id == session.crm_lead_id,
            CRMLead.tenant_id == session.tenant_id,
        ).first()

    if lead is None:
        filters = [CRMLead.phone == norm_phone]
        if raw_email:
            filters.append(CRMLead.email == raw_email)
        lead = db.query(CRMLead).filter(
            CRMLead.tenant_id == session.tenant_id,
            or_(*filters),
        ).order_by(CRMLead.id.desc()).first()

    orig_country = p_data.get("origin_country")
    orig_code = getattr(session, "origin_country_code", None) or p_data.get("origin_country_code")
    dest_country = p_data.get("destination_country")
    dest_code = getattr(session, "destination_country_code", None) or p_data.get("destination_country_code")
    req_note = (
        f"[AI Session {session.session_id}] "
        f"Lane: {p_data.get('origin_city') or orig_country or 'Origin TBD'} ({orig_country or 'TBD'}) -> {dest_country or 'Dest TBD'}, "
        f"Category: {p_data.get('category') or 'TBD'}, "
        f"Weight: {p_data.get('chargeable_weight') or p_data.get('actual_weight') or 'TBD'} kg"
    )
    if order:
        req_note += f", Order: {order.order_number}"
    if shipment:
        req_note += f", Booking: {shipment.booking_number}"

    actor_id = user.id if user else None
    if lead is None:
        lead = crm_service.create_lead(
            session.tenant_id,
            LeadCreate(
                full_name=full_name or "Website AI Prospect",
                phone=norm_phone,
                email=raw_email,
                city=s_data.get("city") or p_data.get("origin_city"),
                state=s_data.get("state") or p_data.get("origin_state"),
                country=orig_country,
                shipment_category=p_data.get("category"),
                preferred_destination_countries=dest_country,
                preferred_service=q_data.get("selected_courier"),
                estimated_monthly_value=float(q_data.get("final_payable") or 0.0) or None,
                source="Website AI Assistant",
                pipeline_stage="Booking Confirmed" if converted else ("Quotation Sent" if q_data.get("quote_ref") else "Requirement Identified"),
                notes=req_note,
            ),
            user_id=actor_id,
            db=db,
        )
        lead.origin_country = orig_country
        lead.origin_country_code = orig_code
        lead.destination_country = dest_country
        lead.destination_country_code = dest_code
    else:
        if orig_country:
            lead.country = orig_country
            lead.origin_country = orig_country
            if orig_code:
                lead.origin_country_code = orig_code
        if dest_country:
            lead.destination_country = dest_country
            if dest_code:
                lead.destination_country_code = dest_code
        if full_name and (not lead.full_name or lead.full_name == "Website AI Prospect"):
            lead.full_name = full_name
        if raw_email and not lead.email:
            lead.email = raw_email
        if s_data.get("city"):
            lead.city = s_data.get("city")
        if s_data.get("state"):
            lead.state = s_data.get("state")
        if p_data.get("category"):
            lead.shipment_category = p_data.get("category")
        if dest_country:
            lead.preferred_destination_countries = dest_country
        if q_data.get("selected_courier"):
            lead.preferred_service = q_data.get("selected_courier")
        if not lead.source:
            lead.source = "Website AI Assistant"
        if converted:
            lead.pipeline_stage = "Won"
            lead.status = "converted"
            if user:
                lead.converted_customer_id = user.id
            lead.converted_at = lead.converted_at or datetime.datetime.utcnow()
        elif q_data.get("quote_ref") and lead.pipeline_stage in (None, "New", "Qualified", "Requirement Identified"):
            lead.pipeline_stage = "Quotation Sent"
        existing_notes = lead.notes or ""
        if session.session_id not in existing_notes or (converted and shipment and shipment.booking_number not in existing_notes):
            lead.notes = (existing_notes + "\n" + req_note).strip()[:2000]
            db.add(CRMActivity(
                tenant_id=session.tenant_id,
                lead_id=lead.id,
                user_id=actor_id,
                activity_type="Booking Converted" if converted else "AI Booking Progress",
                notes=req_note,
            ))

    session.crm_lead_id = lead.id
    db.commit()
    db.refresh(lead)
    return lead


def sync_order_from_session(
    db: Session,
    session: CustomerBookingSession,
    *,
    user: Optional[User] = None,
    status_override: Optional[str] = None,
    idempotency_key: Optional[str] = None,
) -> Order:
    """Create or update the canonical 1:1 Order (ORM) record for a booking session."""
    q = dict(session.quote_data or {})
    p = dict(session.package_data or {})
    s = dict(session.sender_data or {})
    r = dict(session.receiver_data or {})
    c = dict(session.customs_data or {})
    pay = dict(session.payment_data or {})

    order: Optional[Order] = None
    if session.order_id:
        order = db.query(Order).filter(
            Order.id == session.order_id,
            Order.tenant_id == session.tenant_id,
        ).first()

    if order is None:
        order = Order(
            order_number=_unique_order_number(db),
            tenant_id=session.tenant_id,
            customer_id=session.customer_id or (user.id if user else None),
            crm_lead_id=session.crm_lead_id,
            status=status_override or "DRAFT",
        )
        db.add(order)
        db.flush()
        session.order_id = order.id

    if session.customer_id and not order.customer_id:
        order.customer_id = session.customer_id
    if session.crm_lead_id:
        order.crm_lead_id = session.crm_lead_id
    if idempotency_key and not order.idempotency_key:
        order.idempotency_key = idempotency_key

    order.origin_country_code = getattr(session, "origin_country_code", None) or p.get("origin_country_code")
    order.origin_country_name = getattr(session, "origin_country_name", None) or p.get("origin_country")
    order.destination_country_code = getattr(session, "destination_country_code", None) or p.get("destination_country_code")
    order.destination_country_name = getattr(session, "destination_country_name", None) or p.get("destination_country")
    order.quote_ref = q.get("quote_ref")
    order.courier_name = q.get("selected_courier")
    order.service_name = q.get("selected_service")
    order.recommended_courier = q.get("recommended_courier")
    order.recommended_service = q.get("recommended_service")
    order.decision_reference = q.get("decision_reference")
    order.subtotal_amount = float(q.get("freight_and_fuel") or 0.0)
    order.tax_amount = float(q.get("gst") or 0.0)
    order.discount_amount = float(q.get("discount_amount") or 0.0)
    order.wallet_amount_used = float(q.get("wallet_amount_used") or 0.0)
    order.final_amount = float(q.get("final_payable") or 0.0)
    order.coupon_code = q.get("coupon_code")
    order.payment_mode = pay.get("payment_mode") or order.payment_mode or "prepaid_online"
    order.sender_snapshot = s
    order.receiver_snapshot = r
    order.package_snapshot = p
    order.customs_snapshot = c
    if status_override:
        order.status = status_override

    db.commit()
    db.refresh(order)
    return order


def finalize_post_payment_fulfillment(
    db: Session,
    shipment: Shipment,
    *,
    payment_id: Optional[str] = None,
    razorpay_order_id: Optional[str] = None,
    payment_method: str = "Razorpay",
    gateway: str = "Razorpay",
    actor_user: Optional[User] = None,
) -> Tuple[Optional[Order], Optional[Shipment]]:
    """Idempotently record Payment row, allocate AWB, schedule pickup, sync Order & CRMLead.

    Safe across duplicate callbacks/webhooks and recoverable if AWB allocation fails.
    """
    # 1. Idempotently record Payment ledger entry
    ref_tx = payment_id or shipment.payment_id or f"PAY-{shipment.booking_number}"
    existing_pay = (
        db.query(Payment)
        .filter(
            Payment.shipment_id == shipment.id,
            or_(Payment.transaction_id == ref_tx, Payment.payment_reference == ref_tx),
        )
        .first()
    )
    if existing_pay is None:
        paid_amt = round(max(0.0, float(shipment.total_price or 0.0) - float(shipment.wallet_amount_used or 0.0)), 2)
        db.add(Payment(
            payment_reference=f"PAY-{shipment.booking_number}-{ref_tx[-6:]}" if len(ref_tx) >= 6 else f"PAY-{shipment.booking_number}",
            shipment_id=shipment.id,
            booking_number=shipment.booking_number,
            transaction_id=ref_tx,
            amount=paid_amt,
            currency=shipment.currency or "INR",
            payment_method=payment_method,
            gateway=gateway,
            status="completed",
            invoice_number=shipment.invoice_number,
            notes=f"Server-verified payment for {shipment.booking_number}",
        ))
        db.flush()

    # 2. Allocate AWB if missing (preserve paid state if allocation fails!)
    awb_error: Optional[str] = None
    if not shipment.awb_number:
        try:
            shipment.awb_number = shipment_service.allocate_awb(db)
            db.add(TrackingEvent(
                shipment_id=shipment.id,
                status=shipment.status or "booked",
                title="AWB Generated",
                source="UniEx Dispatch",
                location=shipment.sender_city or shipment.origin_country or "Origin Hub",
                description=f"Air Waybill {shipment.awb_number} generated for {shipment.courier_name or 'Carrier'}.",
                timestamp=datetime.datetime.utcnow(),
            ))
        except Exception as exc:
            awb_error = str(exc)
            logger.exception("AWB allocation failed for %s: %s", shipment.booking_number, exc)
            db.add(Exception_(
                shipment_id=shipment.id,
                exception_type="awb_generation_failed",
                severity="high",
                status="open",
                title=f"AWB allocation failed after payment ({shipment.booking_number})",
                detail=awb_error[:500],
            ))

    # 3. Auto-assign doorstep pickup if not yet assigned
    if not shipment.assigned_rider_id:
        try:
            shipment_service.auto_assign_pickup(db, shipment)
        except Exception as exc:
            logger.warning("Auto-assign pickup warning for %s: %s", shipment.booking_number, exc)

    # 4. Sync Order & CustomerBookingSession & CRMLead
    order = db.query(Order).filter(
        Order.tenant_id == shipment.tenant_id,
        or_(Order.shipment_id == shipment.id, Order.razorpay_order_id == razorpay_order_id) if razorpay_order_id else (Order.shipment_id == shipment.id),
    ).first()

    if order is not None:
        order.shipment_id = shipment.id
        order.booking_number = shipment.booking_number
        order.awb_number = shipment.awb_number
        order.payment_reference = ref_tx
        order.status = "REQUIRES_INTERVENTION" if awb_error else "SHIPMENT_CREATED"
        if awb_error:
            order.last_error = awb_error

    cbs = db.query(CustomerBookingSession).filter(
        CustomerBookingSession.tenant_id == shipment.tenant_id,
        CustomerBookingSession.shipment_id == shipment.id,
    ).first()
    if cbs is not None:
        cbs.awb_number = shipment.awb_number if hasattr(cbs, "awb_number") else None
        if awb_error:
            cbs.state = "REQUIRES_INTERVENTION"
            cbs.last_error = awb_error
        else:
            cbs.state = "PICKUP_SCHEDULED" if shipment.assigned_rider_id else "AWB_GENERATED"
            cbs.last_error = None
        cbs.version += 1

    db.commit()
    db.refresh(shipment)

    if cbs is not None:
        try:
            sync_crm_lead_from_session(
                db,
                cbs,
                user=actor_user,
                converted=True,
                shipment=shipment,
                order=order,
            )
        except Exception as crm_exc:
            logger.warning("CRM lead conversion sync warning for %s: %s", shipment.booking_number, crm_exc)

    return order, shipment


def confirm_and_initiate_fulfillment(
    db: Session,
    session: CustomerBookingSession,
    *,
    user: User,
    payment_mode: Optional[str] = None,
    use_wallet: Optional[bool] = None,
    coupon_code: Optional[str] = None,
    idempotency_key: Optional[str] = None,
) -> Dict[str, Any]:
    """Create canonical Order + Shipment and trigger payment/AWB/pickup pipeline idempotently."""
    from app.customer_ai.recommendation import compute_live_quote_and_recommendation
    from app.customer_ai.validation import (
        compute_confirmation_hash,
        compute_missing_fields,
        validate_package_section,
        validate_receiver_section,
        validate_sender_section,
    )

    p_data = dict(session.package_data or {})
    s_data = dict(session.sender_data or {})
    r_data = dict(session.receiver_data or {})
    c_data = dict(session.customs_data or {})
    q_data = dict(session.quote_data or {})
    pay_data = dict(session.payment_data or {})

    if payment_mode:
        pay_data["payment_mode"] = payment_mode
    if use_wallet is not None:
        pay_data["use_wallet"] = bool(use_wallet)
    if coupon_code is not None:
        pay_data["coupon_code"] = coupon_code.strip().upper() or None
    session.payment_data = pay_data

    eff_mode = pay_data.get("payment_mode") or "prepaid_online"
    eff_wallet = bool(pay_data.get("use_wallet", False))
    eff_coupon = pay_data.get("coupon_code") or q_data.get("coupon_code")

    # Idempotency guard: if shipment already created for this session/key, return existing cleanly
    if session.shipment_id:
        existing_ship = db.query(Shipment).filter(
            Shipment.id == session.shipment_id,
            Shipment.tenant_id == session.tenant_id,
        ).first()
        existing_order = db.query(Order).filter(Order.id == session.order_id).first() if session.order_id else None
        if existing_ship:
            checkout = None
            if eff_mode != "cash_on_pickup" and existing_ship.payment_status != "paid" and float(existing_ship.total_price or 0.0) > float(existing_ship.wallet_amount_used or 0.0):
                try:
                    checkout = payment_service.create_order(existing_ship.id, db, user.id, session.tenant_id)
                    checkout["pay_url"] = f"/pay/{existing_ship.id}"
                except Exception:
                    checkout = {"shipment_id": existing_ship.id, "pay_url": f"/pay/{existing_ship.id}"}
            return {
                "reused": True,
                "shipment": existing_ship,
                "order": existing_order,
                "payment_checkout": checkout,
            }

    if session.is_prohibited_blocked:
        raise HTTPException(status_code=400, detail="This shipment contains prohibited goods and cannot be booked.")

    # Full server-side validation across all steps
    pkg_errs, blocked = validate_package_section(db, session.tenant_id, p_data)
    snd_errs = validate_sender_section(s_data, origin_country=p_data.get("origin_country"))
    rcv_errs = validate_receiver_section(r_data, fallback_country=p_data.get("destination_country"))
    all_errs = pkg_errs + snd_errs + rcv_errs
    if blocked:
        session.is_prohibited_blocked = True
    if all_errs:
        session.validation_errors = all_errs
        db.commit()
        raise HTTPException(status_code=422, detail=all_errs[0]["message"])

    missing = compute_missing_fields(p_data, s_data, r_data, c_data)
    if missing:
        raise HTTPException(status_code=422, detail=f"Missing required booking fields: {', '.join(missing[:5])}")

    if session.state not in ("BOOKING_REVIEW", "BOOKING_CONFIRMED", "COURIER_SELECTED"):
        raise HTTPException(
            status_code=409,
            detail="Please review the complete booking summary before confirming.",
        )

    snapshot_hash = compute_confirmation_hash(session)
    if session.pending_confirmation_hash and session.pending_confirmation_hash != snapshot_hash:
        session.pending_confirmation_hash = snapshot_hash
        session.confirmation_accepted_at = None
        db.commit()
        raise HTTPException(
            status_code=409,
            detail="Booking summary or pricing changed since your last review. Please review the updated summary and confirm again.",
        )

    # Quote freshness & expiry verification
    expires_raw = q_data.get("expires_at")
    quote_expired = False
    if expires_raw:
        try:
            exp_dt = datetime.datetime.fromisoformat(expires_raw)
            if datetime.datetime.utcnow() > exp_dt:
                quote_expired = True
        except Exception:
            quote_expired = True
    if not q_data or quote_expired or coupon_code is not None or use_wallet is not None:
        old_total = float(q_data.get("final_payable") or 0.0)
        new_q, dec_int, q_err = compute_live_quote_and_recommendation(
            db,
            tenant_id=session.tenant_id,
            customer_id=user.id,
            package_data=p_data,
            preferred_courier=q_data.get("selected_courier"),
            preferred_service=q_data.get("selected_service"),
            coupon_code=eff_coupon,
            use_wallet=eff_wallet,
        )
        if q_err:
            raise HTTPException(status_code=422, detail=q_err)
        session.quote_data = new_q
        if dec_int:
            session.decision_internal = dec_int
        if quote_expired and abs(float(new_q.get("final_payable") or 0.0) - old_total) > 1.0:
            db.commit()
            raise HTTPException(
                status_code=409,
                detail=f"Previous quote expired and updated total is INR {new_q['final_payable']:,.2f}. Please confirm updated quote.",
            )
        q_data = new_q

    # Sync CRM Lead & ORM Order before calling authoritative shipment_service.create_shipment
    lead = sync_crm_lead_from_session(db, session, user=user)
    order = sync_order_from_session(
        db,
        session,
        user=user,
        status_override="PENDING_PAYMENT" if eff_mode != "cash_on_pickup" else "BOOKING_CONFIRMED",
        idempotency_key=idempotency_key,
    )

    pickup_date = s_data.get("pickup_date") or (datetime.date.today() + datetime.timedelta(days=1)).isoformat()
    pickup_slot = s_data.get("pickup_slot") or "9 AM – 12 PM"
    sender_addr = ", ".join(filter(None, [s_data.get("house_no"), s_data.get("street"), s_data.get("address_line1"), s_data.get("address_line2"), s_data.get("locality"), s_data.get("landmark")]))

    req = ShipmentCreate(
        origin_country=p_data.get("origin_country"),
        origin_country_code=getattr(session, "origin_country_code", None) or p_data.get("origin_country_code"),
        destination_country_code=getattr(session, "destination_country_code", None) or p_data.get("destination_country_code"),
        sender_name=s_data["full_name"],
        sender_phone=s_data["phone"],
        sender_email=s_data.get("email") or user.email,
        sender_address=sender_addr or s_data.get("address_line1") or "",
        sender_pincode=s_data["pincode"],
        sender_city=s_data.get("city") or p_data.get("origin_city") or "",
        sender_state=s_data.get("state") or p_data.get("origin_state") or "",
        sender_lat=s_data.get("lat"),
        sender_lng=s_data.get("lng"),
        receiver_name=r_data["full_name"],
        receiver_phone=r_data["phone"],
        receiver_email=r_data.get("email"),
        receiver_address=", ".join(filter(None, [r_data.get("house_no"), r_data.get("street"), r_data.get("address"), r_data.get("locality"), r_data.get("landmark")])) or r_data.get("address") or "",
        receiver_city=r_data["city"],
        receiver_state=r_data.get("state") or "",
        receiver_pincode=r_data.get("postal_code") or p_data.get("destination_pincode"),
        receiver_country=r_data.get("country") or p_data["destination_country"],
        receiver_lat=r_data.get("lat"),
        receiver_lng=r_data.get("lng"),
        actual_weight=float(p_data["actual_weight"]),
        length=float(p_data["length"]) if p_data.get("length") else None,
        width=float(p_data["width"]) if p_data.get("width") else None,
        height=float(p_data["height"]) if p_data.get("height") else None,
        category=p_data.get("category"),
        item_description=p_data.get("item_description") or c_data.get("goods_description"),
        declared_value=float(p_data.get("declared_value") or c_data.get("declared_value") or 0.0) or None,
        special_instructions=p_data.get("special_instructions"),
        courier_name=q_data.get("selected_courier"),
        service_name=q_data.get("selected_service"),
        coupon_code=eff_coupon,
        pickup_date=pickup_date,
        pickup_slot=pickup_slot,
        payment_mode="cash_on_pickup" if eff_mode == "cash_on_pickup" else ("wallet" if eff_wallet else "prepaid_online"),
    )

    shipment_out = shipment_service.create_shipment(db, req, user.id, session.tenant_id)
    shipment = db.query(Shipment).filter(Shipment.id == shipment_out.id).first()

    # For online prepaid mode, keep shipment in payment_pending until gateway confirms; COP immediately confirms
    if eff_mode != "cash_on_pickup":
        shipment.status = "payment_pending"
        db.commit()

    session.shipment_id = shipment.id
    session.confirmation_accepted_at = datetime.datetime.utcnow()
    order.shipment_id = shipment.id
    order.booking_number = shipment.booking_number
    order.courier_name = shipment.courier_name
    order.service_name = shipment.service_name
    order.final_amount = float(shipment.total_price or 0.0)

    # Wallet deduction if enabled
    wallet_debited = 0.0
    if eff_wallet and float(q_data.get("wallet_amount_used") or 0.0) > 0:
        try:
            w_res = wallet_service.pay_with_wallet(db, user, session.tenant_id, shipment.id, float(q_data["wallet_amount_used"]))
            wallet_debited = float(w_res.get("wallet_paid") or 0.0)
            order.wallet_amount_used = wallet_debited
            db.refresh(shipment)
        except Exception as w_exc:
            logger.warning("Wallet deduction skipped on order %s: %s", order.order_number, w_exc)

    remaining_due = round(max(0.0, float(shipment.total_price or 0.0) - float(shipment.wallet_amount_used or 0.0)), 2)

    checkout_info = None
    if eff_mode == "cash_on_pickup" or remaining_due <= 0:
        if remaining_due <= 0 and wallet_debited > 0:
            shipment.payment_status = "paid"
            shipment.payment_id = f"WALLET-{shipment.booking_number}"
            shipment.status = "booked"
        finalize_post_payment_fulfillment(
            db,
            shipment,
            payment_id=shipment.payment_id or f"COP-{shipment.booking_number}",
            payment_method="Wallet" if remaining_due <= 0 else "Cash on Pickup",
            gateway="UniEx Wallet" if remaining_due <= 0 else "Cash",
            actor_user=user,
        )
        db.refresh(shipment)
        db.refresh(order)
    else:
        session.state = "PAYMENT_PENDING"
        order.status = "PENDING_PAYMENT"
        db.commit()
        try:
            checkout_info = payment_service.create_order(shipment.id, db, user.id, session.tenant_id)
            checkout_info["pay_url"] = f"/pay/{shipment.id}"
            order.razorpay_order_id = checkout_info.get("order_id")
            db.commit()
        except Exception as pay_exc:
            logger.exception("Payment order creation failed for shipment %s: %s", shipment.id, pay_exc)
            order.last_error = str(pay_exc)
            session.last_error = str(pay_exc)
            db.commit()
            checkout_info = {
                "shipment_id": shipment.id,
                "booking_number": shipment.booking_number,
                "pay_url": f"/pay/{shipment.id}",
                "error": "Payment gateway order creation failed — you can retry safely using Retry Payment.",
            }

    session.version += 1
    db.commit()
    db.refresh(session)
    return {
        "reused": False,
        "shipment": shipment,
        "order": order,
        "lead": lead,
        "payment_checkout": checkout_info,
    }


def get_customer_tracking_or_history(
    db: Session,
    *,
    user: Optional[User],
    tenant_id: int,
    intent: str,
    reference: Optional[str] = None,
    query_text: str = "",
) -> Dict[str, Any]:
    """Retrieve live tracking milestones or booking/order/payment history with strict ownership checks."""
    if intent == "tracking":
        ship: Optional[Shipment] = None
        if reference:
            cand = shipment_service.resolve_shipment(db, reference, tenant_id=tenant_id, allow_internal_id=False)
            if cand is not None:
                # Enforce ownership when authenticated; guest must supply matching tracking reference
                if user is not None and user.role == "customer" and cand.customer_id != user.id:
                    raise HTTPException(status_code=403, detail="You can only view tracking details for your own shipments.")
                ship = cand
        elif user is not None:
            ship = (
                db.query(Shipment)
                .filter(Shipment.tenant_id == tenant_id, Shipment.customer_id == user.id)
                .order_by(Shipment.created_at.desc())
                .first()
            )
        if ship is None:
            if user is None:
                return {"found": False, "auth_required": True, "reply": "Please share your booking/AWB reference (e.g., `ICMS-2026...` or `AWB-...`) or sign in to view your shipments."}
            return {"found": False, "reply": "No matching shipment was found on your account. Please share your booking number or AWB."}

        pub = shipment_service.get_public_tracking(db, ship.booking_number, tenant_id=tenant_id)
        events = [
            {
                "status": ev.status,
                "title": ev.title,
                "location": ev.location,
                "description": ev.description,
                "timestamp": ev.timestamp.isoformat() if hasattr(ev.timestamp, "isoformat") else str(ev.timestamp),
            }
            for ev in (pub.events or [])
        ]
        latest = events[-1] if events else None
        summary = {
            "booking_number": pub.booking_number,
            "awb_number": pub.awb_number,
            "courier_name": pub.courier_name or ship.courier_name,
            "service_name": getattr(pub, "service_name", None) or ship.service_name,
            "status": pub.status,
            "estimated_days": pub.estimated_days,
            "estimated_delivery_date": ship.estimated_delivery_date.isoformat() if ship.estimated_delivery_date else None,
            "latest_event": latest,
            "milestones": events,
            "ndr": pub.ndr.model_dump() if getattr(pub, "ndr", None) else None,
        }
        return {"found": True, "tracking_summary": summary}

    # History queries (strictly requires signed-in user so another customer's records are never exposed)
    if user is None:
        return {"found": False, "auth_required": True, "reply": "Please sign in to your UniEx account to view your booking, invoice, and payment history."}

    q_ships = db.query(Shipment).filter(Shipment.tenant_id == tenant_id, Shipment.customer_id == user.id)
    low = query_text.lower()
    if "active" in low:
        q_ships = q_ships.filter(Shipment.status.notin_(["delivered", "cancelled"]))
    elif "completed" in low or "delivered" in low:
        q_ships = q_ships.filter(Shipment.status == "delivered")
    elif "pending" in low:
        q_ships = q_ships.filter(Shipment.status.in_(["booked", "payment_pending", "pending"]))
    ships = q_ships.order_by(Shipment.created_at.desc()).limit(10).all()

    orders = (
        db.query(Order)
        .filter(Order.tenant_id == tenant_id, Order.customer_id == user.id)
        .order_by(Order.created_at.desc())
        .limit(10)
        .all()
    )
    items: List[Dict[str, Any]] = []
    for s in ships:
        items.append({
            "type": "shipment",
            "shipment_id": s.id,
            "booking_number": s.booking_number,
            "awb_number": s.awb_number,
            "destination": s.receiver_country,
            "courier_name": s.courier_name,
            "status": s.status,
            "payment_status": s.payment_status,
            "total_price": s.total_price,
            "invoice_number": s.invoice_number,
            "created_at": s.created_at.isoformat() if s.created_at else None,
        })
    return {
        "found": True,
        "items": items,
        "orders": [
            {
                "order_number": o.order_number,
                "status": o.status,
                "booking_number": o.booking_number,
                "awb_number": o.awb_number,
                "final_amount": o.final_amount,
            }
            for o in orders
        ],
    }
