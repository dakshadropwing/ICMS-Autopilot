"""
Carrier-Specific Zone and Tariff Data Engine.

Source of Truth: RATE_CALCULATION_GUIDE.md, DHL ALL IN RATES 2026ABROAD.xlsx, atlantic of Gros Rate 15th July 2026.xlsx.
Provides authoritative zone resolution and rate tables for DHL, Atlantic, FedEx, UPS, and Aramex.
"""
import re
from typing import Dict, List, Optional, Tuple
from app.core.carrier_data_raw import (
    DHL_COUNTRIES_RAW,
    DHL_DOCS_SLABS as _RAW_DOCS,
    DHL_NONDOCS_SLABS as _RAW_NONDOCS,
    ATLANTIC_RATES as _RAW_ATLANTIC,
)

# Convert string keys to proper float / int types
DHL_DOCS_SLABS: Dict[float, Dict[int, float]] = {
    float(w): {int(z): float(rate) for z, rate in z_dict.items() if rate is not None}
    for w, z_dict in _RAW_DOCS.items()
}

DHL_NONDOCS_SLABS: Dict[float, Dict[int, float]] = {
    float(w): {int(z): float(rate) for z, rate in z_dict.items() if rate is not None}
    for w, z_dict in _RAW_NONDOCS.items()
}

ATLANTIC_RATES: Dict[str, Dict] = {}
for key, item in _RAW_ATLANTIC.items():
    ATLANTIC_RATES[key] = {
        "country": item["country"],
        "mode": item["mode"],
        "duty": item.get("duty", "EXTRA"),
        "awb_fee": float(item.get("awb_fee", 100.0)),
        "slabs": {float(b): float(rate) for b, rate in item["slabs"].items()},
    }

# Normalize DHL country database into clean normalized aliases
_DHL_ZONE_MAP: Dict[str, int] = {}

# Explicit common aliases mapped to DHL Zones
_COMMON_ALIASES = {
    # Zone 12: USA Continental
    "usa": 12, "us": 12, "united states": 12, "united states of america": 12,
    # Zone 9: USA non-continental / Canada / Mexico
    "canada": 9, "ca": 9, "mexico": 9, "mx": 9, "puerto rico": 9, "pr": 9, "guam": 9, "gu": 9,
    # Zone 7: Western Europe / UK
    "uk": 7, "gb": 7, "united kingdom": 7, "great britain": 7, "england": 7, "scotland": 7, "wales": 7, "northern ireland": 7,
    "germany": 7, "de": 7, "france": 7, "fr": 7, "italy": 7, "it": 7, "spain": 7, "es": 7,
    "netherlands": 7, "nl": 7, "holland": 7, "belgium": 7, "be": 7, "austria": 7, "at": 7,
    "switzerland": 7, "ch": 7, "poland": 7, "pl": 7, "romania": 7, "ro": 7, "hungary": 7, "hu": 7,
    "portugal": 7, "pt": 7, "denmark": 7, "dk": 7, "sweden": 7, "se": 7, "finland": 7, "fi": 7,
    # Zone 14: Australia
    "australia": 14, "au": 14,
    # Zone 1: South Asia & Nearby
    "uae": 1, "ae": 1, "united arab emirates": 1, "dubai": 1, "abu dhabi": 1, "sharjah": 1,
    "bangladesh": 1, "bd": 1, "bhutan": 1, "bt": 1, "maldives": 1, "mv": 1, "nepal": 1, "np": 1, "sri lanka": 1, "lk": 1,
    # Zone 2: South East Asia
    "singapore": 2, "sg": 2, "malaysia": 2, "my": 2, "hong kong": 2, "hk": 2, "thailand": 2, "th": 2,
    # Zone 3: China
    "china": 3, "cn": 3,
    # Zone 4: Middle East
    "saudi arabia": 4, "sa": 4, "bahrain": 4, "bh": 4, "oman": 4, "om": 4, "kuwait": 4, "kw": 4,
    "qatar": 4, "qa": 4, "jordan": 4, "jo": 4, "pakistan": 4, "pk": 4,
    # Zone 5: Far East / East Asia
    "japan": 5, "jp": 5, "philippines": 5, "ph": 5, "indonesia": 5, "id": 5, "vietnam": 5, "vn": 5,
    "cambodia": 5, "kh": 5, "myanmar": 5, "mm": 5, "brunei": 5, "bn": 5, "taiwan": 5, "tw": 5, "macau": 5, "mo": 5,
    # Zone 6: Pacific
    "new zealand": 6, "nz": 6, "papua new guinea": 6, "pg": 6,
    # Zone 8: Eastern & Northern Europe
    "greece": 8, "gr": 8, "bulgaria": 8, "bg": 8, "turkey": 8, "tr": 8, "turkiye": 8, "norway": 8, "no": 8,
    "ireland": 8, "ie": 8, "israel": 8, "il": 8, "cyprus": 8, "cy": 8, "iceland": 8, "is": 8,
    # Zone 10: Latin America
    "brazil": 10, "br": 10, "argentina": 10, "ar": 10, "chile": 10, "cl": 10, "colombia": 10, "co": 10, "peru": 10, "pe": 10,
    # Zone 13: Major Africa
    "egypt": 13, "eg": 13, "ghana": 13, "gh": 13, "south africa": 13, "za": 13, "nigeria": 13, "ng": 13,
    "kenya": 13, "ke": 13, "sudan": 13, "sd": 13, "tanzania": 13, "tz": 13, "uganda": 13, "ug": 13,
    "mauritius": 13, "mu": 13, "mozambique": 13, "mz": 13,
}

def _init_dhl_zones():
    # 1. Parse raw DHL countries list
    for raw_name, zone in DHL_COUNTRIES_RAW.items():
        clean = raw_name.strip().lower()
        _DHL_ZONE_MAP[clean] = zone
        # Parse country name without ISO code like "Afghanistan (AF)"
        m = re.match(r"^(.+?)\s*\(([A-Z]{2,3})\)$", raw_name.strip(), re.IGNORECASE)
        if m:
            name_part = m.group(1).strip().lower()
            code_part = m.group(2).strip().lower()
            _DHL_ZONE_MAP[name_part] = zone
            _DHL_ZONE_MAP[code_part] = zone
        else:
            _DHL_ZONE_MAP[clean] = zone

    # 2. Add standard aliases
    for k, v in _COMMON_ALIASES.items():
        _DHL_ZONE_MAP[k.lower()] = v

_init_dhl_zones()


# Friendlier customer-facing names for a few awkward DHL sheet labels. Each
# target has been verified to resolve back to the SAME zone via get_dhl_zone,
# so pricing stays correct when the app echoes the name as destination_country.
_DISPLAY_NAME_OVERRIDES: Dict[str, str] = {
    "USA": "United States",
    "Moldova, Rep. Of": "Moldova",
    "Russian Federation": "Russia",
    "Macau SAR China": "Macau",
    "Hong Kong SAR China": "Hong Kong",
}


def get_supported_countries() -> List[Dict[str, object]]:
    """Return the full catalogue of internationally serviceable destinations.

    Derived from ``DHL_COUNTRIES_RAW`` (the authoritative zone database), one
    entry per country: ``{"name": str, "code": str, "zone": int}``. The name is
    the DHL sheet name with the trailing ISO code stripped; the code is the ISO
    alpha-2 (upper-case). Sorted alphabetically by name. This is the single
    source of truth consumed by the customer app's destination picker.
    """
    out: List[Dict[str, object]] = []
    seen_codes: set = set()
    for raw_name, zone in DHL_COUNTRIES_RAW.items():
        m = re.match(r"^(.+?)\s*\(([A-Za-z]{2,3})\)$", raw_name.strip())
        if m:
            name = m.group(1).strip()
            code = m.group(2).strip().upper()
        else:
            name = raw_name.strip()
            code = ""
        name = _DISPLAY_NAME_OVERRIDES.get(name, name)
        # De-duplicate on ISO code so each country appears once.
        key = code or name.lower()
        if key in seen_codes:
            continue
        seen_codes.add(key)
        out.append({"name": name, "code": code, "zone": int(zone)})
    out.sort(key=lambda c: str(c["name"]))
    return out


def get_dhl_zone(country: str) -> Optional[int]:
    """Resolve destination country name or ISO code to DHL Zone (1..14). Returns None if unsupported."""
    if not country:
        return None
    clean = country.strip().lower()
    
    # 1. Direct alias / map lookup
    if clean in _DHL_ZONE_MAP:
        return _DHL_ZONE_MAP[clean]
    
    # 2. Match without punctuation
    no_punct = re.sub(r"[^\w\s]", " ", clean).strip()
    if no_punct in _DHL_ZONE_MAP:
        return _DHL_ZONE_MAP[no_punct]
    
    # 3. Substring matching against known keys
    for k, z in _DHL_ZONE_MAP.items():
        if len(k) > 3 and (k in clean or clean in k):
            return z
            
    return None


def get_dhl_base_rate(zone: int, chargeable_weight: float, is_document: bool = False) -> Optional[float]:
    """
    Lookup base rate from DHL ALL IN RATES table.
    - Documents up to 2.0 kg use exact slab (0.5, 1.0, 1.5, 2.0 kg).
    - Non-documents (or docs > 2.0kg) use non-doc slabs up to 30 kg.
    - Above 30 kg, base rate scales with per-kg extrapolation from 30 kg rate.
    """
    if zone < 1 or zone > 14:
        return None

    # Step 1: Weight rounding to next slab (0.5 kg increments up to 20kg, 1.0kg up to 30kg)
    w = chargeable_weight
    if w <= 0:
        w = 0.5

    if is_document and w <= 2.0:
        # Determine exact document slab
        if w <= 0.5:
            slab_w = 0.5
        elif w <= 1.0:
            slab_w = 1.0
        elif w <= 1.5:
            slab_w = 1.5
        else:
            slab_w = 2.0

        if slab_w in DHL_DOCS_SLABS and zone in DHL_DOCS_SLABS[slab_w]:
            return DHL_DOCS_SLABS[slab_w][zone]

    # Non-document lookup
    if w <= 20.0:
        # Round up to next 0.5 kg (e.g. 4.8 -> 5.0, 5.1 -> 5.5)
        slab_w = round(int(w * 2 + 0.9999) / 2.0, 1)
        if slab_w < 0.5:
            slab_w = 0.5
    elif w <= 30.0:
        # Round up to next 1.0 kg (e.g. 20.2 -> 21.0)
        slab_w = float(int(w + 0.9999))
    else:
        # > 30 kg: Calculate rate based on 30 kg rate plus per-kg increment
        rate_30 = DHL_NONDOCS_SLABS.get(30.0, {}).get(zone)
        rate_29 = DHL_NONDOCS_SLABS.get(29.0, {}).get(zone)
        if rate_30 and rate_29:
            per_kg = rate_30 - rate_29
            return round(rate_30 + per_kg * (w - 30.0), 2)
        elif rate_30:
            per_kg = rate_30 / 30.0
            return round(rate_30 + per_kg * (w - 30.0), 2)
        return None

    if slab_w in DHL_NONDOCS_SLABS and zone in DHL_NONDOCS_SLABS[slab_w]:
        return DHL_NONDOCS_SLABS[slab_w][zone]

    return None


def get_atlantic_quote(country: str, chargeable_weight: float, mode: str = "SELF") -> Optional[Dict]:
    """
    Lookup Atlantic rate according to Atlantic Gross Rate Card (July 2026).
    Returns dict with base_rate, awb_fee, duty_mode, service_name, or None.
    """
    clean = country.strip().lower()
    w = max(chargeable_weight, 0.5)

    # Atlantic African & Island country matching
    for key, cfg in ATLANTIC_RATES.items():
        c_name = cfg["country"].lower()
        if c_name in clean or clean in c_name:
            if mode.upper() == "DUTY_PAID" and cfg["mode"] != "DUTY_PAID":
                continue
            if mode.upper() != "DUTY_PAID" and cfg["mode"] == "DUTY_PAID":
                continue

            # Find matching weight bracket
            rates = cfg["slabs"] # e.g. {5.0: 325, 6.0: 325, 8.0: 325, 11.0: 325, 16.0: 325}
            sorted_brackets = sorted(rates.keys())
            matched_rate = rates[sorted_brackets[0]]
            for b in sorted_brackets:
                if w >= b:
                    matched_rate = rates[b]

            base = round(w * matched_rate, 2)
            awb_fee = cfg.get("awb_fee", 100.0)
            return {
                "carrier": "Atlantic",
                "service_name": f"Atlantic {cfg['country']} ({cfg['mode']})",
                "duty_mode": cfg.get("duty", "EXTRA"),
                "rate_per_kg": matched_rate,
                "base_rate": base,
                "awb_fee": awb_fee,
                "estimated_days": "4-7 Business Days",
            }

    # USA Premium Ground (Duty Paid / No Tariff)
    if clean in ("usa", "united states", "us", "united states of america"):
        cfg = ATLANTIC_RATES["USA_GROUND"]
        rates = cfg["slabs"]
        sorted_brackets = sorted(rates.keys())
        matched_rate = rates[sorted_brackets[0]]
        for b in sorted_brackets:
            if w >= b:
                matched_rate = rates[b]
        base = round(w * matched_rate, 2)
        return {
            "carrier": "Atlantic",
            "service_name": "Atlantic USA Premium Ground (Duty Paid)",
            "duty_mode": "INCLUDED",
            "rate_per_kg": matched_rate,
            "base_rate": base,
            "awb_fee": 100.0,
            "estimated_days": "5-8 Business Days",
        }

    return None


# Carrier-specific fuel surcharge rates
CARRIER_FUEL_PERCENT = {
    "DHL": 0.0,       # Published rates are All-In (fuel already included)
    "ATLANTIC": 0.0,  # Gross rates have fuel included
    "FEDEX": 24.5,    # FedEx dynamic fuel surcharge
    "UPS": 26.0,      # UPS dynamic fuel surcharge
    "ARAMEX": 22.0,   # Aramex dynamic fuel surcharge
    "DPD": 18.0,      # DPD Europe fuel surcharge
}
