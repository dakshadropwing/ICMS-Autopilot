"""Live Quotation & Profit-Optimized Courier Recommendation Adapter.

Bridges:
- `pricing_service.calculate_pricing_for_customer` (authoritative customer pricing)
- `profit_decision_agent.evaluate_routing_decision` (risk-adjusted EV & SLA selection)
- `shipment_service.evaluate_coupon` (non-consuming discount preview)
- `wallet_service` (optional wallet deduction preview)

Strict privacy invariant: Internal buy costs, margins, RTO losses & decision scores
never leave `decision_internal` into customer-facing `quote_data` or API responses.
"""
import datetime
import logging
import uuid
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.ai.agents.profit_decision_agent import profit_decision_agent
from app.core.country_registry import validate_shipping_lane
from app.schemas.pricing import PricingRequest
from app.services.pricing_service import calculate_pricing_for_customer
from app.services.shipment_service import evaluate_coupon

logger = logging.getLogger("icms.customer_ai.recommendation")

QUOTE_TTL_MINUTES = 30


def _match_option(
    options: List[Any],
    courier_name: Optional[str],
    service_name: Optional[str] = None,
):
    if not courier_name:
        return None
    want_c = courier_name.strip().lower()
    want_s = (service_name or "").strip().lower()
    for opt in options:
        oc = (opt.courier_name or "").strip().lower()
        os_ = (opt.service_name or "").strip().lower()
        if oc == want_c or want_c.split()[0] in oc or oc.split()[0] in want_c:
            if not want_s or os_ == want_s or want_s in os_:
                return opt
    for opt in options:
        oc = (opt.courier_name or "").strip().lower()
        if oc == want_c or want_c.split()[0] in oc or oc.split()[0] in want_c:
            return opt
    return None


def compute_live_quote_and_recommendation(
    db: Session,
    *,
    tenant_id: int,
    customer_id: Optional[int],
    package_data: Dict[str, Any],
    preferred_courier: Optional[str] = None,
    preferred_service: Optional[str] = None,
    coupon_code: Optional[str] = None,
    use_wallet: bool = False,
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]], Optional[str]]:
    """Compute live customer quote + automated ProfitDecisionAgent recommendation.

    Returns (customer_safe_quote_data, internal_decision_audit, error_message).
    """
    orig_country = package_data.get("origin_country")
    orig_postal = package_data.get("origin_pincode") or None
    dest_country = package_data.get("destination_country")
    dest_postal = package_data.get("destination_pincode") or ""
    actual_weight = float(package_data.get("actual_weight") or 0.0)
    if not orig_country or not dest_country or actual_weight <= 0:
        return {}, None, "Origin country, destination country, and positive package weight are required for quotation."

    lane = validate_shipping_lane(orig_country, dest_country)
    if not lane.get("is_valid"):
        return {}, None, lane.get("reason") or f"Route {orig_country} -> {dest_country} is not supported."

    orig_name = lane["origin_country_name"]
    orig_code = lane["origin_country_code"]
    dest_name = lane["destination_country_name"]
    dest_code = lane["destination_country_code"]

    category = package_data.get("category") or "Document & Parcels"
    is_med = "pharma" in category.lower() or "medicine" in category.lower()
    is_elec = "electronic" in category.lower() or "spare" in category.lower()
    is_doc = "doc" in category.lower()

    req = PricingRequest(
        origin_country=orig_name,
        origin_country_code=orig_code,
        origin_postal_code=orig_postal,
        destination_country=dest_name,
        destination_postal_code=dest_postal,
        actual_weight=actual_weight,
        length=float(package_data["length"]) if package_data.get("length") else None,
        width=float(package_data["width"]) if package_data.get("width") else None,
        height=float(package_data["height"]) if package_data.get("height") else None,
        category=category,
        is_commercial="commercial" in category.lower(),
        is_medicine=is_med,
        is_electronics=is_elec,
        declared_value=float(package_data.get("declared_value") or 0.0),
    )

    try:
        pricing_res = calculate_pricing_for_customer(req, db, tenant_id=tenant_id)
    except Exception as exc:
        logger.exception("Customer pricing engine failure: %s", exc)
        return {}, None, f"Unable to compute live shipping rates right now: {exc}"

    if not getattr(pricing_res, "route_supported", True):
        return {}, None, pricing_res.route_message or f"Route {orig_name} -> {dest_name} is currently unavailable."

    if not pricing_res.options:
        return {}, None, f"No serviceable courier option is currently available for {orig_name} -> {dest_name} at {actual_weight} kg."

    package_data["volumetric_weight"] = pricing_res.volumetric_weight
    package_data["chargeable_weight"] = pricing_res.chargeable_weight

    # Query Profit & Routing Decision Agent safely (read-only internal scoring)
    decision_ref = f"DEC-{uuid.uuid4().hex[:10].upper()}"
    recommended_opt = None
    decision_internal: Dict[str, Any] = {
        "decision_reference": decision_ref,
        "decision_source": "pricing_service_fallback",
        "origin_country_code": orig_code,
        "destination_country_code": dest_code,
        "candidates": [],
        "data_gaps": [],
    }

    try:
        dec = profit_decision_agent.evaluate_routing_decision(
            db,
            tenant_id=tenant_id,
            origin_country=orig_name,
            origin_postal_code=orig_postal,
            country=dest_name,
            postal_code=dest_postal or None,
            weight_kg=pricing_res.chargeable_weight,
            category="DOC" if is_doc else "PARCEL",
        )
        decision_internal["data_gaps"] = list(dec.data_gaps or [])
        decision_internal["decision_source"] = "profit_decision_agent" if dec.candidates else "pricing_service_fallback"
        # Pick highest expected-net-profit candidate that is ALSO eligible & serviceable in live quote options
        eligible_cands = []
        for cand in dec.candidates or []:
            matched_opt = _match_option(pricing_res.options, cand.courier_name, cand.service_name)
            if not matched_opt:
                continue
            eligible_cands.append((cand, matched_opt))
            decision_internal["candidates"].append({
                "partner_code": cand.partner_code,
                "courier_name": cand.courier_name,
                "service_name": cand.service_name,
                "expected_net_profit_inr": cand.expected_net_profit_inr,
                "expected_net_margin_pct": cand.expected_net_margin_pct,
                "requires_ceo_approval": cand.requires_ceo_approval,
            })

        # Prefer highest EV option that doesn't violate margin floor approval constraints
        preferred_pair = next((pair for pair in eligible_cands if not pair[0].requires_ceo_approval), None)
        if preferred_pair is None and eligible_cands:
            preferred_pair = eligible_cands[0]
        if preferred_pair is not None:
            recommended_opt = preferred_pair[1]
            decision_internal["selected_by_agent"] = preferred_pair[0].partner_code
    except Exception as exc:
        logger.warning("ProfitDecisionAgent evaluation unavailable (%s); falling back safely", exc)
        decision_internal["decision_error"] = str(exc)

    if recommended_opt is None:
        # Clean deterministic fallback when partner rate slabs are unseeded in dev
        recommended_opt = pricing_res.options[0]

    # Customer override or initial default to recommended courier
    selected_opt = _match_option(pricing_res.options, preferred_courier, preferred_service) or recommended_opt
    now = datetime.datetime.utcnow()

    # Build sanitized customer-facing option cards (NO internal cost/margin)
    customer_options: List[Dict[str, Any]] = []
    for opt in pricing_res.options:
        is_rec = (
            opt.courier_name == recommended_opt.courier_name
            and opt.service_name == recommended_opt.service_name
        )
        total_val = round(float(opt.total or 0.0), 2)
        gst_val = round(float(opt.gst or 0.0), 2)
        freight_and_fuel = round(max(0.0, total_val - gst_val), 2)
        customer_options.append({
            "courier_name": opt.courier_name,
            "service_name": opt.service_name,
            "estimated_days": opt.estimated_days,
            "freight_and_fuel": freight_and_fuel,
            "gst": gst_val,
            "total_payable": total_val,
            "currency": "INR",
            "is_recommended": is_rec,
            "recommendation_label": "UniEx Preferred Service" if is_rec else None,
            "availability_status": "Confirmed",
        })

    sel_total = round(float(selected_opt.total or 0.0), 2)
    sel_gst = round(float(selected_opt.gst or 0.0), 2)
    sel_freight = round(max(0.0, sel_total - sel_gst), 2)

    discount_amt = 0.0
    applied_coupon = None
    coupon_error = None
    if coupon_code and coupon_code.strip():
        try:
            res_coupon, d_amt = evaluate_coupon(
                db,
                coupon_code.strip(),
                sel_total,
                tenant_id=tenant_id,
                customer_id=customer_id,
                lock_row=False,
            )
            applied_coupon = res_coupon.code if hasattr(res_coupon, "code") else (str(res_coupon) if res_coupon else None)
            discount_amt = round(float(d_amt or 0.0), 2)
        except HTTPException as he:
            coupon_error = str(he.detail)

    after_discount = round(max(0.0, sel_total - discount_amt), 2)
    wallet_used = 0.0
    if use_wallet and customer_id:
        try:
            from app.services import wallet_service
            w_acc = wallet_service.get_or_create_wallet(db, customer_id, tenant_id)
            wallet_used = round(min(float(w_acc.balance or 0.0), after_discount), 2)
        except Exception:
            wallet_used = 0.0

    final_payable = round(max(0.0, after_discount - wallet_used), 2)
    quote_ref = f"QT-{uuid.uuid4().hex[:10].upper()}"
    expires_at = (now + datetime.timedelta(minutes=QUOTE_TTL_MINUTES)).isoformat()

    quote_data: Dict[str, Any] = {
        "quote_ref": quote_ref,
        "origin_country": orig_name,
        "origin_country_code": orig_code,
        "destination_country": dest_name,
        "destination_country_code": dest_code,
        "route_supported": True,
        "route_message": None,
        "expires_at": expires_at,
        "is_expired": False,
        "is_remote": bool(pricing_res.is_remote),
        "remote_area_surcharge": round(float(pricing_res.remote_area_surcharge or 0.0), 2),
        "postal_verification_message": pricing_res.postal_verification_message,
        "recommended_courier": recommended_opt.courier_name,
        "recommended_service": recommended_opt.service_name,
        "decision_reference": decision_ref,
        "selected_courier": selected_opt.courier_name,
        "selected_service": selected_opt.service_name,
        "selection_timestamp": now.isoformat(),
        "freight_and_fuel": sel_freight,
        "gst": sel_gst,
        "gross_total": sel_total,
        "coupon_code": applied_coupon,
        "coupon_error": coupon_error,
        "discount_amount": discount_amt,
        "wallet_amount_used": wallet_used,
        "final_payable": final_payable,
        "estimated_days": selected_opt.estimated_days,
        "options": customer_options,
    }
    return quote_data, decision_internal, None
