"""Carrier/Vendor Performance Snapshot.

A persisted, period-scoped aggregate of real carrier delivery and billing
data — the "persisted carrier-performance model" backing the Vendor Agent
(app/ai/agents/vendor_conversation_agent.py). Computed by, and only by,
`app.services.carrier_performance_service.compute_carrier_performance`,
never written to directly by the AI agent or any route handler.

Every number here traces back to a real, persisted source: `Shipment`
(outcome/status, `estimated_delivery_date`), `ProofOfDelivery.delivered_at`
(actual delivery), `Shipment.chargeable_weight`/`verified_scale_weight` (our own
internal doorstep-weight-verification signal), and `VendorBill` (vendor/
tenant/period-level billing totals). Several fields are deliberately
nullable rather than defaulted to zero — a null means "no eligible samples
in this window," not "verified zero" — and two explicit boolean flags
(`weight_discrepancy_data_available`, `tariff_discrepancy_data_available`)
exist specifically so a caller can never mistake "not measurable" for
"measured and clean": `VendorBill` has no per-shipment weight or AWB linkage
anywhere in this schema (only a period-level `awb_count` integer), so a real
per-shipment "carrier billed weight/cost vs ours" comparison is not
computable today — those two flags are always False until that underlying
data gap is closed, and the inherited `VendorAgent.audit_vendor_performance`
scorecard fields (`weight_anomalies_count`, `tariff_discrepancies_count`,
`total_overbilled_inr`) are therefore always structurally zero when computed
from real data, never a fabricated non-zero figure.
"""
import datetime

from sqlalchemy import (
    Boolean, Column, Date, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.base_class import Base


class CarrierPerformanceSnapshot(Base):
    __tablename__ = "carrier_performance_snapshots"
    __table_args__ = (
        # The duplicate-aggregation guard: re-running the aggregation for an
        # identical tenant+vendor+window upserts this row rather than
        # inserting a second one.
        UniqueConstraint(
            "tenant_id", "vendor_code", "period_start", "period_end",
            name="uq_carrier_perf_tenant_vendor_period",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    # The canonical DeliveryPartner.code vocabulary (e.g. "DHL", "FEDEX") —
    # never the free-text Shipment.courier_name directly; see the service's
    # own resolution/attribution logic for why.
    vendor_code = Column(String, nullable=False, index=True)
    vendor_name = Column(String, nullable=True)

    period_start = Column(Date, nullable=False)
    period_end = Column(Date, nullable=False)

    # Every shipment in this tenant+window whose courier could be
    # confidently attributed to this vendor_code — the denominator for the
    # outcome breakdown below. Shipments whose courier_name couldn't be
    # resolved to any known DeliveryPartner are excluded entirely, never
    # guessed into a bucket.
    total_shipments = Column(Integer, nullable=False, default=0)
    delivered_count = Column(Integer, nullable=False, default=0)
    cancelled_count = Column(Integer, nullable=False, default=0)
    rto_count = Column(Integer, nullable=False, default=0)
    ndr_count = Column(Integer, nullable=False, default=0)
    in_progress_count = Column(Integer, nullable=False, default=0)

    # On-time/transit metrics computed ONLY over the eligible subset
    # (delivered, with both a real ProofOfDelivery.delivered_at and a real
    # Shipment.estimated_delivery_date). `sla_on_time_rate`/
    # `average_transit_days` are nullable: null means zero eligible
    # samples ("insufficient evidence"), never a guessed/defaulted rate.
    on_time_eligible_count = Column(Integer, nullable=False, default=0)
    on_time_count = Column(Integer, nullable=False, default=0)
    sla_on_time_rate = Column(Float, nullable=True)
    average_transit_days = Column(Float, nullable=True)
    sla_breaches_count = Column(Integer, nullable=False, default=0)

    # Our OWN internal booking-vs-doorstep weight-verification mismatch —
    # explicitly distinct from a carrier billing discrepancy (see module
    # docstring). Counted over shipments that actually have a real
    # doorstep re-measurement on file.
    weight_verification_eligible_count = Column(Integer, nullable=False, default=0)
    weight_mismatch_count = Column(Integer, nullable=False, default=0)

    # Vendor/tenant/period-level billing totals from real VendorBill rows —
    # never per-shipment (that linkage doesn't exist in this schema).
    bill_count = Column(Integer, nullable=False, default=0)
    total_billed_amount = Column(Float, nullable=True)
    total_paid_amount = Column(Float, nullable=True)
    total_outstanding_amount = Column(Float, nullable=True)

    # The existing, untouched VendorAgent.audit_vendor_performance's own
    # output, computed against the real eligible subset above — reused
    # verbatim, never reimplemented here.
    sample_count_audited = Column(Integer, nullable=False, default=0)
    scorecard_grade = Column(String, nullable=True)
    executive_summary = Column(Text, nullable=True)
    total_overbilled_inr = Column(Float, nullable=False, default=0.0)
    weight_anomalies_count = Column(Integer, nullable=False, default=0)
    tariff_discrepancies_count = Column(Integer, nullable=False, default=0)

    # Always False today — see module docstring. Present explicitly so a
    # caller can never mistake "no underlying data" for "verified clean."
    weight_discrepancy_data_available = Column(Boolean, nullable=False, default=False)
    tariff_discrepancy_data_available = Column(Boolean, nullable=False, default=False)

    computed_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)
    computed_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    tenant = relationship("Tenant")
    computed_by = relationship("User", foreign_keys=[computed_by_user_id])
