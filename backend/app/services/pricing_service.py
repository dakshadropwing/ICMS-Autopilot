"""
UniEx ICMS Authoritative Pricing & Rate Engine.

Strictly follows RATE_CALCULATION_GUIDE.md, Pricing_Architecture.md, and Master System Blueprint v2.0.
Calculates weights, resolves carrier-specific zones, performs exact/range slab lookups,
and applies the 4-step billing formula:
  Base -> Fuel -> COVID/Emergency + AWB + Remote Area + Special Surcharges -> 18% GST -> Margin -> Discount -> 3% Floor Check.
"""
import logging
from typing import Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.carrier_data import get_dhl_zone
from app.models.delivery_partner import DeliveryPartner
from app.models.lane_rate import DestinationLane, LaneCountry, LaneRate
from app.models.pricing_rule import CountryRateOverride, PricingConfig, CustomerPricingRule
from app.models.delivery_partner import DeliveryPartner, PartnerZoneRule
from app.schemas.pricing import (
    BoxBreakdown,
    CourierOption,
    PricingRequest,
    PricingResponse,
)
from app.services import partner_rate_service
from app.services.postal_verification_service import verify_postal_code

logger = logging.getLogger("icms.pricing")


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
) -> CourierOption:
    """
    Applies the 4-Step Formula from RATE_CALCULATION_GUIDE.md:
      Step A: Base Rate (gated by min_cost) + Fuel Surcharge
      Step B: Emergency / COVID + Add-on Surcharges (Commercial, Food, Medicine, Remote, Insurance, Percentage Surcharge, Per-KG Surcharge)
      Step C: GST (18%) = Subtotal 2 * 0.18
      Step D: Gross Rate = Subtotal 3 * (1 + margin_percent / 100)
      Step E: 3% Margin Floor Check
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

    # Step E: 3% Margin Floor Check
    margin_amount = round(customer_rate - subtotal_2, 2)
    margin_pct = round((margin_amount / customer_rate) * 100.0, 2) if customer_rate > 0 else 0.0
    floor = _f(config.min_margin_floor_pct, 3.0)
    needs_approval = margin_pct < floor

    return CourierOption(
        courier_name=courier_name,
        carrier_code=carrier_code,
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
    )


# ---------------------------------------------------------------------------
# Main Calculation Entrypoint
# ---------------------------------------------------------------------------

def calculate_pricing(req: PricingRequest, db: Session, tenant_id: Optional[int] = None) -> PricingResponse:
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

    # Destination Postal Code & Remote Area Verification
    postal_res = verify_postal_code(clean_country, req.destination_postal_code)
    is_remote = postal_res.get("is_remote", False)
    remote_surcharge = postal_res.get("remote_surcharge", 0.0)

    response = PricingResponse(
        destination_country=clean_country,
        destination_postal_code=req.destination_postal_code,
        is_remote=is_remote,
        remote_area_surcharge=remote_surcharge,
        postal_verification_status=postal_res.get("status_label", "VERIFIED"),
        postal_verification_message=postal_res.get("message"),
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
        base_rate = round(float(override.per_kg_rate) * chargeable, 2)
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
            rate_per_kg=float(override.per_kg_rate),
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
            # Build tenant filter: match tenant_id exactly, or NULL-tenant rules
            # as platform-wide fallback (created before tenant isolation).
            from sqlalchemy import or_
            tenant_filter = (
                or_(CustomerPricingRule.tenant_id == tenant_id, CustomerPricingRule.tenant_id.is_(None))
                if tenant_id is not None
                else CustomerPricingRule.tenant_id.is_(None)
            )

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
        )

    for partner in rate_card_partners:
        partner_min_weight = _f(getattr(partner, "min_chargeable_weight_kg", None), 0.0)
        partner_weight = max(chargeable, partner_min_weight)
        quote = partner_rate_service.get_partner_quote(
            db, partner, clean_country, partner_weight, req.destination_postal_code, is_doc,
            category=req.category,
        )
        if not quote:
            continue
        reference_costs[partner.code] = quote["base_cost"]
        options.append(_bill_partner(partner, quote))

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
        options.append(_bill_partner(partner, quote))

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
                if lane_rate:
                    base_rate = round(float(lane_rate.rate_per_kg) * chargeable, 2)
                    opt_legacy = calculate_courier_bill(
                        courier_name=legacy_lane.carrier or "UniEx Express",
                        service_name=legacy_lane.service_name or "Standard Express",
                        estimated_days=legacy_lane.transit_days or "3-5 Business Days",
                        base_rate=base_rate,
                        chargeable_weight=chargeable,
                        actual_weight=actual,
                        volumetric_weight=volumetric,
                        fuel_percent=_f(getattr(config, "fuel_surcharge_percentage", None), 0.0),
                        covid_base=_f(getattr(config, "covid_surcharge_per_kg", None), 0.0) * chargeable,
                        awb_charge=0.0,
                        remote_area_surcharge=remote_surcharge,
                        req=req,
                        config=config,
                        rate_per_kg=float(lane_rate.rate_per_kg),
                    )
                    options.append(opt_legacy)

    options.sort(key=lambda o: (o.requires_ceo_approval, o.total))
    response.options = options
    for opt in options:
        if opt.zone:
            response.zone = f"Zone {opt.zone}"
            break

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
    "gross_margin_amount", "gross_margin_percentage",
    "requires_ceo_approval", "margin_health_badge",
    "base_rate", "fuel_surcharge", "rate_per_kg",
    "protected_price", "selected_formula_winner", "formula_explanation",
    "commercial_surcharge", "food_herbal_surcharge", "medicine_surcharge",
    "electronics_surcharge", "remote_area_surcharge", "insurance_fee",
    "surcharges", "discount_amount", "taxable_amount", "total_before_gst",
}


def select_courier_option(options, courier_name: Optional[str], service_name: Optional[str]):
    """Pick the option the customer chose.

    Returns `(option, matched)`. `matched` is False when the requested courier
    could not be found and the cheapest option was substituted — callers must
    not silently charge for a different courier than the customer picked, which
    is what the previous inline copy of this logic did.
    """
    if not options:
        return None, False
    if courier_name:
        wanted = courier_name.strip().lower()
        wanted_service = (service_name or "").strip().lower()
        for opt in options:
            if opt.courier_name.strip().lower() != wanted:
                continue
            if wanted_service and opt.service_name.strip().lower() != wanted_service:
                continue
            return opt, True
    # options are sorted cheapest-first by the pricing engine
    return options[0], not bool(courier_name)


def calculate_pricing_for_customer(req: PricingRequest, db: Session, tenant_id: Optional[int] = None) -> PricingResponse:
    """Public/customer quote: same final prices as `calculate_pricing`, every
    vendor-cost/margin/formula signal stripped to zero so nothing about our
    cost structure is inferable from the response."""
    response = calculate_pricing(req, db, tenant_id=tenant_id)
    for option in response.options:
        option.gross_margin_amount = 0.0
        option.gross_margin_percentage = 0.0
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
