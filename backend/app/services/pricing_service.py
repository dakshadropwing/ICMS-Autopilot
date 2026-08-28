"""
Pricing service — uses real rate tables from DHL, FedEx, Atlantic, UPS, and Aramex.
See pricing_data.py for source documentation and rate tables.
"""

import math
from typing import Optional, List

from app.schemas.pricing import PricingRequest, PricingResponse, CourierOption
from app.services.pricing_data import (
    DHL_RATES, DHL_ZONE_MAP, DHL_PER_KG_ABOVE_30,
    FEDEX_PACKAGE_RATES, FEDEX_ZONE_MAP, FEDEX_ZONES,
    FEDEX_PER_KG, FEDEX_FUEL_SURCHARGE_RATE,
    ATLANTIC_RATES, ATLANTIC_SERVICE_NAME, ATLANTIC_ESTIMATED_DAYS,
    ATLANTIC_MIN_WEIGHT_KG,
    UPS_SERVICE_NAME, UPS_ESTIMATED_DAYS, UPS_FUEL_SURCHARGE_RATE,
    UPS_ZONE_MAP, UPS_PACKAGE_RATES, UPS_PER_KG_ABOVE_20,
    ARAMEX_SERVICE_NAME, ARAMEX_ESTIMATED_DAYS, ARAMEX_FUEL_SURCHARGE_RATE,
    ARAMEX_ZONE_MAP, ARAMEX_PACKAGE_RATES, ARAMEX_PER_KG_ABOVE_20,
)

GST_RATE = 0.18
ZONE_INDEX = {z: i for i, z in enumerate(FEDEX_ZONES)}  # A→0, B→1, ... N→13

COMMERCIAL_CSB_V_SURCHARGE = 1500.0   # Customs CSB-V filing fee (INR)
FOOD_HERBAL_SURCHARGE = 850.0          # Phytosanitary / special clearance (INR)


# ── helpers ──────────────────────────────────────────────────────────────────

def _normalise(country: str) -> str:
    return country.strip().lower()


def _round_up_half(weight: float) -> float:
    """Round up to next 0.5 kg (FedEx billing unit)."""
    return math.ceil(weight * 2) / 2


def _round_up_half_dhl(weight: float) -> float:
    """DHL: round up to next 0.5 kg for ≤ 30 kg."""
    return math.ceil(weight * 2) / 2


def _build_option(
    courier_name: str,
    service_name: str,
    estimated_days: str,
    freight: float,          # all-in freight (excl. GST)
    fuel_surcharge: float,   # displayed separately (may be 0 if already in freight)
    actual_weight: float,
    vol_weight: float,
    chargeable: float,
    surcharges: float = 0.0,
) -> CourierOption:
    total_before_gst = round(freight + fuel_surcharge + surcharges, 2)
    gst = round(total_before_gst * GST_RATE, 2)
    total = round(total_before_gst + gst, 2)
    return CourierOption(
        courier_name=courier_name,
        service_name=service_name,
        estimated_days=estimated_days,
        actual_weight=round(actual_weight, 2),
        volumetric_weight=round(vol_weight, 2),
        chargeable_weight=round(chargeable, 2),
        base_rate=round(freight, 2),
        fuel_surcharge=round(fuel_surcharge, 2),
        surcharges=round(surcharges, 2),
        total_before_gst=total_before_gst,
        gst=gst,
        total=total,
        currency="INR",
    )


# ── DHL lookup ────────────────────────────────────────────────────────────────

def _dhl_rate(country_key: str, chargeable: float) -> Optional[float]:
    zone = DHL_ZONE_MAP.get(country_key)
    if zone is None:
        return None
    zi = zone - 1  # 0-indexed

    if chargeable <= 30.0:
        billed = _round_up_half_dhl(chargeable)
        billed = max(billed, 0.5)
        billed = min(billed, 30.0)
        row = DHL_RATES.get(billed)
        if row is None:
            keys = sorted(DHL_RATES.keys())
            billed = min(k for k in keys if k >= chargeable)
            row = DHL_RATES[billed]
        return row[zi]
    else:
        base_30 = DHL_RATES[30.0][zi]
        per_kg = DHL_PER_KG_ABOVE_30[zi]
        extra_kg = math.ceil(chargeable) - 30
        return base_30 + extra_kg * per_kg


def _dhl_option(country_key: str, chargeable: float, actual_w: float, vol_w: float, surcharges: float = 0.0) -> Optional[CourierOption]:
    freight = _dhl_rate(country_key, chargeable)
    if freight is None:
        return None
    return _build_option(
        courier_name="DHL",
        service_name="DHL Express Worldwide",
        estimated_days="2–4 working days",
        freight=freight,
        fuel_surcharge=0.0,   # already included in "ALL IN" rate
        actual_weight=actual_w,
        vol_weight=vol_w,
        chargeable=chargeable,
        surcharges=surcharges,
    )


# ── FedEx lookup ──────────────────────────────────────────────────────────────

def _fedex_rate(country_key: str, chargeable: float) -> Optional[float]:
    zone_letter = FEDEX_ZONE_MAP.get(country_key)
    if zone_letter is None:
        return None
    zi = ZONE_INDEX[zone_letter]

    if chargeable <= 20.0:
        billed = _round_up_half(chargeable)
        billed = max(billed, 0.5)
        billed = min(billed, 20.0)
        row = FEDEX_PACKAGE_RATES.get(billed)
        if row is None:
            keys = sorted(FEDEX_PACKAGE_RATES.keys())
            billed = min(k for k in keys if k >= chargeable)
            row = FEDEX_PACKAGE_RATES[billed]
        return row[zi]
    else:
        w = chargeable
        for (lo, hi), rates in FEDEX_PER_KG.items():
            if lo < w <= hi:
                return rates[zi] * math.ceil(w)
        return FEDEX_PER_KG[(71, 99)][zi] * math.ceil(w)


def _fedex_option(country_key: str, chargeable: float, actual_w: float, vol_w: float, surcharges: float = 0.0) -> Optional[CourierOption]:
    base = _fedex_rate(country_key, chargeable)
    if base is None:
        return None
    fuel = round(base * FEDEX_FUEL_SURCHARGE_RATE, 2)
    return _build_option(
        courier_name="FedEx",
        service_name="FedEx International Priority",
        estimated_days="2–5 working days",
        freight=base,
        fuel_surcharge=fuel,
        actual_weight=actual_w,
        vol_weight=vol_w,
        chargeable=chargeable,
        surcharges=surcharges,
    )


# ── Atlantic lookup ───────────────────────────────────────────────────────────

_ATLANTIC_BRACKETS = [
    (26.0, 5),
    (21.0, 4),
    (16.0, 3),
    (11.0, 2),
    (8.0,  1),
    (6.0,  0),
]

def _atlantic_rate(country_key: str, chargeable: float) -> Optional[float]:
    if chargeable < ATLANTIC_MIN_WEIGHT_KG:
        return None
    rates = ATLANTIC_RATES.get(country_key)
    if rates is None:
        return None
    bracket_idx = 0  # default 6+
    for min_wt, idx in _ATLANTIC_BRACKETS:
        if chargeable >= min_wt:
            bracket_idx = idx
            break
    per_kg = rates[bracket_idx]
    return round(per_kg * math.ceil(chargeable), 2)


def _atlantic_option(country_key: str, chargeable: float, actual_w: float, vol_w: float, surcharges: float = 0.0) -> Optional[CourierOption]:
    freight = _atlantic_rate(country_key, chargeable)
    if freight is None:
        return None
    return _build_option(
        courier_name="Atlantic",
        service_name=ATLANTIC_SERVICE_NAME,
        estimated_days=ATLANTIC_ESTIMATED_DAYS,
        freight=freight,
        fuel_surcharge=0.0,   # all-in per-kg rate
        actual_weight=actual_w,
        vol_weight=vol_w,
        chargeable=chargeable,
        surcharges=surcharges,
    )


# ── UPS lookup ────────────────────────────────────────────────────────────────

def _ups_rate(country_key: str, chargeable: float) -> Optional[float]:
    zone = UPS_ZONE_MAP.get(country_key)
    if zone is None:
        return None
    zi = zone - 1
    if chargeable <= 20.0:
        keys = sorted(UPS_PACKAGE_RATES.keys())
        billed = min(k for k in keys if k >= chargeable) if chargeable <= 20.0 else 20.0
        row = UPS_PACKAGE_RATES.get(billed)
        if row is None:
            return None
        return row[zi]
    else:
        base_20 = UPS_PACKAGE_RATES[20.0][zi]
        extra_kg = math.ceil(chargeable) - 20
        return base_20 + extra_kg * UPS_PER_KG_ABOVE_20[zi]


def _ups_option(country_key: str, chargeable: float, actual_w: float, vol_w: float, surcharges: float = 0.0) -> Optional[CourierOption]:
    base = _ups_rate(country_key, chargeable)
    if base is None:
        return None
    fuel = round(base * UPS_FUEL_SURCHARGE_RATE, 2)
    return _build_option(
        courier_name="UPS",
        service_name=UPS_SERVICE_NAME,
        estimated_days=UPS_ESTIMATED_DAYS,
        freight=base,
        fuel_surcharge=fuel,
        actual_weight=actual_w,
        vol_weight=vol_w,
        chargeable=chargeable,
        surcharges=surcharges,
    )


# ── Aramex lookup ──────────────────────────────────────────────────────────────

def _aramex_rate(country_key: str, chargeable: float) -> Optional[float]:
    zone = ARAMEX_ZONE_MAP.get(country_key)
    if zone is None:
        return None
    zi = zone - 1
    if chargeable <= 20.0:
        keys = sorted(ARAMEX_PACKAGE_RATES.keys())
        billed = min(k for k in keys if k >= chargeable) if chargeable <= 20.0 else 20.0
        row = ARAMEX_PACKAGE_RATES.get(billed)
        if row is None:
            return None
        return row[zi]
    else:
        base_20 = ARAMEX_PACKAGE_RATES[20.0][zi]
        extra_kg = math.ceil(chargeable) - 20
        return base_20 + extra_kg * ARAMEX_PER_KG_ABOVE_20[zi]


def _aramex_option(country_key: str, chargeable: float, actual_w: float, vol_w: float, surcharges: float = 0.0) -> Optional[CourierOption]:
    base = _aramex_rate(country_key, chargeable)
    if base is None:
        return None
    fuel = round(base * ARAMEX_FUEL_SURCHARGE_RATE, 2)
    return _build_option(
        courier_name="Aramex",
        service_name=ARAMEX_SERVICE_NAME,
        estimated_days=ARAMEX_ESTIMATED_DAYS,
        freight=base,
        fuel_surcharge=fuel,
        actual_weight=actual_w,
        vol_weight=vol_w,
        chargeable=chargeable,
        surcharges=surcharges,
    )


# ── Main entry point ──────────────────────────────────────────────────────────

def calculate_pricing(req: PricingRequest) -> PricingResponse:
    # 1. Chargeable weight
    vol_weight = 0.0
    if req.length and req.width and req.height:
        vol_weight = (req.length * req.width * req.height) / 5000.0
    chargeable = max(req.actual_weight, vol_weight)

    country_key = _normalise(req.destination_country)

    # Calculate surcharges
    surcharges = 0.0
    if req.is_commercial:
        surcharges += COMMERCIAL_CSB_V_SURCHARGE
    if req.is_food_herbal or (
        req.category and any(kw in req.category.lower() for kw in ("food", "herbal", "ayurved", "medicine", "spice"))
    ):
        surcharges += FOOD_HERBAL_SURCHARGE

    # 2. Query all couriers
    options: List[CourierOption] = []

    dhl = _dhl_option(country_key, chargeable, req.actual_weight, vol_weight, surcharges)
    if dhl:
        options.append(dhl)

    fedex = _fedex_option(country_key, chargeable, req.actual_weight, vol_weight, surcharges)
    if fedex:
        options.append(fedex)

    ups = _ups_option(country_key, chargeable, req.actual_weight, vol_weight, surcharges)
    if ups:
        options.append(ups)

    aramex = _aramex_option(country_key, chargeable, req.actual_weight, vol_weight, surcharges)
    if aramex:
        options.append(aramex)

    atlantic = _atlantic_option(country_key, chargeable, req.actual_weight, vol_weight, surcharges)
    if atlantic:
        options.append(atlantic)

    # 3. Sort cheapest first
    options.sort(key=lambda o: o.total)

    return PricingResponse(
        destination_country=req.destination_country,
        actual_weight=req.actual_weight,
        volumetric_weight=round(vol_weight, 3),
        chargeable_weight=round(chargeable, 3),
        options=options,
    )
