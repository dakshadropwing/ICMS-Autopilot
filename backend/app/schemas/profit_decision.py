"""Pydantic schemas for the staff-only Profit & Routing Decision Agent."""
import datetime
from typing import List, Optional

from pydantic import BaseModel, Field

from app.schemas.vendor_profit import VendorConfigDiagnostic


class DeliveryPrediction(BaseModel):
    """Predicted transit period based on real ProofOfDelivery & Shipment timestamps."""

    predicted_p50_days: Optional[float] = None
    predicted_p90_days: Optional[float] = None
    prior_estimated_days_text: Optional[str] = None
    sla_on_time_rate_pct: Optional[float] = None
    sample_size: int = 0
    lane_sample_size: int = 0
    fallback_scope: str = "PRIOR_ESTIMATE_ONLY"  # LANE_EXACT | VENDOR_GLOBAL | PRIOR_ESTIMATE_ONLY
    confidence_level: str = "LOW / PRIOR ONLY"  # HIGH | MEDIUM | LOW / PRIOR ONLY


class VendorRiskBreakdown(BaseModel):
    """Observed operational failure & leakage exposure for risk-adjusted scoring."""

    rto_rate_pct: Optional[float] = None
    ndr_rate_pct: Optional[float] = None
    reweight_frequency_pct: Optional[float] = None
    avg_uncollected_reweight_inr: float = 0.0
    expected_rto_loss_inr: float = 0.0
    expected_reweight_exposure_inr: float = 0.0
    total_risk_penalty_inr: float = 0.0
    risk_data_status: str = "INSUFFICIENT_HISTORY"  # MEASURED | INSUFFICIENT_HISTORY


class ProfitDecisionCandidate(BaseModel):
    """Full unit-economics + predicted delivery + EV risk score for one vendor option."""

    partner_code: str
    courier_name: str
    service_name: str
    rate_card_source: str
    vendor_rate_card_available: bool = False
    zone: Optional[str] = None

    vendor_cost_inr: float = 0.0
    customer_subtotal_ex_gst_inr: float = 0.0
    customer_gst_inr: float = 0.0
    customer_total_incl_gst_inr: float = 0.0
    pickup_payout_inr: float = 0.0

    raw_net_profit_inr: float = 0.0
    raw_net_margin_pct: float = 0.0
    max_safe_discount_pct: float = 0.0
    margin_health_badge: str = "GREEN_SAFE"
    requires_ceo_approval: bool = False

    delivery_prediction: DeliveryPrediction
    risk_breakdown: VendorRiskBreakdown

    expected_net_profit_inr: float = 0.0
    expected_net_margin_pct: float = 0.0
    decision_tags: List[str] = Field(default_factory=list)


class WeightSensitivityPoint(BaseModel):
    """Weight cliff sensitivity check across nearby weight slabs."""

    weight_kg: float
    best_partner_code: Optional[str] = None
    best_courier_name: Optional[str] = None
    best_expected_profit_inr: float = 0.0
    runner_up_partner_code: Optional[str] = None
    profit_delta_inr: float = 0.0
    switches_winner_from_target: bool = False


class ProfitActionRecommendation(BaseModel):
    """Concrete profit-maximization action across one of the 7 UniEx profit levers."""

    rank: int
    lever_code: str
    title: str
    target_entity: str
    current_value: str
    recommended_value: str
    projected_unit_lift_inr: float = 0.0
    projected_monthly_lift_inr: Optional[float] = None
    evidence_count: int = 0
    rationale: str


class ProfitDecisionCall(BaseModel):
    """Executive recommendation summary for the simulated lane and weight."""

    recommended_partner_code: Optional[str] = None
    recommended_courier_name: Optional[str] = None
    recommended_service_name: Optional[str] = None
    predicted_delivery_summary: str = "No serviceable vendors"
    confidence_level: str = "LOW / PRIOR ONLY"
    expected_net_profit_inr: float = 0.0
    expected_net_margin_pct: float = 0.0
    profit_delta_vs_second_best_inr: float = 0.0
    fastest_high_confidence_partner: Optional[str] = None
    pareto_tradeoff_note: Optional[str] = None


class ProfitDecisionFiltersApplied(BaseModel):
    origin_country: str
    origin_country_code: Optional[str] = None
    origin_postal_code: Optional[str] = None
    country: str  # destination country name (canonical)
    destination_country_code: Optional[str] = None
    postal_code: Optional[str] = None
    weight_kg: float
    category: str
    discount_percentage: float
    period_days: int
    period_start: datetime.date
    period_end: datetime.date
    partner_codes: Optional[List[str]] = None
    route_supported: bool = True
    route_message: Optional[str] = None
    decision_cache_key: Optional[str] = None


class ProfitDecisionOut(BaseModel):
    """Full response payload for GET /api/finance/profit-decisions."""

    filters_applied: ProfitDecisionFiltersApplied
    decision_call: ProfitDecisionCall
    candidates: List[ProfitDecisionCandidate] = Field(default_factory=list)
    weight_sensitivity: List[WeightSensitivityPoint] = Field(default_factory=list)
    action_plan: List[ProfitActionRecommendation] = Field(default_factory=list)
    diagnostics: List[VendorConfigDiagnostic] = Field(default_factory=list)
    data_gaps: List[str] = Field(default_factory=list)
    per_awb_reconciliation_available: bool = False
    sla_data_available: bool = False
    read_only_guaranteed: bool = True
    generated_at: datetime.datetime


class ProfitDecisionMessageIn(BaseModel):
    """Staff conversational request to the Profit & Routing Decision Agent."""

    message: str = Field(..., min_length=1, max_length=2000)
    origin_country: Optional[str] = Field(default=None, max_length=100)
    origin_postal_code: Optional[str] = Field(default=None, max_length=24)
    country: Optional[str] = Field(default=None, max_length=100)
    postal_code: Optional[str] = Field(default=None, max_length=24)
    weight_kg: Optional[float] = Field(default=None, gt=0.0, le=1000.0)
    category: Optional[str] = Field(default=None, pattern="^(DOC|PARCEL|doc|parcel)$")
    discount_percentage: Optional[float] = Field(default=None, ge=0.0, lt=100.0)
    period_days: int = Field(default=90, ge=1, le=365)


class ProfitDecisionMessageOut(BaseModel):
    """Executive text + structured decision backing a staff decision query."""

    reply: str
    decision: ProfitDecisionOut
