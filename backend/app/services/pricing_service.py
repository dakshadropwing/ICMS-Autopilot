"""
UniEx ICMS Authoritative Pricing & Rate Engine.

Strictly follows RATE_CALCULATION_GUIDE.md, Pricing_Architecture.md, and Master System Blueprint v2.0.
Calculates weights, resolves carrier-specific zones, performs exact/range slab lookups,
and applies the 4-step billing formula:
  Base -> Fuel -> COVID/Emergency + AWB + Remote Area + Special Surcharges -> 18% GST -> Margin -> Discount -> 3% Floor Check.
"""
import logging
from typing import List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.carrier_data import (
    CARRIER_FUEL_PERCENT,
    get_atlantic_quote,
    get_dhl_base_rate,
    get_dhl_zone,
)
from app.models.lane_rate import DestinationLane, LaneCountry, LaneRate
from app.models.pricing_rule import CountryRateOverride, PricingConfig
from app.schemas.pricing import (
    BoxBreakdown,
    CourierOption,
    PricingRequest,
    PricingResponse,
)
from app.services.postal_verification_service import verify_postal_code

logger = logging.getLogger("icms.pricing")


# ---------------------------------------------------------------------------
# Configuration Helper
# ---------------------------------------------------------------------------

from app.core.cache import pricing_cache


def get_pricing_config(db: Session) -> PricingConfig:
    """Return the singleton pricing config, creating it with defaults if absent."""
    cached = pricing_cache.get("pricing_config")
    if cached is not None:
        return db.merge(cached, load=False)

    config = db.query(PricingConfig).first()
    if config is None:
        config = PricingConfig()
        db.add(config)
        db.commit()
        db.refresh(config)
    pricing_cache.set("pricing_config", config, ttl_seconds=600)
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
    Volumetric Weight = (Length x Width x Height in cm) / 5000 (computed per box).
    Chargeable Weight = max(actual, volumetric).
    """
    breakdown: List[BoxBreakdown] = []
    total_actual = total_volumetric = total_chargeable = 0.0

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
        total_chargeable += chargeable

    total_chargeable = round(max(total_chargeable, min_chargeable), 3)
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
) -> CourierOption:
    """
    Applies the 4-Step Formula from RATE_CALCULATION_GUIDE.md:
      Step A: Fuel Surcharge = ROUND((base_price / 100) * fuel_percent)
      Step B: COVID Surcharge = covid_base + ((covid_base / 100) * fuel_percent)
              Subtotal 2 = base + fuel + covid + awb_charge + add_on_surcharges (commercial, food, medicine, electronics, remote, insurance)
      Step C: GST (18%) = Subtotal 2 * 0.18
              Subtotal 3 = Subtotal 2 + GST
      Step D: Gross Rate = Subtotal 3 * (1 + margin_percent / 100)
              Customer Rate = Gross Rate * (1 - discount_percent / 100)
      Step E: 3% Margin Floor Check
    """
    # Step A: Fuel Surcharge
    fuel_surcharge = round((base_rate / 100.0) * fuel_percent, 2)
    subtotal_1 = base_rate + fuel_surcharge

    # Step B: Emergency / COVID Surcharge & Add-ons
    covid_surcharge = 0.0
    if covid_base > 0:
        covid_surcharge = round(covid_base + ((covid_base / 100.0) * fuel_percent), 2)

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

    total_surcharges = round(commercial + food_herbal + medicine_fee + electronics_fee + remote_fee + insurance, 2)
    subtotal_2 = round(subtotal_1 + covid_surcharge + awb_charge + total_surcharges, 2)

    # Step C: GST (18% mandatory)
    gst_rate = _f(config.gst_percentage, 18.0) / 100.0
    gst_amount = round(subtotal_2 * gst_rate, 2)
    subtotal_3 = round(subtotal_2 + gst_amount, 2)

    # Step D: Profit Margin & Discounts
    margin_percent = _f(config.margin_percentage, 22.0)
    gross_rate = round(subtotal_3 * (1.0 + margin_percent / 100.0), 2)

    discount_percent = float(max(req.discount_percentage, 0.0))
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
        service_name=service_name,
        estimated_days=estimated_days,
        actual_weight=actual_weight,
        volumetric_weight=volumetric_weight,
        chargeable_weight=chargeable_weight,
        integration_mode=integration_mode,
        rate_per_kg=round(rate_per_kg, 2),
        base_rate=round(base_rate, 2),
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
        gst_mode="exclusive",
        total=customer_rate,
        currency="INR",
        gross_margin_amount=margin_amount,
        gross_margin_percentage=margin_pct,
        requires_ceo_approval=needs_approval,
        margin_health_badge="RED_MARGIN_RISK" if needs_approval else "GREEN_SAFE",
    )


# ---------------------------------------------------------------------------
# Main Calculation Entrypoint
# ---------------------------------------------------------------------------

def calculate_pricing(req: PricingRequest, db: Session) -> PricingResponse:
    """
    Main rate calculation entry point.
    Resolves country through carrier-specific zones, validates postal codes & remote areas,
    and returns quotes for all eligible carriers.
    """
    config = get_pricing_config(db)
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
    # -----------------------------------------------------------------------
    override = db.query(CountryRateOverride).filter(
        CountryRateOverride.country_name.ilike(clean_country),
        CountryRateOverride.is_active.is_(True),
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
    # 1. DHL Express Worldwide (Zone 1 to 14 from DHL ALL IN RATES 2026)
    # -----------------------------------------------------------------------
    dhl_zone = get_dhl_zone(clean_country)
    dhl_base = None
    if dhl_zone:
        response.lane_code = f"DHL-Z{dhl_zone}"
        response.zone = f"Zone {dhl_zone}"
        dhl_base = get_dhl_base_rate(dhl_zone, chargeable, is_document=is_doc)
        if dhl_base:
            opt_dhl = calculate_courier_bill(
                courier_name="DHL",
                service_name="DHL Express Worldwide",
                estimated_days="3-5 Business Days",
                base_rate=dhl_base,
                chargeable_weight=chargeable,
                actual_weight=actual,
                volumetric_weight=volumetric,
                fuel_percent=CARRIER_FUEL_PERCENT.get("DHL", 0.0),
                covid_base=0.0,
                awb_charge=0.0,
                remote_area_surcharge=remote_surcharge,
                req=req,
                config=config,
                rate_per_kg=round(dhl_base / chargeable, 2),
            )
            options.append(opt_dhl)

    # -----------------------------------------------------------------------
    # 2. Atlantic Courier (Africa / Island / USA Ground / Asia from July 2026 Card)
    # -----------------------------------------------------------------------
    atl_self = get_atlantic_quote(clean_country, chargeable, mode="SELF")
    if atl_self:
        opt_atl_self = calculate_courier_bill(
            courier_name="Atlantic",
            service_name=atl_self["service_name"],
            estimated_days=atl_self["estimated_days"],
            base_rate=atl_self["base_rate"],
            chargeable_weight=chargeable,
            actual_weight=actual,
            volumetric_weight=volumetric,
            fuel_percent=CARRIER_FUEL_PERCENT.get("ATLANTIC", 0.0),
            covid_base=0.0,
            awb_charge=atl_self["awb_fee"],
            remote_area_surcharge=remote_surcharge,
            req=req,
            config=config,
            rate_per_kg=atl_self["rate_per_kg"],
        )
        options.append(opt_atl_self)

    atl_duty = get_atlantic_quote(clean_country, chargeable, mode="DUTY_PAID")
    if atl_duty:
        opt_atl_duty = calculate_courier_bill(
            courier_name="Atlantic",
            service_name=atl_duty["service_name"],
            estimated_days=atl_duty["estimated_days"],
            base_rate=atl_duty["base_rate"],
            chargeable_weight=chargeable,
            actual_weight=actual,
            volumetric_weight=volumetric,
            fuel_percent=CARRIER_FUEL_PERCENT.get("ATLANTIC", 0.0),
            covid_base=0.0,
            awb_charge=atl_duty["awb_fee"],
            remote_area_surcharge=remote_surcharge,
            req=req,
            config=config,
            rate_per_kg=atl_duty["rate_per_kg"],
        )
        options.append(opt_atl_duty)

    # -----------------------------------------------------------------------
    # 3. FedEx International Priority (Carrier-Specific Zone calculation)
    # -----------------------------------------------------------------------
    if dhl_zone:
        fedex_multiplier = _f(config.fedex_multiplier, 0.95)
        fedex_fuel = CARRIER_FUEL_PERCENT.get("FEDEX", 24.5)
        base_ref = (dhl_base or (850.0 * chargeable)) * fedex_multiplier
        opt_fedex = calculate_courier_bill(
            courier_name="FedEx",
            service_name="FedEx International Priority",
            estimated_days="3-6 Business Days",
            base_rate=round(base_ref, 2),
            chargeable_weight=chargeable,
            actual_weight=actual,
            volumetric_weight=volumetric,
            fuel_percent=fedex_fuel,
            covid_base=0.0,
            awb_charge=0.0,
            remote_area_surcharge=remote_surcharge,
            req=req,
            config=config,
            rate_per_kg=round(base_ref / chargeable, 2),
        )
        options.append(opt_fedex)

    # -----------------------------------------------------------------------
    # 4. UPS Express Saver (Carrier-Specific Zone calculation)
    # -----------------------------------------------------------------------
    if dhl_zone:
        ups_multiplier = _f(config.ups_multiplier, 0.92)
        ups_fuel = CARRIER_FUEL_PERCENT.get("UPS", 26.0)
        base_ref = (dhl_base or (850.0 * chargeable)) * ups_multiplier
        opt_ups = calculate_courier_bill(
            courier_name="UPS",
            service_name="UPS Express Saver",
            estimated_days="4-7 Business Days",
            base_rate=round(base_ref, 2),
            chargeable_weight=chargeable,
            actual_weight=actual,
            volumetric_weight=volumetric,
            fuel_percent=ups_fuel,
            covid_base=0.0,
            awb_charge=0.0,
            remote_area_surcharge=remote_surcharge,
            req=req,
            config=config,
            rate_per_kg=round(base_ref / chargeable, 2),
        )
        options.append(opt_ups)

    # -----------------------------------------------------------------------
    # 5. Aramex Priority Express (Middle East & Asia Focus)
    # -----------------------------------------------------------------------
    if dhl_zone in (1, 2, 4, 13, 7):
        aramex_multiplier = _f(config.aramex_multiplier, 0.88)
        aramex_fuel = CARRIER_FUEL_PERCENT.get("ARAMEX", 22.0)
        base_ref = (dhl_base or (750.0 * chargeable)) * aramex_multiplier
        opt_aramex = calculate_courier_bill(
            courier_name="Aramex",
            service_name="Aramex Priority Express",
            estimated_days="4-8 Business Days",
            base_rate=round(base_ref, 2),
            chargeable_weight=chargeable,
            actual_weight=actual,
            volumetric_weight=volumetric,
            fuel_percent=aramex_fuel,
            covid_base=0.0,
            awb_charge=0.0,
            remote_area_surcharge=remote_surcharge,
            req=req,
            config=config,
            rate_per_kg=round(base_ref / chargeable, 2),
        )
        options.append(opt_aramex)

    options.sort(key=lambda o: (o.requires_ceo_approval, o.total))
    response.options = options

    return response
