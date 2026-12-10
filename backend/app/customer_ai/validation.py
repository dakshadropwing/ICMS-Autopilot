"""Authoritative Package, Customs, Phone & Country-Specific Address Validation.

Strictly reuses existing UniEx services:
- PackageCategory table + canonical category definitions
- pricing_service.compute_weights (PricingConfig divisor & min weight)
- postal_verification_service.verify_postal_code (country regex & remote rules)
- address_validation_service.validate_address
- customs_tools.check_item_customs_compliance
"""
import re
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.ai.tools.customs_tools import check_item_customs_compliance
from app.core.country_registry import normalize_country_pair, validate_shipping_lane
from app.customer_ai.autocorrect import (
    COUNTRY_DIAL_CODE,
    INVALID_PLACEHOLDER_WORDS,
    autocorrect_indian_state,
    check_email_typo_hint,
)
from app.models.package_category import PackageCategory
from app.services.postal_verification_service import (
    POSTAL_FORMAT_RULES,
    verify_postal_code,
)
from app.services.pricing_service import compute_weights

# Authoritative fallback category definitions matching PackageCategory seed defaults & /book UI
CANONICAL_CATEGORIES: List[Dict[str, Any]] = [
    {"code": "Document & Parcels", "label": "Documents & Letters", "description": "Passports, legal contracts, certificates, visa papers", "is_med": False, "is_elec": False},
    {"code": "Commercial Goods", "label": "Commercial Cargo & Samples", "description": "B2B export samples, trade goods, corporate shipments", "is_med": False, "is_elec": False},
    {"code": "Apparel & Textiles", "label": "Apparel & Garments", "description": "Fabrics, clothing, fashion wear, designer textiles", "is_med": False, "is_elec": False},
    {"code": "Handicrafts & Gifts", "label": "Handicrafts & Gifts", "description": "Artisanal crafts, gift hampers, personal presents", "is_med": False, "is_elec": False},
    {"code": "Electronics & Spares", "label": "Electronics & Spare Parts", "description": "Hardware components, circuit boards, battery devices", "is_med": False, "is_elec": True},
    {"code": "Spices & Foodstuffs", "label": "Dry Foodstuffs & Spices", "description": "Packaged dry spices, tea, snacks (customs compliant)", "is_med": False, "is_elec": False},
    {"code": "Personal Effects", "label": "Personal & Household Goods", "description": "Relocation items, books, personal belongings", "is_med": False, "is_elec": False},
    {"code": "Pharmaceuticals", "label": "Medicines & Health Samples", "description": "Prescription medicines, certified health supplies", "is_med": True, "is_elec": False},
]

_CATEGORY_SYNONYMS: Dict[str, str] = {
    "document": "Document & Parcels",
    "documents": "Document & Parcels",
    "letters": "Document & Parcels",
    "papers": "Document & Parcels",
    "passport": "Document & Parcels",
    "commercial": "Commercial Goods",
    "cargo": "Commercial Goods",
    "samples": "Commercial Goods",
    "b2b": "Commercial Goods",
    "apparel": "Apparel & Textiles",
    "clothes": "Apparel & Textiles",
    "clothing": "Apparel & Textiles",
    "garment": "Apparel & Textiles",
    "garments": "Apparel & Textiles",
    "textile": "Apparel & Textiles",
    "textiles": "Apparel & Textiles",
    "shirt": "Apparel & Textiles",
    "dress": "Apparel & Textiles",
    "handicraft": "Handicrafts & Gifts",
    "handicrafts": "Handicrafts & Gifts",
    "gift": "Handicrafts & Gifts",
    "gifts": "Handicrafts & Gifts",
    "electronics": "Electronics & Spares",
    "electronic": "Electronics & Spares",
    "spare parts": "Electronics & Spares",
    "spares": "Electronics & Spares",
    "laptop": "Electronics & Spares",
    "phone": "Electronics & Spares",
    "food": "Spices & Foodstuffs",
    "foodstuffs": "Spices & Foodstuffs",
    "spices": "Spices & Foodstuffs",
    "snacks": "Spices & Foodstuffs",
    "tea": "Spices & Foodstuffs",
    "personal": "Personal Effects",
    "household": "Personal Effects",
    "books": "Personal Effects",
    "medicine": "Pharmaceuticals",
    "medicines": "Pharmaceuticals",
    "pharma": "Pharmaceuticals",
    "pharmaceuticals": "Pharmaceuticals",
    "health": "Pharmaceuticals",
    "tablets": "Pharmaceuticals",
}

COUNTRY_ALIASES: Dict[str, str] = {
    "uk": "United Kingdom",
    "u.k.": "United Kingdom",
    "england": "United Kingdom",
    "scotland": "United Kingdom",
    "wales": "United Kingdom",
    "britain": "United Kingdom",
    "great britain": "United Kingdom",
    "usa": "United States",
    "us": "United States",
    "u.s.": "United States",
    "u.s.a.": "United States",
    "america": "United States",
    "uae": "United Arab Emirates",
    "u.a.e.": "United Arab Emirates",
    "dubai": "United Arab Emirates",
    "abu dhabi": "United Arab Emirates",
    "in": "India",
    "bharat": "India",
    "sg": "Singapore",
    "aus": "Australia",
    "oz": "Australia",
    "ca": "Canada",
    "de": "Germany",
    "fr": "France",
    "nl": "Netherlands",
    "jp": "Japan",
    "ksa": "Saudi Arabia",
}

MIN_WEIGHT_KG = 0.05
MAX_WEIGHT_KG = 500.0
SINGLE_BOX_MIN_KG = 0.1
SINGLE_BOX_MAX_KG = 30.0
MULTI_BOX_MAX_KG = 100.0
MAX_DECLARED_VALUE_INR = 25000.0
MAX_DIM_CM = 300.0

_SENDER_NAME_RE = re.compile(r"^[A-Za-z][A-Za-z\s.]{1,59}$")
_RECEIVER_NAME_RE = re.compile(r"^[A-Za-z][A-Za-z\s.\-]{1,59}$")
_CITY_NAME_RE = re.compile(r"^[A-Za-z][A-Za-z\s.'\-]{1,59}$")
_EMAIL_RE = re.compile(r"^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$")


def _is_placeholder_text(value: str) -> bool:
    cleaned = re.sub(r"\s+", " ", (value or "").strip().lower())
    if not cleaned:
        return True
    if cleaned in INVALID_PLACEHOLDER_WORDS:
        return True
    tokens = [re.sub(r"[^a-z0-9]", "", t) for t in cleaned.split(" ")]
    non_empty = [t for t in tokens if t]
    return bool(non_empty and all(t in INVALID_PLACEHOLDER_WORDS for t in non_empty))


def validate_person_name(name: Optional[str], *, side: str = "sender") -> Tuple[bool, Optional[str]]:
    raw = (name or "").strip()
    label = side.title()
    if len(raw) < 2:
        return False, f"{label} full name must be at least 2 characters (e.g., Aarav Mehta)."
    if len(raw) > 60:
        return False, f"{label} full name must be 60 characters or fewer."
    if _is_placeholder_text(raw):
        return False, f"'{raw}' does not look like a valid {side} name. Please enter a real full name."
    pattern = _SENDER_NAME_RE if side == "sender" else _RECEIVER_NAME_RE
    if not pattern.match(raw):
        allowed = "letters, spaces, and periods" if side == "sender" else "letters, spaces, hyphens, and periods"
        return False, f"{label} name can only contain {allowed} (received '{raw}')."
    return True, None


def validate_street_address(address: Optional[str], *, side: str = "sender") -> Tuple[bool, Optional[str]]:
    raw = (address or "").strip()
    label = "Pickup" if side == "sender" else "Delivery"
    if len(raw) < 5:
        return False, f"{label} street address must be at least 5 characters (include house/flat no. and street)."
    alpha_chars = re.sub(r"[^A-Za-z]", "", raw)
    if _is_placeholder_text(raw) or len(alpha_chars) < 3:
        return False, f"'{raw}' is not a valid {label.lower()} street address. Please provide building, street, and locality."
    return True, None


def validate_city_name(city: Optional[str], *, country: Optional[str] = "India", side: str = "sender") -> Tuple[bool, Optional[str]]:
    raw = (city or "").strip()
    label = "Pickup city" if side == "sender" else "Destination city"
    if len(raw) < 2:
        return False, f"{label} must have at least 2 characters."
    if not _CITY_NAME_RE.match(raw):
        return False, f"{label} can only contain letters, spaces, periods, hyphens, and apostrophes (received '{raw}')."
    if _is_placeholder_text(raw):
        return False, f'"{raw}" is not a recognized {"Indian " if (country or "").lower() == "india" else ""}city name.'
    return True, None


def validate_state_name(
    state: Optional[str],
    *,
    country: Optional[str] = "India",
    side: str = "sender",
) -> Tuple[bool, Optional[str], Optional[str]]:
    raw = (state or "").strip()
    label = "Pickup state" if side == "sender" else "Destination state / province"
    if len(raw) < 2:
        return False, f"{label} is required (min 2 characters).", None
    if _is_placeholder_text(raw):
        return False, f'"{raw}" is not a valid {label.lower()}.', None
    if (country or "").strip().lower() == "india":
        canon, corr = autocorrect_indian_state(raw, field_name=f"{side}.state")
        from app.customer_ai.autocorrect import INDIAN_STATES, normalize_state_key
        valid_keys = {normalize_state_key(s) for s in INDIAN_STATES}
        if normalize_state_key(canon) not in valid_keys:
            return False, f'"{raw}" is not a valid Indian State or Union Territory (e.g., Maharashtra, Tamil Nadu, Karnataka).', None
        return True, None, canon
    if not re.fullmatch(r"[A-Za-z0-9\s.'\-]{2,60}", raw):
        return False, f"{label} contains invalid characters (received '{raw}').", None
    return True, None, raw


def validate_email_address(email: Optional[str], *, required: bool = True, side: str = "sender") -> Tuple[bool, Optional[str]]:
    raw = (email or "").strip()
    if not raw:
        if required:
            return False, f"{side.title()} email address is required (e.g., name@example.com)."
        return True, None
    if not _EMAIL_RE.match(raw):
        return False, f"'{raw}' is not a valid email address. Enter an email like name@example.com."
    hint = check_email_typo_hint(raw)
    if hint:
        return False, f"'{raw}' has a likely email domain typo. {hint}"
    return True, None


def get_authoritative_categories(db: Session, tenant_id: int) -> List[Dict[str, Any]]:
    rows = (
        db.query(PackageCategory)
        .filter(
            PackageCategory.is_active.is_(True),
            (PackageCategory.tenant_id == tenant_id) | (PackageCategory.tenant_id.is_(None)),
        )
        .order_by(PackageCategory.label.asc())
        .all()
    )
    if rows:
        return [
            {
                "code": r.code,
                "label": r.label,
                "description": r.description,
                "is_med": bool(r.is_med),
                "is_elec": bool(r.is_elec),
            }
            for r in rows
        ]
    return list(CANONICAL_CATEGORIES)


def normalize_country_name(raw: Optional[str]) -> Optional[str]:
    if not raw or not str(raw).strip():
        return None
    _, canonical = normalize_country_pair(raw)
    if canonical:
        return canonical
    s = str(raw).strip()
    return " ".join(w.capitalize() if len(w) > 2 else w.upper() if w.lower() in ("uk", "us") else w.capitalize() for w in s.split())


def resolve_category(raw: Optional[str], categories: List[Dict[str, Any]]) -> Tuple[Optional[str], Optional[str]]:
    """Map customer/UI text cleanly onto an active backend category."""
    if not raw or not str(raw).strip():
        return None, None
    val = str(raw).strip()
    low = val.lower()

    for c in categories:
        if low == c["code"].lower() or low == c["label"].lower():
            return c["code"], None

    for key, canonical in _CATEGORY_SYNONYMS.items():
        if re.search(rf"\b{re.escape(key)}\b", low):
            # Verify canonical or closest label is allowed in active categories
            match = next((c["code"] for c in categories if c["code"].lower() == canonical.lower()), None)
            if match:
                return match, None

    allowed_labels = ", ".join(c["label"] for c in categories)
    return None, f"Package category '{val}' is not supported. Supported categories: {allowed_labels}."


def validate_phone_number(phone: Optional[str], *, country: Optional[str] = "India", side: str = "sender") -> Tuple[bool, Optional[str]]:
    if not phone or not str(phone).strip():
        return False, f"{side.title()} phone number is required."
    raw = str(phone).strip()
    norm_c = normalize_country_name(country) if country else None
    is_india = (norm_c or country or "").strip().lower() == "india"
    if not re.fullmatch(r"\+?[\d\s\-()]{1,22}", raw):
        example = "+91 9876543210" if is_india else "+1 415 555 0199"
        return False, f"'{raw}' is not a valid {side} phone number (digits and country code only, e.g., {example})."
    digits = re.sub(r"\D", "", raw)
    if is_india:
        # Strip leading 91 if 12 digits or 0 if 11 digits
        local = digits[2:] if len(digits) == 12 and digits.startswith("91") else (digits[1:] if len(digits) == 11 and digits.startswith("0") else digits)
        if len(local) != 10 or local[0] not in "6789" or len(set(local)) <= 1:
            return False, f"'{raw}' is not a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9 (e.g., +91 9876543210)."
    else:
        if len(digits) < 7 or len(digits) > 15 or len(set(digits)) <= 1:
            return False, f"'{raw}' is not a valid {side} mobile number (7–15 digits required, e.g., +1 415 555 0199)."
        if norm_c and norm_c in COUNTRY_DIAL_CODE:
            dial_digits = COUNTRY_DIAL_CODE[norm_c].lstrip("+")
            compact = re.sub(r"[\s\-()]", "", raw)
            if compact.startswith("+") and not compact.startswith(f"+{dial_digits}"):
                return False, f"Receiver phone '{raw}' should start with {COUNTRY_DIAL_CODE[norm_c]} for {norm_c}."
            local_part = digits[len(dial_digits):] if digits.startswith(dial_digits) else digits
            if len(local_part) < 5:
                return False, f"Enter the recipient's local phone number (at least 5 digits) after {COUNTRY_DIAL_CODE[norm_c]}."
    return True, None


def validate_country_postal(country: Optional[str], postal: Optional[str], *, side: str = "destination") -> Dict[str, Any]:
    """Validate postal code against country rules with helpful cross-country diagnostics."""
    norm_country = normalize_country_name(country)
    clean_postal = (postal or "").strip().upper()
    if not norm_country:
        side_label = "origin" if side == "origin" else "destination"
        return {"is_valid": False, "message": f"{side_label.title()} country must be specified before checking postal code."}
    if not clean_postal:
        return {"is_valid": False, "message": f"{side.title()} postal/ZIP code is required."}

    res = verify_postal_code(norm_country, clean_postal)
    # Parity guards matching /book frontend validator (pincode.ts)
    if res.get("is_valid") and norm_country.lower() == "india" and not re.match(r"^[1-8]\d{5}$", clean_postal):
        res = {"is_valid": False, "message": "Enter a valid 6-digit Indian PIN code starting with 1–8", "example": "600032 or 411001"}
    elif res.get("is_valid") and norm_country.lower() == "united states" and clean_postal.startswith("00000"):
        res = {"is_valid": False, "message": "Invalid US ZIP Code (00000 is not a valid delivery zone)", "example": "90210 or 10001-1234"}
    if not res.get("is_valid"):
        rule = POSTAL_FORMAT_RULES.get(norm_country.lower(), {})
        example = rule.get("example", "")
        # Helpful cross-country mismatch message (e.g., 6-digit Indian PIN entered for UK/US/AU)
        if norm_country.lower() != "india" and re.match(r"^\d{6}$", clean_postal):
            ex_part = f", such as {example}" if example else ""
            res["message"] = (
                f"{clean_postal} appears to be an Indian PIN code, but the selected country is {norm_country}. "
                f"Please provide a valid {norm_country} postal code{ex_part}."
            )
            res["example"] = example
        elif example and example not in str(res.get("message") or ""):
            res["message"] = f"{res.get('message', 'Invalid postal code')} (e.g. {example})."
            res["example"] = example
    return res


def validate_package_section(db: Session, tenant_id: int, pkg: Dict[str, Any]) -> Tuple[List[Dict[str, Any]], bool]:
    """Validate Step 1 Package & Explicit Origin/Destination Route + Customs Prohibited screening."""
    errors: List[Dict[str, Any]] = []
    categories = get_authoritative_categories(db, tenant_id)
    prohibited_blocked = False

    raw_origin = pkg.get("origin_country")
    orig_code, orig_name = normalize_country_pair(raw_origin) if raw_origin else (None, None)
    if orig_name:
        pkg["origin_country"] = orig_name
        pkg["origin_country_code"] = orig_code

    raw_dest = pkg.get("destination_country")
    dest_code, dest_name = normalize_country_pair(raw_dest) if raw_dest else (None, None)
    if dest_name:
        pkg["destination_country"] = dest_name
        pkg["destination_country_code"] = dest_code

    origin = orig_name or (str(raw_origin).strip() if raw_origin else None)
    dest = dest_name or (str(raw_dest).strip() if raw_dest else None)

    # Validate origin country independently when supplied
    if origin and not dest:
        probe_dest = "United Kingdom" if orig_code != "GB" else "United States"
        orig_lane = validate_shipping_lane(origin, probe_dest)
        if orig_lane.get("error_field") == "origin_country":
            errors.append({
                "field": "origin_country",
                "step": 1,
                "message": orig_lane.get("reason") or f"Origin country '{origin}' is not supported.",
            })

    # Validate complete origin -> destination route (defaults origin to India if sender is India)
    eff_origin_for_lane = origin or "India"
    if dest:
        lane = validate_shipping_lane(eff_origin_for_lane, dest)
        if not lane.get("is_valid"):
            errors.append({
                "field": lane.get("error_field") or "destination_country",
                "step": 2,
                "message": lane.get("reason") or f"Route {eff_origin_for_lane} -> {dest} is not supported.",
            })

    if dest and pkg.get("destination_pincode"):
        chk = validate_country_postal(dest, pkg.get("destination_pincode"), side="destination")
        if not chk.get("is_valid"):
            errors.append({
                "field": "destination_pincode",
                "step": 1,
                "message": chk.get("message") or "Invalid destination postal code.",
                "example": chk.get("example"),
            })

    if origin and pkg.get("origin_pincode"):
        ochk = validate_country_postal(origin, pkg.get("origin_pincode"), side="origin")
        if not ochk.get("is_valid"):
            errors.append({
                "field": "origin_pincode",
                "step": 1,
                "message": ochk.get("message") or "Invalid origin postal code.",
                "example": ochk.get("example"),
            })

    if pkg.get("category"):
        resolved_cat, cat_err = resolve_category(pkg.get("category"), categories)
        if cat_err:
            errors.append({"field": "category", "step": 1, "message": cat_err})
        elif resolved_cat:
            pkg["category"] = resolved_cat

    w_raw = pkg.get("actual_weight")
    if w_raw is not None and w_raw != "":
        try:
            w = float(w_raw)
            if w < MIN_WEIGHT_KG or w > MAX_WEIGHT_KG:
                errors.append({
                    "field": "actual_weight",
                    "step": 1,
                    "message": f"Actual weight must be between {MIN_WEIGHT_KG} kg and {MAX_WEIGHT_KG} kg (received {w}).",
                })
        except (TypeError, ValueError):
            errors.append({"field": "actual_weight", "step": 1, "message": "Actual weight must be a valid positive number in kg."})

    for dim in ("length", "width", "height"):
        val = pkg.get(dim)
        if val is not None and val != "":
            try:
                fv = float(val)
                if fv <= 0 or fv > MAX_DIM_CM:
                    errors.append({
                        "field": dim,
                        "step": 1,
                        "message": f"Package {dim} must be between 1 cm and {MAX_DIM_CM:.0f} cm.",
                    })
            except (TypeError, ValueError):
                errors.append({"field": dim, "step": 1, "message": f"Package {dim} must be a positive number in cm."})

    # Recompute volumetric & chargeable weights strictly using pricing_service.compute_weights
    try:
        aw = float(pkg.get("actual_weight") or 0.0)
        l = float(pkg["length"]) if pkg.get("length") else None
        wi = float(pkg["width"]) if pkg.get("width") else None
        hi = float(pkg["height"]) if pkg.get("height") else None
        if aw >= MIN_WEIGHT_KG:
            vol_w, bill_w = compute_weights(db, aw, l, wi, hi)
            pkg["volumetric_weight"] = vol_w
            pkg["chargeable_weight"] = bill_w
    except Exception:
        pass

    weight_pending = bool(pkg.get("weight_pending"))
    w_raw = pkg.get("actual_weight")
    max_allowed_w = MULTI_BOX_MAX_KG if int(pkg.get("num_packages") or 1) > 1 or pkg.get("is_multi_box") else SINGLE_BOX_MAX_KG
    if not weight_pending and w_raw is not None and w_raw != "":
        try:
            w = float(w_raw)
            if w < SINGLE_BOX_MIN_KG or w > max_allowed_w:
                errors.append({
                    "field": "actual_weight",
                    "step": 3,
                    "message": f"Actual weight must be between {SINGLE_BOX_MIN_KG} kg and {max_allowed_w:.0f} kg (received {w}).",
                })
        except (TypeError, ValueError):
            errors.append({"field": "actual_weight", "step": 3, "message": "Actual weight must be a valid positive number in kg."})

    if pkg.get("declared_value") is not None and pkg.get("declared_value") != "" and pkg.get("shipment_type") != "document" and pkg.get("category") != "Document & Parcels":
        try:
            dv = float(pkg["declared_value"])
            if dv <= 0 or dv > MAX_DECLARED_VALUE_INR:
                errors.append({
                    "field": "declared_value",
                    "step": 3,
                    "message": f"Declared value for parcel goods must be between INR 1 and INR {MAX_DECLARED_VALUE_INR:,.0f}.",
                })
        except (TypeError, ValueError):
            errors.append({"field": "declared_value", "step": 3, "message": "Declared value must be a valid amount in INR."})

    for dim in ("length", "width", "height"):
        val = pkg.get(dim)
        if val is not None and val != "":
            try:
                fv = float(val)
                if fv <= 0 or fv > MAX_DIM_CM:
                    errors.append({
                        "field": dim,
                        "step": 3,
                        "message": f"Package {dim} must be between 1 cm and {MAX_DIM_CM:.0f} cm.",
                    })
            except (TypeError, ValueError):
                errors.append({"field": dim, "step": 3, "message": f"Package {dim} must be a positive number in cm."})

    # Recompute volumetric & chargeable weights strictly using pricing_service.compute_weights
    try:
        aw = 1.0 if weight_pending and not pkg.get("actual_weight") else float(pkg.get("actual_weight") or 0.0)
        l = float(pkg["length"]) if pkg.get("length") else None
        wi = float(pkg["width"]) if pkg.get("width") else None
        hi = float(pkg["height"]) if pkg.get("height") else None
        if aw >= MIN_WEIGHT_KG:
            vol_w, bill_w = compute_weights(db, aw, l, wi, hi)
            pkg["volumetric_weight"] = vol_w
            pkg["chargeable_weight"] = bill_w
    except Exception:
        pass

    # Prohibited goods compliance check (screens BOTH raw user text and autocorrected text)
    raw_desc = str(pkg.get("raw_item_description") or "").strip()
    desc = " ".join(str(pkg.get(k) or "") for k in ("item_description", "special_instructions", "category")).strip()
    for probe in filter(None, {desc, raw_desc}):
        comp = check_item_customs_compliance(
            item_description=probe,
            destination_country=dest or "United States",
        )
        if comp.get("status") == "PROHIBITED":
            prohibited_blocked = True
            errors.append({
                "field": "item_description",
                "step": 3,
                "message": f"Prohibited goods detected: {comp.get('recommendation') or 'Cannot ship restricted/prohibited goods.'}",
            })
            break
    return errors, prohibited_blocked


def validate_sender_section(sender: Dict[str, Any], origin_country: Optional[str] = "India") -> List[Dict[str, Any]]:
    errors: List[Dict[str, Any]] = []
    norm_origin = normalize_country_name(origin_country) if origin_country else "India"
    if sender.get("country") and norm_origin:
        snd_c = normalize_country_name(sender.get("country"))
        if snd_c and snd_c.lower() != norm_origin.lower():
            errors.append({
                "field": "sender.country",
                "step": 1,
                "message": f"Sender pickup origin is {norm_origin}, not {snd_c}. UniEx doorstep pickup operates from India.",
            })
    effective_origin = norm_origin or normalize_country_name(sender.get("country")) or "India"
    if sender.get("full_name"):
        ok, msg = validate_person_name(sender.get("full_name"), side="sender")
        if not ok:
            errors.append({"field": "sender.full_name", "step": 1, "message": msg})
    if sender.get("phone"):
        ok, msg = validate_phone_number(sender.get("phone"), country=effective_origin, side="sender")
        if not ok:
            errors.append({"field": "sender.phone", "step": 1, "message": msg})
    if sender.get("email"):
        ok, msg = validate_email_address(sender.get("email"), required=True, side="sender")
        if not ok:
            errors.append({"field": "sender.email", "step": 1, "message": msg})
    if sender.get("pincode") and effective_origin:
        chk = validate_country_postal(effective_origin, sender.get("pincode"), side="sender")
        if not chk.get("is_valid"):
            errors.append({"field": "sender.pincode", "step": 1, "message": chk.get("message"), "example": chk.get("example")})
    if sender.get("address_line1"):
        ok, msg = validate_street_address(sender.get("address_line1"), side="sender")
        if not ok:
            errors.append({"field": "sender.address_line1", "step": 1, "message": msg})
    if sender.get("city"):
        ok, msg = validate_city_name(sender.get("city"), country=effective_origin, side="sender")
        if not ok:
            errors.append({"field": "sender.city", "step": 1, "message": msg})
    if sender.get("state"):
        ok, msg, canon = validate_state_name(sender.get("state"), country=effective_origin, side="sender")
        if not ok:
            errors.append({"field": "sender.state", "step": 1, "message": msg})
        elif canon:
            sender["state"] = canon
    return errors


def validate_receiver_section(receiver: Dict[str, Any], fallback_country: Optional[str] = None) -> List[Dict[str, Any]]:
    errors: List[Dict[str, Any]] = []
    confirmed_dest = normalize_country_name(fallback_country) if fallback_country else None
    rcv_c = normalize_country_name(receiver.get("country")) if receiver.get("country") else None
    if rcv_c and confirmed_dest and rcv_c.lower() != confirmed_dest.lower():
        errors.append({
            "field": "receiver.country",
            "step": 2,
            "message": f"Receiver country ({rcv_c}) does not match confirmed destination country ({confirmed_dest}). Please confirm before changing destination.",
        })
    dest_country = confirmed_dest or rcv_c
    if dest_country and not receiver.get("country"):
        receiver["country"] = dest_country
    if receiver.get("full_name"):
        ok, msg = validate_person_name(receiver.get("full_name"), side="receiver")
        if not ok:
            errors.append({"field": "receiver.full_name", "step": 2, "message": msg})
    if receiver.get("phone"):
        ok, msg = validate_phone_number(receiver.get("phone"), country=dest_country, side="receiver")
        if not ok:
            errors.append({"field": "receiver.phone", "step": 2, "message": msg})
    if receiver.get("email"):
        ok, msg = validate_email_address(receiver.get("email"), required=False, side="receiver")
        if not ok:
            errors.append({"field": "receiver.email", "step": 2, "message": msg})
    if receiver.get("address"):
        ok, msg = validate_street_address(receiver.get("address"), side="receiver")
        if not ok:
            errors.append({"field": "receiver.address", "step": 2, "message": msg})
    if receiver.get("city"):
        ok, msg = validate_city_name(receiver.get("city"), country=dest_country, side="receiver")
        if not ok:
            errors.append({"field": "receiver.city", "step": 2, "message": msg})
    if receiver.get("state"):
        ok, msg, canon = validate_state_name(receiver.get("state"), country=dest_country, side="receiver")
        if not ok:
            errors.append({"field": "receiver.state", "step": 2, "message": msg})
        elif canon:
            receiver["state"] = canon
    if receiver.get("postal_code") and dest_country:
        chk = validate_country_postal(dest_country, receiver.get("postal_code"), side="receiver")
        if not chk.get("is_valid"):
            errors.append({"field": "receiver.postal_code", "step": 2, "message": chk.get("message"), "example": chk.get("example")})
    return errors


_FIELD_SPECS: Dict[str, Tuple[str, str, str]] = {
    "sender.full_name": ("Sender Full Name", "Letters, spaces, periods (2–60 chars)", "Aarav Mehta"),
    "sender.phone": ("Sender Mobile", "10-digit Indian mobile starting 6–9", "+91 9876543210"),
    "sender.email": ("Sender Email", "Valid email (name@example.com)", "aarav@example.com"),
    "sender.pincode": ("Pickup PIN Code", "6-digit Indian PIN starting 1–8", "411001"),
    "sender.address_line1": ("Pickup Address", "House/flat, building, street (min 5 chars)", "42 MG Road, Camp"),
    "sender.city": ("Pickup City", "Valid Indian city name", "Pune"),
    "sender.state": ("Pickup State", "Valid Indian State or UT", "Maharashtra"),
    "package.destination_country": ("Destination Country", "Supported international destination (outside India)", "United States"),
    "receiver.full_name": ("Receiver Full Name", "Letters, spaces, hyphens, periods (2–60 chars)", "Priya Nair"),
    "receiver.phone": ("Receiver Phone", "Country dial code + local digits (min 5 local digits)", "+1 415 555 0199"),
    "receiver.email": ("Receiver Email", "Valid email (optional; or say 'skip')", "priya@example.com"),
    "receiver.address": ("Delivery Street Address", "Full street address (min 5 chars)", "221B Baker Street"),
    "receiver.city": ("Destination City", "Valid city name", "New York"),
    "receiver.state": ("Destination State / Region", "State, province, or region (min 2 chars)", "New York"),
    "receiver.postal_code": ("Destination Postal / ZIP", "Country-specific postal format", "10001"),
    "package.destination_pincode": ("Destination Postal / ZIP", "Country-specific postal format", "10001"),
    "package.category": ("Package Category", "Active UniEx category (e.g., Document & Parcels, Apparel & Textiles)", "Apparel & Textiles"),
    "package.item_description": ("Item Description", "Valid non-prohibited item description (min 3 chars)", "Cotton shirts and books"),
    "package.actual_weight": ("Package Weight (kg)", "0.1–30 kg single box (or say 'don't know weight')", "2.5 kg"),
    "package.declared_value": ("Declared Value (INR)", "Positive INR value between 1 and 25,000", "5000"),
    "package.length": ("Length (cm)", "Positive number between 1 and 300 cm", "40"),
    "package.width": ("Width (cm)", "Positive number between 1 and 300 cm", "30"),
    "package.height": ("Height (cm)", "Positive number between 1 and 300 cm", "20"),
    "customs.shipment_purpose": ("Shipment Purpose", "Personal, Gift, or Commercial", "Personal"),
}


def compute_confirmation_hash(session: Any) -> str:
    """Compute canonical SHA-256 hash of the customer-reviewed booking snapshot."""
    import hashlib
    import json

    payload = {
        "package_data": getattr(session, "package_data", None) or {},
        "sender_data": getattr(session, "sender_data", None) or {},
        "receiver_data": getattr(session, "receiver_data", None) or {},
        "customs_data": getattr(session, "customs_data", None) or {},
        "selected_courier": (getattr(session, "quote_data", None) or {}).get("selected_courier"),
        "selected_service": (getattr(session, "quote_data", None) or {}).get("selected_service"),
        "final_payable": (getattr(session, "quote_data", None) or {}).get("final_payable"),
    }
    return hashlib.sha256(json.dumps(payload, sort_keys=True, default=str).encode("utf-8")).hexdigest()


def _make_rejection(field: str, submitted: Any, reason: str, example: Optional[str] = None) -> Dict[str, Any]:
    label, expected_fmt, def_example = _FIELD_SPECS.get(field, (field, "Valid value", None))
    return {
        "field": field,
        "label": label,
        "submitted_value": str(submitted),
        "reason": reason,
        "expected_format": expected_fmt,
        "example": example or def_example,
    }


def validate_extracted_updates(
    db: Session,
    tenant_id: int,
    *,
    current_pkg: Dict[str, Any],
    current_sender: Dict[str, Any],
    current_receiver: Dict[str, Any],
    current_customs: Dict[str, Any],
    candidate_updates: Dict[str, Any],
) -> Tuple[Dict[str, Dict[str, Any]], List[Dict[str, Any]], bool]:
    """Atomically validate candidate slot updates without mutating persisted state.

    Returns ``(accepted_sections, rejected_fields, prohibited_blocked)``.
    Any field failing validation is omitted from ``accepted_sections`` so invalid
    values are never stored into the booking session or synced to ``/book/``.
    """
    cand_pkg = dict(candidate_updates.get("package_data") or {})
    cand_snd = dict(candidate_updates.get("sender_data") or {})
    cand_rcv = dict(candidate_updates.get("receiver_data") or {})
    cand_cst = dict(candidate_updates.get("customs_data") or {})

    acc_pkg: Dict[str, Any] = {}
    acc_snd: Dict[str, Any] = {}
    acc_rcv: Dict[str, Any] = {}
    acc_cst: Dict[str, Any] = {}
    rejected: List[Dict[str, Any]] = []
    prohibited_blocked = False

    # 1. Origin & Destination Country first (controls dial code + postal format checks)
    eff_origin = str(cand_pkg.get("origin_country") or current_pkg.get("origin_country") or "India")
    if cand_pkg.get("origin_country"):
        oc, on = normalize_country_pair(cand_pkg["origin_country"])
        if not on:
            rejected.append(_make_rejection("package.origin_country", cand_pkg["origin_country"], f"Origin country '{cand_pkg['origin_country']}' is not recognized."))
        else:
            probe_lane = validate_shipping_lane(on, "United Kingdom" if oc != "GB" else "United States")
            if not probe_lane.get("is_valid") and probe_lane.get("error_field") == "origin_country":
                rejected.append(_make_rejection("package.origin_country", cand_pkg["origin_country"], probe_lane.get("reason") or "Unsupported origin country."))
            else:
                acc_pkg["origin_country"] = on
                if oc:
                    acc_pkg["origin_country_code"] = oc
                eff_origin = on

    eff_dest = current_pkg.get("destination_country")
    if cand_pkg.get("destination_country"):
        dc, dn = normalize_country_pair(cand_pkg["destination_country"])
        if not dn:
            rejected.append(_make_rejection("package.destination_country", cand_pkg["destination_country"], f"Destination country '{cand_pkg['destination_country']}' is not supported or recognized."))
        else:
            lane = validate_shipping_lane(eff_origin or "India", dn)
            if not lane.get("is_valid"):
                rejected.append(_make_rejection("package.destination_country", cand_pkg["destination_country"], lane.get("reason") or f"Route to {dn} is not supported."))
            else:
                acc_pkg["destination_country"] = dn
                if dc:
                    acc_pkg["destination_country_code"] = dc
                eff_dest = dn

    # 2. Step 1 Sender validations (India origin)
    snd_origin = eff_origin or "India"
    if cand_snd.get("country"):
        _, sc_name = normalize_country_pair(cand_snd["country"])
        if sc_name and sc_name.lower() != snd_origin.lower():
            rejected.append(_make_rejection("sender.country", cand_snd["country"], f"Pickup origin must be in {snd_origin} (received {sc_name})."))
        elif sc_name:
            acc_snd["country"] = sc_name

    if "full_name" in cand_snd and cand_snd["full_name"] is not None:
        ok, msg = validate_person_name(cand_snd["full_name"], side="sender")
        if ok:
            acc_snd["full_name"] = cand_snd["full_name"].strip()
        else:
            rejected.append(_make_rejection("sender.full_name", cand_snd["full_name"], msg or "Invalid sender name."))

    if "phone" in cand_snd and cand_snd["phone"] is not None:
        ok, msg = validate_phone_number(cand_snd["phone"], country=snd_origin, side="sender")
        if ok:
            acc_snd["phone"] = str(cand_snd["phone"]).strip()
        else:
            rejected.append(_make_rejection("sender.phone", cand_snd["phone"], msg or "Invalid sender phone."))

    if "email" in cand_snd and cand_snd["email"] is not None:
        ok, msg = validate_email_address(cand_snd["email"], required=True, side="sender")
        if ok:
            acc_snd["email"] = str(cand_snd["email"]).strip().lower()
        else:
            rejected.append(_make_rejection("sender.email", cand_snd["email"], msg or "Invalid sender email."))

    if "pincode" in cand_snd and cand_snd["pincode"] is not None:
        chk = validate_country_postal(snd_origin, str(cand_snd["pincode"]), side="sender")
        if chk.get("is_valid"):
            acc_snd["pincode"] = str(cand_snd["pincode"]).strip().upper()
        else:
            rejected.append(_make_rejection("sender.pincode", cand_snd["pincode"], chk.get("message") or "Invalid PIN code.", chk.get("example")))

    if "address_line1" in cand_snd and cand_snd["address_line1"] is not None:
        ok, msg = validate_street_address(cand_snd["address_line1"], side="sender")
        if ok:
            acc_snd["address_line1"] = str(cand_snd["address_line1"]).strip()
        else:
            rejected.append(_make_rejection("sender.address_line1", cand_snd["address_line1"], msg or "Invalid pickup address."))

    for passthrough in ("address_line2", "address_line2_skipped", "pickup_date", "pickup_slot", "landmark", "address_pending"):
        if passthrough in cand_snd and cand_snd[passthrough] is not None:
            acc_snd[passthrough] = cand_snd[passthrough]

    if "city" in cand_snd and cand_snd["city"] is not None:
        ok, msg = validate_city_name(cand_snd["city"], country=snd_origin, side="sender")
        if ok:
            acc_snd["city"] = str(cand_snd["city"]).strip()
        else:
            rejected.append(_make_rejection("sender.city", cand_snd["city"], msg or "Invalid pickup city."))

    if "state" in cand_snd and cand_snd["state"] is not None:
        ok, msg, canon = validate_state_name(cand_snd["state"], country=snd_origin, side="sender")
        if ok:
            acc_snd["state"] = canon or str(cand_snd["state"]).strip()
        else:
            rejected.append(_make_rejection("sender.state", cand_snd["state"], msg or "Invalid pickup state."))

    # 3. Step 2 Receiver validations
    if "country" in cand_rcv and cand_rcv["country"] is not None:
        _, rc_name = normalize_country_pair(cand_rcv["country"])
        if not rc_name:
            rejected.append(_make_rejection("receiver.country", cand_rcv["country"], f"Receiver country '{cand_rcv['country']}' is not supported."))
        elif eff_dest and rc_name.lower() != str(eff_dest).lower():
            rejected.append(_make_rejection("receiver.country", cand_rcv["country"], f"Receiver country ({rc_name}) does not match confirmed destination ({eff_dest})."))
        else:
            acc_rcv["country"] = rc_name
            eff_dest = eff_dest or rc_name

    if "full_name" in cand_rcv and cand_rcv["full_name"] is not None:
        ok, msg = validate_person_name(cand_rcv["full_name"], side="receiver")
        if ok:
            acc_rcv["full_name"] = str(cand_rcv["full_name"]).strip()
        else:
            rejected.append(_make_rejection("receiver.full_name", cand_rcv["full_name"], msg or "Invalid receiver name."))

    if "phone" in cand_rcv and cand_rcv["phone"] is not None:
        ok, msg = validate_phone_number(cand_rcv["phone"], country=eff_dest, side="receiver")
        if ok:
            acc_rcv["phone"] = str(cand_rcv["phone"]).strip()
        else:
            ex = f"{COUNTRY_DIAL_CODE.get(str(eff_dest), '+1')} 5550199" if eff_dest else "+1 415 555 0199"
            rejected.append(_make_rejection("receiver.phone", cand_rcv["phone"], msg or "Invalid receiver phone.", ex))

    if "email" in cand_rcv and cand_rcv["email"] is not None:
        ok, msg = validate_email_address(cand_rcv["email"], required=False, side="receiver")
        if ok:
            acc_rcv["email"] = str(cand_rcv["email"]).strip().lower()
        else:
            rejected.append(_make_rejection("receiver.email", cand_rcv["email"], msg or "Invalid receiver email."))

    if "address" in cand_rcv and cand_rcv["address"] is not None:
        ok, msg = validate_street_address(cand_rcv["address"], side="receiver")
        if ok:
            acc_rcv["address"] = str(cand_rcv["address"]).strip()
        else:
            rejected.append(_make_rejection("receiver.address", cand_rcv["address"], msg or "Invalid delivery address."))

    if "city" in cand_rcv and cand_rcv["city"] is not None:
        ok, msg = validate_city_name(cand_rcv["city"], country=eff_dest, side="receiver")
        if ok:
            acc_rcv["city"] = str(cand_rcv["city"]).strip()
        else:
            rejected.append(_make_rejection("receiver.city", cand_rcv["city"], msg or "Invalid destination city."))

    if "state" in cand_rcv and cand_rcv["state"] is not None:
        ok, msg, canon = validate_state_name(cand_rcv["state"], country=eff_dest, side="receiver")
        if ok:
            acc_rcv["state"] = canon or str(cand_rcv["state"]).strip()
        else:
            rejected.append(_make_rejection("receiver.state", cand_rcv["state"], msg or "Invalid destination state/region."))

    for passthrough in ("email_skipped", "address_pending", "landmark"):
        if passthrough in cand_rcv and cand_rcv[passthrough] is not None:
            acc_rcv[passthrough] = cand_rcv[passthrough]

    # Postal code validation (destination_pincode / receiver.postal_code)
    raw_dest_pin = cand_rcv.get("postal_code") or cand_pkg.get("destination_pincode")
    pin_field = "receiver.postal_code" if "postal_code" in cand_rcv else "package.destination_pincode"
    if raw_dest_pin is not None:
        if not eff_dest:
            rejected.append(_make_rejection(pin_field, raw_dest_pin, "Please select the destination country first so I can validate the postal/ZIP code."))
        else:
            chk = validate_country_postal(str(eff_dest), str(raw_dest_pin), side="receiver")
            if chk.get("is_valid"):
                clean_pc = str(raw_dest_pin).strip().upper()
                acc_rcv["postal_code"] = clean_pc
                acc_pkg["destination_pincode"] = clean_pc
            else:
                rejected.append(_make_rejection(pin_field, raw_dest_pin, chk.get("message") or "Invalid postal/ZIP code.", chk.get("example")))

    # 4. Step 3 Package & Customs validations
    categories = get_authoritative_categories(db, tenant_id)
    if cand_pkg.get("category"):
        resolved_cat, cat_err = resolve_category(cand_pkg["category"], categories)
        if cat_err:
            rejected.append(_make_rejection("package.category", cand_pkg["category"], cat_err))
        elif resolved_cat:
            acc_pkg["category"] = resolved_cat

    if "shipment_type" in cand_pkg and cand_pkg["shipment_type"] is not None:
        stype = str(cand_pkg["shipment_type"]).strip().lower()
        if stype in ("document", "documents"):
            acc_pkg["shipment_type"] = "document"
            acc_pkg.setdefault("category", "Document & Parcels")
        elif stype in ("parcel", "goods", "goods/parcel"):
            acc_pkg["shipment_type"] = "parcel"

    raw_item = cand_pkg.get("raw_item_description")
    corr_item = cand_pkg.get("item_description")
    if corr_item is not None or raw_item is not None:
        item_val = str(corr_item or raw_item or "").strip()
        for probe in filter(None, {item_val, str(raw_item or "").strip()}):
            comp = check_item_customs_compliance(item_description=probe, destination_country=str(eff_dest or "United States"))
            if comp.get("status") == "PROHIBITED":
                prohibited_blocked = True
                rejected.append(_make_rejection(
                    "package.item_description",
                    item_val,
                    f"Prohibited goods detected: {comp.get('recommendation') or 'Cannot ship restricted/prohibited goods.'}",
                ))
                break
        if not prohibited_blocked:
            if len(item_val) < 3 or _is_placeholder_text(item_val):
                rejected.append(_make_rejection("package.item_description", item_val, "Please describe the item being shipped (at least 3 characters)."))
            else:
                acc_pkg["item_description"] = item_val

    if "weight_pending" in cand_pkg and cand_pkg["weight_pending"] is True:
        acc_pkg["weight_pending"] = True
        acc_pkg.setdefault("actual_weight", 1.0)
    if "actual_weight" in cand_pkg and cand_pkg["actual_weight"] is not None:
        eff_boxes = int(cand_pkg.get("num_packages") or current_pkg.get("num_packages") or 1)
        max_w = MULTI_BOX_MAX_KG if eff_boxes > 1 or cand_pkg.get("is_multi_box") else SINGLE_BOX_MAX_KG
        try:
            wt = float(cand_pkg["actual_weight"])
            if wt < SINGLE_BOX_MIN_KG or wt > max_w:
                rejected.append(_make_rejection("package.actual_weight", cand_pkg["actual_weight"], f"Weight must be between {SINGLE_BOX_MIN_KG} kg and {max_w:.0f} kg (received {wt} kg)."))
            else:
                acc_pkg["actual_weight"] = wt
                acc_pkg["weight_pending"] = False
        except (TypeError, ValueError):
            rejected.append(_make_rejection("package.actual_weight", cand_pkg["actual_weight"], "Weight must be a valid positive number in kg."))

    for dim in ("length", "width", "height"):
        if dim in cand_pkg and cand_pkg[dim] is not None:
            try:
                fv = float(cand_pkg[dim])
                if fv <= 0 or fv > MAX_DIM_CM:
                    rejected.append(_make_rejection(f"package.{dim}", cand_pkg[dim], f"{dim.title()} must be between 1 cm and {MAX_DIM_CM:.0f} cm."))
                else:
                    acc_pkg[dim] = fv
            except (TypeError, ValueError):
                rejected.append(_make_rejection(f"package.{dim}", cand_pkg[dim], f"{dim.title()} must be a positive number in cm."))

    eff_cat = acc_pkg.get("category") or current_pkg.get("category")
    if "declared_value" in cand_pkg and cand_pkg["declared_value"] is not None:
        try:
            dv = float(cand_pkg["declared_value"])
            if eff_cat == "Document & Parcels" and dv == 0:
                acc_pkg["declared_value"] = 0.0
                acc_cst["declared_value"] = 0.0
            elif dv <= 0 or dv > MAX_DECLARED_VALUE_INR:
                rejected.append(_make_rejection("package.declared_value", cand_pkg["declared_value"], f"Declared value must be between INR 1 and INR {MAX_DECLARED_VALUE_INR:,.0f}."))
            else:
                acc_pkg["declared_value"] = dv
                acc_cst["declared_value"] = dv
        except (TypeError, ValueError):
            rejected.append(_make_rejection("package.declared_value", cand_pkg["declared_value"], "Declared value must be a valid numeric amount in INR."))

    for pkg_pass in ("origin_city", "origin_pincode", "destination_city", "num_packages", "dimensions_skipped", "special_instructions", "is_multi_box"):
        if pkg_pass in cand_pkg and cand_pkg[pkg_pass] is not None:
            acc_pkg[pkg_pass] = cand_pkg[pkg_pass]

    if "shipment_purpose" in cand_cst and cand_cst["shipment_purpose"] is not None:
        purp = str(cand_cst["shipment_purpose"]).strip().lower()
        if purp in ("personal", "gift", "commercial"):
            acc_cst["shipment_purpose"] = purp
        else:
            rejected.append(_make_rejection("customs.shipment_purpose", cand_cst["shipment_purpose"], "Shipment purpose must be Personal, Gift, or Commercial."))
    for cst_pass in ("hs_code", "goods_description", "item_quantity", "currency"):
        if cst_pass in cand_cst and cand_cst[cst_pass] is not None:
            acc_cst[cst_pass] = cand_cst[cst_pass]

    return (
        {
            "package_data": acc_pkg,
            "sender_data": acc_snd,
            "receiver_data": acc_rcv,
            "customs_data": acc_cst,
        },
        rejected,
        prohibited_blocked,
    )


def compute_missing_fields(
    pkg: Dict[str, Any],
    sender: Dict[str, Any],
    receiver: Dict[str, Any],
    customs: Dict[str, Any],
) -> List[str]:
    """Return missing required booking slots in guided /book/ order: Step 1 Sender -> Step 2 Receiver -> Step 3 Package."""
    missing: List[str] = []
    is_doc = (pkg.get("category") or "") == "Document & Parcels" or str(pkg.get("shipment_type") or "").lower() == "document"

    # Step 1: Sender & Pickup Details (India)
    if not sender.get("address_pending"):
        for f in ("full_name", "phone", "email", "pincode"):
            if not sender.get(f):
                missing.append(f"sender.{f}")
        if not sender.get("address_line1") and not (sender.get("house_no") and sender.get("street")):
            missing.append("sender.address_line1")
        for f in ("city", "state"):
            if not sender.get(f):
                missing.append(f"sender.{f}")

    # Step 2: Receiver & Delivery Destination
    if not pkg.get("destination_country"):
        missing.append("package.destination_country")
    if not receiver.get("address_pending"):
        for f in ("full_name", "phone", "address", "city", "state", "postal_code"):
            if not receiver.get(f):
                missing.append(f"receiver.{f}")
    elif not pkg.get("destination_pincode") and not receiver.get("postal_code"):
        missing.append("receiver.postal_code")

    # Step 3: Package & Carrier Specifications
    if not pkg.get("category") and not pkg.get("shipment_type"):
        missing.append("package.category")
    if not is_doc and not pkg.get("item_description"):
        missing.append("package.item_description")
    if not pkg.get("weight_pending") and pkg.get("actual_weight") in (None, "", 0):
        missing.append("package.actual_weight")
    if not is_doc and pkg.get("declared_value") in (None, "", 0):
        missing.append("package.declared_value")
    if not is_doc and not customs.get("shipment_purpose"):
        missing.append("customs.shipment_purpose")
    return missing


def compute_next_chat_slot(
    pkg: Dict[str, Any],
    sender: Dict[str, Any],
    receiver: Dict[str, Any],
    customs: Dict[str, Any],
    quote: Optional[Dict[str, Any]] = None,
) -> Optional[str]:
    """Return the exact next conversational prompt key including optional step-by-step chat prompts."""
    missing = compute_missing_fields(pkg, sender, receiver, customs)
    # Offer optional sender.address_line2 right after address_line1 when not skipped
    if (
        not sender.get("address_pending")
        and sender.get("address_line1")
        and not sender.get("address_line2")
        and not sender.get("address_line2_skipped")
        and (not missing or not missing[0].startswith("sender.") or missing[0] in ("sender.city", "sender.state"))
    ):
        if "sender.city" in missing or "sender.state" in missing or (missing and not missing[0].startswith("sender.")):
            return "sender.address_line2"
    # Offer optional receiver.email right after receiver.phone when not skipped
    if (
        not receiver.get("address_pending")
        and receiver.get("phone")
        and not receiver.get("email")
        and not receiver.get("email_skipped")
        and missing
        and missing[0] in ("receiver.address", "receiver.city", "receiver.state", "receiver.postal_code")
    ):
        return "receiver.email"
    if missing:
        return missing[0]
    # Offer optional dimensions once weight is given unless skipped
    if (
        not pkg.get("weight_pending")
        and pkg.get("actual_weight")
        and not pkg.get("dimensions_skipped")
        and not (pkg.get("length") and pkg.get("width") and pkg.get("height"))
        and (pkg.get("category") or "") != "Document & Parcels"
    ):
        return "package.dimensions"
    if not (quote or {}).get("selected_courier"):
        return "quote.selected_courier"
    return None
