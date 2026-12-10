"""Authoritative UniEx Country, Alias, ISO-2 Code & International Shipping Lane Registry.

Single source of truth shared across:
- Customer AI extractor, validator, and orchestrator
- Customer Booking & Pricing UI (/api/booking-assistant/countries)
- Authoritative Pricing & Partner Rate Engine
- Admin Profit & Routing Decision Agent
- Shipment, Order, and CRM Lead persistence
"""
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Set, Tuple
import re


@dataclass(frozen=True)
class CountryEntry:
    code: str
    name: str
    flag: str
    region: str
    currency: str
    aliases: Tuple[str, ...]
    postal_example: str
    supported_origin: bool = True
    supported_destination: bool = True
    popular: bool = False


CANONICAL_COUNTRY_REGISTRY: Tuple[CountryEntry, ...] = (
    CountryEntry("IN", "India", "🇮🇳", "South Asia", "INR", ("india", "in", "ind", "bharat"), "411001", True, True, True),
    CountryEntry("US", "United States", "🇺🇸", "Americas", "USD", ("united states", "usa", "us", "u.s.", "u.s.a.", "america", "united states of america"), "10001", True, True, True),
    CountryEntry("GB", "United Kingdom", "🇬🇧", "Europe", "GBP", ("united kingdom", "uk", "u.k.", "gb", "great britain", "england", "scotland", "wales", "northern ireland"), "SW1A 2AA", True, True, True),
    CountryEntry("AE", "United Arab Emirates", "🇦🇪", "Middle East", "AED", ("united arab emirates", "uae", "u.a.e.", "ae", "dubai", "abu dhabi", "sharjah", "emirates"), "00000", True, True, True),
    CountryEntry("DE", "Germany", "🇩🇪", "Europe", "EUR", ("germany", "de", "deutschland"), "10115", True, True, True),
    CountryEntry("CA", "Canada", "🇨🇦", "Americas", "CAD", ("canada", "ca"), "M5V 2T6", True, True, True),
    CountryEntry("AU", "Australia", "🇦🇺", "Asia Pacific", "AUD", ("australia", "au", "aus", "oz"), "2000", True, True, True),
    CountryEntry("SG", "Singapore", "🇸🇬", "Asia Pacific", "SGD", ("singapore", "sg"), "018989", True, True, True),
    CountryEntry("SA", "Saudi Arabia", "🇸🇦", "Middle East", "SAR", ("saudi arabia", "sa", "ksa"), "11564", True, True, True),
    CountryEntry("FR", "France", "🇫🇷", "Europe", "EUR", ("france", "fr"), "75001", True, True, True),
    CountryEntry("NL", "Netherlands", "🇳🇱", "Europe", "EUR", ("netherlands", "nl", "holland"), "1011AB", True, True, False),
    CountryEntry("IT", "Italy", "🇮🇹", "Europe", "EUR", ("italy", "it", "italia"), "00100", True, True, False),
    CountryEntry("ES", "Spain", "🇪🇸", "Europe", "EUR", ("spain", "es", "espana"), "28001", True, True, False),
    CountryEntry("CH", "Switzerland", "🇨🇭", "Europe", "CHF", ("switzerland", "ch", "helvetia"), "8001", True, True, False),
    CountryEntry("JP", "Japan", "🇯🇵", "Asia Pacific", "JPY", ("japan", "jp", "nippon"), "100-0001", True, True, False),
    CountryEntry("NZ", "New Zealand", "🇳🇿", "Asia Pacific", "NZD", ("new zealand", "nz"), "1010", True, True, True),
    CountryEntry("MY", "Malaysia", "🇲🇾", "Asia Pacific", "MYR", ("malaysia", "my"), "50000", True, True, True),
    CountryEntry("QA", "Qatar", "🇶🇦", "Middle East", "QAR", ("qatar", "qa"), "00000", True, True, True),
    CountryEntry("KW", "Kuwait", "🇰🇼", "Middle East", "KWD", ("kuwait", "kw"), "13001", True, True, False),
    CountryEntry("OM", "Oman", "🇴🇲", "Middle East", "OMR", ("oman", "om"), "100", True, True, False),
    CountryEntry("BH", "Bahrain", "🇧🇭", "Middle East", "BHD", ("bahrain", "bh"), "301", True, True, False),
    CountryEntry("IE", "Ireland", "🇮🇪", "Europe", "EUR", ("ireland", "ie", "eire"), "D01 F5P2", True, True, False),
    CountryEntry("SE", "Sweden", "🇸🇪", "Europe", "SEK", ("sweden", "se"), "11122", True, True, False),
    CountryEntry("DK", "Denmark", "🇩🇰", "Europe", "DKK", ("denmark", "dk"), "1050", True, True, False),
    CountryEntry("NO", "Norway", "🇳🇴", "Europe", "NOK", ("norway", "no"), "0150", True, True, False),
    CountryEntry("FI", "Finland", "🇫🇮", "Europe", "EUR", ("finland", "fi"), "00100", True, True, False),
    CountryEntry("BE", "Belgium", "🇧🇪", "Europe", "EUR", ("belgium", "be"), "1000", True, True, False),
    CountryEntry("AT", "Austria", "🇦🇹", "Europe", "EUR", ("austria", "at"), "1010", True, True, False),
    CountryEntry("PL", "Poland", "🇵🇱", "Europe", "PLN", ("poland", "pl"), "00-001", True, True, False),
    CountryEntry("PT", "Portugal", "🇵🇹", "Europe", "EUR", ("portugal", "pt"), "1000-001", True, True, False),
    CountryEntry("HK", "Hong Kong", "🇭🇰", "Asia Pacific", "HKD", ("hong kong", "hk"), "999077", True, True, False),
    CountryEntry("KR", "South Korea", "🇰🇷", "Asia Pacific", "KRW", ("south korea", "kr", "korea", "republic of korea"), "04524", True, True, False),
    CountryEntry("CN", "China", "🇨🇳", "Asia Pacific", "CNY", ("china", "cn"), "100000", True, True, False),
    CountryEntry("TH", "Thailand", "🇹🇭", "Asia Pacific", "THB", ("thailand", "th"), "10100", True, True, False),
    CountryEntry("PH", "Philippines", "🇵🇭", "Asia Pacific", "PHP", ("philippines", "ph"), "1000", True, True, False),
    CountryEntry("ID", "Indonesia", "🇮🇩", "Asia Pacific", "IDR", ("indonesia", "id"), "10110", True, True, False),
    CountryEntry("VN", "Vietnam", "🇻🇳", "Asia Pacific", "VND", ("vietnam", "vn"), "100000", True, True, False),
    CountryEntry("ZA", "South Africa", "🇿🇦", "Africa", "ZAR", ("south africa", "za", "rsa"), "2000", True, True, False),
    CountryEntry("KE", "Kenya", "🇰🇪", "Africa", "KES", ("kenya", "ke"), "00100", True, True, False),
    CountryEntry("NG", "Nigeria", "🇳🇬", "Africa", "NGN", ("nigeria", "ng"), "100001", True, True, False),
    CountryEntry("MU", "Mauritius", "🇲🇺", "Africa", "MUR", ("mauritius", "mu"), "11101", False, True, False),
    CountryEntry("LK", "Sri Lanka", "🇱🇰", "South Asia", "LKR", ("sri lanka", "lk"), "00100", False, True, False),
    CountryEntry("BD", "Bangladesh", "🇧🇩", "South Asia", "BDT", ("bangladesh", "bd"), "1000", False, True, False),
    CountryEntry("NP", "Nepal", "🇳🇵", "South Asia", "NPR", ("nepal", "np"), "44600", False, True, False),
    CountryEntry("MV", "Maldives", "🇲🇻", "South Asia", "MVR", ("maldives", "mv"), "20026", False, True, False),
    CountryEntry("BR", "Brazil", "🇧🇷", "Americas", "BRL", ("brazil", "br", "brasil"), "01000-000", True, True, False),
    CountryEntry("MX", "Mexico", "🇲🇽", "Americas", "MXN", ("mexico", "mx"), "01000", True, True, False),
    CountryEntry("EG", "Egypt", "🇪🇬", "Middle East", "EGP", ("egypt", "eg"), "11511", True, True, False),
    CountryEntry("TR", "Turkey", "🇹🇷", "Europe", "TRY", ("turkey", "tr", "turkiye"), "34000", True, True, False),
    CountryEntry("GR", "Greece", "🇬🇷", "Europe", "EUR", ("greece", "gr"), "10431", True, True, False),
    CountryEntry("IL", "Israel", "🇮🇱", "Middle East", "ILS", ("israel", "il"), "61000", True, True, False),
)

# Sanctioned / non-serviced jurisdictions that must always be rejected clearly
RESTRICTED_SANCTIONED_COUNTRIES: Dict[str, Tuple[str, str]] = {
    "north korea": ("KP", "North Korea"),
    "kp": ("KP", "North Korea"),
    "dprk": ("KP", "North Korea"),
    "iran": ("IR", "Iran"),
    "ir": ("IR", "Iran"),
    "syria": ("SY", "Syria"),
    "sy": ("SY", "Syria"),
    "antarctica": ("AQ", "Antarctica"),
    "aq": ("AQ", "Antarctica"),
}

# Explicit international cross-border origin -> supported destinations hubs.
# India ("IN") services all supported destination countries; Tier-1/Tier-2 international
# origin hubs service cross-border corridors via global express networks (DHL/FedEx/UPS/Aramex).
GLOBAL_PICKUP_ORIGINS: Set[str] = {
    "IN", "US", "GB", "AE", "DE", "CA", "AU", "SG", "FR", "NL", "IT", "ES",
    "CH", "JP", "NZ", "MY", "QA", "KW", "OM", "BH", "IE", "SE", "DK", "NO",
    "FI", "BE", "AT", "PL", "PT", "HK", "KR", "CN", "TH", "PH", "ID", "VN",
    "ZA", "KE", "NG", "BR", "MX", "EG", "TR", "GR", "IL", "SA",
}

# Countries supported as destinations only (no automated courier pickup orchestration)
DESTINATION_ONLY_CODES: Set[str] = {"MU", "LK", "BD", "NP", "MV"}

# Corridor tariff & carrier profile multiplier relative to baseline express matrix
# Ensures distinct origin-to-destination shipping lanes never share identical costs/decisions.
ORIGIN_TARIFF_FACTORS: Dict[str, float] = {
    "IN": 1.00,   # Exact baseline (preserves existing India export rate cards verbatim)
    "US": 1.28,   # North America outbound network tariff
    "GB": 1.18,   # UK outbound express tariff
    "AE": 0.94,   # UAE / Dubai gateway tariff
    "DE": 1.15,   # Central EU Frankfurt gateway tariff
    "CA": 1.26,
    "AU": 1.32,
    "SG": 1.06,
    "SA": 0.98,
    "FR": 1.16,
    "JP": 1.24,
}

# Approximate regional distance tier for distinct corridor scoring when origin != "IN"
REGION_DISTANCE_FACTOR: Dict[Tuple[str, str], float] = {
    ("Americas", "Europe"): 1.08,
    ("Americas", "South Asia"): 1.22,
    ("Americas", "Middle East"): 1.18,
    ("Americas", "Asia Pacific"): 1.20,
    ("Europe", "Americas"): 1.10,
    ("Europe", "Asia Pacific"): 1.24,
    ("Europe", "South Asia"): 1.12,
    ("Europe", "Middle East"): 0.98,
    ("Middle East", "South Asia"): 0.86,
    ("Middle East", "Europe"): 0.96,
    ("Middle East", "Americas"): 1.16,
    ("Middle East", "Asia Pacific"): 1.05,
    ("Asia Pacific", "Europe"): 1.22,
    ("Asia Pacific", "Americas"): 1.18,
    ("Asia Pacific", "South Asia"): 0.95,
}

_BY_CODE: Dict[str, CountryEntry] = {c.code: c for c in CANONICAL_COUNTRY_REGISTRY}
_BY_NAME_OR_ALIAS: Dict[str, CountryEntry] = {}
for _entry in CANONICAL_COUNTRY_REGISTRY:
    _BY_NAME_OR_ALIAS[_entry.name.lower()] = _entry
    _BY_NAME_OR_ALIAS[_entry.code.lower()] = _entry
    for _al in _entry.aliases:
        _BY_NAME_OR_ALIAS[_al.lower()] = _entry


def resolve_country(raw: Optional[str]) -> Optional[CountryEntry]:
    """Resolve country name, ISO-2 code, or common alias into CountryEntry."""
    if not raw or not str(raw).strip():
        return None
    s = re.sub(r"\s+", " ", str(raw).strip()).lower()
    if s in _BY_NAME_OR_ALIAS:
        return _BY_NAME_OR_ALIAS[s]
    # Handle strings like "United Kingdom (GB)"
    m = re.match(r"^(.+?)\s*\(([a-z]{2,3})\)$", s)
    if m:
        return _BY_NAME_OR_ALIAS.get(m.group(2)) or _BY_NAME_OR_ALIAS.get(m.group(1).strip())
    return None


def normalize_country_pair(raw: Optional[str]) -> Tuple[Optional[str], Optional[str]]:
    """Return (iso2_code, canonical_name) for any country string."""
    if not raw or not str(raw).strip():
        return None, None
    s = re.sub(r"\s+", " ", str(raw).strip()).lower()
    if s in RESTRICTED_SANCTIONED_COUNTRIES:
        return RESTRICTED_SANCTIONED_COUNTRIES[s]
    entry = resolve_country(raw)
    if entry:
        return entry.code, entry.name
    return None, None


def get_country_code(raw: Optional[str]) -> Optional[str]:
    code, _ = normalize_country_pair(raw)
    return code


def validate_shipping_lane(
    origin_raw: Optional[str],
    destination_raw: Optional[str],
) -> Dict[str, Any]:
    """Validate an explicit (origin_country, destination_country) shipping corridor."""
    orig_code, orig_name = normalize_country_pair(origin_raw)
    dest_code, dest_name = normalize_country_pair(destination_raw)

    if not origin_raw or not str(origin_raw).strip():
        return {
            "is_valid": False,
            "origin_country_code": None,
            "origin_country_name": None,
            "destination_country_code": dest_code,
            "destination_country_name": dest_name,
            "error_field": "origin_country",
            "reason": "Origin country is required before checking route eligibility.",
        }

    if orig_code is None:
        return {
            "is_valid": False,
            "origin_country_code": None,
            "origin_country_name": None,
            "destination_country_code": dest_code,
            "destination_country_name": dest_name,
            "error_field": "origin_country",
            "reason": f"Origin country '{origin_raw}' is not recognized as a supported UniEx pickup country.",
        }

    if orig_code in ("KP", "IR", "SY", "AQ"):
        return {
            "is_valid": False,
            "origin_country_code": orig_code,
            "origin_country_name": orig_name,
            "destination_country_code": dest_code,
            "destination_country_name": dest_name,
            "error_field": "origin_country",
            "reason": f"Shipments originating from {orig_name} ({orig_code}) are restricted and unsupported.",
        }

    if orig_code in DESTINATION_ONLY_CODES or orig_code not in GLOBAL_PICKUP_ORIGINS:
        return {
            "is_valid": False,
            "origin_country_code": orig_code,
            "origin_country_name": orig_name,
            "destination_country_code": dest_code,
            "destination_country_name": dest_name,
            "error_field": "origin_country",
            "reason": f"International courier pickup from {orig_name} ({orig_code}) is not supported at this time.",
        }

    if not destination_raw or not str(destination_raw).strip():
        return {
            "is_valid": False,
            "origin_country_code": orig_code,
            "origin_country_name": orig_name,
            "destination_country_code": None,
            "destination_country_name": None,
            "error_field": "destination_country",
            "reason": "Destination country is required before checking route eligibility.",
        }

    if dest_code is None:
        return {
            "is_valid": False,
            "origin_country_code": orig_code,
            "origin_country_name": orig_name,
            "destination_country_code": None,
            "destination_country_name": None,
            "error_field": "destination_country",
            "reason": f"Destination country '{destination_raw}' is not supported by UniEx courier networks.",
        }

    if dest_code in ("KP", "IR", "SY", "AQ"):
        return {
            "is_valid": False,
            "origin_country_code": orig_code,
            "origin_country_name": orig_name,
            "destination_country_code": dest_code,
            "destination_country_name": dest_name,
            "error_field": "destination_country",
            "reason": f"Shipments to {dest_name} ({dest_code}) are restricted due to international embargoes.",
        }

    if orig_code == dest_code:
        return {
            "is_valid": False,
            "origin_country_code": orig_code,
            "origin_country_name": orig_name,
            "destination_country_code": dest_code,
            "destination_country_name": dest_name,
            "error_field": "destination_country",
            "reason": f"Domestic same-country shipping within {orig_name} is not supported; please choose a different destination country.",
        }

    # Additional route-combination guard: non-India secondary origins can ship to major hubs / India / US / EU / ME / APAC
    # (prevents minor-origin to minor-destination unserviced edge pairs)
    orig_entry = _BY_CODE.get(orig_code)
    dest_entry = _BY_CODE.get(dest_code)
    if not orig_entry or not dest_entry or not orig_entry.supported_origin or not dest_entry.supported_destination:
        return {
            "is_valid": False,
            "origin_country_code": orig_code,
            "origin_country_name": orig_name,
            "destination_country_code": dest_code,
            "destination_country_name": dest_name,
            "error_field": "destination_country",
            "reason": f"Route {orig_name} -> {dest_name} is currently unsupported.",
        }

    # Destination-only countries (Nepal/Bangladesh/Maldives/Sri Lanka/Mauritius) cannot receive from Brazil/Mexico
    if dest_code in DESTINATION_ONLY_CODES and orig_code in ("BR", "MX", "NG", "KE"):
        return {
            "is_valid": False,
            "origin_country_code": orig_code,
            "origin_country_name": orig_name,
            "destination_country_code": dest_code,
            "destination_country_name": dest_name,
            "error_field": "destination_country",
            "reason": f"Direct international lane from {orig_name} to {dest_name} has no active carrier coverage.",
        }

    return {
        "is_valid": True,
        "origin_country_code": orig_code,
        "origin_country_name": orig_name,
        "destination_country_code": dest_code,
        "destination_country_name": dest_name,
        "error_field": None,
        "reason": None,
        "lane_code": f"{orig_code}-{dest_code}",
    }


def eligible_couriers_for_lane(origin_code: str, destination_code: str) -> Set[str]:
    """Return allowed carrier names for an explicit origin -> destination corridor."""
    if origin_code == "IN":
        return {"DHL", "FedEx", "UPS", "Aramex", "Atlantic", "UniEx Special"}

    # Atlantic operates India-outbound corridors only
    allowed = {"DHL", "FedEx", "UPS"}
    aramex_hubs = {"IN", "AE", "SA", "QA", "KW", "OM", "BH", "EG", "GB", "DE", "FR", "SG", "MY", "ZA", "KE", "NG"}
    if origin_code in aramex_hubs or destination_code in aramex_hubs:
        allowed.add("Aramex")
    return allowed


def lane_pricing_factor(origin_code: str, destination_code: str) -> float:
    """Deterministic corridor factor separating non-India origins from India baseline."""
    if origin_code == "IN":
        return 1.0
    o_entry = _BY_CODE.get(origin_code)
    d_entry = _BY_CODE.get(destination_code)
    orig_factor = ORIGIN_TARIFF_FACTORS.get(origin_code, 1.12)
    dist_factor = 1.05
    if o_entry and d_entry:
        if o_entry.region == d_entry.region:
            dist_factor = 0.78
        else:
            dist_factor = REGION_DISTANCE_FACTOR.get((o_entry.region, d_entry.region), 1.08)
    return round(orig_factor * dist_factor, 4)


def list_countries_public() -> List[Dict[str, Any]]:
    return [
        {
            "code": c.code,
            "name": c.name,
            "flag": c.flag,
            "region": c.region,
            "currency": c.currency,
            "aliases": list(c.aliases),
            "postal_example": c.postal_example,
            "supported_origin": c.supported_origin,
            "supported_destination": c.supported_destination,
            "popular": c.popular,
        }
        for c in CANONICAL_COUNTRY_REGISTRY
    ]
