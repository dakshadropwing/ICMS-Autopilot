"""Generic delivery-partner rate-card engine.

Every delivery partner (DHL, FedEx, Atlantic, UPS, Aramex, ...) is represented
by one `DeliveryPartner` config row plus (for RATE_CARD partners) `PartnerZone`
and `PartnerRateSlab` rows imported from that vendor's own rate sheet. This
module is the ONLY place that knows how to turn (partner, country, postcode,
chargeable weight) into a vendor cost — vendor-specific quirks live in the
imported data, not in code, so a new vendor needs no code change, only an
import.

DERIVED partners (no rate card of their own, e.g. UPS/Aramex until their
sheets arrive) get their base cost from a configured multiplier applied to a
reference RATE_CARD partner's cost for the same shipment.
"""
import datetime
import logging
from typing import Optional, Dict, List, Union

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.delivery_partner import DeliveryPartner, PartnerZone, PartnerRateSlab
from app.models.pricing_rule import PricingConfig

logger = logging.getLogger("icms.pricing.partner")


def _f(value, fallback: float) -> float:
    return float(value) if value is not None else float(fallback)


def list_active_partners(db: Session) -> List[DeliveryPartner]:
    return db.query(DeliveryPartner).filter(DeliveryPartner.is_active.is_(True)).all()


def get_partner(db: Session, code: str) -> Optional[DeliveryPartner]:
    return db.query(DeliveryPartner).filter(DeliveryPartner.code == code.upper()).first()

COUNTRY_ALIASES = {
    "usa": ["united states", "united states of america", "us", "america"],
    "us": ["united states", "united states of america", "usa", "america"],
    "united states": ["usa", "us", "united states of america", "america"],
    "united states of america": ["usa", "us", "united states", "america"],
    "america": ["usa", "us", "united states", "united states of america"],
    "uk": ["united kingdom", "great britain", "britain", "england", "gb"],
    "gb": ["united kingdom", "great britain", "uk", "britain", "england"],
    "united kingdom": ["uk", "great britain", "gb", "britain", "england"],
    "great britain": ["uk", "gb", "united kingdom", "britain"],
    "uae": ["united arab emirates", "emirates", "dubai", "ae"],
    "ae": ["united arab emirates", "uae", "emirates", "dubai"],
    "united arab emirates": ["uae", "emirates", "dubai", "ae"],
    "dubai": ["united arab emirates", "uae", "emirates", "ae"],
    "germany": ["de", "deutschland"],
    "de": ["germany", "deutschland"],
    "canada": ["ca"],
    "ca": ["canada"],
    "australia": ["au"],
    "au": ["australia"],
}


def resolve_zone(db: Session, partner_code: str, country: str,
                 postal_code: Optional[str] = None, service: Optional[str] = None) -> Optional[PartnerZone]:
    """Resolve a destination to this partner's zone.

    Enforces country-aware resolution hierarchy:
      1. Exact Postcode / Postcode Prefix (scoped strictly by destination country)
      2. Postcode Range (scoped strictly by destination country)
      3. Country default (exact, aliases, substring fallback)

    A postcode rule from Country A can NEVER leak to Country B.
    """
    country_clean = (country or "").strip().lower()
    if not country_clean:
        return None

    country_candidates = [country_clean] + COUNTRY_ALIASES.get(country_clean, [])

    if postal_code:
        postal_clean = str(postal_code).strip().upper().replace(" ", "")

        # 1. Postcode Prefix / Exact match (longest prefix down to 1 char)
        # Sift through candidate rows matching partner + POSTCODE_PREFIX
        # Filter strictly by the destination country
        for length in range(min(12, len(postal_clean)), 0, -1):
            prefix = postal_clean[:length]
            prefix_rows = db.query(PartnerZone).filter(
                PartnerZone.partner_code == partner_code,
                PartnerZone.match_type == "POSTCODE_PREFIX",
                PartnerZone.match_value == prefix,
                PartnerZone.is_active.is_(True),
            ).all()
            # Must belong to the destination country
            matched_prefix = [r for r in prefix_rows if (r.country or "").strip().lower() in country_candidates]
            if matched_prefix:
                if service:
                    svc_match = [r for r in matched_prefix if (r.service or "").strip().upper() == service.strip().upper()]
                    if svc_match:
                        return svc_match[0]
                return matched_prefix[0]

        # 2. Postcode Range (scoped strictly by country)
        all_ranges = db.query(PartnerZone).filter(
            PartnerZone.partner_code == partner_code,
            PartnerZone.match_type == "POSTCODE_RANGE",
            PartnerZone.is_active.is_(True),
        ).all()
        ranges = [r for r in all_ranges if (r.country or "").strip().lower() in country_candidates]
        if postal_clean.isdigit():
            num = int(postal_clean)
            range_fallback = None
            for row in ranges:
                try:
                    start_s, end_s = row.match_value.split("-")
                    if int(start_s) <= num <= int(end_s):
                        if service:
                            if (row.service or "").strip().upper() == service.strip().upper():
                                return row
                            # Range matches but service doesn't — remember as fallback
                            if range_fallback is None:
                                range_fallback = row
                        else:
                            return row
                except (ValueError, AttributeError):
                    continue
            if range_fallback is not None:
                return range_fallback

    exact = db.query(PartnerZone).filter(
        PartnerZone.partner_code == partner_code,
        PartnerZone.match_type == "COUNTRY",
        PartnerZone.match_value == country_clean,
        PartnerZone.is_active.is_(True),
    ).first()
    if exact:
        return exact

    # Check common country aliases (e.g. USA <-> United States, UK <-> United Kingdom)
    aliases = COUNTRY_ALIASES.get(country_clean, [])
    for alias in aliases:
        alias_row = db.query(PartnerZone).filter(
            PartnerZone.partner_code == partner_code,
            PartnerZone.match_type == "COUNTRY",
            PartnerZone.match_value == alias,
            PartnerZone.is_active.is_(True),
        ).first()
        if alias_row:
            return alias_row

    # Last resort: substring match against imported country names (e.g. a
    # customer-typed "Republic of Korea" against an imported "korea").
    if len(country_clean) > 3:
        candidates = db.query(PartnerZone).filter(
            PartnerZone.partner_code == partner_code,
            PartnerZone.match_type == "COUNTRY",
            PartnerZone.is_active.is_(True),
        ).all()
        for row in candidates:
            if len(row.match_value) > 3 and (row.match_value in country_clean or country_clean in row.match_value):
                return row
    return None


def _slabs_for(db: Session, partner_code: str, zone: str, service: Optional[str], category: str):
    now = datetime.datetime.utcnow()
    q = db.query(PartnerRateSlab).filter(
        PartnerRateSlab.partner_code == partner_code,
        PartnerRateSlab.zone == zone,
        PartnerRateSlab.category == category,
        PartnerRateSlab.is_active.is_(True),
        # A slab with no effective_from/effective_to is always active; one with
        # dates set is only used while `now` falls inside the range, so a
        # future rate-card revision can be entered ahead of time and an old one
        # retired without deleting history.
        or_(PartnerRateSlab.effective_from.is_(None), PartnerRateSlab.effective_from <= now),
        or_(PartnerRateSlab.effective_to.is_(None), PartnerRateSlab.effective_to >= now),
    )
    if service:
        exact = q.filter(PartnerRateSlab.service == service).order_by(PartnerRateSlab.upto_weight_kg.asc()).all()
        if exact:
            return exact
    return q.filter(PartnerRateSlab.service == "").order_by(PartnerRateSlab.upto_weight_kg.asc()).all()


def _resolve_per_kg_slab(slabs: List[PartnerRateSlab], chargeable_weight: float) -> Optional[PartnerRateSlab]:
    """Helper to match a PER_KG slab either by ranged bracket (from_weight_kg, upto_weight_kg]
    or by legacy threshold (upto_weight_kg <= weight)."""
    if not slabs:
        return None
    # 1. First, check for ranged brackets where from_weight_kg < upto_weight_kg
    ranged = [s for s in slabs if (s.from_weight_kg or 0.0) < s.upto_weight_kg]
    if ranged:
        # Check inside range (from_weight, upto_weight]
        for slab in sorted(ranged, key=lambda s: s.upto_weight_kg):
            from_w = slab.from_weight_kg or 0.0
            if (from_w == 0.0 and 0.0 <= chargeable_weight <= slab.upto_weight_kg) or (from_w < chargeable_weight <= slab.upto_weight_kg):
                return slab
        # If weight is heavier than the highest bracket, the heaviest bracket covers it
        highest = max(ranged, key=lambda s: s.upto_weight_kg)
        if chargeable_weight > highest.upto_weight_kg:
            return highest
        return None

    # 2. Legacy threshold brackets (e.g. Atlantic/FedEx threshold imports)
    thresholds_sorted = sorted(slabs, key=lambda s: s.upto_weight_kg)
    matched = thresholds_sorted[0]
    for slab in thresholds_sorted:
        if chargeable_weight >= slab.upto_weight_kg:
            matched = slab
    return matched


def compute_slab_cost(slabs: List[PartnerRateSlab], chargeable_weight: float) -> Optional[Dict]:
    """Resolve vendor cost from a zone's weight slabs supporting configurable pricing parameters:

      FLAT               - ascending ceiling: "up to X kg costs Y total"
                            (DHL/FedEx matrices). First slab whose upto_weight_kg
                            covers the shipment wins. Supports optional min_charge floor.
      PER_KG             - bracket/threshold: either ranged (from_weight, upto_weight]
                            or descending threshold (Atlantic's tiered brackets).
                            Supports optional min_weight_kg and min_charge floor.
      INCREMENTAL_PER_KG - base charge + incremental step charge or extrapolation
                            beyond the top FLAT slab. Supports base_rate, base_weight_kg,
                            increment_step_kg, and min_charge.
    """
    if not slabs:
        return None

    import math

    flats = [s for s in slabs if s.rate_basis == "FLAT"]
    per_kg = [s for s in slabs if s.rate_basis == "PER_KG"]
    incrementals = [s for s in slabs if s.rate_basis == "INCREMENTAL_PER_KG"]

    if flats:
        flats_sorted = sorted(flats, key=lambda s: s.upto_weight_kg)
        for slab in flats_sorted:
            if chargeable_weight <= slab.upto_weight_kg:
                cost = slab.rate
                if slab.min_charge is not None:
                    cost = max(cost, float(slab.min_charge))
                return {"base_cost": round(cost, 2), "rate_basis": "FLAT", "slab_id": slab.id}
        top = flats_sorted[-1]

        # Check if an incremental slab explicitly covers this weight range
        matching_inc = None
        if incrementals:
            incs_sorted = sorted(incrementals, key=lambda s: s.upto_weight_kg)
            for i in incs_sorted:
                from_w = i.from_weight_kg if i.from_weight_kg is not None else top.upto_weight_kg
                if from_w < chargeable_weight <= i.upto_weight_kg:
                    matching_inc = i
                    break

        if matching_inc:
            inc = matching_inc
            if inc.base_rate is not None:
                base_wt = float(inc.base_weight_kg if inc.base_weight_kg is not None else (inc.from_weight_kg or 0.0))
                base_rt = float(inc.base_rate)
                step = float(inc.increment_step_kg if inc.increment_step_kg and inc.increment_step_kg > 0 else 1.0)
                if chargeable_weight <= base_wt:
                    cost = base_rt
                else:
                    excess_wt = chargeable_weight - base_wt
                    num_steps = math.ceil(excess_wt / step) if step > 0 else excess_wt
                    cost = base_rt + (num_steps * step * inc.rate)
            else:
                step = float(inc.increment_step_kg if inc.increment_step_kg and inc.increment_step_kg > 0 else 1.0)
                excess_wt = chargeable_weight - top.upto_weight_kg
                num_steps = math.ceil(excess_wt / step) if step > 0 else excess_wt
                cost = top.rate + (num_steps * step * inc.rate)

            if inc.min_charge is not None:
                cost = max(cost, float(inc.min_charge))
            return {"base_cost": round(cost, 2), "rate_basis": "INCREMENTAL_PER_KG", "slab_id": inc.id}

        if per_kg:
            matched = _resolve_per_kg_slab(per_kg, chargeable_weight)
            if matched:
                eff_weight = max(chargeable_weight, float(matched.min_weight_kg or 0.0))
                cost = matched.rate * eff_weight
                if matched.min_charge is not None:
                    cost = max(cost, float(matched.min_charge))
                return {
                    "base_cost": round(cost, 2),
                    "rate_basis": "PER_KG",
                    "rate_per_kg": round(matched.rate, 2),
                    "slab_id": matched.id,
                }

        # If weight is beyond all defined incremental tiers and no per_kg covered it:
        if incrementals:
            inc = sorted(incrementals, key=lambda s: s.upto_weight_kg)[-1]
            if inc.base_rate is not None:
                base_wt = float(inc.base_weight_kg if inc.base_weight_kg is not None else (inc.from_weight_kg or 0.0))
                base_rt = float(inc.base_rate)
                step = float(inc.increment_step_kg if inc.increment_step_kg and inc.increment_step_kg > 0 else 1.0)
                if chargeable_weight <= base_wt:
                    cost = base_rt
                else:
                    excess_wt = chargeable_weight - base_wt
                    num_steps = math.ceil(excess_wt / step) if step > 0 else excess_wt
                    cost = base_rt + (num_steps * step * inc.rate)
            else:
                step = float(inc.increment_step_kg if inc.increment_step_kg and inc.increment_step_kg > 0 else 1.0)
                excess_wt = chargeable_weight - top.upto_weight_kg
                num_steps = math.ceil(excess_wt / step) if step > 0 else excess_wt
                cost = top.rate + (num_steps * step * inc.rate)

            if inc.min_charge is not None:
                cost = max(cost, float(inc.min_charge))
            return {"base_cost": round(cost, 2), "rate_basis": "INCREMENTAL_PER_KG", "slab_id": inc.id}

        # No extrapolation slab defined: scale the top flat rate per kg as a last resort.
        per_kg_rate = top.rate / top.upto_weight_kg if top.upto_weight_kg else 0.0
        cost = per_kg_rate * chargeable_weight
        if top.min_charge is not None:
            cost = max(cost, float(top.min_charge))
        return {"base_cost": round(cost, 2), "rate_basis": "FLAT", "slab_id": top.id}

    if per_kg:
        matched = _resolve_per_kg_slab(per_kg, chargeable_weight)
        if matched:
            eff_weight = max(chargeable_weight, float(matched.min_weight_kg or 0.0))
            cost = matched.rate * eff_weight
            if matched.min_charge is not None:
                cost = max(cost, float(matched.min_charge))
            return {
                "base_cost": round(cost, 2),
                "rate_basis": "PER_KG",
                "rate_per_kg": round(matched.rate, 2),
                "slab_id": matched.id,
            }

    if incrementals:
        inc = sorted(incrementals, key=lambda s: s.upto_weight_kg)[0]
        step = float(inc.increment_step_kg if inc.increment_step_kg and inc.increment_step_kg > 0 else 1.0)
        if inc.base_rate is not None:
            base_wt = float(inc.base_weight_kg if inc.base_weight_kg is not None else (inc.from_weight_kg or 0.0))
            base_rt = float(inc.base_rate)
            if chargeable_weight <= base_wt:
                cost = base_rt
            else:
                excess_wt = chargeable_weight - base_wt
                num_steps = math.ceil(excess_wt / step) if step > 0 else excess_wt
                cost = base_rt + (num_steps * step * inc.rate)
        else:
            num_steps = math.ceil(chargeable_weight / step) if step > 0 else chargeable_weight
            cost = num_steps * step * inc.rate

        if inc.min_charge is not None:
            cost = max(cost, float(inc.min_charge))
        return {"base_cost": round(cost, 2), "rate_basis": "INCREMENTAL_PER_KG", "slab_id": inc.id}

    return None


def lookup_slab(db: Session, partner_code: str, zone: str, chargeable_weight: float,
                 service: Optional[str] = None, category: str = "PARCEL") -> Optional[Dict]:
    """Resolve the vendor cost for one (zone, service, category, weight) combination."""
    slabs = _slabs_for(db, partner_code, zone, service, category)
    return compute_slab_cost(slabs, chargeable_weight)


def get_vendor_cost(db: Session, partner: Union[DeliveryPartner, str], country: str, chargeable_weight: float,
                     postal_code: Optional[str] = None, is_document: bool = False,
                     service: Optional[str] = None, category: Optional[str] = None) -> Optional[Dict]:
    """Return the vendor base cost (before fuel/GST/margin) for a RATE_CARD partner.

    Returns None when the destination/weight isn't covered by any imported
    slab (the caller should skip this partner for the quote, not guess).
    """
    if isinstance(partner, str):
        partner_obj = get_partner(db, partner)
        if not partner_obj:
            partner_obj = DeliveryPartner(code=partner.upper(), name=partner.upper(), pricing_mode="RATE_CARD")
        partner = partner_obj

    if is_document or (category and category.strip().lower() in ("doc", "docs", "document", "documents", "paper", "papers", "letter")):
        slab_category = "DOC"
    elif category:
        slab_category = category.strip().upper()
    else:
        slab_category = "PARCEL"
    zone_row = resolve_zone(db, partner.code, country, postal_code, service=service)
    if not zone_row:
        return None

    resolved_service = zone_row.service or service or partner.default_service or None
    result = lookup_slab(db, partner.code, zone_row.zone, chargeable_weight,
                          service=resolved_service, category=slab_category)
    if result is None:
        alternate_categories = []
        if slab_category in ("PARCEL", "NON_DOC"):
            alternate_categories = ["NON_DOC" if slab_category == "PARCEL" else "PARCEL"]
        else:
            # If DOC or commodity (ELECTRONICS, etc.) has no specific slab, fall back to general PARCEL then NON_DOC
            alternate_categories = ["PARCEL", "NON_DOC"]

        for alt_cat in alternate_categories:
            result = lookup_slab(db, partner.code, zone_row.zone, chargeable_weight,
                                  service=resolved_service, category=alt_cat)
            if result is not None:
                break
    if result is None:
        return None

    base_cost = result["base_cost"]
    return {
        "base_cost": base_cost,
        "rate_per_kg": result.get("rate_per_kg", round(base_cost / chargeable_weight, 2) if chargeable_weight else 0.0),
        "zone": zone_row.zone,
        "zone_match_type": zone_row.match_type,
        "zone_match_value": zone_row.match_value,
        "zone_country": zone_row.country or zone_row.match_value,
        "carrier_code": partner.code,
        "service": resolved_service or "",
        "rate_basis": result["rate_basis"],
    }


def get_partner_quote(db: Session, partner: Union[DeliveryPartner, str], country: str, chargeable_weight: float,
                       postal_code: Optional[str] = None, is_document: bool = False,
                       reference_cost: Optional[float] = None, service: Optional[str] = None,
                       category: Optional[str] = None) -> Optional[Dict]:
    """Return {base_cost, rate_per_kg, zone, service, rate_basis} vendor cost for any partner mode."""
    if isinstance(partner, str):
        partner_obj = get_partner(db, partner)
        if not partner_obj:
            partner_obj = DeliveryPartner(code=partner.upper(), name=partner.upper(), pricing_mode="RATE_CARD")
        partner = partner_obj

    if partner.pricing_mode == "DERIVED":
        if reference_cost is None:
            return None
        base_cost = round(reference_cost * _f(partner.derived_multiplier, 1.0), 2)
        ref_partner_code = partner.derived_reference or "DHL"
        ref_zone_row = resolve_zone(db, ref_partner_code, country, postal_code, service=service)
        return {
            "base_cost": base_cost,
            "rate_per_kg": round(base_cost / chargeable_weight, 2) if chargeable_weight else 0.0,
            "zone": ref_zone_row.zone if ref_zone_row else None,
            "zone_match_type": ref_zone_row.match_type if ref_zone_row else None,
            "zone_match_value": ref_zone_row.match_value if ref_zone_row else None,
            "zone_country": (ref_zone_row.country or ref_zone_row.match_value) if ref_zone_row else country,
            "carrier_code": partner.code,
            "service": service or partner.default_service or "",
            "rate_basis": "DERIVED",
        }
    return get_vendor_cost(db, partner, country, chargeable_weight, postal_code, is_document, service=service, category=category)


def compute_pickup_payout(config: PricingConfig, chargeable_weight: float, customer_price: float) -> float:
    """Pickup executive payout = max(flat minimum, per-kg rate, pct of customer price)."""
    flat = _f(config.pickup_payout_min_inr, 50.0)
    per_kg = _f(config.pickup_payout_per_kg_inr, 10.0) * chargeable_weight
    pct = _f(config.pickup_payout_pct, 2.0) / 100.0 * customer_price
    return round(max(flat, per_kg, pct), 2)
