"""
Authoritative Postal / ZIP Code Verification & Remote Area Detection Service.

Validates destination country postal code format according to official ISO standards
and determines whether destination postal codes belong to remote/out-of-area delivery zones.
"""
import re
from typing import Dict, Any, Optional

# Remote postal prefix patterns by country
REMOTE_POSTAL_RULES: Dict[str, list] = {
    "united kingdom": [
        # Scottish Highlands & Islands, Channel Islands, Isle of Man, Scilly
        r"^(IV|HS|KA27|KA28|KW|PA20|PA21|PA22|PA23|PA24|PA25|PA26|PA27|PA28|PA29|PA30|PA31|PA32|PA33|PA34|PA35|PA36|PA37|PA38|PA39|PA40|PA41|PA42|PA43|PA44|PA45|PA46|PA47|PA48|PA49|PA60|PA61|PA62|PA63|PA64|PA65|PA66|PA67|PA68|PA69|PA70|PA71|PA72|PA73|PA74|PA75|PA76|PA77|PA78|PH17|PH18|PH19|PH20|PH21|PH22|PH23|PH24|PH25|PH26|PH30|PH31|PH32|PH33|PH34|PH35|PH36|PH37|PH38|PH39|PH40|PH41|PH42|PH43|PH44|PH49|PH50|ZE|BT|GY|JE|IM|TR21|TR22|TR23|TR24|TR25)",
    ],
    "united states": [
        # Alaska (995-999), Hawaii (967-968), Puerto Rico (006-009), Guam (969), Virgin Islands (008)
        r"^(995|996|997|998|999|967|968|006|007|008|009|969)",
    ],
    "canada": [
        # Nunavut (X0A-X0C), Northwest Territories (X0E-X0G), Yukon (Y0A-Y0B), Northern QC/ON/NL
        r"^(X0A|X0B|X0C|X0E|X0G|Y0A|Y0B|A0P|A0R|G0G|J0M|P0L|P0V|R0B|S0J)",
    ],
    "australia": [
        # Northern Territory (0800-0899), Remote WA (6700-6799), Remote QLD (4800-4899)
        r"^(08\d\d|67\d\d|48\d\d|66\d\d|2898|2899|7255|7256|7257)",
    ],
    "germany": [
        # North Sea & Baltic Islands
        r"^(18565|25849|25859|25863|25869|25938|25946|25980|25992|25996|25999|26465|26474|26486|26548|26571|26579|26757)",
    ],
    "france": [
        # French Overseas Territories (DOM-TOM) & Corsica
        r"^(971|972|973|974|975|976|984|986|987|988|20\d\d\d)",
    ],
    "india": [
        # Remote Northeast, Ladakh, Andaman & Nicobar, Lakshadweep
        r"^(744\d\d\d|68255\d|194\d\d\d|79\d\d\d\d)",
    ],
}

# General Postal Code Format regex per country
POSTAL_FORMAT_RULES: Dict[str, dict] = {
    "united kingdom": {
        "pattern": r"^[A-Z]{1,2}[0-9][A-Z0-9]?\s?[0-9][A-Z]{2}$",
        "example": "SW1A 2AA or EC1A 1BB",
    },
    "united states": {
        "pattern": r"^\d{5}(-\d{4})?$",
        "example": "90210 or 10001-1234",
    },
    "canada": {
        "pattern": r"^[A-Z]\d[A-Z]\s?\d[A-Z]\d$",
        "example": "K1A 0B1",
    },
    "australia": {
        "pattern": r"^\d{4}$",
        "example": "2000 or 3000",
    },
    "germany": {
        "pattern": r"^\d{5}$",
        "example": "10115",
    },
    "france": {
        "pattern": r"^\d{5}$",
        "example": "75008",
    },
    "singapore": {
        "pattern": r"^\d{6}$",
        "example": "018956",
    },
    "united arab emirates": {
        "pattern": r"^(00000|\d{5}|N\/A|NA)?$",
        "example": "00000 or Emirate PO Box",
    },
    "saudi arabia": {
        "pattern": r"^\d{5}(-\d{4})?$",
        "example": "11564",
    },
    "india": {
        "pattern": r"^\d{6}$",
        "example": "600032 or 110001",
    },
    "japan": {
        "pattern": r"^\d{3}-\d{4}$|^\d{7}$",
        "example": "100-0001",
    },
    "netherlands": {
        "pattern": r"^\d{4}\s?[A-Z]{2}$",
        "example": "1012 JS",
    },
}

DEFAULT_REMOTE_SURCHARGE_INR = 1200.0


def verify_postal_code(country: str, postal_code: Optional[str]) -> Dict[str, Any]:
    """
    Authoritative validation of postal/ZIP code for a destination country.
    Returns validation status, remote area status, and applicable surcharge.
    """
    clean_country = (country or "").strip().lower()
    clean_postal = (postal_code or "").strip().upper()

    if not clean_postal:
        return {
            "is_valid": False,
            "is_remote": False,
            "country": country,
            "postal_code": "",
            "remote_surcharge": 0.0,
            "message": "Postal/ZIP code is required.",
            "error_code": "ZIP_REQUIRED",
        }

    # Format verification
    format_rule = POSTAL_FORMAT_RULES.get(clean_country)
    if format_rule:
        regex = format_rule["pattern"]
        if not re.match(regex, clean_postal, re.IGNORECASE):
            return {
                "is_valid": False,
                "is_remote": False,
                "country": country,
                "postal_code": clean_postal,
                "remote_surcharge": 0.0,
                "message": f"Invalid Postal/ZIP code format for {country}. Expected format e.g. {format_rule['example']}.",
                "error_code": "INVALID_ZIP_FORMAT",
            }
    else:
        # Generic alphanumeric fallback check (3 to 10 chars)
        if not (2 <= len(clean_postal) <= 12 and re.match(r"^[A-Z0-9\s\-]+$", clean_postal)):
            return {
                "is_valid": False,
                "is_remote": False,
                "country": country,
                "postal_code": clean_postal,
                "remote_surcharge": 0.0,
                "message": f"Postal/ZIP code contains invalid characters.",
                "error_code": "INVALID_ZIP_FORMAT",
            }

    # Remote Area Check
    is_remote = False

    # 1. Specialized Country Logic for United States (Alaska, Hawaii, Puerto Rico, Guam, USVI)
    if clean_country in ("united states", "us", "usa", "united states of america"):
        m = re.match(r"^(\d{5})", clean_postal)
        if m:
            zip_val = int(m.group(1))
            is_ak = 99501 <= zip_val <= 99950  # Alaska
            is_hi = (96701 <= zip_val <= 96898) or zip_val == 96799  # Hawaii & American Samoa
            is_pr = (601 <= zip_val <= 795) or (901 <= zip_val <= 990)  # Puerto Rico
            is_vi = 801 <= zip_val <= 851  # US Virgin Islands
            is_gu = 96910 <= zip_val <= 96932  # Guam
            is_mp = 96950 <= zip_val <= 96952  # Northern Mariana Islands
            is_remote = is_ak or is_hi or is_pr or is_vi or is_gu or is_mp
    else:
        # General regex rule evaluation for other countries
        remote_rules = REMOTE_POSTAL_RULES.get(clean_country, [])
        for rule in remote_rules:
            # Strip spaces for matching
            normalized = clean_postal.replace(" ", "")
            if re.search(rule, normalized, re.IGNORECASE):
                is_remote = True
                break

    surcharge = DEFAULT_REMOTE_SURCHARGE_INR if is_remote else 0.0
    status_label = "REMOTE" if is_remote else "NON-REMOTE"
    message = (
        f"Remote area delivery location verified. Remote area surcharge of ₹{surcharge:,.2f} applied."
        if is_remote
        else f"Standard serviceable destination ({status_label})."
    )

    return {
        "is_valid": True,
        "is_remote": is_remote,
        "country": country,
        "postal_code": clean_postal,
        "remote_surcharge": surcharge,
        "status_label": status_label,
        "message": message,
        "error_code": None,
    }
