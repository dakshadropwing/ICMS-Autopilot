"""
UniEx ICMS Authoritative Pricing & Rate Engine.

Strictly follows RATE_CALCULATION_GUIDE.md, Pricing_Architecture.md, and Master System Blueprint v2.0.
Calculates weights, resolves carrier-specific zones, performs exact/range slab lookups,
and applies the 4-step billing formula:
  Base -> Fuel -> COVID/Emergency + AWB + Remote Area + Special Surcharges -> 18% GST -> Margin -> Discount -> 3% Floor Check.
"""
import datetime
import logging
import re
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.carrier_data import get_dhl_zone
from app.models.delivery_partner import DeliveryPartner, PartnerZoneRule, PartnerRateSlab
from app.models.lane_rate import DestinationLane, LaneCountry, LaneRate
from app.models.pricing_rule import CountryRateOverride, PricingConfig, CustomerPricingRule
from app.schemas.pricing import (
    BoxBreakdown,
    CourierOption,
    PricingRequest,
    PricingResponse,
    RateSlabAuditSummary,
    RateSlabAuditItem,
    SurchargeAuditDetail,
)
from app.services import partner_rate_service
from app.services.postal_verification_service import verify_postal_code

logger = logging.getLogger("icms.pricing")


# ---------------------------------------------------------------------------
# Multi-Currency & Global Foreign Exchange (FX) Rates
# ---------------------------------------------------------------------------
# Standard baseline foreign exchange rates relative to 1 INR (Indian Rupee).
# Provides real-time currency conversion estimates for international exporters.
DEFAULT_EXCHANGE_RATES: Dict[str, dict] = {
    "INR": {"currency": "INR", "symbol": "₹", "name": "Indian Rupee", "rate": 1.0, "format": "₹{:,.2f}"},
    "USD": {"currency": "USD", "symbol": "$", "name": "US Dollar", "rate": 0.012, "format": "${:,.2f}"},
    "EUR": {"currency": "EUR", "symbol": "€", "name": "Euro", "rate": 0.011, "format": "€{:,.2f}"},
    "GBP": {"currency": "GBP", "symbol": "£", "name": "British Pound", "rate": 0.0095, "format": "£{:,.2f}"},
    "AED": {"currency": "AED", "symbol": "AED", "name": "UAE Dirham", "rate": 0.044, "format": "AED {:,.2f}"},
    "SGD": {"currency": "SGD", "symbol": "S$", "name": "Singapore Dollar", "rate": 0.016, "format": "S${:,.2f}"},
    "CAD": {"currency": "CAD", "symbol": "CA$", "name": "Canadian Dollar", "rate": 0.016, "format": "CA${:,.2f}"},
    "AUD": {"currency": "AUD", "symbol": "A$", "name": "Australian Dollar", "rate": 0.018, "format": "A${:,.2f}"},
}


def compute_currency_conversions(base_amount_inr: float) -> Dict[str, dict]:
    """Compute estimated equivalent prices across major global trading currencies."""
    conversions: Dict[str, dict] = {}
    for code, info in DEFAULT_EXCHANGE_RATES.items():
        converted_val = round(base_amount_inr * info["rate"], 2)
        conversions[code] = {
            "currency": code,
            "symbol": info["symbol"],
            "name": info["name"],
            "rate": info["rate"],
            "amount": converted_val,
            "formatted": info["format"].format(converted_val),
        }
    return conversions


# ---------------------------------------------------------------------------
# Configuration Helper
# ---------------------------------------------------------------------------

from app.core.cache import pricing_cache


def invalidate_pricing_cache(tenant_id: Optional[int] = None):
    """Clear pricing config cache.

    Pass tenant_id to clear only that tenant's cached config (and the platform
    default, since it is the fallback for all tenants). Omit to clear everything.
    """
    if tenant_id is not None:
        pricing_cache.delete(f"pricing_config:{tenant_id}")
        pricing_cache.delete("pricing_config:None")
    else:
        pricing_cache.clear()


def get_pricing_config(db: Session, tenant_id: Optional[int] = None) -> PricingConfig:
    """Return the pricing config for the given tenant, falling back to the
    platform default (tenant_id=NULL) when no tenant-specific row exists.

    Resolution order:
      1. Tenant-specific row (tenant_id = <tenant_id>)
      2. Platform default row (tenant_id = NULL)
      3. Synthetic in-memory defaults (first time only — creates the NULL row)
    """
    cache_key = f"pricing_config:{tenant_id}"
    cached = pricing_cache.get(cache_key)
    if cached is not None:
        return db.merge(cached, load=False)

    config: Optional[PricingConfig] = None

    if tenant_id is not None:
        config = db.query(PricingConfig).filter(PricingConfig.tenant_id == tenant_id).first()

    if config is None:
        # Fall back to the platform default row (tenant_id IS NULL).
        config = db.query(PricingConfig).filter(PricingConfig.tenant_id.is_(None)).first()

    if config is None:
        # First boot: create the platform default row.
        config = PricingConfig(tenant_id=None)
        db.add(config)
        db.commit()
        db.refresh(config)

    pricing_cache.set(cache_key, config, ttl_seconds=600)
    return config


def _f(value, fallback: float) -> float:
    """Coalesce a possibly-NULL config column to a sane default."""
    return float(value) if value is not None else float(fallback)


def _tenant_customer_rule_scope(tenant_id: Optional[int], db: Session):
    """Tenant rules stay tenant-bound; NULL rules apply only to platform users.

    A legacy NULL row keyed to a tenant-owned customer is not a safe global
    fallback, so it must not affect a tenant quote or an unscoped platform quote.
    """
    if tenant_id is not None:
        return CustomerPricingRule.tenant_id == tenant_id
    from app.models.user import User
    platform_customer_ids = db.query(User.id).filter(
        User.tenant_id.is_(None), User.role == "customer"
    )
    from sqlalchemy import and_
    return and_(
        CustomerPricingRule.tenant_id.is_(None),
        CustomerPricingRule.customer_id.in_(platform_customer_ids),
    )


def resolve_lane(db: Session, country: str) -> Optional[object]:
    """Check whether a destination country resolves to a serviceable zone or active lane."""
    if not country:
        return None
    dhl_z = get_dhl_zone(country)
    if dhl_z is not None:
        class ServiceableLane:
            code = f"DHL-Z{dhl_z}"
            name = f"Zone {dhl_z}"
            carrier = "DHL"
            transit_days = "3-5 Business Days"
            default_zone = f"Zone {dhl_z}"
            is_active = True
        return ServiceableLane()
    
    clean = country.strip().lower()
    cache_key = f"lane:{clean}"
    cached_lane = pricing_cache.get(cache_key)
    if cached_lane is not None:
        return cached_lane

    mapping = db.query(LaneCountry).filter(LaneCountry.country_name.ilike(f"%{clean}%")).first()
    if mapping:
        lane = db.query(DestinationLane).filter(DestinationLane.code == mapping.lane_code, DestinationLane.is_active.is_(True)).first()
        if lane:
            pricing_cache.set(cache_key, lane, ttl_seconds=600)
            return lane
    return None


# ---------------------------------------------------------------------------
# Step 1: Weight Calculation
# ---------------------------------------------------------------------------

def compute_weights(req: PricingRequest, divisor: float, min_chargeable: float):
    """
    Volumetric Weight = (Length x Width x Height in cm) / divisor (computed per box).
    Chargeable Weight = max(Total Actual Weight, Total Volumetric Weight, min_chargeable).
    """
    breakdown: List[BoxBreakdown] = []
    total_actual = total_volumetric = 0.0

    for box in req.resolved_boxes():
        actual = float(box.actual_weight or 0.0)
        if box.length and box.width and box.height:
            volumetric = round(
                (float(box.length) * float(box.width) * float(box.height)) / divisor, 3
            )
        else:
            volumetric = 0.0
        chargeable = round(max(actual, volumetric), 3)

        breakdown.append(BoxBreakdown(
            length=box.length,
            width=box.width,
            height=box.height,
            actual_weight=round(actual, 3),
            volumetric_weight=volumetric,
            chargeable_weight=chargeable,
        ))
        total_actual += actual
        total_volumetric += volumetric

    total_chargeable = round(max(total_actual, total_volumetric, min_chargeable), 3)
    return (
        round(total_actual, 3),
        round(total_volumetric, 3),
        total_chargeable,
        breakdown,
    )


# ---------------------------------------------------------------------------
# Step 2 & 3: Category & Surcharge Checks
# ---------------------------------------------------------------------------

def _is_document(req: PricingRequest) -> bool:
    category = (req.category or "").lower().strip()
    return category in ("doc", "docs", "document", "documents", "paper", "papers", "letter")


def _is_food_herbal(req: PricingRequest) -> bool:
    if req.is_food_herbal:
        return True
    category = (req.category or "").lower()
    return any(k in category for k in ("food", "herbal", "ayurved", "spice"))


def _is_medicine(req: PricingRequest) -> bool:
    if req.is_medicine:
        return True
    category = (req.category or "").lower()
    return any(k in category for k in ("medicine", "medicines", "pharma", "pharmaceuticals", "medical", "prescription"))


def _is_electronics(req: PricingRequest) -> bool:
    if req.is_electronics:
        return True
    category = (req.category or "").lower()
    return any(k in category for k in ("electronic", "electronics", "hardware", "battery", "circuits", "device"))


def _is_commercial(req: PricingRequest) -> bool:
    return req.is_commercial or (req.category or "").lower() == "commercial"


_TIER_ORDER = {"EXPRESS": 0, "STANDARD": 1, "ECONOMY": 2}


def _transit_days(estimated_days) -> float:
    numbers = [float(n) for n in re.findall(r"\d+(?:\.\d+)?", str(estimated_days or ""))]
    return min(numbers) if numbers else 999.0


def _rank_options(options):
    """Order options cheapest first and attach the customer-facing badges (see the block above)."""
    if not options:
        return options
    tier_key = lambda o: _TIER_ORDER.get((o.service_tier or "").upper(), 9)
    ordered = sorted(options, key=lambda o: (round(o.total, 2), _transit_days(o.estimated_days), tier_key(o)))
    fastest = min(options, key=lambda o: (_transit_days(o.estimated_days), round(o.total, 2), tier_key(o)))
    best = ordered[0]
    for rank, option in enumerate(ordered, start=1):
        badges = []
        if option is best:
            badges.append("Best Value")
        if option is fastest:
            badges.append("Fastest")
        option.rank = rank
        option.badges = badges
        option.badge = " / ".join(badges) if badges else None
        option.is_recommended = option is best
    return ordered


def compute_sla_conversion_weight(estimated_days: Optional[str], service_tier: Optional[str] = None) -> float:
    """Calculate SLA conversion weight factor based on delivery speed.
    Faster transit yields higher conversion probability:
      2-3 days (avg 2.5) -> 1.25
      3-5 days (avg 4.0) -> 1.10
      4-6 days (avg 5.0) -> 1.00
      6-9 days (avg 7.5) -> 0.75
    """
    if estimated_days:
        nums = [float(n) for n in re.findall(r"\d+(?:\.\d+)?", str(estimated_days))]
        if nums:
            avg_days = sum(nums) / len(nums)
            weight = 1.0 + (5.0 - avg_days) / 10.0
            return max(0.5, min(1.5, round(weight, 3)))
    tier_upper = (service_tier or "").upper()
    if tier_upper == "EXPRESS":
        return 1.20
    elif tier_upper == "ECONOMY":
        return 0.80
    return 1.00


# ---------------------------------------------------------------------------
# Step 4: Full Bill Calculation Formula
# ---------------------------------------------------------------------------

def calculate_courier_bill(
    courier_name: str,
    service_name: str,
    estimated_days: str,
    base_rate: float,
    chargeable_weight: float,
    actual_weight: float,
    volumetric_weight: float,
    fuel_percent: float,
    covid_base: float,
    awb_charge: float,
    remote_area_surcharge: float,
    req: PricingRequest,
    config: PricingConfig,
    rate_per_kg: float = 0.0,
    integration_mode: str = "RATE_CARD_ONLY",
    gst_percent_override: Optional[float] = None,
    margin_percent_override: Optional[float] = None,
    percentage_surcharge: float = 0.0,
    per_kg_surcharge: float = 0.0,
    min_cost: float = 0.0,
    carrier_code: Optional[str] = None,
    zone: Optional[str] = None,
    zone_match_type: Optional[str] = None,
    zone_match_value: Optional[str] = None,
    zone_country: Optional[str] = None,
    discount_percent_override: Optional[float] = None,
    enforce_floor: bool = False,
    min_margin_floor_pct_override: Optional[float] = None,
) -> CourierOption:
    """
    Applies the 4-Step Formula from RATE_CALCULATION_GUIDE.md:
      Step A: Base Rate (gated by min_cost) + Fuel Surcharge
      Step B: Emergency / COVID + Add-on Surcharges (Commercial, Food, Medicine, Remote, Insurance, Percentage Surcharge, Per-KG Surcharge)
      Step C: GST (18%) = Subtotal 2 * 0.18
      Step D: Gross Rate = Subtotal 3 * (1 + margin_percent / 100)
      Step E: 3% Margin Floor Check (or strict margin floor enforcement if enforce_floor=True)
    """
    # Min Cost Gate Floor Check
    effective_base_rate = max(float(base_rate or 0.0), float(min_cost or 0.0))

    # Step A: Fuel Surcharge
    fuel_surcharge = round((effective_base_rate / 100.0) * fuel_percent, 2)
    subtotal_1 = effective_base_rate + fuel_surcharge

    # Step B: Emergency / COVID Surcharge & Add-ons
    covid_surcharge = round(covid_base, 2) if covid_base > 0 else 0.0

    # Criteria Surcharges (Percentage Surcharge & Per-KG Surcharge)
    pct_surcharge_val = round((effective_base_rate / 100.0) * percentage_surcharge, 2) if percentage_surcharge > 0 else 0.0
    pkg_surcharge_val = round(chargeable_weight * per_kg_surcharge, 2) if per_kg_surcharge > 0 else 0.0

    # Configured Add-on Surcharges
    commercial = 0.0
    if _is_commercial(req):
        commercial = round(min(
            chargeable_weight * _f(config.commercial_per_kg_inr, 25.0),
            _f(config.commercial_cap_inr, 1500.0),
        ), 2)

    food_herbal = round(_f(config.food_herbal_flat_inr, 450.0), 2) if _is_food_herbal(req) else 0.0
    medicine_fee = 450.0 if _is_medicine(req) else 0.0
    electronics_fee = 350.0 if _is_electronics(req) else 0.0
    remote_fee = round(remote_area_surcharge, 2)

    insurance = 0.0
    if req.declared_value and req.declared_value > 0:
        insurance = round(req.declared_value * _f(config.insurance_percentage, 1.5) / 100.0, 2)

    total_surcharges = round(commercial + food_herbal + medicine_fee + electronics_fee + remote_fee + insurance + pct_surcharge_val + pkg_surcharge_val, 2)
    subtotal_2 = round(subtotal_1 + covid_surcharge + awb_charge + total_surcharges, 2)

    # Step C: GST — always added on top of vendor cost + surcharges (per-partner
    # override wins; falls back to the global config).
    gst_rate = _f(gst_percent_override, _f(config.gst_percentage, 18.0)) / 100.0
    gst_amount = round(subtotal_2 * gst_rate, 2)
    subtotal_3 = round(subtotal_2 + gst_amount, 2)

    # Step D: Profit Margin & Discounts
    # Formally: Final Price = Total Landed Cost / (1 - Margin %)
    margin_percent = _f(margin_percent_override, _f(config.margin_percentage, 22.0))
    if margin_percent >= 100.0:
        margin_divisor = 0.0001
    elif margin_percent <= 0.0:
        margin_divisor = 1.0
    else:
        margin_divisor = 1.0 - (margin_percent / 100.0)
    gross_rate = round(subtotal_3 / margin_divisor, 2)

    # Caller may pass the effective discount (e.g. a customer-specific rule that
    # outranks the request's) instead of mutating the shared request object.
    discount_percent = float(max(
        discount_percent_override if discount_percent_override is not None else req.discount_percentage,
        0.0,
    ))
    customer_rate = round(gross_rate * (1.0 - discount_percent / 100.0), 2)
    discount_amount = round(gross_rate - customer_rate, 2)

    # Protected price rule explanation
    explanation = f"Base Cost + {margin_percent:.0f}% Margin + 18% GST"

    # Step E: Margin Floor Check & Enforcement
    # Margin is calculated on the pre-GST portion only — the GST collected
    # is pass-through tax, not company profit margin.
    customer_rate_pre_gst = round(customer_rate / (1.0 + gst_rate), 2) if gst_rate > 0 else customer_rate
    margin_amount = round(customer_rate_pre_gst - subtotal_2, 2)
    margin_pct = round((margin_amount / customer_rate_pre_gst) * 100.0, 2) if customer_rate_pre_gst > 0 else 0.0
    floor = _f(config.min_margin_floor_pct, 3.0)
    needs_approval = margin_pct < floor
    floor_price_applied = False

    # UX-61 Margin Floor Enforcement:
    # If enforce_floor is enabled, guarantee that customer selling price satisfies the minimum gross margin threshold
    # (default 20% or min_margin_floor_pct_override/config) without negative or thin margin exposure.
    if enforce_floor:
        target_floor_pct = _f(min_margin_floor_pct_override, max(_f(config.min_margin_floor_pct, 20.0), 20.0))
        if margin_pct < target_floor_pct or customer_rate_pre_gst < subtotal_2:
            safe_divisor = max(0.0001, 1.0 - (target_floor_pct / 100.0))
            customer_rate_pre_gst = round(subtotal_2 / safe_divisor, 2)
            customer_rate = round(customer_rate_pre_gst * (1.0 + gst_rate), 2)
            gst_amount = round(customer_rate - customer_rate_pre_gst, 2)
            margin_amount = round(customer_rate_pre_gst - subtotal_2, 2)
            margin_pct = round((margin_amount / customer_rate_pre_gst) * 100.0, 2) if customer_rate_pre_gst > 0 else 0.0
            floor_price_applied = True
            needs_approval = False
            explanation += f" (Margin Floor Enforced: {target_floor_pct:.0f}%)"

    return CourierOption(
        courier_name=courier_name,
        carrier_code=carrier_code,
        courier_code=carrier_code,
        service_name=service_name,
        estimated_days=estimated_days,
        zone=zone,
        zone_match_type=zone_match_type,
        zone_match_value=zone_match_value,
        zone_country=zone_country,
        actual_weight=actual_weight,
        volumetric_weight=volumetric_weight,
        chargeable_weight=chargeable_weight,
        integration_mode=integration_mode,
        rate_per_kg=round(rate_per_kg, 2),
        base_rate=round(effective_base_rate, 2),
        fuel_surcharge=round(fuel_surcharge, 2),
        protected_price=round(gross_rate, 2),
        selected_formula_winner=1,
        formula_explanation=explanation,
        commercial_surcharge=commercial,
        food_herbal_surcharge=food_herbal,
        medicine_surcharge=medicine_fee,
        electronics_surcharge=electronics_fee,
        remote_area_surcharge=remote_fee,
        insurance_fee=insurance,
        surcharges=total_surcharges,
        discount_amount=discount_amount,
        taxable_amount=subtotal_2,
        total_before_gst=subtotal_2,
        gst=gst_amount,
        gst_amount=gst_amount,
        gst_mode="exclusive",
        total=customer_rate,
        currency="INR",
        gross_margin_amount=margin_amount,
        margin_amount=margin_amount,
        gross_margin_percentage=margin_pct,
        requires_ceo_approval=needs_approval,
        margin_health_badge="RED_MARGIN_RISK" if needs_approval else "GREEN_SAFE",
        floor_price_applied=floor_price_applied,
    )


# ---------------------------------------------------------------------------
# Standardized Service Tiers & Multi-Service Vendor Routing
# ---------------------------------------------------------------------------

SERVICE_TIERS = {
    "EXPRESS": {
        "title": "Express Priority",
        "description": "Fastest transit SLA via international priority air",
        "badge": "Fastest",
        "default_sla": "2-4 Business Days",
        "sort_order": 1,
    },
    "STANDARD": {
        "title": "Standard Air",
        "description": "Balanced speed and cost for commercial & personal shipments",
        "badge": "Recommended",
        "default_sla": "4-6 Business Days",
        "sort_order": 2,
    },
    "ECONOMY": {
        "title": "Economy Saver",
        "description": "Cost-effective international freight & package delivery",
        "badge": "Best Value",
        "default_sla": "6-9 Business Days",
        "sort_order": 3,
    },
}


def map_to_service_tier(service_name: Optional[str], partner_code: Optional[str] = None) -> str:
    """Map a vendor service or partner code to a standardized service tier."""
    s = (service_name or "").upper().strip()
    p = (partner_code or "").upper().strip()

    # 1. Explicit economy / saver indicators take precedence over generic express tags
    if any(k in s for k in ("ECONOMY", "SAVER", "SURFACE", "CARGO", "DEFERRED", "GROUND")) or p in ("UPS", "FEDEX_ECONOMY"):
        return "ECONOMY"

    # 2. Standard air / regional network indicators
    if any(k in s for k in ("STANDARD", "SELF", "AIR", "REGIONAL")) or p in ("ATLANTIC", "ARAMEX"):
        return "STANDARD"

    # 3. Express priority
    if any(k in s for k in ("EXPRESS", "PRIORITY", "FAST", "OVERNIGHT", "NEXT_DAY", "PACKAGE")) or p in ("DHL", "FEDEX"):
        return "EXPRESS"

    return "STANDARD"


# ---------------------------------------------------------------------------
# Main Calculation Entrypoint
# ---------------------------------------------------------------------------

def calculate_pricing(
    req: PricingRequest,
    db: Session,
    tenant_id: Optional[int] = None,
    enforce_floor: bool = False,
    min_margin_floor_pct_override: Optional[float] = None,
) -> PricingResponse:
    """
    Main rate calculation entry point.
    Resolves country through carrier-specific zones, validates postal codes & remote areas,
    and returns quotes for all eligible carriers.

    tenant_id selects the tenant's own pricing config; falls back to the
    platform default when absent.
    """
    config = get_pricing_config(db, tenant_id=tenant_id)
    divisor = _f(config.volumetric_divisor, 5000.0)
    min_chargeable = _f(config.min_chargeable_weight_kg, 0.5)

    actual, volumetric, chargeable, boxes = compute_weights(req, divisor, min_chargeable)
    is_doc = _is_document(req)
    clean_country = (req.destination_country or "").strip()

    # Destination Postal Code & Remote Area Verification (Optional in Calculator)
    clean_postal = (req.destination_postal_code or "").strip()
    if clean_postal:
        postal_res = verify_postal_code(clean_country, clean_postal)
        is_remote = postal_res.get("is_remote", False)
        remote_surcharge = postal_res.get("remote_surcharge", 0.0)
        postal_status = postal_res.get("status_label", "NOT_VERIFIED")
        postal_msg = postal_res.get("message")
    else:
        is_remote = False
        remote_surcharge = 0.0
        postal_status = "NOT_PROVIDED"
        postal_msg = None

    response = PricingResponse(
        destination_country=clean_country,
        destination_postal_code=clean_postal,
        is_remote=is_remote,
        remote_area_surcharge=remote_surcharge,
        postal_verification_status=postal_status,
        postal_verification_message=postal_msg,
        actual_weight=actual,
        volumetric_weight=volumetric,
        chargeable_weight=chargeable,
        volumetric_divisor=divisor,
        boxes=boxes,
        options=[],
    )

    if not clean_country:
        return response

    options: List[CourierOption] = []

    # -----------------------------------------------------------------------
    # 0. Admin CountryRateOverride Check (Highest Priority if active)
    # Tenant-specific override wins; fall back to platform default (NULL tenant).
    # -----------------------------------------------------------------------
    override = None
    if tenant_id is not None:
        override = db.query(CountryRateOverride).filter(
            CountryRateOverride.country_name.ilike(clean_country),
            CountryRateOverride.is_active.is_(True),
            CountryRateOverride.tenant_id == tenant_id,
        ).first()
    if override is None:
        override = db.query(CountryRateOverride).filter(
            CountryRateOverride.country_name.ilike(clean_country),
            CountryRateOverride.is_active.is_(True),
            CountryRateOverride.tenant_id.is_(None),
        ).first()

    if override:
        if is_doc and override.documents_base_rate is not None and override.documents_base_rate > 0:
            base_rate = round(float(override.documents_base_rate), 2)
            override_rate_per_kg = round(float(override.documents_base_rate) / max(chargeable, 0.5), 2)
        else:
            base_rate = round(float(override.per_kg_rate) * chargeable, 2)
            override_rate_per_kg = float(override.per_kg_rate)
        opt_override = calculate_courier_bill(
            courier_name="UniEx Special",
            service_name=f"Custom Direct ({clean_country})",
            estimated_days=override.estimated_days or "3-5 Business Days",
            base_rate=base_rate,
            chargeable_weight=chargeable,
            actual_weight=actual,
            volumetric_weight=volumetric,
            fuel_percent=0.0,
            covid_base=0.0,
            awb_charge=0.0,
            remote_area_surcharge=remote_surcharge,
            req=req,
            config=config,
            rate_per_kg=override_rate_per_kg,
            enforce_floor=enforce_floor,
            min_margin_floor_pct_override=min_margin_floor_pct_override,
        )
        options.append(opt_override)

    # -----------------------------------------------------------------------
    # 1-N. Delivery partners — DHL / Atlantic / FedEx have their own imported
    # rate cards (RATE_CARD); UPS / Aramex have no sheet of their own yet and
    # are priced as a configured multiplier off a reference RATE_CARD partner
    # (DERIVED). See app/services/partner_rate_service.py.
    # -----------------------------------------------------------------------
    dhl_zone = get_dhl_zone(clean_country)  # still used for display + release-gate serviceability
    if dhl_zone:
        response.lane_code = f"DHL-Z{dhl_zone}"
        response.zone = f"Zone {dhl_zone}"

    partners = partner_rate_service.list_active_partners(db)
    rate_card_partners = [p for p in partners if p.pricing_mode == "RATE_CARD"]
    derived_partners = [p for p in partners if p.pricing_mode == "DERIVED"]
    reference_costs: Dict[str, float] = {}

    def _bill_partner(partner: DeliveryPartner, quote: Dict) -> CourierOption:
        effective_weight = max(chargeable, _f(getattr(partner, "min_chargeable_weight_kg", None), 0.0))
        
        # 1. Partner Global Defaults
        partner_gst = getattr(partner, "gst_percentage", None)
        partner_margin = getattr(partner, "margin_percentage", None)
        pct_surcharge = _f(getattr(partner, "percentage_surcharge", None), 0.0)
        pkg_surcharge = _f(getattr(partner, "per_kg_surcharge", None), 0.0)
        min_cost = _f(getattr(partner, "min_cost", None), 0.0)
        
        partner_code = partner.code
        zone = quote.get("zone")
        
        # 2. Zone Level Overrides
        if zone:
            zone_rule = db.query(PartnerZoneRule).filter(
                PartnerZoneRule.partner_code == partner_code,
                PartnerZoneRule.zone == zone
            ).first()
            if zone_rule:
                if zone_rule.margin_percentage is not None:
                    partner_margin = zone_rule.margin_percentage
                if zone_rule.percentage_surcharge is not None:
                    pct_surcharge = zone_rule.percentage_surcharge
                if zone_rule.per_kg_surcharge is not None:
                    pkg_surcharge = zone_rule.per_kg_surcharge
                if zone_rule.min_cost is not None:
                    min_cost = zone_rule.min_cost
        
        # 3. Customer Level Overrides
        customer_discount = 0.0
        if req.customer_id:
            # NULL-tenant customer rules are platform-only legacy defaults.
            # A tenant quote must never inherit another tenant's customer rule.
            tenant_filter = _tenant_customer_rule_scope(tenant_id, db)

            # Check for customer override specifically for this partner+zone, or just partner
            cust_rule = db.query(CustomerPricingRule).filter(
                tenant_filter,
                CustomerPricingRule.customer_id == req.customer_id,
                CustomerPricingRule.partner_code == partner_code,
                CustomerPricingRule.zone == zone
            ).first()
            if not cust_rule:
                cust_rule = db.query(CustomerPricingRule).filter(
                    tenant_filter,
                    CustomerPricingRule.customer_id == req.customer_id,
                    CustomerPricingRule.partner_code == partner_code,
                    CustomerPricingRule.zone.is_(None)
                ).first()
            if not cust_rule:
                cust_rule = db.query(CustomerPricingRule).filter(
                    tenant_filter,
                    CustomerPricingRule.customer_id == req.customer_id,
                    CustomerPricingRule.partner_code.is_(None),
                    CustomerPricingRule.zone.is_(None)
                ).first()
                
            if cust_rule:
                if cust_rule.margin_override_percentage is not None:
                    partner_margin = cust_rule.margin_override_percentage
                if cust_rule.discount_percentage is not None:
                    customer_discount = max(cust_rule.discount_percentage, customer_discount)
                    
        # Apply the customer discount if it overrides the generic request discount.
        # NOTE: this must NOT mutate `req` — `_bill_partner` runs once per partner
        # inside a loop over a shared request object, so assigning back to
        # `req.discount_percentage` leaked one partner's customer discount onto
        # every partner billed after it (and onto the rest of the request),
        # making the result depend on partner iteration order.
        effective_discount = max(customer_discount, req.discount_percentage)

        return calculate_courier_bill(
            courier_name=getattr(partner, "name", "Courier"),
            carrier_code=partner.code,
            service_name=quote.get("service") or getattr(partner, "default_service", None) or getattr(partner, "name", "Courier"),
            estimated_days=getattr(partner, "estimated_days", None) or "3-6 Business Days",
            base_rate=quote["base_cost"],
            chargeable_weight=effective_weight,
            actual_weight=actual,
            volumetric_weight=volumetric,
            fuel_percent=_f(getattr(partner, "fuel_percentage", None), 0.0),
            covid_base=_f(getattr(partner, "covid_surcharge", None), 0.0),
            awb_charge=_f(getattr(partner, "awb_fee", None), 0.0),
            remote_area_surcharge=remote_surcharge,
            req=req,
            config=config,
            rate_per_kg=quote.get("rate_per_kg", 0.0),
            gst_percent_override=partner_gst,
            margin_percent_override=partner_margin,
            percentage_surcharge=pct_surcharge,
            per_kg_surcharge=pkg_surcharge,
            min_cost=min_cost,
            zone=quote.get("zone"),
            zone_match_type=quote.get("zone_match_type"),
            zone_match_value=quote.get("zone_match_value"),
            zone_country=quote.get("zone_country"),
            discount_percent_override=effective_discount,
            enforce_floor=enforce_floor,
            min_margin_floor_pct_override=min_margin_floor_pct_override,
        )

    for partner in rate_card_partners:
        partner_min_weight = _f(getattr(partner, "min_chargeable_weight_kg", None), 0.0)
        partner_weight = max(chargeable, partner_min_weight)

        # Build service choices from currently active rate-card revisions that
        # apply to this shipment category (including the same category fallback
        # order used by get_vendor_cost). Expired/future/inactive service rows
        # must not keep appearing in the customer booking flow.
        requested_category = (req.category or "PARCEL").strip().upper()
        if is_doc or requested_category in {"DOC", "DOCS", "DOCUMENT", "DOCUMENTS", "PAPER", "PAPERS", "LETTER"}:
            slab_categories = ["DOC", "PARCEL", "NON_DOC"]
        elif requested_category in {"PARCEL", "NON_DOC"}:
            slab_categories = [requested_category, "NON_DOC" if requested_category == "PARCEL" else "PARCEL"]
        else:
            slab_categories = [requested_category, "PARCEL", "NON_DOC"]

        now = datetime.datetime.utcnow()
        configured_services = [
            r[0] for r in db.query(PartnerRateSlab.service).filter(
                PartnerRateSlab.partner_code == partner.code,
                PartnerRateSlab.is_active.is_(True),
                PartnerRateSlab.service != "",
                PartnerRateSlab.category.in_(slab_categories),
                (PartnerRateSlab.effective_from.is_(None) | (PartnerRateSlab.effective_from <= now)),
                (PartnerRateSlab.effective_to.is_(None) | (PartnerRateSlab.effective_to >= now)),
            ).distinct().all()
        ]
        service_queries = configured_services if configured_services else [None]

        for svc in service_queries:
            quote = partner_rate_service.get_partner_quote(
                db, partner, clean_country, partner_weight, req.destination_postal_code, is_doc,
                service=svc,
                category=req.category,
            )
            if not quote:
                continue
            if partner.code not in reference_costs:
                reference_costs[partner.code] = quote["base_cost"]
            billed = _bill_partner(partner, quote)
            tier_key = map_to_service_tier(billed.service_name, partner.code)
            tier_meta = SERVICE_TIERS.get(tier_key, SERVICE_TIERS["STANDARD"])
            billed.service_tier = tier_key
            billed.service_tier_title = tier_meta["title"]
            billed.carrier_code = partner.code
            billed.courier_code = partner.code
            options.append(billed)

    for partner in derived_partners:
        ref_cost = reference_costs.get(partner.derived_reference)
        if ref_cost is None:
            continue
        partner_min_weight = _f(getattr(partner, "min_chargeable_weight_kg", None), 0.0)
        partner_weight = max(chargeable, partner_min_weight)
        quote = partner_rate_service.get_partner_quote(
            db, partner, clean_country, partner_weight, req.destination_postal_code, is_doc,
            reference_cost=ref_cost,
        )
        if not quote:
            continue
        billed = _bill_partner(partner, quote)
        tier_key = map_to_service_tier(billed.service_name, partner.code)
        tier_meta = SERVICE_TIERS.get(tier_key, SERVICE_TIERS["STANDARD"])
        billed.service_tier = tier_key
        billed.service_tier_title = tier_meta["title"]
        billed.carrier_code = partner.code
        billed.courier_code = partner.code
        options.append(billed)

    if not options:
        mapping = db.query(LaneCountry).filter(LaneCountry.country_name.ilike(f"%{clean_country}%")).first()
        if mapping:
            legacy_lane = db.query(DestinationLane).filter(DestinationLane.code == mapping.lane_code, DestinationLane.is_active.is_(True)).first()
            if legacy_lane:
                lane_rate = db.query(LaneRate).filter(
                    LaneRate.lane_code == legacy_lane.code,
                    LaneRate.is_active.is_(True),
                    LaneRate.upto_weight_kg >= chargeable
                ).order_by(LaneRate.upto_weight_kg.asc()).first()
                # Fallback: use the highest slab for weights above the top tier
                if lane_rate is None:
                    lane_rate = db.query(LaneRate).filter(
                        LaneRate.lane_code == legacy_lane.code,
                        LaneRate.is_active.is_(True),
                    ).order_by(LaneRate.upto_weight_kg.desc()).first()
                if lane_rate:
                    base_rate = round(float(lane_rate.rate_per_kg) * chargeable, 2)
                    opt_legacy = calculate_courier_bill(
                        courier_name=legacy_lane.carrier or "UniEx Express",
                        carrier_code="UNIEX",
                        service_name=legacy_lane.service_name or "Standard Express",
                        estimated_days=legacy_lane.transit_days or "3-5 Business Days",
                        base_rate=base_rate,
                        chargeable_weight=chargeable,
                        actual_weight=actual,
                        volumetric_weight=volumetric,
                        fuel_percent=_f(getattr(config, "fuel_surcharge_percentage", None), 0.0),
                        covid_base=0.0,
                        awb_charge=0.0,
                        remote_area_surcharge=remote_surcharge,
                        req=req,
                        config=config,
                        rate_per_kg=float(lane_rate.rate_per_kg),
                        enforce_floor=enforce_floor,
                        min_margin_floor_pct_override=min_margin_floor_pct_override,
                    )
                    tier_key = map_to_service_tier(opt_legacy.service_name, "UNIEX")
                    tier_meta = SERVICE_TIERS.get(tier_key, SERVICE_TIERS["STANDARD"])
                    opt_legacy.service_tier = tier_key
                    opt_legacy.service_tier_title = tier_meta["title"]
                    opt_legacy.carrier_code = "UNIEX"
                    options.append(opt_legacy)

    # Deduplicate options by (carrier_code, service_name) keeping the best (least total) quote
    deduped_options: List[CourierOption] = []
    seen_services: Dict[Tuple[str, str], CourierOption] = {}
    for opt in options:
        c_code = (opt.carrier_code or opt.courier_code or opt.courier_name or "").upper()
        s_name = (opt.service_name or "").strip().upper()
        key = (c_code, s_name)
        if key not in seen_services:
            seen_services[key] = opt
            deduped_options.append(opt)
        else:
            existing = seen_services[key]
            if (opt.requires_ceo_approval, opt.total) < (existing.requires_ceo_approval, existing.total):
                idx = deduped_options.index(existing)
                deduped_options[idx] = opt
                seen_services[key] = opt
    options = deduped_options

    options.sort(key=lambda o: (o.requires_ceo_approval, o.total))
    response.options = options
    for opt in options:
        if opt.zone:
            response.zone = f"Zone {opt.zone}"
            break

    # Build standardized Service Tiers (EXPRESS, STANDARD, ECONOMY)
    # Each tier selects the least-cost third-party vendor available
    tier_groups: Dict[str, List[CourierOption]] = {}
    for opt in options:
        tk = opt.service_tier or "STANDARD"
        if tk not in tier_groups:
            tier_groups[tk] = []
        tier_groups[tk].append(opt)

    service_tier_options: List[CourierOption] = []
    for tier_k, meta in sorted(SERVICE_TIERS.items(), key=lambda x: x[1]["sort_order"]):
        candidates = tier_groups.get(tier_k, [])
        if not candidates:
            continue
        # Find least-cost vendor for this service tier (smart carrier routing)
        best = min(candidates, key=lambda c: (c.requires_ceo_approval, c.total))

        # Build candidate vendor options summary for internal / staff view
        vendor_summaries = [
            {
                "carrier_code": c.carrier_code,
                "courier_name": c.courier_name,
                "service_name": c.service_name,
                "total": c.total,
                "estimated_days": c.estimated_days,
                "vendor_cost": c.base_rate,
                "fuel_surcharge": c.fuel_surcharge,
                "margin_amount": c.gross_margin_amount,
                "margin_percentage": c.gross_margin_percentage,
                "is_recommended": (c.carrier_code == best.carrier_code and c.service_name == best.service_name),
            }
            for c in sorted(candidates, key=lambda c: (c.requires_ceo_approval, c.total))
        ]

        tier_opt = CourierOption(
            courier_name=meta["title"],
            carrier_code=best.carrier_code,
            courier_code=best.carrier_code,
            service_name=meta["title"],
            estimated_days=best.estimated_days or meta["default_sla"],
            zone=best.zone,
            zone_match_type=best.zone_match_type,
            zone_match_value=best.zone_match_value,
            zone_country=best.zone_country,
            actual_weight=best.actual_weight,
            volumetric_weight=best.volumetric_weight,
            chargeable_weight=best.chargeable_weight,
            integration_mode=best.integration_mode,
            rate_per_kg=best.rate_per_kg,
            base_rate=best.base_rate,
            fuel_surcharge=best.fuel_surcharge,
            protected_price=best.protected_price,
            selected_formula_winner=best.selected_formula_winner,
            formula_explanation=best.formula_explanation,
            commercial_surcharge=best.commercial_surcharge,
            food_herbal_surcharge=best.food_herbal_surcharge,
            medicine_surcharge=best.medicine_surcharge,
            electronics_surcharge=best.electronics_surcharge,
            remote_area_surcharge=best.remote_area_surcharge,
            insurance_fee=best.insurance_fee,
            surcharges=best.surcharges,
            discount_amount=best.discount_amount,
            taxable_amount=best.taxable_amount,
            total_before_gst=best.total_before_gst,
            gst=best.gst,
            gst_amount=best.gst_amount,
            gst_mode=best.gst_mode,
            total=best.total,
            currency=best.currency,
            service_tier=tier_k,
            service_tier_title=meta["title"],
            recommended_vendor_code=best.carrier_code,
            recommended_vendor_name=best.courier_name,
            vendor_options=vendor_summaries,
            gross_margin_amount=best.gross_margin_amount,
            margin_amount=best.margin_amount,
            gross_margin_percentage=best.gross_margin_percentage,
            requires_ceo_approval=best.requires_ceo_approval,
            margin_health_badge=best.margin_health_badge,
            floor_price_applied=best.floor_price_applied,
        )
        service_tier_options.append(tier_opt)

    # -----------------------------------------------------------------------
    # Ranking and badges. One rule for every option list shown to customers and
    # staff: cheapest all-inclusive price first (then faster), "Best Value" on
    # the cheapest, "Fastest" on the shortest transit, and the cheapest as the
    # default selection. The margin-optimal tier (UX-61) is staff-only.
    # -----------------------------------------------------------------------
    for tier_opt in service_tier_options:
        sla_w = compute_sla_conversion_weight(tier_opt.estimated_days, tier_opt.service_tier)
        tier_opt.profit_score = round(max(0.0, tier_opt.gross_margin_amount) * sla_w, 2)

    viable_tiers = [t for t in service_tier_options if not t.requires_ceo_approval and t.gross_margin_amount > 0]
    candidate_tiers = viable_tiers if viable_tiers else service_tier_options
    if candidate_tiers:
        profit_optimal = max(candidate_tiers, key=lambda t: (t.profit_score, t.gross_margin_amount))
        profit_optimal.internal_recommended = True
        response.internal_recommended_tier = profit_optimal.service_tier

    for tier_opt in service_tier_options:
        if tier_opt.service_tier == "EXPRESS":
            tier_opt.benefit_callout = "Guaranteed 2-4 day priority air transit with real-time milestone tracking"
        elif tier_opt.service_tier == "STANDARD":
            tier_opt.benefit_callout = "Optimized commercial air clearance with end-to-end tracking"
        elif tier_opt.service_tier == "ECONOMY":
            tier_opt.benefit_callout = "Cost-effective consolidated freight delivery for non-urgent shipments"

    if not service_tier_options and response.options:
        for opt in response.options:
            sla_w = compute_sla_conversion_weight(opt.estimated_days, opt.service_tier)
            opt.profit_score = round(max(0.0, opt.gross_margin_amount) * sla_w, 2)
        viable_opts = [o for o in response.options if not o.requires_ceo_approval and o.gross_margin_amount > 0]
        candidate_opts = viable_opts if viable_opts else response.options
        if candidate_opts:
            profit_optimal_opt = max(candidate_opts, key=lambda o: (o.profit_score, o.gross_margin_amount))
            profit_optimal_opt.internal_recommended = True
            response.internal_recommended_tier = profit_optimal_opt.service_tier

    service_tier_options = _rank_options(service_tier_options)
    response.options = _rank_options(response.options)

    default_option = service_tier_options[0] if service_tier_options else (response.options[0] if response.options else None)
    if default_option is not None:
        response.recommended_tier = default_option.service_tier
        response.recommended_carrier_id = default_option.service_tier or default_option.courier_name

    response.service_tiers = service_tier_options
    if response.options:
        response.currency_conversions = compute_currency_conversions(response.options[0].total)
    return response


# ---------------------------------------------------------------------------
# Customer vs internal (admin/finance) view
# ---------------------------------------------------------------------------
# The customer only ever sees the final all-inclusive price. Margin health,
# CEO-approval flags, the margin split, and every vendor-cost/formula field
# that could be combined to back out the margin (base_rate + fuel_surcharge +
# gst vs total reveals the gap exactly) are internal signals for staff —
# never expose them on the public quote endpoint. GST is kept: it's a tax
# amount, not a cost/margin signal, and showing it alone (without base_rate or
# fuel_surcharge to reconstruct the pre-margin subtotal) doesn't leak margin.

_INTERNAL_ONLY_FIELDS = {
    "internal_recommended", "internal_recommended_tier", "profit_score",
    "gross_margin_amount", "gross_margin_percentage",
    "requires_ceo_approval", "margin_health_badge",
    "base_rate", "fuel_surcharge", "rate_per_kg",
    "protected_price", "selected_formula_winner", "formula_explanation",
    "commercial_surcharge", "food_herbal_surcharge", "medicine_surcharge",
    "electronics_surcharge", "remote_area_surcharge", "insurance_fee",
    "surcharges", "discount_amount", "taxable_amount", "total_before_gst",
}


def select_courier_option(
    options: List[CourierOption],
    courier_name: Optional[str] = None,
    service_name: Optional[str] = None,
    service_tier: Optional[str] = None,
    carrier_code: Optional[str] = None,
) -> Tuple[Optional[CourierOption], bool]:
    """Resolve a quote selection without substituting a different vendor/service.

    Supports:
    1. Direct service-tier booking (e.g. Economy Saver, Standard Air, Express Priority)
       with automatic least-cost vendor routing.
    2. Admin/staff concrete vendor + service selection (e.g. carrier_code="ATLANTIC",
       service_name="Atlantic Express").
    3. Safe handling of platform/portal brand codes and aliases.
    """
    if not options:
        return None, False

    wanted_code = (carrier_code or "").strip().upper()
    wanted_courier = (courier_name or "").strip().casefold()
    wanted_service = (service_name or "").strip().casefold()

    # Identify platform brand placeholders or tier names passed in carrier_code
    platform_placeholders = {"UNIEX", "UNIEX EXPRESS", "PLATFORM", "PORTAL", "SELF", "AUTO", "NONE", "NULL"}
    known_tier_names = {t.upper() for t in SERVICE_TIERS.keys()} | {m["title"].upper() for m in SERVICE_TIERS.values()}

    if wanted_code in platform_placeholders:
        wanted_code = ""
    elif wanted_code in known_tier_names:
        if not service_tier:
            service_tier = wanted_code if wanted_code in SERVICE_TIERS else next(k for k, m in SERVICE_TIERS.items() if m["title"].upper() == wanted_code)
        wanted_code = ""

    # Authoritative 3PL vendor matching (when an actual 3PL carrier code is specified)
    if wanted_code:
        vendor_options = [
            option for option in options
            if (option.carrier_code or option.courier_code or "").strip().upper() == wanted_code
        ]
        if vendor_options:
            if wanted_service:
                exact = next((o for o in vendor_options if (o.service_name or "").strip().casefold() == wanted_service), None)
                if exact:
                    return exact, True
                # If a specific service was requested for this vendor and not offered, do not substitute another service
                return None, False

            if service_tier:
                tier_match = next((o for o in vendor_options if (o.service_tier or "").strip().upper() == service_tier.strip().upper()), None)
                if tier_match:
                    return tier_match, True
            return min(vendor_options, key=lambda o: (o.requires_ceo_approval, o.total)), True

        # If wanted_code was explicitly requested but not found among candidate vendors, and no tier was provided, report no match
        if not service_tier:
            return None, False

    # Exact concrete vendor + service match by name
    if wanted_courier and wanted_service:
        exact = next((o for o in options if
            (o.courier_name or "").strip().casefold() == wanted_courier and
            (o.service_name or "").strip().casefold() == wanted_service), None)
        if exact:
            return exact, True

    # Resolve service tier from service_tier argument, or from tier title / aliases in names
    resolved_tier = None
    if service_tier:
        st_clean = service_tier.strip().upper()
        if st_clean in SERVICE_TIERS:
            resolved_tier = st_clean
        else:
            resolved_tier = next((k for k, m in SERVICE_TIERS.items() if m["title"].upper() == st_clean), None)

    if not resolved_tier:
        candidate_names = [name for name in (wanted_courier, wanted_service) if name]
        resolved_tier = next((tier for tier, meta in SERVICE_TIERS.items()
                             if any(name in {tier.casefold(), meta["title"].casefold()} for name in candidate_names)), None)
        if not resolved_tier and candidate_names:
            for name in candidate_names:
                if "economy" in name or "saver" in name:
                    resolved_tier = "ECONOMY"
                    break
                elif "express" in name or "priority" in name:
                    resolved_tier = "EXPRESS"
                    break
                elif "standard" in name or "air" in name:
                    resolved_tier = "STANDARD"
                    break

    # If customer selected a service tier, pick least-cost vendor for that tier
    if resolved_tier:
        tier_matches = [o for o in options if (o.service_tier or "").strip().upper() == resolved_tier]
        if tier_matches:
            return min(tier_matches, key=lambda o: (o.requires_ceo_approval, o.total)), True
        return None, False

    # Concrete vendor-only match
    if wanted_courier:
        vendor_matches = [o for o in options if
            wanted_courier in (o.courier_name or "").strip().casefold() or
            wanted_courier == (o.carrier_code or "").strip().casefold()]
        if vendor_matches:
            return min(vendor_matches, key=lambda o: (o.requires_ceo_approval, o.total)), True
        return None, False

    # Service-only match
    if wanted_service:
        exact = next((o for o in options if (o.service_name or "").strip().casefold() == wanted_service), None)
        if exact:
            return exact, True
        return None, False

    # Default to cheapest / recommended
    rec_opt = next((o for o in options if o.is_recommended), None)
    if rec_opt:
        return rec_opt, True
    return options[0], True


def calculate_pricing_for_customer(req: PricingRequest, db: Session, tenant_id: Optional[int] = None) -> PricingResponse:
    """Public/customer quote with vendor and configured service choices visible.

    Wholesale costs, margin/formula signals, and internal vendor comparisons
    are stripped. The actual vendor and service names/codes remain available so
    the customer can select a rate-card option explicitly.
    Enforces minimum gross margin floor (>= 20%) to prevent negative or thin margin bookings."""
    response = calculate_pricing(req, db, tenant_id=tenant_id, enforce_floor=True)

    # Preserve vendor-specific options so the UI can present vendor → service.
    # Continue ranking and marking only the best overall customer-facing quote.
    response.options = _rank_options(response.options)
    for option in response.options:
        tier_meta = SERVICE_TIERS.get(option.service_tier or "STANDARD", SERVICE_TIERS["STANDARD"])
        option.service_tier_title = tier_meta["title"]
        option.benefit_callout = tier_meta["description"]

    response.internal_recommended_tier = None
    for option in response.options:
        option.internal_recommended = False
        option.profit_score = 0.0
        option.gross_margin_amount = 0.0
        option.margin_amount = 0.0
        option.gross_margin_percentage = 0.0
        option.profit_score = 0.0
        option.requires_ceo_approval = False
        option.margin_health_badge = "GREEN_SAFE"
        option.base_rate = 0.0
        option.fuel_surcharge = 0.0
        option.rate_per_kg = 0.0
        option.protected_price = 0.0
        option.selected_formula_winner = 0
        option.formula_explanation = ""
        option.commercial_surcharge = 0.0
        option.food_herbal_surcharge = 0.0
        option.medicine_surcharge = 0.0
        option.electronics_surcharge = 0.0
        option.remote_area_surcharge = 0.0
        option.insurance_fee = 0.0
        option.surcharges = 0.0
        option.discount_amount = 0.0
        option.taxable_amount = 0.0
        option.total_before_gst = 0.0
        option.vendor_options = None
        option.recommended_vendor_code = None
        option.recommended_vendor_name = None

    for st in response.service_tiers:
        # Which tier is most profitable internally is a margin signal too.
        st.internal_recommended = False
        st.gross_margin_amount = 0.0
        st.margin_amount = 0.0
        st.gross_margin_percentage = 0.0
        st.profit_score = 0.0
        st.requires_ceo_approval = False
        st.margin_health_badge = "GREEN_SAFE"
        st.base_rate = 0.0
        st.fuel_surcharge = 0.0
        st.rate_per_kg = 0.0
        st.protected_price = 0.0
        st.selected_formula_winner = 0
        st.formula_explanation = ""
        st.commercial_surcharge = 0.0
        st.food_herbal_surcharge = 0.0
        st.medicine_surcharge = 0.0
        st.electronics_surcharge = 0.0
        st.remote_area_surcharge = 0.0
        st.insurance_fee = 0.0
        st.surcharges = 0.0
        st.discount_amount = 0.0
        st.taxable_amount = 0.0
        st.total_before_gst = 0.0
        st.vendor_options = None
        # Customer chooses service tier SLA without exposing underlying 3PL negotiation
        st.recommended_vendor_code = None
        st.recommended_vendor_name = None
        st.carrier_code = None
        st.courier_code = "UNIEX"

    return response


def build_admin_breakdown(response: PricingResponse, db: Session, tenant_id: Optional[int] = None) -> List[dict]:
    """Per-courier cost split for staff: vendor cost, fuel, GST, margin, and
    the pickup-executive payout rule — everything the customer view hides."""
    config = get_pricing_config(db, tenant_id=tenant_id)
    rows = []
    for option in response.options:
        payout = partner_rate_service.compute_pickup_payout(
            config, option.chargeable_weight, option.total,
        )
        rows.append({
            "courier_name": option.courier_name,
            "carrier_code": option.carrier_code,
            "service_name": option.service_name,
            "zone": option.zone,
            "zone_match_type": option.zone_match_type,
            "zone_match_value": option.zone_match_value,
            "zone_country": option.zone_country,
            "vendor_cost": option.base_rate,
            "fuel_surcharge": option.fuel_surcharge,
            "other_surcharges": option.surcharges,
            "gst": option.gst,
            "margin_amount": option.gross_margin_amount,
            "margin_percentage": option.gross_margin_percentage,
            "pickup_executive_payout": payout,
            "customer_total": option.total,
            "requires_ceo_approval": option.requires_ceo_approval,
            "margin_health_badge": option.margin_health_badge,
        })
    return rows


def audit_rate_slabs_margin_integrity(
    db: Session,
    tenant_id: Optional[int] = None,
    country: str = "United States",
    weight_tiers: Optional[List[float]] = None,
    min_margin_floor_pct: float = 20.0,
) -> RateSlabAuditSummary:
    """Audit wholesale carrier rate slabs against customer selling rates across weight tiers.
    Verifies margin floor integrity (>= 20%) and validates surcharge markups."""
    if weight_tiers is None:
        weight_tiers = [0.5, 1.0, 2.0, 3.0, 5.0, 10.0, 15.0, 20.0, 30.0, 50.0, 70.0]

    slabs: List[RateSlabAuditItem] = []
    floor_adjusted_count = 0
    negative_margin_count = 0

    for w in weight_tiers:
        req = PricingRequest(
            destination_country=country,
            actual_weight=w,
        )
        # 1. Staff internal quote (unadjusted) to observe raw procurement cost vs margin
        raw_res = calculate_pricing(req, db, tenant_id=tenant_id, enforce_floor=False)

        for opt in raw_res.options:
            wholesale_cost = opt.total_before_gst
            sell_price_pre_gst = round(opt.total / 1.18, 2)
            margin_inr = round(sell_price_pre_gst - wholesale_cost, 2)
            margin_pct = round((margin_inr / sell_price_pre_gst) * 100.0, 2) if sell_price_pre_gst > 0 else 0.0

            floor_applied = margin_pct < min_margin_floor_pct or wholesale_cost > sell_price_pre_gst
            if floor_applied:
                floor_adjusted_count += 1
            if wholesale_cost > sell_price_pre_gst:
                negative_margin_count += 1

            # Surcharges validation
            fsc = opt.fuel_surcharge
            surcharges_sum = opt.surcharges
            surcharges_valid = (opt.taxable_amount >= opt.base_rate + fsc + surcharges_sum - 0.05)

            slab_item = RateSlabAuditItem(
                weight_kg=w,
                carrier_code=opt.carrier_code or "CARRIER",
                courier_name=opt.courier_name,
                service_name=opt.service_name,
                service_tier=opt.service_tier or "STANDARD",
                wholesale_cost=wholesale_cost,
                sell_price_pre_gst=sell_price_pre_gst,
                customer_total_price=opt.total,
                gross_margin_inr=margin_inr,
                gross_margin_pct=margin_pct,
                min_margin_floor_pct=min_margin_floor_pct,
                floor_price_applied=floor_applied,
                is_compliant=margin_pct >= min_margin_floor_pct and not floor_applied,
                surcharges=SurchargeAuditDetail(
                    fuel_surcharge=fsc,
                    emergency_surcharge=0.0,
                    remote_area_surcharge=opt.remote_area_surcharge,
                    category_surcharge=0.0,
                    total_surcharges=surcharges_sum,
                    surcharges_in_taxable_subtotal=surcharges_valid,
                ),
            )
            slabs.append(slab_item)

    total_slabs = len(slabs)
    compliant_count = sum(1 for s in slabs if s.is_compliant)
    status = "PASSED" if negative_margin_count == 0 else "ACTION_REQUIRED"

    return RateSlabAuditSummary(
        country=country,
        total_slabs_audited=total_slabs,
        compliant_slabs_count=compliant_count,
        floor_adjusted_slabs_count=floor_adjusted_count,
        negative_margin_slabs_count=negative_margin_count,
        min_margin_floor_pct=min_margin_floor_pct,
        audit_status=status,
        slabs=slabs,
    )

