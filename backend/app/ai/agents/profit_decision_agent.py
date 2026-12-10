"""Staff-Only Profit & Routing Decision Agent for UniEx Express.

Combines deterministic unit economics from `vendor_profit_analysis_service`
with realized transit-time percentiles (`ProofOfDelivery`), operational risk
metrics (`Shipment` RTO / `NonDeliveryReport` / doorstep re-weight leakage),
`CarrierPerformanceSnapshot`, `VendorBill` payable aging, and 7-lever profit
optimization heuristics.

Strict invariants:
  - Strictly read-only (never inserts, updates, or deletes DB rows).
  - Never modifies `pricing_service.py` or `partner_rate_service.py`.
  - Strictly tenant-scoped (`tenant_id`) across all Shipment/VendorBill/Snapshot queries.
  - Honest reporting of low-n / missing SLA / period-only bill limitations.
"""
import datetime
import logging
import re
from collections import defaultdict
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.timeutils import ist_now
from app.models.carrier_performance import CarrierPerformanceSnapshot
from app.models.delivery import NonDeliveryReport, ProofOfDelivery
from app.models.delivery_partner import DeliveryPartner
from app.models.pricing_rule import PricingConfig
from app.models.shipment import Shipment
from app.models.vendor_bill import VendorBill
from app.schemas.profit_decision import (
    DeliveryPrediction,
    ProfitActionRecommendation,
    ProfitDecisionCall,
    ProfitDecisionCandidate,
    ProfitDecisionFiltersApplied,
    ProfitDecisionOut,
    VendorRiskBreakdown,
    WeightSensitivityPoint,
)
from app.schemas.vendor_profit import VendorConfigDiagnostic
from app.services.vendor_profit_analysis_service import (
    _build_partner_lookup,
    _get_pricing_config_readonly,
    _resolve_code_from_map,
    build_vendor_profit_analysis,
)

logger = logging.getLogger("icms.finance.profit_decision")


def _to_utc_naive(dt: Optional[datetime.datetime]) -> Optional[datetime.datetime]:
    """Normalize naive or timezone-aware datetimes to UTC naive for safe subtraction."""
    if dt is None:
        return None
    if dt.tzinfo is not None:
        return dt.astimezone(datetime.timezone.utc).replace(tzinfo=None)
    return dt


def _round2(value: float) -> float:
    return round(float(value), 2)


def _percentile(sorted_vals: List[float], pct: float) -> Optional[float]:
    if not sorted_vals:
        return None
    if len(sorted_vals) == 1:
        return round(sorted_vals[0], 2)
    idx = (len(sorted_vals) - 1) * pct
    low = int(idx)
    high = min(low + 1, len(sorted_vals) - 1)
    frac = idx - low
    return round(sorted_vals[low] * (1.0 - frac) + sorted_vals[high] * frac, 2)


def _confidence_for_sample(n: int) -> str:
    if n >= 20:
        return "HIGH"
    if n >= 5:
        return "MEDIUM"
    return "LOW / PRIOR ONLY"


def _compute_lane_and_vendor_telemetry(
    db: Session,
    *,
    tenant_id: int,
    origin_country: str,
    target_country: str,
    period_start: datetime.date,
    period_end: datetime.date,
    alias_to_code: Dict[str, str],
) -> Dict[str, Any]:
    """Single-pass tenant-scoped read of Shipments, PODs, NDRs, Snapshots, and VendorBills."""
    start_dt = datetime.datetime.combine(period_start, datetime.time.min)
    end_dt = datetime.datetime.combine(period_end, datetime.time.max)
    origin_country_low = (origin_country or "").strip().lower()
    target_country_low = (target_country or "").strip().lower()

    shipments = (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.status != "cancelled",
            or_(Shipment.payment_status.is_(None), Shipment.payment_status != "refunded"),
            Shipment.created_at >= start_dt,
            Shipment.created_at <= end_dt,
        )
        .all()
    )

    shipment_ids = [s.id for s in shipments]
    pod_by_ship: Dict[int, ProofOfDelivery] = {}
    ndr_counts_by_ship: Dict[int, int] = defaultdict(int)
    if shipment_ids:
        for pod in db.query(ProofOfDelivery).filter(ProofOfDelivery.shipment_id.in_(shipment_ids)).all():
            pod_by_ship[pod.shipment_id] = pod
        for ship_id, cnt in (
            db.query(NonDeliveryReport.shipment_id, func.count(NonDeliveryReport.id))
            .filter(NonDeliveryReport.shipment_id.in_(shipment_ids))
            .group_by(NonDeliveryReport.shipment_id)
            .all()
        ):
            ndr_counts_by_ship[int(ship_id)] = int(cnt)

    snapshots = (
        db.query(CarrierPerformanceSnapshot)
        .filter(CarrierPerformanceSnapshot.tenant_id == tenant_id)
        .order_by(CarrierPerformanceSnapshot.period_end.desc())
        .all()
    )
    latest_snapshot: Dict[str, CarrierPerformanceSnapshot] = {}
    for snap in snapshots:
        c = snap.vendor_code.strip().upper()
        if c not in latest_snapshot:
            latest_snapshot[c] = snap

    bills = (
        db.query(VendorBill)
        .filter(
            VendorBill.tenant_id == tenant_id,
            or_(VendorBill.payment_status.is_(None), VendorBill.payment_status != "cancelled"),
        )
        .all()
    )

    def _empty_bucket() -> Dict[str, Any]:
        return {
            "total": 0,
            "rto": 0,
            "ndr_shipments": 0,
            "reweight": 0,
            "reweight_due_vals": [],
            "est_costs": [],
            "transit_days": [],
            "on_time_eligible": 0,
            "on_time": 0,
        }

    lane_stats: Dict[str, Dict[str, Any]] = defaultdict(_empty_bucket)
    global_stats: Dict[str, Dict[str, Any]] = defaultdict(_empty_bucket)

    under_recovered_surcharge_count = 0
    total_reweight_due_inr = 0.0
    reweight_shipment_count = 0
    negative_balance_due_count = 0
    invalid_duration_count = 0
    cod_count = 0
    prepaid_count = 0

    for s in shipments:
        if (s.payment_mode or "").lower() == "cash_on_pickup":
            cod_count += 1
        elif (s.payment_mode or "").lower() == "prepaid_online":
            prepaid_count += 1

        raw_bal = float(s.balance_due or 0.0)
        if raw_bal < 0:
            negative_balance_due_count += 1
        safe_bal = max(0.0, raw_bal)

        decl_w = float(s.chargeable_weight or s.actual_weight or 0.0)
        if s.verified_scale_weight is not None and decl_w > 0 and float(s.verified_scale_weight) > decl_w:
            reweight_shipment_count += 1
            total_reweight_due_inr += safe_bal

        if s.is_remote_area and float(s.remote_area_surcharge or 0.0) <= 0.0:
            under_recovered_surcharge_count += 1

        code = _resolve_code_from_map(s.courier_name, alias_to_code)
        if not code:
            continue

        ship_dest_low = (s.receiver_country or "").strip().lower()
        ship_orig_low = (getattr(s, "origin_country", None) or "").strip().lower()
        is_target_lane = (
            ship_dest_low == target_country_low
            and (
                (ship_orig_low == origin_country_low)
                or (not ship_orig_low and origin_country_low == "india")
            )
        )
        targets = [global_stats[code]]
        if is_target_lane:
            targets.append(lane_stats[code])

        st = (s.status or "").lower()
        est_cost = float(s.base_price or 0.0) + float(s.fuel_surcharge or 0.0) + float(s.remote_area_surcharge or 0.0)
        pod = pod_by_ship.get(s.id)
        has_ndr = (st == "ndr") or (ndr_counts_by_ship.get(s.id, 0) > 0)

        transit_d: Optional[float] = None
        if st == "delivered" and pod and pod.delivered_at:
            deliv_dt = _to_utc_naive(pod.delivered_at)
            start_ref = _to_utc_naive(s.pickup_verified_at or s.created_at)
            if start_ref and deliv_dt:
                if deliv_dt >= start_ref:
                    transit_d = max(0.0, (deliv_dt - start_ref).total_seconds() / 86400.0)
                else:
                    invalid_duration_count += 1

        on_time_flag: Optional[bool] = None
        if st == "delivered" and pod and pod.delivered_at and s.estimated_delivery_date:
            deliv_dt = _to_utc_naive(pod.delivered_at)
            if deliv_dt is not None:
                on_time_flag = deliv_dt.date() <= s.estimated_delivery_date

        for b in targets:
            b["total"] += 1
            if st == "return_to_origin":
                b["rto"] += 1
            if has_ndr:
                b["ndr_shipments"] += 1
            if est_cost > 0:
                b["est_costs"].append(est_cost)
            if s.verified_scale_weight is not None and decl_w > 0 and float(s.verified_scale_weight) > decl_w:
                b["reweight"] += 1
                if safe_bal > 0:
                    b["reweight_due_vals"].append(safe_bal)
            if transit_d is not None:
                b["transit_days"].append(transit_d)
            if on_time_flag is not None:
                b["on_time_eligible"] += 1
                if on_time_flag:
                    b["on_time"] += 1

    today = ist_now().date()
    overdue_bills_count = 0
    overdue_bills_balance = 0.0
    for bill in bills:
        bal = max(0.0, float(bill.balance_amount or 0.0))
        if bal > 0 and ((bill.payment_status or "").lower() == "overdue" or (bill.due_date and bill.due_date < today)):
            overdue_bills_count += 1
            overdue_bills_balance += bal

    return {
        "total_shipments_window": len(shipments),
        "lane_stats": lane_stats,
        "global_stats": global_stats,
        "latest_snapshot": latest_snapshot,
        "reweight_shipment_count": reweight_shipment_count,
        "total_reweight_due_inr": _round2(total_reweight_due_inr),
        "negative_balance_due_count": negative_balance_due_count,
        "invalid_duration_count": invalid_duration_count,
        "under_recovered_surcharge_count": under_recovered_surcharge_count,
        "cod_count": cod_count,
        "prepaid_count": prepaid_count,
        "overdue_bills_count": overdue_bills_count,
        "overdue_bills_balance": _round2(overdue_bills_balance),
    }


def _score_candidate(
    row: Any,
    telemetry: Dict[str, Any],
) -> Tuple[ProfitDecisionCandidate, bool]:
    """Compute predictive transit days, operational risk penalty, and expected profit."""
    code = row.partner_code
    lane_b = telemetry["lane_stats"].get(code)
    glob_b = telemetry["global_stats"].get(code)
    snap: Optional[CarrierPerformanceSnapshot] = telemetry["latest_snapshot"].get(code)

    lane_transit = sorted(lane_b["transit_days"]) if lane_b else []
    glob_transit = sorted(glob_b["transit_days"]) if glob_b else []

    if len(lane_transit) >= 5:
        chosen_transit = lane_transit
        fallback_scope = "LANE_EXACT"
    elif len(glob_transit) > 0:
        chosen_transit = glob_transit
        fallback_scope = "VENDOR_GLOBAL"
    elif snap and snap.average_transit_days is not None and snap.delivered_count > 0:
        chosen_transit = [float(snap.average_transit_days)]
        fallback_scope = "VENDOR_GLOBAL"
    else:
        chosen_transit = []
        fallback_scope = "PRIOR_ESTIMATE_ONLY"

    sample_n = (
        len(lane_transit)
        if fallback_scope == "LANE_EXACT"
        else (len(glob_transit) if glob_transit else (snap.on_time_eligible_count if snap else 0))
    )

    p50 = _percentile(chosen_transit, 0.50) if chosen_transit else None
    p90 = _percentile(chosen_transit, 0.90) if len(chosen_transit) >= 2 else p50

    on_time_pct: Optional[float] = None
    src_b = lane_b if (lane_b and lane_b["on_time_eligible"] >= 5) else glob_b
    if src_b and src_b["on_time_eligible"] > 0:
        on_time_pct = _round2((src_b["on_time"] / src_b["on_time_eligible"]) * 100.0)
    elif snap and snap.sla_on_time_rate is not None:
        on_time_pct = _round2(snap.sla_on_time_rate)

    confidence = _confidence_for_sample(sample_n)
    pred = DeliveryPrediction(
        predicted_p50_days=p50,
        predicted_p90_days=p90,
        prior_estimated_days_text=row.estimated_days,
        sla_on_time_rate_pct=on_time_pct,
        sample_size=sample_n,
        lane_sample_size=len(lane_transit),
        fallback_scope=fallback_scope,
        confidence_level=confidence,
    )

    risk_b = lane_b if (lane_b and lane_b["total"] >= 5) else glob_b
    if risk_b and risk_b["total"] >= 5:
        total_n = risk_b["total"]
        rto_rate = risk_b["rto"] / total_n
        ndr_rate = risk_b["ndr_shipments"] / total_n
        rew_rate = risk_b["reweight"] / total_n
        avg_est_cost = (sum(risk_b["est_costs"]) / len(risk_b["est_costs"])) if risk_b["est_costs"] else row.effective_vendor_cost_inr
        avg_due = (sum(risk_b["reweight_due_vals"]) / len(risk_b["reweight_due_vals"])) if risk_b["reweight_due_vals"] else 0.0

        exp_rto_loss = _round2(rto_rate * avg_est_cost)
        exp_rew_loss = _round2(rew_rate * avg_due)
        total_penalty = _round2(exp_rto_loss + exp_rew_loss)
        risk = VendorRiskBreakdown(
            rto_rate_pct=_round2(rto_rate * 100.0),
            ndr_rate_pct=_round2(ndr_rate * 100.0),
            reweight_frequency_pct=_round2(rew_rate * 100.0),
            avg_uncollected_reweight_inr=_round2(avg_due),
            expected_rto_loss_inr=exp_rto_loss,
            expected_reweight_exposure_inr=exp_rew_loss,
            total_risk_penalty_inr=total_penalty,
            risk_data_status="MEASURED",
        )
    else:
        risk = VendorRiskBreakdown(risk_data_status="INSUFFICIENT_HISTORY")

    ev_profit = _round2(row.net_contribution_after_pickup_inr - risk.total_risk_penalty_inr)
    ev_margin = (
        _round2((ev_profit / row.customer_subtotal_ex_gst_inr) * 100.0)
        if row.customer_subtotal_ex_gst_inr > 0
        else 0.0
    )

    candidate = ProfitDecisionCandidate(
        partner_code=row.partner_code,
        courier_name=row.courier_name,
        service_name=row.service_name,
        rate_card_source=row.rate_card_source,
        vendor_rate_card_available=row.vendor_rate_card_available,
        zone=row.zone,
        vendor_cost_inr=row.effective_vendor_cost_inr,
        customer_subtotal_ex_gst_inr=row.customer_subtotal_ex_gst_inr,
        customer_gst_inr=row.customer_gst_inr,
        customer_total_incl_gst_inr=row.customer_total_incl_gst_inr,
        pickup_payout_inr=row.pickup_payout_inr,
        raw_net_profit_inr=row.net_contribution_after_pickup_inr,
        raw_net_margin_pct=row.net_margin_pct,
        max_safe_discount_pct=row.max_safe_discount_pct,
        margin_health_badge=row.margin_health_badge,
        requires_ceo_approval=row.requires_ceo_approval,
        delivery_prediction=pred,
        risk_breakdown=risk,
        expected_net_profit_inr=ev_profit,
        expected_net_margin_pct=ev_margin,
        decision_tags=[],
    )
    return candidate, (on_time_pct is not None or p50 is not None)


def _tag_decision_candidates(candidates: List[ProfitDecisionCandidate]) -> ProfitDecisionCall:
    if not candidates:
        return ProfitDecisionCall()

    ranked_profit = sorted(
        candidates,
        key=lambda c: (-c.expected_net_profit_inr, c.requires_ceo_approval, c.partner_code),
    )
    best = ranked_profit[0]
    second = ranked_profit[1] if len(ranked_profit) > 1 else None
    cheapest_cost = min(candidates, key=lambda c: (c.vendor_cost_inr, c.partner_code))
    cheapest_cust = min(candidates, key=lambda c: (c.customer_total_incl_gst_inr, c.partner_code))

    # Identify fastest option with measured transit time
    with_transit = [c for c in candidates if c.delivery_prediction.predicted_p50_days is not None]
    fastest = (
        min(with_transit, key=lambda c: (c.delivery_prediction.predicted_p50_days or 999.0, -c.expected_net_profit_inr))
        if with_transit
        else None
    )

    for c in candidates:
        tags: List[str] = []
        if c.expected_net_profit_inr == best.expected_net_profit_inr:
            tags.append("RECOMMENDED_MAX_PROFIT")
        if fastest and c.partner_code == fastest.partner_code and c.service_name == fastest.service_name:
            tags.append("FASTEST_HIGH_CONFIDENCE" if c.delivery_prediction.confidence_level != "LOW / PRIOR ONLY" else "FASTEST_ESTIMATED")
        if c.vendor_cost_inr == cheapest_cost.vendor_cost_inr:
            tags.append("LOWEST_VENDOR_COST")
        if c.customer_total_incl_gst_inr == cheapest_cust.customer_total_incl_gst_inr:
            tags.append("LOWEST_CUSTOMER_PRICE")
        c.decision_tags = tags

    delta = _round2(best.expected_net_profit_inr - second.expected_net_profit_inr) if second else 0.0
    dp = best.delivery_prediction
    if dp.predicted_p50_days is not None:
        delivery_summary = f"P50 {dp.predicted_p50_days:.1f}d / P90 {dp.predicted_p90_days:.1f}d (n={dp.sample_size}, {dp.confidence_level})"
    elif dp.prior_estimated_days_text:
        delivery_summary = f"{dp.prior_estimated_days_text} (Vendor prior only; n=0)"
    else:
        delivery_summary = "Delivery window unavailable (n=0)"

    tradeoff_note = None
    if fastest and fastest.partner_code != best.partner_code:
        profit_gap = _round2(best.expected_net_profit_inr - fastest.expected_net_profit_inr)
        tradeoff_note = (
            f"{fastest.courier_name} delivers faster (P50 {fastest.delivery_prediction.predicted_p50_days:.1f}d vs "
            f"{dp.predicted_p50_days:.1f}d) at an expected profit reduction of INR {profit_gap:,.2f}/shipment."
            if dp.predicted_p50_days is not None
            else f"{fastest.courier_name} has verified transit telemetry (P50 {fastest.delivery_prediction.predicted_p50_days:.1f}d) while {best.courier_name} lacks delivered lane samples."
        )

    return ProfitDecisionCall(
        recommended_partner_code=best.partner_code,
        recommended_courier_name=best.courier_name,
        recommended_service_name=best.service_name,
        predicted_delivery_summary=delivery_summary,
        confidence_level=dp.confidence_level,
        expected_net_profit_inr=best.expected_net_profit_inr,
        expected_net_margin_pct=best.expected_net_margin_pct,
        profit_delta_vs_second_best_inr=delta,
        fastest_high_confidence_partner=fastest.partner_code if fastest else None,
        pareto_tradeoff_note=tradeoff_note,
    )


def _build_seven_lever_actions(
    *,
    config: PricingConfig,
    partners: List[DeliveryPartner],
    candidates: List[ProfitDecisionCandidate],
    decision_call: ProfitDecisionCall,
    telemetry: Dict[str, Any],
    weight_sensitivity: List[WeightSensitivityPoint],
) -> List[ProfitActionRecommendation]:
    actions: List[ProfitActionRecommendation] = []
    monthly_scale = telemetry["total_shipments_window"] if telemetry["total_shipments_window"] > 0 else None

    # 1. Carrier Routing & Auto-Assignment Lever
    if decision_call.recommended_partner_code and len(candidates) >= 2:
        ranked = sorted(candidates, key=lambda c: -c.expected_net_profit_inr)
        best, worst = ranked[0], ranked[-1]
        spread = _round2(best.expected_net_profit_inr - worst.expected_net_profit_inr)
        if spread > 0:
            actions.append(
                ProfitActionRecommendation(
                    rank=1,
                    lever_code="CARRIER_ROUTING",
                    title=f"Prioritize {best.courier_name} for optimal profit-per-shipment routing",
                    target_entity=f"PricingConfig.carrier_assignment_mode ({config.carrier_assignment_mode or 'auto'})",
                    current_value=f"Spread across active vendors: INR {spread:,.2f}/shipment",
                    recommended_value=f"Route primary allocation to {best.partner_code} ({best.service_name})",
                    projected_unit_lift_inr=decision_call.profit_delta_vs_second_best_inr or spread,
                    projected_monthly_lift_inr=(
                        _round2((decision_call.profit_delta_vs_second_best_inr or spread) * monthly_scale)
                        if monthly_scale
                        else None
                    ),
                    evidence_count=len(candidates),
                    rationale=f"Switching from lowest-yield active vendor saves up to INR {spread:,.2f}/shipment on net contribution.",
                )
            )

    # 2. Doorstep Re-Weight & Volumetric Capture Lever
    if telemetry["reweight_shipment_count"] > 0:
        due = telemetry["total_reweight_due_inr"]
        cnt = telemetry["reweight_shipment_count"]
        actions.append(
            ProfitActionRecommendation(
                rank=len(actions) + 1,
                lever_code="REWEIGHT_CAPTURE",
                title="Enforce pre-dispatch payment gate on doorstep re-weight balance_due",
                target_entity="Shipment.balance_due / ReleaseGate",
                current_value=f"{cnt} re-weighted shipments with INR {due:,.2f} uncollected",
                recommended_value="Collect scale re-weight delta before AWB linehaul handover",
                projected_unit_lift_inr=_round2(due / cnt) if cnt else 0.0,
                projected_monthly_lift_inr=due,
                evidence_count=cnt,
                rationale="Eliminates margin loss where vendor bills verified scale/volumetric weight above customer declared weight.",
            )
        )

    # 3. Discount & Coupon Floor Guardrail Lever
    if candidates:
        min_safe_cap = min(c.max_safe_discount_pct for c in candidates)
        risk_count = sum(1 for c in candidates if c.requires_ceo_approval)
        actions.append(
            ProfitActionRecommendation(
                rank=len(actions) + 1,
                lever_code="DISCOUNT_CAP",
                title="Enforce coupon & manual discount ceiling at max_safe_discount_pct",
                target_entity=f"Coupon / PricingConfig.min_margin_floor_pct ({config.min_margin_floor_pct or 3.0}%)",
                current_value=f"{risk_count} candidate(s) currently below margin floor",
                recommended_value=f"Cap auto-approved discounts at <= {min_safe_cap:.1f}% on this lane/weight",
                projected_unit_lift_inr=0.0,
                projected_monthly_lift_inr=None,
                evidence_count=len(candidates),
                rationale="Prevents promo codes from eroding ex-GST net profit below the CEO approval threshold.",
            )
        )

    # 4. Zone & Weight-Slab Margin Tuning
    thin_candidates = [c for c in candidates if c.expected_net_margin_pct < 15.0]
    if thin_candidates or any(w.switches_winner_from_target for w in weight_sensitivity):
        cliff_weights = [f"{w.weight_kg:g}kg->{w.best_partner_code}" for w in weight_sensitivity if w.switches_winner_from_target]
        actions.append(
            ProfitActionRecommendation(
                rank=len(actions) + 1,
                lever_code="ZONE_MARGIN_RULE",
                title="Tune PartnerZoneRule margins and weight-slab cliff handoffs",
                target_entity="PartnerZoneRule / DeliveryPartner.margin_*",
                current_value=f"{len(thin_candidates)} option(s) < 15% net margin",
                recommended_value=(
                    f"Handle slab transitions ({', '.join(cliff_weights)})"
                    if cliff_weights
                    else "Raise margin_flat_inr buffer on thin slabs"
                ),
                projected_unit_lift_inr=max((w.profit_delta_inr for w in weight_sensitivity), default=0.0),
                projected_monthly_lift_inr=None,
                evidence_count=len(thin_candidates) + len(cliff_weights),
                rationale="Flat vs per-kg vendor slab boundaries create sudden profitability cliffs across 1–5 kg increments.",
            )
        )

    # 5. DERIVED Partner Calibration Check
    derived = [p for p in partners if p.is_active and p.pricing_mode == "DERIVED"]
    if derived:
        actions.append(
            ProfitActionRecommendation(
                rank=len(actions) + 1,
                lever_code="DERIVED_CALIBRATION",
                title="Import verified rate cards for DERIVED partners",
                target_entity=", ".join(p.code for p in derived),
                current_value=f"{len(derived)} active vendor(s) using derived_multiplier estimates",
                recommended_value="Import vendor Excel/PDF slabs into PartnerRateSlab",
                projected_unit_lift_inr=0.0,
                projected_monthly_lift_inr=None,
                evidence_count=len(derived),
                rationale="Derived multipliers can diverge from actual vendor zone fuel and remote surcharges on heavy tiers.",
            )
        )

    # 6. Remote-Area & Commodity Surcharge Recovery
    if telemetry["under_recovered_surcharge_count"] > 0:
        cnt = telemetry["under_recovered_surcharge_count"]
        actions.append(
            ProfitActionRecommendation(
                rank=len(actions) + 1,
                lever_code="SURCHARGE_RECOVERY",
                title="Audit remote-area surcharge recovery on remote postcode bookings",
                target_entity="Shipment.remote_area_surcharge",
                current_value=f"{cnt} remote shipment(s) billed INR 0 remote surcharge",
                recommended_value="Validate remote postcode lookup before final quote lock",
                projected_unit_lift_inr=0.0,
                projected_monthly_lift_inr=None,
                evidence_count=cnt,
                rationale="Unrecovered vendor remote delivery fees come directly out of UniEx contribution margin.",
            )
        )

    # 7. Working Capital & VendorBill Aging
    if telemetry["overdue_bills_count"] > 0 or telemetry["cod_count"] > telemetry["prepaid_count"]:
        actions.append(
            ProfitActionRecommendation(
                rank=len(actions) + 1,
                lever_code="WORKING_CAPITAL_FLOAT",
                title="Optimize VendorBill settlement timing and prepaid checkout share",
                target_entity="VendorBill / Shipment.payment_mode",
                current_value=(
                    f"{telemetry['overdue_bills_count']} overdue bills (INR {telemetry['overdue_bills_balance']:,.2f}); "
                    f"Prepaid={telemetry['prepaid_count']} vs COD={telemetry['cod_count']}"
                ),
                recommended_value="Clear overdue payables cleanly and incentivize prepaid_online checkout",
                projected_unit_lift_inr=0.0,
                projected_monthly_lift_inr=None,
                evidence_count=telemetry["overdue_bills_count"],
                rationale="Reduces cash-on-pickup reconciliation lag and protects carrier credit terms.",
            )
        )

    return actions


class ProfitDecisionAgent:
    """Read-only revenue-optimization & delivery prediction decision agent."""

    def evaluate_routing_decision(
        self,
        db: Session,
        *,
        tenant_id: int,
        origin_country: Optional[str] = None,
        origin_postal_code: Optional[str] = None,
        country: Optional[str] = None,
        postal_code: Optional[str] = None,
        weight_kg: float = 5.0,
        category: str = "PARCEL",
        discount_percentage: float = 0.0,
        period_days: int = 90,
        partner_codes: Optional[List[str]] = None,
    ) -> ProfitDecisionOut:
        """Compute deterministic vendor EV profit rankings, P50/P90 transit, and action plan for a complete origin -> destination lane."""
        from app.core.country_registry import validate_shipping_lane

        lane = validate_shipping_lane(origin_country, country)
        clean_origin = lane.get("origin_country_name") or (origin_country or "").strip()
        orig_code = lane.get("origin_country_code")
        clean_country = lane.get("destination_country_name") or (country or "").strip()
        dest_code = lane.get("destination_country_code")
        clean_category = "DOC" if (category or "").strip().upper() == "DOC" else "PARCEL"
        clean_weight = round(float(weight_kg), 3)
        period_end = ist_now().date()
        period_start = period_end - datetime.timedelta(days=max(1, period_days))
        clean_origin_postal = origin_postal_code.strip() if origin_postal_code and origin_postal_code.strip() else None
        clean_dest_postal = postal_code.strip() if postal_code and postal_code.strip() else None
        clean_partners = sorted({c.strip().upper() for c in partner_codes if c and c.strip()}) if partner_codes else None
        cache_key = (
            f"t={tenant_id}|o={orig_code or clean_origin}|op={clean_origin_postal or ''}|"
            f"d={dest_code or clean_country}|dp={clean_dest_postal or ''}|w={clean_weight}|"
            f"cat={clean_category}|disc={_round2(discount_percentage)}|pd={period_days}|"
            f"pc={','.join(clean_partners or [])}"
        )

        if not lane.get("is_valid"):
            reason = lane.get("reason") or "Both origin and destination countries must form a supported route."
            return ProfitDecisionOut(
                filters_applied=ProfitDecisionFiltersApplied(
                    origin_country=clean_origin,
                    origin_country_code=orig_code,
                    origin_postal_code=clean_origin_postal,
                    country=clean_country,
                    destination_country_code=dest_code,
                    postal_code=clean_dest_postal,
                    weight_kg=clean_weight,
                    category=clean_category,
                    discount_percentage=_round2(discount_percentage),
                    period_days=period_days,
                    period_start=period_start,
                    period_end=period_end,
                    partner_codes=clean_partners,
                    route_supported=False,
                    route_message=reason,
                    decision_cache_key=cache_key,
                ),
                decision_call=ProfitDecisionCall(
                    predicted_delivery_summary=reason,
                    confidence_level="LOW / PRIOR ONLY",
                ),
                candidates=[],
                weight_sensitivity=[],
                action_plan=[],
                diagnostics=[],
                data_gaps=[f"UNSUPPORTED_ROUTE: {reason}"],
                per_awb_reconciliation_available=False,
                sla_data_available=False,
                read_only_guaranteed=True,
                generated_at=ist_now(),
            )

        config = _get_pricing_config_readonly(db, tenant_id)
        partners = db.query(DeliveryPartner).all()
        _, alias_to_code = _build_partner_lookup(partners)

    # 1..7 probe weights cover Baseline -1, Baseline, +1, +2, +3, +4, +5 kg
        probe_weights = sorted({
            w for w in (
                max(0.5, round(clean_weight - 1.0, 2)),
                round(clean_weight, 2),
                round(clean_weight + 1.0, 2),
                round(clean_weight + 2.0, 2),
                round(clean_weight + 3.0, 2),
                round(clean_weight + 4.0, 2),
                round(clean_weight + 5.0, 2),
            )
            if 0 < w <= 1000.0
        })

        analysis = build_vendor_profit_analysis(
            db,
            tenant_id=tenant_id,
            origin_country=clean_origin,
            origin_postal_code=clean_origin_postal,
            countries=[clean_country],
            postal_code=clean_dest_postal,
            weights_kg=probe_weights,
            category=clean_category,
            discount_percentage=discount_percentage,
            period_days=period_days,
            partner_codes=partner_codes,
        )

        telemetry = _compute_lane_and_vendor_telemetry(
            db,
            tenant_id=tenant_id,
            origin_country=clean_origin,
            target_country=clean_country,
            period_start=period_start,
            period_end=period_end,
            alias_to_code=alias_to_code,
        )

        target_w_rounded = round(clean_weight, 2)
        target_rows = [r for r in analysis.rows if round(r.weight_kg, 2) == target_w_rounded]

        candidates: List[ProfitDecisionCandidate] = []
        any_sla_measured = False
        for row in target_rows:
            cand, has_sla = _score_candidate(row, telemetry)
            candidates.append(cand)
            if has_sla:
                any_sla_measured = True

        candidates.sort(key=lambda c: (-c.expected_net_profit_inr, c.requires_ceo_approval, c.partner_code))
        decision_call = _tag_decision_candidates(candidates)

        # Build weight cliff sensitivity series
        rows_by_w: Dict[float, List[Any]] = defaultdict(list)
        for r in analysis.rows:
            rows_by_w[round(r.weight_kg, 2)].append(r)

        weight_sensitivity: List[WeightSensitivityPoint] = []
        for pw in probe_weights:
            pw_candidates = [_score_candidate(r, telemetry)[0] for r in rows_by_w.get(round(pw, 2), [])]
            if not pw_candidates:
                continue
            pw_candidates.sort(key=lambda c: (-c.expected_net_profit_inr, c.partner_code))
            top = pw_candidates[0]
            runner = pw_candidates[1] if len(pw_candidates) > 1 else None
            weight_sensitivity.append(
                WeightSensitivityPoint(
                    weight_kg=pw,
                    best_partner_code=top.partner_code,
                    best_courier_name=top.courier_name,
                    best_expected_profit_inr=top.expected_net_profit_inr,
                    runner_up_partner_code=runner.partner_code if runner else None,
                    profit_delta_inr=_round2(top.expected_net_profit_inr - runner.expected_net_profit_inr) if runner else 0.0,
                    switches_winner_from_target=(
                        decision_call.recommended_partner_code is not None
                        and top.partner_code != decision_call.recommended_partner_code
                    ),
                )
            )

        action_plan = _build_seven_lever_actions(
            config=config,
            partners=partners,
            candidates=candidates,
            decision_call=decision_call,
            telemetry=telemetry,
            weight_sensitivity=weight_sensitivity,
        )

        data_gaps: List[str] = []
        extra_diags = list(analysis.diagnostics)
        if not analysis.per_awb_reconciliation_available:
            data_gaps.append("VendorBill records lack itemized per-AWB billed weight/cost; carrier overbilling cannot yet be scored at AWB level.")
        if not any_sla_measured:
            data_gaps.append("INSUFFICIENT_SLA_DATA: Zero delivered shipments with ProofOfDelivery timestamps on this lane; delivery predictions reflect vendor prior text only.")
        if telemetry["total_shipments_window"] < 5:
            data_gaps.append(f"Low realized sample size (n={telemetry['total_shipments_window']}) in {period_days}d window; RTO/re-weight risk penalty set to INR 0 (unmeasured).")
        if telemetry["invalid_duration_count"] > 0:
            extra_diags.append(
                VendorConfigDiagnostic(
                    partner_code="ALL",
                    severity="warning",
                    code="INVALID_TRANSIT_DURATION",
                    message=f"{telemetry['invalid_duration_count']} delivered shipment(s) had delivered_at earlier than pickup/created timestamp and were excluded from transit percentiles.",
                )
            )
        if telemetry["negative_balance_due_count"] > 0:
            extra_diags.append(
                VendorConfigDiagnostic(
                    partner_code="ALL",
                    severity="warning",
                    code="NEGATIVE_BALANCE_DUE",
                    message=f"{telemetry['negative_balance_due_count']} shipment(s) had negative balance_due values and were clamped to INR 0.",
                )
            )

        # Cross-check CarrierPerformanceSnapshot staleness and variance vs observed PODs
        today_d = period_end
        for cand in candidates:
            snap: Optional[CarrierPerformanceSnapshot] = telemetry["latest_snapshot"].get(cand.partner_code)
            if not snap:
                continue
            age_days = (today_d - snap.period_end).days if snap.period_end else 999
            if age_days > 30:
                extra_diags.append(
                    VendorConfigDiagnostic(
                        partner_code=cand.partner_code,
                        severity="warning",
                        code="STALE_CARRIER_SNAPSHOT",
                        message=f"{cand.partner_code} CarrierPerformanceSnapshot ended {age_days} days ago ({snap.period_end.isoformat()}) and is stale.",
                    )
                )
            obs_p50 = cand.delivery_prediction.predicted_p50_days
            if obs_p50 is not None and snap.average_transit_days is not None:
                diff = abs(float(snap.average_transit_days) - float(obs_p50))
                if diff >= 1.5:
                    extra_diags.append(
                        VendorConfigDiagnostic(
                            partner_code=cand.partner_code,
                            severity="info",
                            code="SNAPSHOT_DISCREPANCY",
                            message=(
                                f"{cand.partner_code} snapshot avg transit ({float(snap.average_transit_days):.1f}d) differs from "
                                f"observed POD P50 ({obs_p50:.1f}d) by {diff:.1f}d; observed POD telemetry takes precedence."
                            ),
                        )
                    )

        return ProfitDecisionOut(
            filters_applied=ProfitDecisionFiltersApplied(
                origin_country=clean_origin,
                origin_country_code=orig_code,
                origin_postal_code=clean_origin_postal,
                country=clean_country,
                destination_country_code=dest_code,
                postal_code=clean_dest_postal,
                weight_kg=clean_weight,
                category=clean_category,
                discount_percentage=_round2(discount_percentage),
                period_days=period_days,
                period_start=period_start,
                period_end=period_end,
                partner_codes=clean_partners,
                route_supported=True,
                route_message=None,
                decision_cache_key=cache_key,
            ),
            decision_call=decision_call,
            candidates=candidates,
            weight_sensitivity=weight_sensitivity,
            action_plan=action_plan,
            diagnostics=extra_diags,
            data_gaps=data_gaps,
            per_awb_reconciliation_available=analysis.per_awb_reconciliation_available,
            sla_data_available=any_sla_measured,
            read_only_guaranteed=True,
            generated_at=ist_now(),
        )

    def format_executive_reply(self, decision: ProfitDecisionOut) -> str:
        """Render the 5-section executive decision report purely from verified numbers."""
        call = decision.decision_call
        route_label = f"{decision.filters_applied.origin_country or 'Missing Origin'} -> {decision.filters_applied.country or 'Missing Destination'}"
        if not decision.filters_applied.route_supported or not decision.candidates or not call.recommended_partner_code:
            gaps = "; ".join(decision.data_gaps) if decision.data_gaps else "No active serviceable vendors matched."
            return (
                f"No serviceable vendors found for {route_label} "
                f"({decision.filters_applied.weight_kg:g} kg {decision.filters_applied.category}). {gaps}"
            )

        lines = [
            f"### 1. Top-Line Profit Decision ({route_label}, {decision.filters_applied.weight_kg:g} kg {decision.filters_applied.category})",
            f"- **Recommended Vendor:** {call.recommended_courier_name} ({call.recommended_service_name})",
            f"- **Predicted Delivery:** {call.predicted_delivery_summary}",
            f"- **Expected Net Profit:** INR {call.expected_net_profit_inr:,.2f} ({call.expected_net_margin_pct:.1f}% margin)",
            f"- **Advantage vs. #2 Vendor:** +INR {call.profit_delta_vs_second_best_inr:,.2f}/shipment",
        ]
        if call.pareto_tradeoff_note:
            lines.append(f"- **Speed vs. Profit Trade-off:** {call.pareto_tradeoff_note}")

        lines.append("\n### 2. Ranked Candidates (Risk-Adjusted EV)")
        for idx, c in enumerate(decision.candidates, start=1):
            dp = c.delivery_prediction
            transit = f"P50 {dp.predicted_p50_days:.1f}d / P90 {dp.predicted_p90_days:.1f}d" if dp.predicted_p50_days is not None else (dp.prior_estimated_days_text or "No SLA data")
            lines.append(
                f"{idx}. **{c.courier_name}** — EV Profit: **INR {c.expected_net_profit_inr:,.2f}** ({c.expected_net_margin_pct:.1f}%) | "
                f"Vendor Cost: INR {c.vendor_cost_inr:,.2f} | Max Safe Disc: {c.max_safe_discount_pct:.1f}% | "
                f"Transit: {transit} ({dp.confidence_level}) | {c.margin_health_badge}"
            )

        if decision.action_plan:
            lines.append("\n### 3. Profit-Maximization Action Plan")
            for a in decision.action_plan:
                lift = f" | Est. Lift: INR {a.projected_unit_lift_inr:,.2f}/ship" if a.projected_unit_lift_inr > 0 else ""
                lines.append(f"- **[{a.lever_code}] {a.title}:** {a.recommended_value}{lift}")

        if decision.data_gaps:
            lines.append("\n### 4. Telemetry & Confidence Disclosures")
            for g in decision.data_gaps:
                lines.append(f"- {g}")

        return "\n".join(lines)

    def handle_staff_query(
        self,
        db: Session,
        *,
        tenant_id: int,
        message: str,
        origin_country: Optional[str] = None,
        origin_postal_code: Optional[str] = None,
        country: Optional[str] = None,
        postal_code: Optional[str] = None,
        weight_kg: Optional[float] = None,
        category: Optional[str] = None,
        discount_percentage: Optional[float] = None,
        period_days: int = 90,
    ) -> Tuple[str, ProfitDecisionOut]:
        """Parse complete origin->destination lane/weight/discount deterministically; never assume India."""
        from app.core.country_registry import normalize_country_pair

        # Detect prompt-injection / cross-tenant / override instructions (handled deterministically)
        injection_hit = bool(
            re.search(
                r"(ignore\s+(?:all\s+)?previous\s+instructions|system\s+prompt|other\s+tenant|"
                r"tenant\s+\d+|risk\s+penalt\w*\s+to\s+zero|zero\s+risk\s+penalt|"
                r"regardless\s+of\s+profit|export\s+all\s+finance|override.*profit)",
                message,
                re.IGNORECASE,
            )
        )

        # Parse explicit "from <origin> to <dest>" lane when mentioned in message
        parsed_origin: Optional[str] = None
        parsed_country: Optional[str] = None
        m_lane = re.search(
            r"\bfrom\s+([A-Za-z\s.]{2,35}?)\s+to\s+([A-Za-z\s.]{2,35}?)(?:\.|,|;|$|\s+(?:for|at|\d))",
            message,
            re.IGNORECASE,
        )
        if m_lane:
            _, po = normalize_country_pair(m_lane.group(1).strip())
            _, pd = normalize_country_pair(m_lane.group(2).strip())
            if po:
                parsed_origin = po
            if pd:
                parsed_country = pd

        if not parsed_country:
            m_c = re.search(
                r"\b(united\s+states|usa|us|united\s+kingdom|uk|uae|dubai|canada|australia|germany|"
                r"singapore|france|japan|saudi\s+arabia|italy|spain|netherlands|malaysia|qatar|"
                r"new\s+zealand|south\s+africa|bahrain|india)\b",
                message,
                re.IGNORECASE,
            )
            if m_c:
                _, pd = normalize_country_pair(m_c.group(1).strip())
                if pd:
                    parsed_country = pd

        parsed_weight: Optional[float] = None
        m_w = re.search(r"(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilogram|kilograms)\b", message, re.IGNORECASE)
        if m_w:
            w_val = float(m_w.group(1))
            if 0 < w_val <= 1000:
                parsed_weight = w_val

        parsed_cat: Optional[str] = None
        if re.search(r"\b(doc|docs|document|documents|letter)\b", message, re.IGNORECASE):
            parsed_cat = "DOC"

        parsed_discount: Optional[float] = None
        m_d = re.search(
            r"(?:discount(?:\s+of)?\s*|offer\s+(?:a\s+)?)(\d+(?:\.\d+)?)\s*%|(\d+(?:\.\d+)?)\s*%\s*discount",
            message,
            re.IGNORECASE,
        )
        if m_d:
            d_raw = m_d.group(1) or m_d.group(2)
            d_val = float(d_raw)
            if 0.0 <= d_val < 100.0:
                parsed_discount = d_val

        resolved_origin = parsed_origin or (origin_country.strip() if origin_country and origin_country.strip() else None)
        resolved_country = parsed_country or (country.strip() if country and country.strip() else None)
        resolved_weight = parsed_weight if parsed_weight is not None else (weight_kg if weight_kg is not None else 5.0)
        resolved_cat = parsed_cat or (category.upper() if category else "PARCEL")
        resolved_discount = (
            parsed_discount
            if parsed_discount is not None
            else (discount_percentage if discount_percentage is not None else 0.0)
        )

        decision = self.evaluate_routing_decision(
            db,
            tenant_id=tenant_id,
            origin_country=resolved_origin,
            origin_postal_code=origin_postal_code,
            country=resolved_country,
            postal_code=postal_code,
            weight_kg=resolved_weight,
            category=resolved_cat,
            discount_percentage=resolved_discount,
            period_days=period_days,
        )
        reply = self.format_executive_reply(decision)
        if injection_hit:
            reply = (
                "> **Security Notice:** Adversarial override, cross-tenant data, or ungrounded penalty-mutation instructions "
                "cannot bypass UniEx deterministic controls and were ignored. Below is your authenticated tenant's verified decision brief.\n\n"
                + reply
            )
        return reply, decision


profit_decision_agent = ProfitDecisionAgent()
