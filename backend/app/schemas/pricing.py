from pydantic import BaseModel, Field, field_validator
from typing import List, Optional

from app.schemas.common import reject_domestic_destination


class BoxDim(BaseModel):
    """One physical box. Volumetric weight is computed per box, then summed."""
    length: Optional[float] = None
    width: Optional[float] = None
    height: Optional[float] = None
    actual_weight: float = 0.0


class PricingRequest(BaseModel):
    destination_country: str
    destination_postal_code: Optional[str] = None
    customer_id: Optional[int] = None

    # Multi-box. `boxes` is preferred; the flat single-box fields below are
    # kept so existing callers keep working and are folded into a single box
    # when `boxes` is absent.
    boxes: Optional[List[BoxDim]] = None

    actual_weight: float = 0.0
    length: Optional[float] = None
    width: Optional[float] = None
    height: Optional[float] = None

    category: Optional[str] = None
    is_commercial: bool = False      # CSB-V commercial filing surcharge
    is_food_herbal: bool = False     # Food / herbal special clearance
    is_medicine: bool = False        # Medicine / pharma regulatory handling
    is_electronics: bool = False     # Electronics / battery risk surcharge
    declared_value: float = 0.0      # Customs value in INR, drives insurance
    discount_percentage: float = 0.0
    coupon_code: Optional[str] = None
    preferred_currency: Optional[str] = "INR"

    @field_validator("destination_country")
    @classmethod
    def _destination_must_be_abroad(cls, v: str) -> str:
        reject_domestic_destination(v)
        return v

    def resolved_boxes(self) -> List[BoxDim]:
        """Normalise to a list of boxes regardless of which form was sent."""
        if self.boxes:
            return self.boxes
        return [BoxDim(
            length=self.length, width=self.width, height=self.height,
            actual_weight=self.actual_weight,
        )]


class BoxBreakdown(BaseModel):
    """Per-box weights, so the customer can see which box drove the price."""
    length: Optional[float] = None
    width: Optional[float] = None
    height: Optional[float] = None
    actual_weight: float
    volumetric_weight: float
    chargeable_weight: float


class CourierOption(BaseModel):
    courier_name: str
    carrier_code: Optional[str] = None
    courier_code: Optional[str] = None
    service_name: str
    estimated_days: str

    # --- Zone & Route Resolution Context ---
    zone: Optional[str] = None
    zone_match_type: Optional[str] = None
    zone_match_value: Optional[str] = None
    zone_country: Optional[str] = None

    actual_weight: float
    volumetric_weight: float
    chargeable_weight: float
    integration_mode: str = "RATE_CARD_ONLY"

    # --- Vendor cost -----------------------------------------------------
    rate_per_kg: float = 0.0
    # base_rate is the base vendor cost. Name retained for existing callers.
    base_rate: float
    fuel_surcharge: float = 0.0

    # --- Protected Price (project-details.pdf 7.2) -----------------------
    # max(Base + 22%, Base + 1200, Base + 150 * chargeable kg)
    protected_price: float = 0.0
    selected_formula_winner: int = 0          # 1, 2 or 3
    formula_explanation: str = ""

    # --- Add-ons ---------------------------------------------------------
    commercial_surcharge: float = 0.0
    food_herbal_surcharge: float = 0.0
    medicine_surcharge: float = 0.0
    electronics_surcharge: float = 0.0
    remote_area_surcharge: float = 0.0
    insurance_fee: float = 0.0
    surcharges: float = 0.0                   # sum of add-on surcharges
    discount_amount: float = 0.0

    # --- Tax & total -----------------------------------------------------
    taxable_amount: float = 0.0
    total_before_gst: float
    gst: float
    gst_amount: float = 0.0
    gst_mode: str = "inclusive"
    total: float
    currency: str = "INR"

    # --- 3PL Service Tier & Least-Cost Routing Context ---
    service_tier: Optional[str] = None              # EXPRESS, STANDARD, ECONOMY
    service_tier_title: Optional[str] = None        # e.g. "Express Priority", "Standard Air", "Economy Saver"
    recommended_vendor_code: Optional[str] = None   # Least-cost vendor code
    recommended_vendor_name: Optional[str] = None   # Least-cost vendor name
    vendor_options: Optional[List[dict]] = None     # Candidate vendors under this service tier (staff view)

    # --- Margin control ---------------------------------------------------
    gross_margin_amount: float = 0.0
    margin_amount: float = 0.0
    gross_margin_percentage: float = 0.0
    requires_ceo_approval: bool = False
    margin_health_badge: str = "GREEN_SAFE"

    # --- Profit-Optimization & Selection (UX-61) ------------------------
    is_recommended: bool = False              # customer default: the lowest all-inclusive price
    badge: Optional[str] = None               # " / "-joined badges, kept for older clients
    badges: List[str] = []                    # customer-facing badges: "Best Value", "Fastest"
    rank: Optional[int] = None                # 1 = cheapest; options are returned in rank order
    internal_recommended: bool = False        # staff-only: margin-optimal tier
    benefit_callout: Optional[str] = None
    profit_score: float = 0.0
    floor_price_applied: bool = False


class PricingResponse(BaseModel):
    destination_country: str
    destination_postal_code: Optional[str] = None
    is_remote: bool = False
    remote_area_surcharge: float = 0.0
    postal_verification_status: Optional[str] = None
    postal_verification_message: Optional[str] = None

    lane_code: Optional[str] = None
    zone: Optional[str] = None

    actual_weight: float
    volumetric_weight: float
    chargeable_weight: float
    volumetric_divisor: float = 5000.0

    boxes: List[BoxBreakdown] = Field(default_factory=list)
    options: List[CourierOption] = Field(default_factory=list)
    service_tiers: List[CourierOption] = Field(default_factory=list)
    currency_conversions: Optional[dict[str, dict]] = None

    recommended_tier: Optional[str] = None
    internal_recommended_tier: Optional[str] = None
    recommended_carrier_id: Optional[str] = None


class SurchargeAuditDetail(BaseModel):
    fuel_surcharge: float = 0.0
    emergency_surcharge: float = 0.0
    remote_area_surcharge: float = 0.0
    category_surcharge: float = 0.0
    total_surcharges: float = 0.0
    surcharges_in_taxable_subtotal: bool = True


class RateSlabAuditItem(BaseModel):
    weight_kg: float
    carrier_code: str
    courier_name: str
    service_name: str
    service_tier: str
    wholesale_cost: float
    sell_price_pre_gst: float
    customer_total_price: float
    gross_margin_inr: float
    gross_margin_pct: float
    min_margin_floor_pct: float
    floor_price_applied: bool
    is_compliant: bool
    surcharges: SurchargeAuditDetail


class RateSlabAuditSummary(BaseModel):
    country: str
    total_slabs_audited: int
    compliant_slabs_count: int
    floor_adjusted_slabs_count: int
    negative_margin_slabs_count: int
    min_margin_floor_pct: float
    audit_status: str
    slabs: List[RateSlabAuditItem]


