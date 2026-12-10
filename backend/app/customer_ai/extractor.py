"""Hybrid Deterministic + LLM Structured Information Extractor for Customer Shipping AI.

Extracts multi-field shipment, sender, receiver, customs, courier-selection,
confirmation, tracking, and history intents from customer natural language.
All extracted fields are strictly validated downstream by `validation.py` —
extraction never invents prices, AWBs, or confirmation states.
"""
import datetime
import json
import logging
import re
from typing import Any, Dict, List, Optional

from app.ai.llm_client import llm_client
from app.core.country_registry import RESTRICTED_SANCTIONED_COUNTRIES, normalize_country_pair
from app.customer_ai.autocorrect import (
    autocorrect_item_description,
    normalize_extracted_fields,
)
from app.customer_ai.validation import (
    COUNTRY_ALIASES,
    CANONICAL_CATEGORIES,
    normalize_country_name,
    resolve_category,
)

logger = logging.getLogger("icms.customer_ai.extractor")

_CONFIRM_RE = re.compile(
    r"^\s*(?:yes|yeah|yep|confirm(?:\s+(?:booking|the\s+booking|order|summary|price|this))?|proceed(?:\s+to\s+pay(?:ment)?)?|go\s+ahead|book\s+it|book\s+now|approve|looks\s+good)\b",
    re.I,
)
_CANCEL_RE = re.compile(
    r"^\s*(?:cancel(?:\s+(?:this|the|my)?\s*(?:booking|order|shipment))?|abort|never\s*mind|stop\s+booking)\s*[!.]?$",
    re.I,
)
_CHANGE_COURIER_RE = re.compile(
    r"\b(?:change(?:\s+the)?\s+(?:courier|carrier)|other\s+couriers?|switch\s+(?:to\s+)?(?:the\s+)?(?:courier|carrier|dhl|fedex|ups|aramex|atlantic|uniex)|(?:use|select|choose)\s+(?:dhl|fedex|ups|aramex|atlantic|uniex))\b",
    re.I,
)
_TRACK_RE = re.compile(
    r"\b(?:track(?:\s+my)?|where\s+is\s+my\s+(?:parcel|package|shipment)|latest\s+(?:shipment\s+)?status|has\s+my\s+parcel\s+been\s+picked\s+up|when\s+will\s+it\s+arrive|stuck\s+in\s+customs|why\s+is\s+my\s+shipment\s+delayed|tracking\s+history)\b",
    re.I,
)
_HISTORY_RE = re.compile(
    r"\b(?:previous\s+(?:shipments|bookings)|active\s+shipments|completed\s+shipments|pending\s+bookings|payment\s+history|my\s+invoices|recent\s+orders|last\s+shipment|all\s+my\s+(?:active\s+)?shipments)\b",
    re.I,
)

_KNOWN_COUNTRY_WORDS = sorted(
    set(
        list(COUNTRY_ALIASES.keys())
        + list(RESTRICTED_SANCTIONED_COUNTRIES.keys())
        + [
            "united kingdom", "united states", "united arab emirates", "canada", "australia",
            "germany", "france", "singapore", "saudi arabia", "japan", "netherlands", "india",
            "italy", "spain", "switzerland", "ireland", "sweden", "belgium", "qatar", "kuwait",
            "oman", "bahrain", "malaysia", "new zealand", "south korea", "thailand", "philippines",
            "nepal", "bangladesh", "sri lanka", "maldives", "mauritius", "brazil", "mexico",
        ]
    ),
    key=len,
    reverse=True,
)


def classify_customer_turn(message: str, session_state: str) -> str:
    txt = (message or "").strip()
    if _CANCEL_RE.match(txt):
        return "cancel"
    # Strict approval gate: never interpret ambiguous 'ok'/'fine'/'thanks' as confirmation,
    # and only permit confirmation once the complete Booking Review summary has been reached.
    if session_state in ("BOOKING_REVIEW", "BOOKING_CONFIRMED", "COURIER_SELECTED") and _CONFIRM_RE.match(txt):
        return "confirm"
    if _TRACK_RE.search(txt):
        return "tracking"
    if _HISTORY_RE.search(txt):
        return "history"
    if _CHANGE_COURIER_RE.search(txt):
        return "change_courier"
    return "booking_collect"


def _extract_reference(text: str) -> Optional[str]:
    m = re.search(r"\b((?:ICMS|AWB|BK|ORD|INV)-[A-Z0-9-]+)\b", text, re.I)
    return m.group(1).upper() if m else None


def _extract_route_from_to(text: str, missing_fields: Optional[List[str]] = None) -> Dict[str, Any]:
    out: Dict[str, Any] = {}
    # Match "... from <city, country> to <city, country>" (keep commas inside city,country!)
    m = re.search(
        r"\bfrom\s+([A-Za-z\s,.-]{2,45}?)\s+to\s+([A-Za-z0-9\s,.-]{2,70}?)(?:\.|;|$|\s+(?:weight|with|weighing|carrying|containing|postal|postcode|pin\s*code|pincode|zip)\b|\s+\d+(?:\.\d+)?\s*(?:kg|cm|boxes?)\b)",
        text,
        re.I,
    )
    if not m:
        m_to = re.search(
            r"\b(?:ship|send|deliver)?\s*\bto\s+([A-Za-z0-9\s,.-]{2,60}?)(?:\.|;|$|\s+(?:weight|with|weighing|carrying|containing|postal|postcode|pin\s*code|pincode|zip)\b|\s+\d+(?:\.\d+)?\s*(?:kg|cm|boxes?)\b)",
            text,
            re.I,
        )
    else:
        m_to = None

    if m:
        orig_raw = m.group(1).strip(" ,.")
        orig_parts = [p.strip() for p in orig_raw.split(",") if p.strip()]
        if orig_parts:
            orig_code, orig_name = normalize_country_pair(orig_parts[-1])
            if orig_name or orig_parts[-1].lower() in _KNOWN_COUNTRY_WORDS:
                out["origin_country"] = orig_name or normalize_country_name(orig_parts[-1])
                if orig_code:
                    out["origin_country_code"] = orig_code
                if len(orig_parts) >= 2:
                    out["origin_city"] = orig_parts[0]
            else:
                matched_orig = next((cw for cw in _KNOWN_COUNTRY_WORDS if orig_raw.lower().endswith(cw)), None)
                if matched_orig:
                    oc, on = normalize_country_pair(matched_orig)
                    out["origin_country"] = on or normalize_country_name(matched_orig)
                    if oc:
                        out["origin_country_code"] = oc
                    city_part = orig_raw[: len(orig_raw) - len(matched_orig)].strip(" ,.")
                    if city_part:
                        out["origin_city"] = city_part
                else:
                    out["origin_city"] = orig_parts[0]
        dest_raw = m.group(2).strip(" ,.")
    elif m_to:
        dest_raw = m_to.group(1).strip(" ,.")
    else:
        dest_raw = ""

    # Explicit "origin ..." / "shipped from <country>" / "picked up from <country>"
    if "origin_country" not in out:
        orig_m = re.search(
            r"\b(?:origin(?:\s+country)?(?:\s+is|:)?|shipp?(?:ed|ing)?\s+from|pick(?:ed)?\s+up\s+from|from)\s+([A-Za-z\s.-]{2,35}?)(?:\.|,|;|$|\s+to\b|\s+for\b)",
            text,
            re.I,
        )
        if orig_m:
            cand = orig_m.group(1).strip(" ,.")
            oc, on = normalize_country_pair(cand)
            if on or cand.lower() in _KNOWN_COUNTRY_WORDS:
                out["origin_country"] = on or normalize_country_name(cand)
                if oc:
                    out["origin_country_code"] = oc
            elif missing_fields and missing_fields[0] == "package.origin_country" and cand.lower() not in ("home", "here", "office", "my"):
                out["origin_country"] = cand

    if dest_raw:
        dest_clean = re.sub(r",?\s*\b([A-Z]{1,2}[0-9][A-Z0-9]?\s?[0-9][A-Z]{2}|\d{5,6}(?:-\d{4})?)\b\s*$", "", dest_raw, flags=re.I).strip(" ,.")
        dest_parts = [p.strip() for p in dest_clean.split(",") if p.strip()]
        if dest_parts:
            dc, dn = normalize_country_pair(dest_parts[-1])
            if dn or dest_parts[-1].lower() in _KNOWN_COUNTRY_WORDS:
                out["destination_country"] = dn or normalize_country_name(dest_parts[-1])
                if dc:
                    out["destination_country_code"] = dc
                if len(dest_parts) >= 2:
                    out["destination_city"] = dest_parts[0]
            else:
                matched_country = next((cw for cw in _KNOWN_COUNTRY_WORDS if dest_clean.lower().endswith(cw)), None)
                if matched_country:
                    dc2, dn2 = normalize_country_pair(matched_country)
                    out["destination_country"] = dn2 or normalize_country_name(matched_country)
                    if dc2:
                        out["destination_country_code"] = dc2
                    city_part = dest_clean[: len(dest_clean) - len(matched_country)].strip(" ,.")
                    if city_part:
                        out["destination_city"] = city_part
                else:
                    out["destination_city"] = dest_parts[0]

    # Standalone country answer matching the currently awaited route endpoint!
    top_missing = missing_fields[0] if missing_fields else ""
    if "origin_country" not in out and top_missing == "package.origin_country":
        cleaned_full = text.strip(" .!?,")
        oc, on = normalize_country_pair(cleaned_full)
        if on:
            out["origin_country"] = on
            out["origin_country_code"] = oc
        elif 1 <= len(cleaned_full.split()) <= 4 and re.fullmatch(r"[A-Za-z\s.-]+", cleaned_full):
            out["origin_country"] = cleaned_full

    if "destination_country" not in out:
        for cw in _KNOWN_COUNTRY_WORDS:
            if cw == "in":
                continue
            if re.search(rf"\b(?:to|destination(?:\s+country)?|country|deliver\s+to|ship\s+to)\s*(?:is|:)?\s*{re.escape(cw)}\b", text, re.I) or (
                top_missing in ("", "package.destination_country", "sender.address_line2", "receiver.email")
                and re.fullmatch(rf"\s*{re.escape(cw)}\s*[.!]*", text, re.I)
            ):
                dc, dn = normalize_country_pair(cw)
                out["destination_country"] = dn or normalize_country_name(cw)
                if dc:
                    out["destination_country_code"] = dc
                break
        if "destination_country" not in out and top_missing == "package.destination_country":
            cleaned_full = text.strip(" .!?,")
            dc, dn = normalize_country_pair(cleaned_full)
            if on := dn:
                out["destination_country"] = on
                out["destination_country_code"] = dc
            elif 1 <= len(cleaned_full.split()) <= 4 and re.fullmatch(r"[A-Za-z\s.-]+", cleaned_full):
                out["destination_country"] = cleaned_full

    return out


def extract_deterministic_fields(
    message: str,
    *,
    expected_side: str = "package",
    missing_fields: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """Deterministically parse weights, dims, phone, email, postal, route, category, names."""
    text = (message or "").strip()
    low = text.lower()
    pkg: Dict[str, Any] = {}
    sender: Dict[str, Any] = {}
    receiver: Dict[str, Any] = {}
    customs: Dict[str, Any] = {}
    misc: Dict[str, Any] = {}

    ref = _extract_reference(text)
    if ref:
        misc["reference"] = ref

    # Courier mention
    cm = re.search(r"\b(DHL|FedEx|UPS|Aramex|Atlantic)\b", text, re.I)
    if cm:
        misc["preferred_courier"] = cm.group(1).upper() if cm.group(1).lower() in ("dhl", "ups") else cm.group(1).title()

    # Route ("from Pune, India to London, UK" / standalone origin / destination)
    route = _extract_route_from_to(text, missing_fields=missing_fields)
    pkg.update(route)

    # Category & item description heuristic (run token-typo pass first so "documnts"/"clths" resolve too)
    # Scrub field-label phone fragments so "phone +1415..." is never misread as item "phone" (Electronics)
    cat_probe = re.sub(r"\b(?:phone|mobile|tel|contact(?:\s+number)?)\s*(?:no\.?|is|:)?\s*[+\d][\d\s\-()]{1,22}", " ", text, flags=re.I)
    normalized_text, _ = autocorrect_item_description(cat_probe, field_name="package.item_description")
    cat_code, _ = resolve_category(cat_probe, CANONICAL_CATEGORIES)
    if not cat_code and normalized_text != cat_probe:
        cat_code, _ = resolve_category(normalized_text, CANONICAL_CATEGORIES)
    if cat_code:
        pkg["category"] = cat_code

    if re.search(r"\b(?:documents?|docs?|documnts|letters?|papers?|passport)\b", normalized_text, re.I) and not re.search(r"\b(?:goods|parcel|merchandise|electronics|clothes)\b", normalized_text, re.I):
        pkg.setdefault("shipment_type", "document")
        pkg.setdefault("category", "Document & Parcels")
    elif re.search(r"\b(?:goods(?:\s*/\s*parcel)?|parcel|merchandise|box(?:es)?)\b", normalized_text, re.I):
        pkg.setdefault("shipment_type", "parcel")

    # Unknown weight / conservative estimate toggle
    if re.search(r"\b(?:don'?t\s+know\s+(?:the\s+)?weight|weight\s+(?:is\s+)?unknown|not\s+sure\s+(?:about\s+)?(?:the\s+)?weight|weigh\s+later|estimate\s+weight|approximate\s+weight|skip\s+weight)\b", low):
        pkg["weight_pending"] = True

    # Check prohibited item words or explicit contents phrase
    item_m = re.search(
        r"\b(?:send(?:ing)?|ship(?:ping)?|contents?(?:\s+is|\s+are|:)?|parcel\s+contains?)\s+([A-Za-z0-9 ,&-]{2,50}?)(?:\s+from\b|\s+to\b|\s+weigh|\.|,|;|$)",
        text,
        re.I,
    )
    if item_m:
        candidate = item_m.group(1).strip(" ,.")
        if not any(candidate.lower() == cw for cw in _KNOWN_COUNTRY_WORDS):
            pkg["item_description"] = candidate
    for kw in (
        "lithium battery", "lithium batteries", "loose battery", "loose batteries",
        "perfume", "perfumes", "aerosol", "power bank", "flammable", "liquids",
        "battery", "batteries", "lithium", "clothes", "medicines", "laptop",
        "spices", "books", "documents", "cotton shirts",
    ):
        if re.search(rf"\b{re.escape(kw)}\b", normalized_text, re.I):
            pkg.setdefault("item_description", normalized_text if (missing_fields and missing_fields[0] == "package.item_description") else kw)
            break

    # Weight ("5 kg", "-2 kg", "make the weight 7 kg")
    wm = re.search(r"(-?\d+(?:\.\d+)?)\s*(?:kgs?|kilograms?)\b", low)
    if wm:
        pkg["actual_weight"] = float(wm.group(1))
    elif re.search(r"\bweight\b", low):
        wm2 = re.search(r"\bweight\s*(?:is|=|:|to)?\s*(-?\d+(?:\.\d+)?)\b", low)
        if wm2:
            pkg["actual_weight"] = float(wm2.group(1))

    # Dimensions ("30x20x15", "30 by 20 by 15 cm")
    dm = re.search(r"(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)", low)
    if not dm:
        dm = re.search(r"(\d+(?:\.\d+)?)\s+by\s+(\d+(?:\.\d+)?)\s+by\s+(\d+(?:\.\d+)?)", low)
    if dm:
        pkg["length"] = float(dm.group(1))
        pkg["width"] = float(dm.group(2))
        pkg["height"] = float(dm.group(3))

    # Number of packages
    pm = re.search(r"\b(\d+)\s*(?:boxes?|packages?|parcels?|cartons?)\b", low)
    if pm:
        pkg["num_packages"] = int(pm.group(1))

    # Declared value
    vm = re.search(r"(?:declared\s+value|value|worth)\s*(?:of|is|:)?\s*(?:₹|inr|rs\.?|usd|\$)?\s*(\d+(?:\.\d+)?)", low)
    if vm:
        pkg["declared_value"] = float(vm.group(1))
        customs["declared_value"] = float(vm.group(1))

    # Customs purpose
    for purp in ("personal", "gift", "commercial"):
        if re.search(rf"\b{purp}\b", low):
            customs["shipment_purpose"] = purp
            break
    hsm = re.search(r"\bhs\s*code\s*(?:is|:)?\s*(\d{4,10})\b", low)
    if hsm:
        customs["hs_code"] = hsm.group(1)

    # Pickup date & slot
    if "tomorrow" in low:
        sender["pickup_date"] = (datetime.date.today() + datetime.timedelta(days=1)).isoformat()
    else:
        dt_m = re.search(r"\b(20\d{2}-\d{2}-\d{2})\b", text)
        if dt_m:
            sender["pickup_date"] = dt_m.group(1)
    if "morning" in low or "9 am" in low:
        sender["pickup_slot"] = "9 AM – 12 PM"
    elif "afternoon" in low or "12 pm" in low:
        sender["pickup_slot"] = "12 PM – 3 PM"
    elif "evening" in low or "3 pm" in low:
        sender["pickup_slot"] = "3 PM – 6 PM"

    # Coupon code (never treat postal/zip/pin/HS code as promo coupon)
    cp_m = re.search(r"\b(?:promo(?:\s+code)?|coupon(?:\s+code)?|discount\s+code)\s*(?:is|:)?\s*([A-Z0-9_-]{4,20})\b", text, re.I)
    if cp_m and cp_m.group(1).upper() not in ("CODE", "PROMO", "COUPON", "POSTAL", "ZIP"):
        misc["coupon_code"] = cp_m.group(1).upper()

    # Email & Phone (capture loose email tokens with '@' too so typo domains/invalid emails are explicitly rejected)
    email_m = re.search(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b", text)
    if not email_m:
        email_m = re.search(r"\S+@\S+", text)
    phone_m = re.search(r"(?:\+\d{1,3}[\s-]?)?(?:\(?\d{2,4}\)?[\s-]?)?\d[\d\s-]{6,13}\d", text)

    target_side = expected_side
    if any(k in low for k in ("receiver", "recipient", "consignee", "deliver to", "delivery address")):
        target_side = "receiver"
    elif any(k in low for k in ("my name is", "i live in", "my address", "my number", "sender", "pickup from")):
        target_side = "sender"

    if email_m:
        if target_side == "receiver":
            receiver["email"] = email_m.group(0)
        else:
            sender["email"] = email_m.group(0)
    if phone_m:
        cand_phone = phone_m.group(0).strip()
        # Avoid mistaking weight/postal/dates for phone numbers
        digits = re.sub(r"\D", "", cand_phone)
        if 10 <= len(digits) <= 15 or cand_phone.startswith("+"):
            if target_side == "receiver":
                receiver["phone"] = cand_phone
            else:
                sender["phone"] = cand_phone
    else:
        explicit_phone_m = re.search(r"\b(?:phone|mobile|contact(?:\s+number)?|tel)\s*(?:is|:)?\s*([+\d][\d\s-]{2,18})", text, re.I)
        if explicit_phone_m:
            cand_short = explicit_phone_m.group(1).strip(" ,.")
            if target_side == "receiver":
                receiver["phone"] = cand_short
            else:
                sender["phone"] = cand_short

    # Explicit Name ("my name is Virat Kohli" / "Sender: Aarav Mehta" / "Receiver: Priya Nair")
    name_m = re.search(
        r"(?:my\s+name\s+is|i\s+am|sender(?:'s)?\s+name\s+is|receiver(?:'s)?\s+name\s+is|recipient\s+is|\b(?:sender|receiver|recipient|consignee|name)\s*:\s*)\s*([A-Z][a-zA-Z.'-]+(?:\s+[A-Z][a-zA-Z.'-]+){0,3})",
        text,
        re.I,
    )
    if name_m:
        nm = name_m.group(1).strip(" ,.")
        # Strip trailing connector/field words ("Virat Kohli and" / "Aarav Mehta phone")
        nm = re.sub(r"\s+(?:and|with|from|phone|mobile|number|email|address|city|pincode)$", "", nm, flags=re.I)
        if target_side == "receiver":
            receiver["full_name"] = nm
        else:
            sender["full_name"] = nm

    # Explicit Street Address ("address 42 MG Road Pune Maharashtra 411001" / "address: 221B Baker Street...")
    addr_m = re.search(
        r"\b(?:address|street|deliver(?:y)?\s+address)\s*(?:is|:)?\s+([^;\n]{5,140}?)(?=$|[;\n]|,\s*(?:city|state|postal|zip|pin\s*code|pincode)\b|\b(?:pickup\s+date|pickup\s+slot|phone|email|mobile|receiver|sender|purpose|declaration)\b|\b(?:city|state)\s*[:=])",
        text,
        re.I,
    )
    if addr_m:
        raw_addr = addr_m.group(1).strip(" ,.")
        if target_side == "receiver":
            receiver["address"] = raw_addr
        else:
            sender["address_line1"] = raw_addr
        # Infer common city if city not yet explicitly provided
        for known_city in (
            "Pune", "Mumbai", "Delhi", "New Delhi", "Bangalore", "Bengaluru", "Chennai", "Hyderabad",
            "Kolkata", "Ahmedabad", "Jaipur", "Surat", "Lucknow", "Kochi", "Chandigarh", "Indore",
            "London", "Manchester", "Birmingham", "New York", "Los Angeles", "San Francisco",
            "Chicago", "Houston", "Toronto", "Vancouver", "Dubai", "Abu Dhabi", "Singapore", "Sydney", "Melbourne",
        ):
            if re.search(rf"\b{re.escape(known_city)}\b", raw_addr, re.I):
                if target_side == "receiver":
                    receiver.setdefault("city", known_city)
                else:
                    sender.setdefault("city", known_city)
                break

    # Explicit city ("I live in Pune", "city Pune") and state ("state Greater London", "state Maharashtra")
    live_m = re.search(r"\b(?:i\s+live\s+in|city\s*(?:is|:)?)\s+([A-Za-z][A-Za-z\s]{1,30}?)(?:\.|,|;|$|\bwith\b|\band\b|\bstate\b)", text, re.I)
    if live_m:
        cty = live_m.group(1).strip(" ,.")
        if target_side == "receiver":
            receiver["city"] = cty
        elif target_side == "sender":
            sender["city"] = cty
    st_m = re.search(r"\bstate\s*(?:is|:)?\s+([A-Za-z][A-Za-z\s]{1,30}?)(?:\.|,|;|$|\bwith\b|\band\b|\bpostal\b|\bzip\b|\bpincode\b)", text, re.I)
    if st_m:
        st_val = st_m.group(1).strip(" ,.")
        if target_side == "receiver":
            receiver["state"] = st_val
        elif target_side == "sender":
            sender["state"] = st_val

    # Country-mismatch detection when user provides explicit country inside sender or receiver details
    explicit_c_m = re.search(
        r"(?:,|\bin)\s*(United States|USA|United Kingdom|UK|United Arab Emirates|UAE|Germany|Canada|Australia|Singapore|India)\s*[.!]*$",
        text,
        re.I,
    )
    if explicit_c_m:
        _, cname = normalize_country_pair(explicit_c_m.group(1))
        if cname:
            if target_side == "sender":
                sender["country"] = cname
            elif target_side == "receiver":
                receiver["country"] = cname

    # Standalone postal code extraction (UK alphanumeric / US/DE/AU/IN numeric)
    uk_pc = re.search(r"\b([A-Z]{1,2}[0-9][A-Z0-9]?\s?[0-9][A-Z]{2})\b", text, re.I)
    pc_pattern = re.compile(r"(?:(pin\s*code|pincode|postal\s*code|zip(?:\s*code)?|postcode)\s*(?:is|:)?\s*)?\b(\d{5,6}(?:-\d{4})?)\b", re.I)
    phone_digits_all = (re.sub(r"\D", "", phone_m.group(0)) if phone_m else "") + "|" + re.sub(r"\D", "", str(sender.get("phone") or receiver.get("phone") or ""))
    chosen_pc: Optional[str] = None
    for pm_pc in pc_pattern.finditer(text):
        has_label = bool(pm_pc.group(1))
        cand_pc = pm_pc.group(2)
        if not has_label and any(cand_pc in pd for pd in phone_digits_all.split("|") if pd):
            continue
        if has_label:
            chosen_pc = cand_pc
            break
        if chosen_pc is None:
            chosen_pc = cand_pc

    if uk_pc:
        code_val = uk_pc.group(1).upper()
        if target_side == "receiver" or (missing_fields and any("receiver.postal_code" in f for f in missing_fields)):
            receiver["postal_code"] = code_val
        if target_side in ("package", "receiver") or pkg.get("destination_country") or (missing_fields and "package.destination_pincode" in missing_fields):
            pkg["destination_pincode"] = code_val
    elif chosen_pc:
        code_val = chosen_pc
        explicit_rcv = any(k in low for k in ("receiver", "recipient", "consignee", "deliver to", "delivery address", "zip"))
        explicit_snd = any(k in low for k in ("sender", "pickup", "origin"))
        if explicit_rcv or target_side == "receiver":
            receiver["postal_code"] = code_val
        elif explicit_snd:
            sender["pincode"] = code_val
        elif missing_fields:
            top_m = missing_fields[0]
            if "sender.pincode" in top_m or target_side == "sender":
                sender["pincode"] = code_val
            elif "destination_pincode" in top_m:
                pkg["destination_pincode"] = code_val
            elif "receiver.postal_code" in top_m:
                receiver["postal_code"] = code_val
            else:
                pkg["destination_pincode"] = code_val
        elif target_side == "sender":
            sender["pincode"] = code_val
        else:
            pkg["destination_pincode"] = code_val

    return {
        "package_data": pkg,
        "sender_data": sender,
        "receiver_data": receiver,
        "customs_data": customs,
        "misc": misc,
    }


async def extract_fields_with_llm_fallback(
    message: str,
    *,
    current_step: int,
    missing_fields: List[str],
    existing_summary: Dict[str, Any],
    allow_llm: bool = True,
) -> Dict[str, Any]:
    """Run deterministic parser first, then optionally invoke LLM JSON extractor for rich natural utterances."""
    top_missing = missing_fields[0] if missing_fields else ""
    expected_side = "package"
    if top_missing.startswith("sender."):
        expected_side = "sender"
    elif top_missing.startswith("receiver."):
        expected_side = "receiver"
    elif top_missing.startswith("customs."):
        expected_side = "customs"

    det = extract_deterministic_fields(
        message,
        expected_side=expected_side,
        missing_fields=missing_fields,
    )

    clean = (message or "").strip()
    clean_low = clean.lower()

    # Explicit skip handling for optional conversational slots
    if re.fullmatch(r"\s*(?:skip|none|no|na|n/a|not\s+applicable|pass)\s*[.!]*", clean_low):
        if top_missing == "sender.address_line2":
            det["sender_data"]["address_line2_skipped"] = True
        elif top_missing == "receiver.email":
            det["receiver_data"]["email_skipped"] = True
        elif top_missing == "package.dimensions":
            det["package_data"]["dimensions_skipped"] = True

    # Explicit answer fallback routed to awaited slot so validator can either autocorrect or explicitly reject
    if clean and len(clean.split()) <= 16 and not any([det["package_data"], det["sender_data"], det["receiver_data"], det["customs_data"]]):
        if top_missing == "sender.full_name":
            det["sender_data"]["full_name"] = clean
        elif top_missing == "receiver.full_name":
            det["receiver_data"]["full_name"] = clean
        elif top_missing == "sender.phone":
            det["sender_data"]["phone"] = clean
        elif top_missing == "receiver.phone":
            det["receiver_data"]["phone"] = clean
        elif top_missing == "sender.email":
            det["sender_data"]["email"] = clean
        elif top_missing == "receiver.email":
            det["receiver_data"]["email"] = clean
        elif top_missing == "sender.pincode":
            det["sender_data"]["pincode"] = clean.upper()
        elif top_missing == "sender.address_line1":
            det["sender_data"]["address_line1"] = clean
        elif top_missing == "sender.address_line2":
            det["sender_data"]["address_line2"] = clean
        elif top_missing == "receiver.address":
            det["receiver_data"]["address"] = clean
        elif top_missing == "sender.city":
            det["sender_data"]["city"] = clean
        elif top_missing == "sender.state":
            det["sender_data"]["state"] = clean
        elif top_missing == "receiver.city":
            det["receiver_data"]["city"] = clean
        elif top_missing == "receiver.state":
            det["receiver_data"]["state"] = clean
        elif top_missing == "package.item_description":
            det["package_data"]["item_description"] = clean
        elif top_missing == "package.destination_country":
            det["package_data"]["destination_country"] = clean
        elif top_missing == "package.destination_pincode":
            det["package_data"]["destination_pincode"] = clean.upper()
        elif top_missing == "receiver.postal_code":
            det["receiver_data"]["postal_code"] = clean.upper()
        elif top_missing == "package.actual_weight":
            num_m = re.search(r"(-?\d+(?:\.\d+)?)", clean)
            if num_m:
                det["package_data"]["actual_weight"] = float(num_m.group(1))
            else:
                det["package_data"]["actual_weight"] = clean
        elif top_missing == "package.declared_value":
            num_m = re.search(r"(-?\d+(?:\.\d+)?)", clean)
            det["package_data"]["declared_value"] = float(num_m.group(1)) if num_m else clean
        elif top_missing == "package.category":
            det["package_data"]["category"] = clean

    # For complex multi-sentence inputs, optionally enrich via LLM structured JSON if configured
    has_llm_key = bool(
        getattr(llm_client, "openai_key", None)
        or getattr(llm_client, "gemini_key", None)
        or getattr(llm_client, "anthropic_key", None)
        or getattr(llm_client, "provider", "").lower() == "mock"
    )
    if allow_llm and len(clean.split()) >= 6 and has_llm_key:
        prompt = (
            "Extract ONLY explicitly stated shipping fields from the user message as valid JSON (no markdown).\n"
            f"Current step: {current_step}, currently awaiting: {top_missing or 'general'}\n"
            f"Already known summary: {json.dumps(existing_summary)}\n"
            "Return JSON with optional keys: package_data {origin_city, origin_country, origin_pincode, destination_country, destination_city, destination_pincode, category, shipment_type, weight_pending, actual_weight, length, width, height, num_packages, item_description, declared_value}, "
            "sender_data {full_name, phone, email, address_line1, address_line2, city, state, pincode, landmark}, "
            "receiver_data {full_name, phone, email, address, city, state, postal_code, landmark}, "
            "customs_data {shipment_purpose, hs_code, goods_description}.\n"
            "Never invent values not stated in the user message."
        )
        try:
            llm_resp = await llm_client.generate_response(
                [{"role": "user", "content": clean}],
                system_prompt=prompt,
                temperature=0.0,
                max_tokens=450,
            )
            raw_txt = (llm_resp.content or "").strip()
            m_json = re.search(r"\{[\s\S]*\}", raw_txt)
            llm_out = json.loads(m_json.group(0)) if m_json else None
            if isinstance(llm_out, dict):
                for section in ("package_data", "sender_data", "receiver_data", "customs_data"):
                    src = llm_out.get(section)
                    if isinstance(src, dict):
                        for k, v in src.items():
                            if v not in (None, "", []) and k not in det[section]:
                                det[section][k] = v
        except Exception as exc:
            logger.debug("LLM structured extraction skipped/fallback (%s)", exc)

    pkg_ctx = existing_summary.get("package") or {}
    det, autocorrections = normalize_extracted_fields(
        det,
        origin_country=pkg_ctx.get("origin_country") or "India",
        destination_country=pkg_ctx.get("destination_country"),
    )
    det["autocorrections"] = autocorrections
    return det
