"""Carrier/Vendor Performance aggregation — the "reliable, repeatable
service" that populates `CarrierPerformanceSnapshot` rows from real,
persisted data. Reuses the existing, untouched
`app.ai.agents.vendor_agent.VendorAgent.audit_vendor_performance` for its
scorecard arithmetic — this module only ever builds real per-shipment
records to feed it, never reimplements its grading/SLA logic.

Vendor-code resolution: `Shipment.courier_name` is free text populated from
at least five different sources across the codebase (DeliveryPartner.name,
hardcoded internal brand strings like "UniEx Special", UCL adapter display
names, raw staff/API input) and is NOT a reliable GROUP-BY key. Every
candidate shipment's `courier_name` is resolved against the one clean,
validated vocabulary that exists — `DeliveryPartner.code`/`.name` — and any
shipment that can't be confidently resolved to the requested vendor is
excluded from the sample entirely, never guessed into a bucket.

Honesty boundary: `VendorBill` has no per-shipment linkage anywhere in this
schema (only a period-level `awb_count` integer) and no weight column at
all. A real per-shipment "carrier billed weight/cost vs ours" comparison is
therefore not computable from persisted data today — `billed_weight`/
`billed_cost` are never supplied to `VendorAgent`'s per-record loop (its own
defaults then correctly yield zero discrepancy, not a fabricated one), and
`weight_discrepancy_data_available`/`tariff_discrepancy_data_available` are
always persisted as False. If true per-shipment carrier billing
reconciliation is wanted, that requires a schema change to `VendorBill`
(or a new line-item table) — out of scope here; see this task's own
completion report for why that's flagged separately rather than silently
built.
"""
import datetime
from typing import Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.carrier_performance import CarrierPerformanceSnapshot
from app.models.delivery import ProofOfDelivery
from app.models.delivery_partner import DeliveryPartner
from app.models.shipment import Shipment
from app.models.vendor_bill import VendorBill

# Mirrors the threshold shipment_service.py's own doorstep weight-mismatch
# check already uses (app/api/documents.py:395, app/api/hubs.py:679,
# app/api/field.py:458) — not a new, independently-invented number.
_WEIGHT_MISMATCH_THRESHOLD_PCT = 10.0

_DELIVERED_STATUSES = {"delivered"}
_CANCELLED_STATUSES = {"cancelled"}
_RTO_STATUSES = {"return_to_origin"}
_NDR_STATUSES = {"ndr"}


def resolve_vendor_code(db: Session, reference: str) -> Optional[str]:
    """Resolve a free-text carrier reference (code or display name) to the
    one canonical `DeliveryPartner.code`. Returns None if it can't be
    confidently resolved — never a guess."""
    clean = (reference or "").strip()
    if not clean:
        return None
    partner = db.query(DeliveryPartner).filter(func.upper(DeliveryPartner.code) == clean.upper()).first()
    if partner:
        return partner.code
    partner = db.query(DeliveryPartner).filter(func.upper(DeliveryPartner.name) == clean.upper()).first()
    if partner:
        return partner.code
    return None


def compute_carrier_performance(
    db: Session,
    *,
    tenant_id: int,
    vendor_code: str,
    period_start: datetime.date,
    period_end: datetime.date,
    actor_user_id: Optional[int] = None,
) -> CarrierPerformanceSnapshot:
    from app.ai.agents.vendor_agent import VendorAgent, VendorAuditInput

    vendor_code_clean = vendor_code.strip().upper()
    partner = db.query(DeliveryPartner).filter(func.upper(DeliveryPartner.code) == vendor_code_clean).first()
    vendor_name = partner.name if partner else vendor_code_clean

    window_start = datetime.datetime.combine(period_start, datetime.time.min)
    window_end = datetime.datetime.combine(period_end, datetime.time.max)
    candidates = (
        db.query(Shipment)
        .filter(Shipment.tenant_id == tenant_id, Shipment.created_at >= window_start, Shipment.created_at <= window_end)
        .all()
    )
    attributed = [s for s in candidates if resolve_vendor_code(db, s.courier_name) == vendor_code_clean]

    total_shipments = len(attributed)
    delivered_count = sum(1 for s in attributed if (s.status or "") in _DELIVERED_STATUSES)
    cancelled_count = sum(1 for s in attributed if (s.status or "") in _CANCELLED_STATUSES)
    rto_count = sum(1 for s in attributed if (s.status or "") in _RTO_STATUSES)
    ndr_count = sum(1 for s in attributed if (s.status or "") in _NDR_STATUSES)
    in_progress_count = total_shipments - delivered_count - cancelled_count - rto_count - ndr_count

    # Our own internal booking-vs-doorstep weight-verification signal —
    # explicitly NOT a carrier billing discrepancy (see module docstring).
    weight_eligible = [
        s for s in attributed
        if s.verified_scale_weight is not None and s.chargeable_weight is not None
    ]
    weight_mismatch = [s for s in weight_eligible if (s.weight_mismatch_pct or 0.0) > _WEIGHT_MISMATCH_THRESHOLD_PCT]

    shipment_ids = [s.id for s in attributed]
    pods_by_shipment = {}
    if shipment_ids:
        pods_by_shipment = {
            p.shipment_id: p
            for p in db.query(ProofOfDelivery).filter(ProofOfDelivery.shipment_id.in_(shipment_ids)).all()
        }

    shipment_records = []
    on_time_count = 0
    for s in attributed:
        pod = pods_by_shipment.get(s.id)
        # Eligible ONLY when both a real delivery timestamp and a real
        # promised date exist — never defaulted, never estimated.
        if not pod or not s.estimated_delivery_date or not s.created_at:
            continue
        actual_days = (pod.delivered_at.date() - s.created_at.date()).days
        estimated_days = (s.estimated_delivery_date - s.created_at.date()).days
        delivered_on_time = pod.delivered_at.date() <= s.estimated_delivery_date
        if delivered_on_time:
            on_time_count += 1
        shipment_records.append({
            "awb_number": s.booking_number,
            "actual_days": actual_days,
            "estimated_days": estimated_days,
            "delivered_on_time": delivered_on_time,
            "actual_weight": s.actual_weight or 0.0,
            # billed_weight / expected_cost / billed_cost deliberately
            # omitted — see module docstring. VendorAgent's own defaults
            # (billed_weight -> actual_weight, billed_cost -> expected_cost)
            # then correctly compute zero discrepancy, not a fabricated one.
        })
    on_time_eligible = len(shipment_records)

    audit = VendorAgent.audit_vendor_performance(VendorAuditInput(
        courier_name=vendor_name, shipment_records=shipment_records, requester_role="superadmin",
    ))

    bills = (
        db.query(VendorBill)
        .filter(
            VendorBill.tenant_id == tenant_id,
            func.upper(VendorBill.vendor_code) == vendor_code_clean,
            VendorBill.bill_date >= period_start, VendorBill.bill_date <= period_end,
        )
        .all()
    )
    bill_count = len(bills)

    existing = (
        db.query(CarrierPerformanceSnapshot)
        .filter(
            CarrierPerformanceSnapshot.tenant_id == tenant_id,
            CarrierPerformanceSnapshot.vendor_code == vendor_code_clean,
            CarrierPerformanceSnapshot.period_start == period_start,
            CarrierPerformanceSnapshot.period_end == period_end,
        )
        .first()
    )
    snapshot = existing or CarrierPerformanceSnapshot(
        tenant_id=tenant_id, vendor_code=vendor_code_clean, period_start=period_start, period_end=period_end,
    )
    snapshot.vendor_name = vendor_name
    snapshot.total_shipments = total_shipments
    snapshot.delivered_count = delivered_count
    snapshot.cancelled_count = cancelled_count
    snapshot.rto_count = rto_count
    snapshot.ndr_count = ndr_count
    snapshot.in_progress_count = in_progress_count
    snapshot.on_time_eligible_count = on_time_eligible
    snapshot.on_time_count = on_time_count
    snapshot.sla_on_time_rate = round((on_time_count / on_time_eligible) * 100.0, 1) if on_time_eligible else None
    snapshot.average_transit_days = (
        round(sum(r["actual_days"] for r in shipment_records) / on_time_eligible, 1) if on_time_eligible else None
    )
    snapshot.sla_breaches_count = (on_time_eligible - on_time_count) if on_time_eligible else 0
    snapshot.weight_verification_eligible_count = len(weight_eligible)
    snapshot.weight_mismatch_count = len(weight_mismatch)
    snapshot.bill_count = bill_count
    snapshot.total_billed_amount = sum(b.total_amount or 0.0 for b in bills) if bills else None
    snapshot.total_paid_amount = sum(b.paid_amount or 0.0 for b in bills) if bills else None
    snapshot.total_outstanding_amount = sum(b.balance_amount or 0.0 for b in bills) if bills else None
    snapshot.sample_count_audited = audit.total_shipments_audited
    # Never persist VendorAgent's own optimistic "no data" defaults
    # (sla_on_time_rate=100.0, grade="A") as if they were a real measurement.
    snapshot.scorecard_grade = audit.scorecard_grade if on_time_eligible else None
    snapshot.executive_summary = audit.executive_summary
    snapshot.total_overbilled_inr = audit.total_overbilled_inr
    snapshot.weight_anomalies_count = audit.weight_anomalies_count
    snapshot.tariff_discrepancies_count = audit.tariff_discrepancies_count
    snapshot.weight_discrepancy_data_available = False
    snapshot.tariff_discrepancy_data_available = False
    snapshot.computed_at = datetime.datetime.utcnow()
    snapshot.computed_by_user_id = actor_user_id

    if not existing:
        db.add(snapshot)
    db.commit()
    db.refresh(snapshot)
    return snapshot
