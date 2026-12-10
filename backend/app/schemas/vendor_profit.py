"""Pydantic schemas for 3rd-party vendor rate comparison and profit analysis."""
import datetime
from typing import List, Optional

from pydantic import BaseModel, Field


class VendorRateComparisonRow(BaseModel):
    """Single vendor quote & unit-economics row for one (country, weight, category)."""

    country: str
    postal_code: Optional[str] = None
    weight_kg: float
    chargeable_weight_kg: float
    category: str
    is_remote_area: bool = False

    partner_code: str
    courier_name: str
    service_name: str
    estimated_days: Optional[str] = None
    pricing_mode: str = "PRICING_ENGINE"
    rate_card_source: str = "PRICING_ENGINE_BASE"
    vendor_rate_card_available: bool = False
    zone: Optional[str] = None
    rate_basis: Optional[str] = None

    # Pricing engine buy-cost / taxable base breakdown (INR)
    engine_base_rate_inr: float = 0.0
    engine_fuel_surcharge_inr: float = 0.0
    engine_other_surcharges_inr: float = 0.0
    engine_taxable_cost_inr: float = 0.0

    # Imported DeliveryPartner rate-card buy-cost breakdown when available (INR)
    vendor_card_base_cost_inr: Optional[float] = None
    vendor_card_fuel_inr: Optional[float] = None
    vendor_card_surcharges_inr: Optional[float] = None
    vendor_card_landed_cost_inr: Optional[float] = None

    # Effective buy cost used for spread comparison (vendor card landed if present else engine taxable base)
    effective_vendor_cost_inr: float = 0.0

    # Customer sell breakdown (INR)
    customer_gross_rate_inr: float = 0.0
    discount_percentage: float = 0.0
    discount_amount_inr: float = 0.0
    customer_gst_inr: float = 0.0
    customer_subtotal_ex_gst_inr: float = 0.0
    customer_total_incl_gst_inr: float = 0.0

    # Profit, pickup cost & discount guardrails
    engine_margin_amount_inr: float = 0.0
    engine_margin_pct: float = 0.0
    pickup_payout_inr: float = 0.0
    net_profit_vs_effective_cost_inr: float = 0.0
    net_contribution_after_pickup_inr: float = 0.0
    net_margin_pct: float = 0.0
    max_safe_discount_pct: float = 0.0
    margin_health_badge: str = "GREEN_SAFE"
    requires_ceo_approval: bool = False

    winner_tags: List[str] = Field(default_factory=list)


class VendorWeightMatrixGroup(BaseModel):
    """Summary winners and vendor rows for one (country, weight_kg, category) slice."""

    country: str
    weight_kg: float
    category: str
    cheapest_vendor_cost_partner: Optional[str] = None
    highest_profit_partner: Optional[str] = None
    highest_margin_pct_partner: Optional[str] = None
    cheapest_customer_price_partner: Optional[str] = None
    profit_spread_inr: float = 0.0
    rows: List[VendorRateComparisonRow] = Field(default_factory=list)


class RealizedVendorPnlRow(BaseModel):
    """Realized shipment revenue vs. period VendorBill reconciliation for one vendor."""

    vendor_code: str
    vendor_name: str
    shipment_count: int = 0
    delivered_count: int = 0
    rto_count: int = 0
    total_customer_revenue_incl_gst_inr: float = 0.0
    total_customer_revenue_ex_gst_inr: float = 0.0
    total_gst_inr: float = 0.0
    estimated_vendor_cost_inr: float = 0.0
    actual_vendor_billed_inr: float = 0.0
    actual_vendor_paid_inr: float = 0.0
    vendor_bill_balance_inr: float = 0.0
    vendor_bill_count: int = 0
    bill_variance_inr: float = 0.0
    reweight_leakage_count: int = 0
    uncollected_balance_due_inr: float = 0.0
    realized_gross_profit_inr: float = 0.0
    realized_margin_pct: float = 0.0
    per_awb_reconciliation_available: bool = False


class VendorConfigDiagnostic(BaseModel):
    """Configuration or margin health diagnostic detected across partners/slabs."""

    partner_code: str
    severity: str  # warning | info
    code: str
    message: str


class VendorProfitSummaryKPIs(BaseModel):
    """Top-level summary KPIs across the analyzed simulation & realized window."""

    simulated_lanes_count: int = 0
    simulated_options_count: int = 0
    best_profit_partner: Optional[str] = None
    best_profit_inr: float = 0.0
    highest_margin_partner: Optional[str] = None
    highest_margin_pct: float = 0.0
    lowest_cost_partner: Optional[str] = None
    lowest_vendor_cost_inr: float = 0.0
    red_margin_risk_count: int = 0
    realized_shipments_count: int = 0
    realized_revenue_incl_gst_inr: float = 0.0
    realized_estimated_cost_inr: float = 0.0
    realized_gross_profit_inr: float = 0.0
    realized_vendor_billed_inr: float = 0.0
    total_uncollected_reweight_due_inr: float = 0.0


class VendorProfitFiltersApplied(BaseModel):
    countries: List[str]
    postal_code: Optional[str] = None
    weights_kg: List[float]
    category: str
    discount_percentage: float
    period_days: int
    period_start: datetime.date
    period_end: datetime.date
    partner_codes: Optional[List[str]] = None


class VendorProfitAnalysisOut(BaseModel):
    """Complete response payload for /api/finance/vendor-profit-analysis."""

    filters_applied: VendorProfitFiltersApplied
    summary_kpis: VendorProfitSummaryKPIs
    matrix_groups: List[VendorWeightMatrixGroup] = Field(default_factory=list)
    rows: List[VendorRateComparisonRow] = Field(default_factory=list)
    realized_pnl: List[RealizedVendorPnlRow] = Field(default_factory=list)
    diagnostics: List[VendorConfigDiagnostic] = Field(default_factory=list)
    recommendations: List[str] = Field(default_factory=list)
    has_shipments: bool = False
    has_vendor_bills: bool = False
    per_awb_reconciliation_available: bool = False
    generated_at: datetime.datetime
