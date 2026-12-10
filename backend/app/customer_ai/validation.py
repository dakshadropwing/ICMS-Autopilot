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
MAX_DIM_CM = 300.0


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
        if key in low:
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
    digits = re.sub(r"\D", "", raw)
    if len(digits) < 7 or len(digits) > 15 or len(set(digits)) <= 1:
        example = "+91 9876543210" if (country or "").lower() == "india" else "+44 7700 900123"
        return False, f"'{raw}' is not a valid {side} mobile number (7-15 digits required, e.g. {example})."
    if (country or "").lower() == "india":
        # Strip leading 91 if 12 digits or 0 if 11 digits
        local = digits[2:] if len(digits) == 12 and digits.startswith("91") else (digits[1:] if len(digits) == 11 and digits.startswith("0") else digits)
        if len(local) != 10 or local[0] not in "6789":
            return False, f"'{raw}' does not look like a valid Indian mobile number (10 digits starting 6-9, e.g. +91 9876543210)."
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

    # Validate complete origin -> destination route when both are present
    if origin and dest:
        lane = validate_shipping_lane(origin, dest)
        if not lane.get("is_valid"):
            errors.append({
                "field": lane.get("error_field") or "destination_country",
                "step": 1,
                "message": lane.get("reason") or f"Route {origin} -> {dest} is not supported.",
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

    # Prohibited goods compliance check
    desc = " ".join(str(pkg.get(k) or "") for k in ("item_description", "special_instructions", "category")).strip()
    if desc:
        comp = check_item_customs_compliance(
            item_description=desc,
            destination_country=dest or "United States",
        )
        status_val = comp.get("status")
        if status_val == "PROHIBITED":
            prohibited_blocked = True
            errors.append({
                "field": "item_description",
                "step": 1,
                "message": f"Prohibited goods detected: {comp.get('recommendation') or 'Cannot ship restricted/prohibited goods.'}",
            })
    return errors, prohibited_blocked


def validate_sender_section(sender: Dict[str, Any], origin_country: Optional[str] = None) -> List[Dict[str, Any]]:
    errors: List[Dict[str, Any]] = []
    norm_origin = normalize_country_name(origin_country) if origin_country else None
    if sender.get("country") and norm_origin:
        snd_c = normalize_country_name(sender.get("country"))
        if snd_c and snd_c.lower() != norm_origin.lower():
            errors.append({
                "field": "sender.country",
                "step": 2,
                "message": f"Sender country ({snd_c}) does not match confirmed origin country ({norm_origin}). Please confirm if you want to update your origin country to {snd_c}.",
            })
    effective_origin = norm_origin or normalize_country_name(sender.get("country"))
    if sender.get("full_name") and len(str(sender["full_name"]).strip()) < 2:
        errors.append({"field": "sender.full_name", "step": 2, "message": "Sender full name must be at least 2 characters."})
    if sender.get("phone"):
        ok, msg = validate_phone_number(sender.get("phone"), country=effective_origin, side="sender")
        if not ok:
            errors.append({"field": "sender.phone", "step": 2, "message": msg})
    if sender.get("email") and not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", str(sender["email"]).strip()):
        errors.append({"field": "sender.email", "step": 2, "message": "Please enter a valid sender email address."})
    if sender.get("pincode") and effective_origin:
        chk = validate_country_postal(effective_origin, sender.get("pincode"), side="sender")
        if not chk.get("is_valid"):
            errors.append({"field": "sender.pincode", "step": 2, "message": chk.get("message"), "example": chk.get("example")})
    return errors


def validate_receiver_section(receiver: Dict[str, Any], fallback_country: Optional[str] = None) -> List[Dict[str, Any]]:
    errors: List[Dict[str, Any]] = []
    confirmed_dest = normalize_country_name(fallback_country) if fallback_country else None
    rcv_c = normalize_country_name(receiver.get("country")) if receiver.get("country") else None
    if rcv_c and confirmed_dest and rcv_c.lower() != confirmed_dest.lower():
        errors.append({
            "field": "receiver.country",
            "step": 3,
            "message": f"Receiver country ({rcv_c}) does not match confirmed destination country ({confirmed_dest}). Please confirm before changing destination.",
        })
    dest_country = confirmed_dest or rcv_c
    if dest_country and not receiver.get("country"):
        receiver["country"] = dest_country
    if receiver.get("full_name") and len(str(receiver["full_name"]).strip()) < 2:
        errors.append({"field": "receiver.full_name", "step": 3, "message": "Receiver full name must be at least 2 characters."})
    if receiver.get("phone"):
        ok, msg = validate_phone_number(receiver.get("phone"), country=dest_country, side="receiver")
        if not ok:
            errors.append({"field": "receiver.phone", "step": 3, "message": msg})
    if receiver.get("email") and not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", str(receiver["email"]).strip()):
        errors.append({"field": "receiver.email", "step": 3, "message": "Please enter a valid receiver email address."})
    if receiver.get("postal_code") and dest_country:
        chk = validate_country_postal(dest_country, receiver.get("postal_code"), side="receiver")
        if not chk.get("is_valid"):
            errors.append({"field": "receiver.postal_code", "step": 3, "message": chk.get("message"), "example": chk.get("example")})
    return errors


def compute_missing_fields(
    pkg: Dict[str, Any],
    sender: Dict[str, Any],
    receiver: Dict[str, Any],
    customs: Dict[str, Any],
) -> List[str]:
    missing: List[str] = []
    # Step 1 required — explicit Origin AND Destination FIRST
    for f in ("origin_country", "destination_country", "destination_pincode", "category", "actual_weight", "item_description", "declared_value"):
        if pkg.get(f) in (None, "", 0) and not (f == "declared_value" and pkg.get(f) == 0 and pkg.get("category") == "Document & Parcels"):
            missing.append(f"package.{f}")
    # Dimensions recommended/required for parcels
    if (pkg.get("category") or "") != "Document & Parcels":
        for d in ("length", "width", "height"):
            if pkg.get(d) in (None, "", 0):
                missing.append(f"package.{d}")
    # Step 2 required
    for f in ("full_name", "phone", "city", "pincode"):
        if not sender.get(f):
            missing.append(f"sender.{f}")
    if not sender.get("address_line1") and not (sender.get("house_no") and sender.get("street")):
        missing.append("sender.address_line1")
    # Step 3 required
    for f in ("full_name", "phone", "address", "city", "state", "postal_code"):
        if not receiver.get(f):
            missing.append(f"receiver.{f}")
    # Customs purpose
    if not customs.get("shipment_purpose") and (pkg.get("category") or "") != "Document & Parcels":
        missing.append("customs.shipment_purpose")
    return missing
