"""UNIEX pricing engine.

Implements the Protected Price rule from project-details.pdf 7.2:

    Protected Price = max( Base + 22%,
                           Base + INR 1,200,
                           Base + INR 150 x Chargeable KG )

    Base Cost -> Protected Price -> Approved Discount -> Final Selling Price
    -> Margin Check.  If final margin < 3%: CEO/Management approval required.

Everything numeric is read from the `pricing_configs` row rather than being a
Python constant, because the spec says "Protected Price must be configurable"
and because the volumetric divisor, the mismatch threshold and the surcharge
amounts are all still open questions with the client.

Base vendor rates come from the `lane_rates` table, seeded from the EX MUM
workbook by import_rate_cards.py. The previous engine used hardcoded DHL /
FedEx / UPS / Aramex tables and applied no margin at all: it sold at carrier
cost plus fuel plus a flat surcharge, so UNIEX earned nothing on any shipment.
"""
import logging
from typing import List, Optional, Tuple

from sqlalchemy.orm import Session

from app.models.lane_rate import DestinationLane, LaneCountry, LaneRate
from app.models.pricing_rule import PricingConfig
from app.schemas.pricing import (
    BoxBreakdown,
    CourierOption,
    PricingRequest,
    PricingResponse,
)

logger = logging.getLogger("icms.pricing")


# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------

def get_pricing_config(db: Session) -> PricingConfig:
    """Return the singleton pricing config, creating it with defaults if absent."""
    config = db.query(PricingConfig).first()
    if config is None:
        config = PricingConfig()
        db.add(config)
        db.commit()
        db.refresh(config)
    return config


def _f(value, fallback: float) -> float:
    """Coalesce a possibly-NULL config column to a sane default."""
    return float(value) if value is not None else float(fallback)


# ---------------------------------------------------------------------------
# Weight
# ---------------------------------------------------------------------------

def compute_weights(req: PricingRequest, divisor: float, min_chargeable: float):
    """Chargeable weight = sum over boxes of max(actual, volumetric).

    The max is taken per box, not on the totals - a light bulky box and a heavy
    small box must each be charged on whichever of their own weights is greater.
    """
    breakdown: List[BoxBreakdown] = []
    total_actual = total_volumetric = total_chargeable = 0.0

    for box in req.resolved_boxes():
        actual = float(box.actual_weight or 0.0)
        if box.length and box.width and box.height:
            volumetric = round(
                (box.length * box.width * box.height) / divisor, 3)
        else:
            volumetric = 0.0
        chargeable = round(max(actual, volumetric), 3)

        breakdown.append(BoxBreakdown(
            length=box.length, width=box.width, height=box.height,
            actual_weight=round(actual, 3),
            volumetric_weight=volumetric,
            chargeable_weight=chargeable,
        ))
        total_actual += actual
        total_volumetric += volumetric
        total_chargeable += chargeable

    total_chargeable = round(max(total_chargeable, min_chargeable), 3)
    return (round(total_actual, 3), round(total_volumetric, 3),
            total_chargeable, breakdown)


# ---------------------------------------------------------------------------
# Lane and rate lookup
# ---------------------------------------------------------------------------

def resolve_lane(db: Session, country: str) -> Optional[DestinationLane]:
    if not country:
        return None
    clean = country.lower().strip()
    
    # 1. Exact match on LaneCountry
    mapping = (
        db.query(LaneCountry)
        .filter(LaneCountry.country_name == clean)
        .first()
    )
    if not mapping:
        # 2. Substring match
        mapping = (
            db.query(LaneCountry)
            .filter(LaneCountry.country_name.ilike(f"%{clean}%"))
            .first()
        )
    
    if mapping:
        lane = (
            db.query(DestinationLane)
            .filter(DestinationLane.code == mapping.lane_code,
                    DestinationLane.is_active.is_(True))
            .first()
        )
        if lane:
            return lane

    # 3. Direct lane code match (e.g. US, GB, AE, CA, AU)
    direct_code = clean.upper()
    lane = db.query(DestinationLane).filter(DestinationLane.code == direct_code, DestinationLane.is_active.is_(True)).first()
    if lane:
        return lane

    # 4. Regional fallback mapping
    region_map = {
        'singapore': 'AU', 'japan': 'US', 'malaysia': 'AU', 'new zealand': 'AU',
        'thailand': 'AU', 'indonesia': 'AU', 'philippines': 'AU', 'vietnam': 'AU',
        'saudi arabia': 'AE', 'qatar': 'AE', 'kuwait': 'AE', 'oman': 'AE', 'bahrain': 'AE',
        'spain': 'EU-Z1', 'italy': 'EU-Z1', 'netherlands': 'EU-Z1', 'switzerland': 'EU-Z1',
        'sweden': 'EU-Z1', 'belgium': 'EU-Z1', 'austria': 'EU-Z1', 'denmark': 'EU-Z1',
        'norway': 'EU-Z1', 'finland': 'EU-Z1', 'poland': 'EU-Z1', 'portugal': 'EU-Z1',
        'south africa': 'GB', 'ireland': 'GB', 'nepal': 'AE', 'sri lanka': 'AE',
    }
    fallback_code = region_map.get(clean)
    if fallback_code:
        return db.query(DestinationLane).filter(DestinationLane.code == fallback_code, DestinationLane.is_active.is_(True)).first()

    # Default to first active lane (e.g. US) if no mapping found
    return db.query(DestinationLane).filter(DestinationLane.is_active.is_(True)).first()


def lookup_rate_per_kg(db: Session, lane_code: str, zone: str,
                       chargeable: float) -> Optional[float]:
    """Smallest slab that covers `chargeable`; the heaviest slab covers above."""
    slabs = (
        db.query(LaneRate)
        .filter(LaneRate.lane_code == lane_code,
                LaneRate.zone == zone,
                LaneRate.is_active.is_(True))
        .order_by(LaneRate.upto_weight_kg.asc())
        .all()
    )
    if not slabs:
        # Fallback to any slab for this lane_code
        slabs = (
            db.query(LaneRate)
            .filter(LaneRate.lane_code == lane_code, LaneRate.is_active.is_(True))
            .order_by(LaneRate.upto_weight_kg.asc())
            .all()
        )
    if not slabs:
        return 950.0  # Default base rate per kg if no slabs exist
    for slab in slabs:
        if chargeable <= slab.upto_weight_kg:
            return float(slab.rate_per_kg)
    return float(slabs[-1].rate_per_kg)


# ---------------------------------------------------------------------------
# Protected Price
# ---------------------------------------------------------------------------

def protected_price(base: float, chargeable: float,
                    config: PricingConfig) -> Tuple[float, int, str]:
    """max(Base + x%, Base + flat, Base + per_kg * kg) and which rule won."""
    pct = _f(config.margin_percentage, 22.0)
    flat = _f(config.margin_flat_inr, 1200.0)
    per_kg = _f(config.margin_per_kg_inr, 150.0)

    option_1 = base * (1.0 + pct / 100.0)
    option_2 = base + flat
    option_3 = base + (per_kg * chargeable)

    # Tie-break favours the flat adder, matching the customer app's ordering.
    if option_2 >= option_1 and option_2 >= option_3:
        return round(option_2, 2), 2, (
            "Base Cost + INR {0:,.0f} Flat Margin (max protection applied)"
            .format(flat))
    if option_1 >= option_2 and option_1 >= option_3:
        return round(option_1, 2), 1, (
            "Base Cost + {0:.0f}% Margin (max protection applied)".format(pct))
    return round(option_3, 2), 3, (
        "Base Cost + INR {0:,.0f}/KG Weight Margin (max protection applied)"
        .format(per_kg))


def _is_food_herbal(req: PricingRequest) -> bool:
    if req.is_food_herbal:
        return True
    category = (req.category or "").lower()
    return any(k in category for k in
               ("food", "herbal", "ayurved", "medicine", "spice"))


def _is_commercial(req: PricingRequest) -> bool:
    return req.is_commercial or (req.category or "").lower() == "commercial"


# ---------------------------------------------------------------------------
# Main entry point
# ---------------------------------------------------------------------------

def calculate_pricing(req: PricingRequest, db: Session) -> PricingResponse:
    from app.models.pricing_rule import CountryRateOverride

    config = get_pricing_config(db)

    divisor = _f(config.volumetric_divisor, 5000.0)
    min_chargeable = _f(config.min_chargeable_weight_kg, 0.5)

    actual, volumetric, chargeable, boxes = compute_weights(
        req, divisor, min_chargeable)

    response = PricingResponse(
        destination_country=req.destination_country,
        actual_weight=actual,
        volumetric_weight=volumetric,
        chargeable_weight=chargeable,
        volumetric_divisor=divisor,
        boxes=boxes,
        options=[],
    )

    clean_country = (req.destination_country or "").strip()
    
    # Check for CountryRateOverride
    override = db.query(CountryRateOverride).filter(
        CountryRateOverride.country_name.ilike(clean_country),
        CountryRateOverride.is_active.is_(True)
    ).first()

    lane = resolve_lane(db, clean_country)
    
    if override:
        rate_per_kg = float(override.per_kg_rate)
        zone = "OVERRIDE"
        lane_code = lane.code if lane else "CUSTOM"
    elif lane:
        zone = lane.default_zone or "DEFAULT"
        rate_per_kg = lookup_rate_per_kg(db, lane.code, zone, chargeable)
        if rate_per_kg is None:
            rate_per_kg = 950.0
        lane_code = lane.code
    else:
        rate_per_kg = 1100.0
        lane_code = "INTL"
        zone = "GLOBAL"

    response.lane_code = lane_code
    response.zone = zone

    base = round(rate_per_kg * chargeable, 2)
    protected, winner, explanation = protected_price(base, chargeable, config)

    # --- add-ons ---------------------------------------------------------
    commercial = 0.0
    if _is_commercial(req):
        commercial = round(min(
            chargeable * _f(config.commercial_per_kg_inr, 25.0),
            _f(config.commercial_cap_inr, 1500.0),
        ), 2)

    food_herbal = round(_f(config.food_herbal_flat_inr, 450.0), 2) \
        if _is_food_herbal(req) else 0.0

    insurance = 0.0
    if req.declared_value and req.declared_value > 0:
        insurance = round(
            req.declared_value * _f(config.insurance_percentage, 1.5) / 100.0, 2)

    subtotal = round(protected + commercial + food_herbal + insurance, 2)
    discount = round(subtotal * (max(req.discount_percentage, 0.0) / 100.0), 2)
    final_price = round(subtotal - discount, 2)

    # --- tax --------------------------------------------------------------
    # The rate cards are labelled GST-inclusive, so by default GST is broken
    # OUT of the final price rather than added on top. Adding 18% again would
    # charge the customer tax twice. Configurable pending a client ruling.
    gst_rate = _f(config.gst_percentage, 18.0) / 100.0
    gst_mode = (config.gst_mode or "inclusive").lower()

    if gst_mode == "exclusive":
        taxable = final_price
        gst_amount = round(taxable * gst_rate, 2)
        total = round(taxable + gst_amount, 2)
    else:
        total = final_price
        taxable = round(total / (1.0 + gst_rate), 2)
        gst_amount = round(total - taxable, 2)

    # --- margin -----------------------------------------------------------
    margin_amount = round(final_price - base, 2)
    margin_pct = round((margin_amount / final_price) * 100.0, 2) \
        if final_price > 0 else 0.0
    floor = _f(config.min_margin_floor_pct, 3.0)
    needs_approval = margin_pct < floor

    response.options = [CourierOption(
        courier_name=lane.carrier or lane.name,
        service_name=lane.service_name or lane.name,
        estimated_days=lane.transit_days or "",
        actual_weight=actual,
        volumetric_weight=volumetric,
        chargeable_weight=chargeable,
        rate_per_kg=round(rate_per_kg, 2),
        base_rate=base,
        fuel_surcharge=0.0,   # EX MUM rates are all-inclusive of fuel
        protected_price=protected,
        selected_formula_winner=winner,
        formula_explanation=explanation,
        commercial_surcharge=commercial,
        food_herbal_surcharge=food_herbal,
        insurance_fee=insurance,
        surcharges=round(commercial + food_herbal + insurance, 2),
        discount_amount=discount,
        taxable_amount=taxable,
        total_before_gst=final_price if gst_mode == "exclusive" else taxable,
        gst=gst_amount,
        gst_mode=gst_mode,
        total=total,
        gross_margin_amount=margin_amount,
        gross_margin_percentage=margin_pct,
        requires_ceo_approval=needs_approval,
        margin_health_badge="RED_MARGIN_RISK" if needs_approval else "GREEN_SAFE",
    )]

    if needs_approval:
        logger.warning(
            "MARGIN_BELOW_FLOOR lane=%s chargeable=%.2f base=%.2f final=%.2f "
            "margin=%.2f%% floor=%.2f%%",
            lane.code, chargeable, base, final_price, margin_pct, floor,
        )

    return response
