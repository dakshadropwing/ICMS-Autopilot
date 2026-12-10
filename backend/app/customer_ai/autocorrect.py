"""Deterministic Spelling Autocorrection & Field Normalization for Customer Booking AI.

Design rules:
1. Safe text fields ONLY: Indian states, countries, cities, common street suffixes,
   item descriptions, and whitespace/casing normalization on person names.
2. NEVER silently mutate structured identifiers: phone numbers, PIN/ZIP codes,
   weights, dimensions, declared values, coupon codes, or email addresses.
3. Email domain typos produce a read-only suggestion hint (``Did you mean ...?``)
   so validation rejects the malformed email cleanly without guessing.
4. Every semantic correction returns a structured record ``{field, original, corrected, note}``
   for transparent surfacing in chat replies and UI chips.
"""
import difflib
import re
from typing import Any, Dict, List, Optional, Tuple

from app.core.country_registry import (
    CANONICAL_COUNTRY_REGISTRY,
    RESTRICTED_SANCTIONED_COUNTRIES,
    normalize_country_pair,
)

# Canonical 28 States + 8 Union Territories matching frontend apps/unified-portal/src/lib/pincode.ts
INDIAN_STATES: Tuple[str, ...] = (
    "Andhra Pradesh",
    "Arunachal Pradesh",
    "Assam",
    "Bihar",
    "Chhattisgarh",
    "Goa",
    "Gujarat",
    "Haryana",
    "Himachal Pradesh",
    "Jharkhand",
    "Karnataka",
    "Kerala",
    "Madhya Pradesh",
    "Maharashtra",
    "Manipur",
    "Meghalaya",
    "Mizoram",
    "Nagaland",
    "Odisha",
    "Punjab",
    "Rajasthan",
    "Sikkim",
    "Tamil Nadu",
    "Telangana",
    "Tripura",
    "Uttar Pradesh",
    "Uttarakhand",
    "West Bengal",
    "Andaman and Nicobar Islands",
    "Chandigarh",
    "Dadra and Nagar Haveli and Daman and Diu",
    "Delhi",
    "Jammu and Kashmir",
    "Ladakh",
    "Lakshadweep",
    "Puducherry",
)


def normalize_state_key(value: str) -> str:
    return re.sub(r"[^a-z]", "", (value or "").strip().lower())


STATE_ALIASES: Dict[str, str] = {
    "orissa": "Odisha",
    "pondicherry": "Puducherry",
    "uttaranchal": "Uttarakhand",
    "nctofdelhi": "Delhi",
    "newdelhi": "Delhi",
    "ap": "Andhra Pradesh",
    "ar": "Arunachal Pradesh",
    "as": "Assam",
    "br": "Bihar",
    "ct": "Chhattisgarh",
    "cg": "Chhattisgarh",
    "ga": "Goa",
    "gj": "Gujarat",
    "hr": "Haryana",
    "hp": "Himachal Pradesh",
    "jh": "Jharkhand",
    "ka": "Karnataka",
    "kl": "Kerala",
    "mp": "Madhya Pradesh",
    "mh": "Maharashtra",
    "mn": "Manipur",
    "ml": "Meghalaya",
    "mz": "Mizoram",
    "nl": "Nagaland",
    "or": "Odisha",
    "pb": "Punjab",
    "rj": "Rajasthan",
    "sk": "Sikkim",
    "tn": "Tamil Nadu",
    "ts": "Telangana",
    "tg": "Telangana",
    "tr": "Tripura",
    "up": "Uttar Pradesh",
    "uk": "Uttarakhand",
    "ut": "Uttarakhand",
    "wb": "West Bengal",
    "an": "Andaman and Nicobar Islands",
    "ch": "Chandigarh",
    "dn": "Dadra and Nagar Haveli and Daman and Diu",
    "dd": "Dadra and Nagar Haveli and Daman and Diu",
    "dl": "Delhi",
    "jk": "Jammu and Kashmir",
    "la": "Ladakh",
    "ld": "Lakshadweep",
    "py": "Puducherry",
}

_STATE_KEY_TO_CANONICAL: Dict[str, str] = {normalize_state_key(s): s for s in INDIAN_STATES}

# Placeholder / junk words rejected in city, name, and address validation (aligned with pincode.ts)
INVALID_PLACEHOLDER_WORDS = frozenset({
    "na", "n/a", "none", "null", "nil", "test", "testing", "abc", "xyz", "asdf",
    "qwerty", "city", "town", "village", "state", "india", "pincode", "zip",
    "zipcode", "address", "street", "name", "unknown", "dummy", "sample",
    "idk", "whatever", "nothing", "nope", "xxx", "yyy", "zzz", "123", "1234",
})

COUNTRY_DIAL_CODE: Dict[str, str] = {
    "Australia": "+61",
    "Austria": "+43",
    "Bahrain": "+973",
    "Bangladesh": "+880",
    "Belgium": "+32",
    "Canada": "+1",
    "Denmark": "+45",
    "Finland": "+358",
    "France": "+33",
    "Germany": "+49",
    "Hong Kong": "+852",
    "Indonesia": "+62",
    "Ireland": "+353",
    "Italy": "+39",
    "Japan": "+81",
    "Kuwait": "+965",
    "Malaysia": "+60",
    "Maldives": "+960",
    "Mauritius": "+230",
    "Nepal": "+977",
    "Netherlands": "+31",
    "New Zealand": "+64",
    "Norway": "+47",
    "Oman": "+968",
    "Philippines": "+63",
    "Poland": "+48",
    "Portugal": "+351",
    "Qatar": "+974",
    "Saudi Arabia": "+966",
    "Singapore": "+65",
    "South Africa": "+27",
    "South Korea": "+82",
    "Spain": "+34",
    "Sri Lanka": "+94",
    "Sweden": "+46",
    "Switzerland": "+41",
    "Thailand": "+66",
    "United Arab Emirates": "+971",
    "United Kingdom": "+44",
    "United States": "+1",
    "Vietnam": "+84",
}

CANONICAL_INDIAN_CITIES: Tuple[str, ...] = (
    "Mumbai", "Delhi", "New Delhi", "Bengaluru", "Hyderabad", "Chennai",
    "Kolkata", "Pune", "Ahmedabad", "Jaipur", "Surat", "Lucknow", "Kanpur",
    "Nagpur", "Indore", "Thane", "Bhopal", "Visakhapatnam", "Patna",
    "Vadodara", "Ghaziabad", "Ludhiana", "Agra", "Nashik", "Faridabad",
    "Meerut", "Rajkot", "Varanasi", "Srinagar", "Aurangabad", "Dhanbad",
    "Amritsar", "Navi Mumbai", "Allahabad", "Prayagraj", "Ranchi", "Howrah",
    "Coimbatore", "Jabalpur", "Gwalior", "Vijayawada", "Jodhpur", "Madurai",
    "Raipur", "Kota", "Chandigarh", "Guwahati", "Solapur", "Hubballi",
    "Tiruchirappalli", "Bareilly", "Mysuru", "Tiruppur", "Gurugram", "Noida",
    "Kochi", "Thiruvananthapuram", "Mangaluru", "Bhubaneswar", "Salem",
    "Dehradun", "Udaipur", "Kozhikode",
)

CANONICAL_GLOBAL_CITIES: Tuple[str, ...] = (
    "London", "Manchester", "Birmingham", "Leeds", "Glasgow", "Edinburgh",
    "Liverpool", "Bristol", "New York", "Los Angeles", "Chicago", "Houston",
    "Phoenix", "Philadelphia", "San Antonio", "San Diego", "Dallas",
    "San Jose", "San Francisco", "Seattle", "Austin", "Boston", "Miami",
    "Atlanta", "Toronto", "Vancouver", "Montreal", "Calgary", "Ottawa",
    "Dubai", "Abu Dhabi", "Sharjah", "Singapore", "Sydney", "Melbourne",
    "Brisbane", "Perth", "Adelaide", "Berlin", "Munich", "Frankfurt",
    "Hamburg", "Paris", "Lyon", "Amsterdam", "Rotterdam", "Zurich",
    "Geneva", "Tokyo", "Osaka", "Doha", "Riyadh", "Jeddah", "Kuwait City",
    "Muscat", "Manama", "Kuala Lumpur", "Auckland", "Wellington", "Dublin",
    "Madrid", "Barcelona", "Rome", "Milan", "Hong Kong", "Seoul", "Bangkok",
)

CITY_TYPO_ALIASES: Dict[str, str] = {
    "banglore": "Bengaluru",
    "bangaluru": "Bengaluru",
    "bengluru": "Bengaluru",
    "bengalor": "Bengaluru",
    "hydrabad": "Hyderabad",
    "hyderbad": "Hyderabad",
    "chenai": "Chennai",
    "chennaii": "Chennai",
    "mumabi": "Mumbai",
    "mumbay": "Mumbai",
    "delhhi": "Delhi",
    "dilli": "Delhi",
    "kolkatta": "Kolkata",
    "calcuta": "Kolkata",
    "punee": "Pune",
    "poona": "Pune",
    "ahmadabad": "Ahmedabad",
    "ahemadabad": "Ahmedabad",
    "ahemdabad": "Ahmedabad",
    "cochin": "Kochi",
    "trivandrum": "Thiruvananthapuram",
    "gurgaon": "Gurugram",
    "mysore": "Mysuru",
    "mangalore": "Mangaluru",
    "londan": "London",
    "londo": "London",
    "new yorck": "New York",
    "newyrok": "New York",
    "ny": "New York",
    "singpore": "Singapore",
    "singapur": "Singapore",
    "dubay": "Dubai",
    "dubia": "Dubai",
    "toranto": "Toronto",
    "sydny": "Sydney",
    "sidney": "Sydney",
    "melborn": "Melbourne",
    "chicgo": "Chicago",
    "manchestr": "Manchester",
    "birmigham": "Birmingham",
    "frankfut": "Frankfurt",
    "berln": "Berlin",
    "amsterdm": "Amsterdam",
    "tokiyo": "Tokyo",
}

COMMON_STREET_TYPOS: Dict[str, str] = {
    "streat": "Street",
    "strret": "Street",
    "stret": "Street",
    "avenu": "Avenue",
    "avnue": "Avenue",
    "appartment": "Apartment",
    "aprtment": "Apartment",
    "apartmnt": "Apartment",
    "builing": "Building",
    "bilding": "Building",
    "buiding": "Building",
    "raod": "Road",
    "roadd": "Road",
    "secter": "Sector",
    "sctor": "Sector",
    "colny": "Colony",
    "clony": "Colony",
    "flooer": "Floor",
    "flor": "Floor",
    "neer": "Near",
    "opposit": "Opposite",
    "oppsite": "Opposite",
    "behined": "Behind",
    "blck": "Block",
    "nagr": "Nagar",
    "layot": "Layout",
    "extention": "Extension",
    "banglore": "Bengaluru",
    "chenai": "Chennai",
    "hydrabad": "Hyderabad",
    "mumabi": "Mumbai",
    "maharastra": "Maharashtra",
    "karnatka": "Karnataka",
}

COMMON_ITEM_TYPOS: Dict[str, str] = {
    "documnts": "documents",
    "documnets": "documents",
    "docuemnts": "documents",
    "documnet": "document",
    "documetns": "documents",
    "clths": "clothes",
    "cloths": "clothes",
    "clothe": "clothes",
    "garmnts": "garments",
    "garmnets": "garments",
    "medcine": "medicine",
    "medcin": "medicine",
    "medecine": "medicine",
    "medicnes": "medicines",
    "medecines": "medicines",
    "pharmaceticals": "pharmaceuticals",
    "eletronics": "electronics",
    "electroncs": "electronics",
    "electornics": "electronics",
    "lapotp": "laptop",
    "lpatop": "laptop",
    "persnal": "personal",
    "personl": "personal",
    "batery": "battery",
    "battry": "battery",
    "baterry": "battery",
    "bateries": "batteries",
    "litium": "lithium",
    "lithum": "lithium",
    "perfum": "perfume",
    "perfms": "perfumes",
    "choclates": "chocolates",
    "choclate": "chocolate",
    "boks": "books",
    "boooks": "books",
    "spics": "spices",
    "speices": "spices",
    "jewelery": "jewelry",
    "jewellry": "jewelry",
    "cosmtics": "cosmetics",
    "accessores": "accessories",
    "certificte": "certificate",
    "certifcates": "certificates",
    "pasport": "passport",
}

EMAIL_DOMAIN_TYPOS: Dict[str, str] = {
    "gmial.com": "gmail.com",
    "gmal.com": "gmail.com",
    "gamil.com": "gmail.com",
    "gnail.com": "gmail.com",
    "gmail.co": "gmail.com",
    "gmai.com": "gmail.com",
    "yaho.com": "yahoo.com",
    "yahooo.com": "yahoo.com",
    "yhoo.com": "yahoo.com",
    "outlok.com": "outlook.com",
    "outllok.com": "outlook.com",
    "hotmal.com": "hotmail.com",
    "hotmial.com": "hotmail.com",
    "iclod.com": "icloud.com",
    "icoud.com": "icloud.com",
}


def _collapse_spaces(val: str) -> str:
    return re.sub(r"\s+", " ", (val or "").strip())


def check_email_typo_hint(email: Optional[str]) -> Optional[str]:
    """Return a non-mutating suggestion when email domain matches a common typo."""
    raw = (email or "").strip().lower()
    if "@" not in raw:
        return None
    local, domain = raw.rsplit("@", 1)
    if local and domain in EMAIL_DOMAIN_TYPOS:
        return f"Did you mean {local}@{EMAIL_DOMAIN_TYPOS[domain]}?"
    return None


def normalize_person_name(raw: str) -> Tuple[str, Optional[Dict[str, str]]]:
    cleaned = _collapse_spaces(raw)
    if not cleaned:
        return "", None
    # Title-case names entered all-lowercase or all-uppercase without inventing letters
    if cleaned.islower() or (cleaned.isupper() and len(cleaned) > 3):
        titled = " ".join(
            part.capitalize() if not part.startswith("Mc") else part
            for part in cleaned.split(" ")
        )
        if titled != cleaned:
            return titled, None  # Quiet formatting cleanup unless characters changed
    return cleaned, None


def autocorrect_indian_state(raw: str, *, field_name: str = "sender.state") -> Tuple[str, Optional[Dict[str, str]]]:
    cleaned = _collapse_spaces(raw)
    if not cleaned:
        return "", None
    key = normalize_state_key(cleaned)
    if key in _STATE_KEY_TO_CANONICAL:
        canon = _STATE_KEY_TO_CANONICAL[key]
        if cleaned.lower() != canon.lower():
            return canon, {
                "field": field_name,
                "original": cleaned,
                "corrected": canon,
                "note": f'Normalized state "{cleaned}" → "{canon}"',
            }
        return canon, None
    if key in STATE_ALIASES:
        canon = STATE_ALIASES[key]
        return canon, {
            "field": field_name,
            "original": cleaned,
            "corrected": canon,
            "note": f'Normalized state "{cleaned}" → "{canon}"',
        }
    if len(key) >= 4:
        matches = difflib.get_close_matches(key, list(_STATE_KEY_TO_CANONICAL.keys()), n=1, cutoff=0.78)
        if matches:
            canon = _STATE_KEY_TO_CANONICAL[matches[0]]
            return canon, {
                "field": field_name,
                "original": cleaned,
                "corrected": canon,
                "note": f'Corrected spelling "{cleaned}" → "{canon}"',
            }
    return cleaned, None


def autocorrect_country(raw: str, *, field_name: str = "package.destination_country") -> Tuple[str, Optional[Dict[str, str]]]:
    cleaned = _collapse_spaces(raw)
    if not cleaned:
        return "", None
    low = cleaned.lower()
    if low in RESTRICTED_SANCTIONED_COUNTRIES:
        return cleaned, None
    _, canonical = normalize_country_pair(cleaned)
    if canonical:
        return canonical, None
    # Safe fuzzy match against country names only when unambiguous and strictly alphabetic (>=4 chars)
    if len(cleaned) >= 4 and re.fullmatch(r"[A-Za-z\s.-]+", cleaned):
        names = [e.name for e in CANONICAL_COUNTRY_REGISTRY]
        by_low = {n.lower(): n for n in names}
        matches = difflib.get_close_matches(low, list(by_low.keys()), n=1, cutoff=0.82)
        if matches:
            canon = by_low[matches[0]]
            return canon, {
                "field": field_name,
                "original": cleaned,
                "corrected": canon,
                "note": f'Corrected country "{cleaned}" → "{canon}"',
            }
    return cleaned, None


def autocorrect_city(
    raw: str,
    *,
    country: Optional[str] = None,
    field_name: str = "city",
) -> Tuple[str, Optional[Dict[str, str]]]:
    cleaned = _collapse_spaces(raw)
    if not cleaned:
        return "", None
    low = cleaned.lower()
    if low in INVALID_PLACEHOLDER_WORDS or not re.fullmatch(r"[A-Za-z\s.'-]{2,60}", cleaned):
        return cleaned, None

    if low in CITY_TYPO_ALIASES:
        canon = CITY_TYPO_ALIASES[low]
        return canon, {
            "field": field_name,
            "original": cleaned,
            "corrected": canon,
            "note": f'Corrected city "{cleaned}" → "{canon}"',
        }

    is_india = (country or "").strip().lower() == "india"
    pool = CANONICAL_INDIAN_CITIES if is_india else (CANONICAL_INDIAN_CITIES + CANONICAL_GLOBAL_CITIES)
    exact_map = {c.lower(): c for c in pool}
    if low in exact_map:
        return exact_map[low], None

    if len(low) >= 4:
        matches = difflib.get_close_matches(low, list(exact_map.keys()), n=1, cutoff=0.83)
        if matches:
            canon = exact_map[matches[0]]
            return canon, {
                "field": field_name,
                "original": cleaned,
                "corrected": canon,
                "note": f'Corrected city "{cleaned}" → "{canon}"',
            }

    if cleaned.islower() or (cleaned.isupper() and len(cleaned) > 3):
        return " ".join(w.capitalize() for w in cleaned.split(" ")), None
    return cleaned, None


def _preserve_case_token(token: str, replacement: str) -> str:
    if token.isupper() and len(token) > 2:
        return replacement.upper()
    if token[0].isupper():
        return replacement[0].upper() + replacement[1:]
    return replacement


def _replace_safe_tokens(text: str, typo_map: Dict[str, str]) -> Tuple[str, bool]:
    changed = False

    def _sub(m: re.Match) -> str:
        nonlocal changed
        word = m.group(0)
        low = word.lower()
        rep = typo_map.get(low)
        if rep and rep.lower() != low:
            changed = True
            return _preserve_case_token(word, rep)
        return word

    updated = re.sub(r"\b[A-Za-z]{4,20}\b", _sub, text)
    return updated, changed


def autocorrect_street_address(raw: str, *, field_name: str = "address") -> Tuple[str, Optional[Dict[str, str]]]:
    cleaned = _collapse_spaces(raw)
    if not cleaned:
        return "", None
    updated, changed = _replace_safe_tokens(cleaned, COMMON_STREET_TYPOS)
    if changed and updated != cleaned:
        return updated, {
            "field": field_name,
            "original": cleaned,
            "corrected": updated,
            "note": f'Corrected address "{cleaned}" → "{updated}"',
        }
    return cleaned, None


def autocorrect_item_description(raw: str, *, field_name: str = "package.item_description") -> Tuple[str, Optional[Dict[str, str]]]:
    cleaned = _collapse_spaces(raw)
    if not cleaned:
        return "", None
    updated, changed = _replace_safe_tokens(cleaned, COMMON_ITEM_TYPOS)
    if changed and updated != cleaned:
        return updated, {
            "field": field_name,
            "original": cleaned,
            "corrected": updated,
            "note": f'Corrected item description "{cleaned}" → "{updated}"',
        }
    return cleaned, None


def normalize_extracted_fields(
    extracted: Dict[str, Any],
    *,
    origin_country: Optional[str] = "India",
    destination_country: Optional[str] = None,
) -> Tuple[Dict[str, Any], List[Dict[str, str]]]:
    """Apply safe autocorrections across extracted booking sections without mutating identifiers."""
    out = {
        "package_data": dict(extracted.get("package_data") or {}),
        "sender_data": dict(extracted.get("sender_data") or {}),
        "receiver_data": dict(extracted.get("receiver_data") or {}),
        "customs_data": dict(extracted.get("customs_data") or {}),
        "misc": dict(extracted.get("misc") or {}),
    }
    corrections: List[Dict[str, str]] = []

    pkg = out["package_data"]
    snd = out["sender_data"]
    rcv = out["receiver_data"]

    if pkg.get("origin_country"):
        c_val, corr = autocorrect_country(str(pkg["origin_country"]), field_name="package.origin_country")
        pkg["origin_country"] = c_val
        if corr:
            corrections.append(corr)
    if pkg.get("destination_country"):
        c_val, corr = autocorrect_country(str(pkg["destination_country"]), field_name="package.destination_country")
        pkg["destination_country"] = c_val
        if corr:
            corrections.append(corr)

    eff_origin = str(pkg.get("origin_country") or origin_country or "India")
    eff_dest = str(pkg.get("destination_country") or destination_country or "")

    if pkg.get("item_description"):
        raw_desc = str(pkg["item_description"])
        pkg.setdefault("raw_item_description", raw_desc)
        c_desc, corr = autocorrect_item_description(raw_desc, field_name="package.item_description")
        pkg["item_description"] = c_desc
        if corr:
            corrections.append(corr)

    if snd.get("full_name"):
        snd["full_name"], _ = normalize_person_name(str(snd["full_name"]))
    if snd.get("state"):
        snd["state"], corr = autocorrect_indian_state(str(snd["state"]), field_name="sender.state")
        if corr:
            corrections.append(corr)
    if snd.get("city"):
        snd["city"], corr = autocorrect_city(str(snd["city"]), country=eff_origin, field_name="sender.city")
        if corr:
            corrections.append(corr)
    if snd.get("address_line1"):
        snd["address_line1"], corr = autocorrect_street_address(str(snd["address_line1"]), field_name="sender.address_line1")
        if corr:
            corrections.append(corr)
    if snd.get("address_line2"):
        snd["address_line2"], corr = autocorrect_street_address(str(snd["address_line2"]), field_name="sender.address_line2")
        if corr:
            corrections.append(corr)

    if rcv.get("full_name"):
        rcv["full_name"], _ = normalize_person_name(str(rcv["full_name"]))
    if rcv.get("city"):
        rcv["city"], corr = autocorrect_city(str(rcv["city"]), country=eff_dest, field_name="receiver.city")
        if corr:
            corrections.append(corr)
    if rcv.get("state"):
        cleaned_st = _collapse_spaces(str(rcv["state"]))
        if cleaned_st.islower() and len(cleaned_st) > 2:
            cleaned_st = " ".join(w.capitalize() for w in cleaned_st.split(" "))
        rcv["state"] = cleaned_st
    if rcv.get("address"):
        rcv["address"], corr = autocorrect_street_address(str(rcv["address"]), field_name="receiver.address")
        if corr:
            corrections.append(corr)

    return out, corrections
