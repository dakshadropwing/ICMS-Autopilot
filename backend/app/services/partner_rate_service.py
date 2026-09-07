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
from typing import Optional, Dict, List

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


def resolve_zone(db: Session, partner_code: str, country: str,
                  postal_code: Optional[str] = None) -> Optional[PartnerZone]:
    """Resolve a destination to this partner's zone.

    Postcode-specific rows win over the country-level row (a remote suburb can
    sit in a worse zone than its country default). Prefix match is tried from
    longest to shortest so more specific postcode rules win.
    """
    country_clean = (country or "").strip().lower()
    if not country_clean:
        return None

    if postal_code:
        postal_clean = str(postal_code).strip().upper().replace(" ", "")
        for length in range(min(6, len(postal_clean)), 0, -1):
            prefix = postal_clean[:length]
            row = db.query(PartnerZone).filter(
                PartnerZone.partner_code == partner_code,
                PartnerZone.match_type == "POSTCODE_PREFIX",
                PartnerZone.match_value == prefix,
                PartnerZone.is_active.is_(True),
            ).first()
            if row:
                return row

        ranges = db.query(PartnerZone).filter(
            PartnerZone.partner_code == partner_code,
            PartnerZone.match_type == "POSTCODE_RANGE",
            PartnerZone.country.ilike(country_clean),
            PartnerZone.is_active.is_(True),
        ).all()
        if postal_clean.isdigit():
            num = int(postal_clean)
            for row in ranges:
                try:
                    start_s, end_s = row.match_value.split("-")
                    if int(start_s) <= num <= int(end_s):
                        return row
                except (ValueError, AttributeError):
                    continue

    exact = db.query(PartnerZone).filter(
        PartnerZone.partner_code == partner_code,
        PartnerZone.match_type == "COUNTRY",
        PartnerZone.match_value == country_clean,
        PartnerZone.is_active.is_(True),
    ).first()
    if exact:
        return exact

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
        q = q.filter(PartnerRateSlab.service.in_([service, ""]))
    else:
        q = q.filter(PartnerRateSlab.service == "")
    return q.order_by(PartnerRateSlab.upto_weight_kg.asc()).all()


def compute_slab_cost(slabs: List[PartnerRateSlab], chargeable_weight: float) -> Optional[Dict]:
    """Resolve vendor cost from a zone's weight slabs. Three bases coexist because
    vendors price in genuinely different shapes:

      FLAT               - ascending ceiling: "up to X kg costs Y total"
                            (DHL/FedEx matrices). First slab whose upto_weight_kg
                            covers the shipment wins.
      PER_KG             - descending threshold: "for weight >= X kg, rate is
                            Y per kg" (Atlantic's tiered-discount brackets).
                            The heaviest threshold at or below the shipment wins.
      INCREMENTAL_PER_KG - extrapolation beyond the top FLAT slab: cost =
                            (highest FLAT slab's rate) + rate * (weight - its
                            upto_weight_kg). Used once a vendor's table runs out
                            (e.g. DHL beyond 30kg).
    """
    if not slabs:
        return None

    flats = [s for s in slabs if s.rate_basis == "FLAT"]
    per_kg = [s for s in slabs if s.rate_basis == "PER_KG"]
    incrementals = [s for s in slabs if s.rate_basis == "INCREMENTAL_PER_KG"]

    if flats:
        flats_sorted = sorted(flats, key=lambda s: s.upto_weight_kg)
        for slab in flats_sorted:
            if chargeable_weight <= slab.upto_weight_kg:
                return {"base_cost": round(slab.rate, 2), "rate_basis": "FLAT"}
        top = flats_sorted[-1]
        if incrementals:
            inc = sorted(incrementals, key=lambda s: s.upto_weight_kg)[0]
            cost = top.rate + inc.rate * (chargeable_weight - top.upto_weight_kg)
            return {"base_cost": round(cost, 2), "rate_basis": "INCREMENTAL_PER_KG"}
        if per_kg:
            # Per-kg bands beyond the flat table's ceiling (e.g. FedEx's
            # 20-44 / 45-70 / 71-99 kg brackets): heaviest threshold <= weight wins.
            thresholds_sorted = sorted(per_kg, key=lambda s: s.upto_weight_kg)
            matched = thresholds_sorted[0]
            for slab in thresholds_sorted:
                if chargeable_weight >= slab.upto_weight_kg:
                    matched = slab
            return {
                "base_cost": round(matched.rate * chargeable_weight, 2),
                "rate_basis": "PER_KG",
                "rate_per_kg": round(matched.rate, 2),
            }
        # No extrapolation slab defined: scale the top flat rate per kg as a last resort.
        per_kg_rate = top.rate / top.upto_weight_kg if top.upto_weight_kg else 0.0
        return {"base_cost": round(per_kg_rate * chargeable_weight, 2), "rate_basis": "FLAT"}

    if per_kg:
        thresholds_sorted = sorted(per_kg, key=lambda s: s.upto_weight_kg)
        matched = thresholds_sorted[0]
        for slab in thresholds_sorted:
            if chargeable_weight >= slab.upto_weight_kg:
                matched = slab
        return {
            "base_cost": round(matched.rate * chargeable_weight, 2),
            "rate_basis": "PER_KG",
            "rate_per_kg": round(matched.rate, 2),
        }

    return None


def lookup_slab(db: Session, partner_code: str, zone: str, chargeable_weight: float,
                 service: Optional[str] = None, category: str = "PARCEL") -> Optional[Dict]:
    """Resolve the vendor cost for one (zone, service, category, weight) combination."""
    slabs = _slabs_for(db, partner_code, zone, service, category)
    return compute_slab_cost(slabs, chargeable_weight)


def get_vendor_cost(db: Session, partner: DeliveryPartner, country: str, chargeable_weight: float,
                     postal_code: Optional[str] = None, is_document: bool = False) -> Optional[Dict]:
    """Return the vendor base cost (before fuel/GST/margin) for a RATE_CARD partner.

    Returns None when the destination/weight isn't covered by any imported
    slab (the caller should skip this partner for the quote, not guess).
    """
    category = "DOC" if is_document else "PARCEL"
    zone_row = resolve_zone(db, partner.code, country, postal_code)
    if not zone_row:
        return None

    service = zone_row.service or partner.default_service or None
    result = lookup_slab(db, partner.code, zone_row.zone, chargeable_weight,
                          service=service, category=category)
    if result is None and category == "DOC":
        # Not every vendor's card carries a documents table; fall back to parcel.
        result = lookup_slab(db, partner.code, zone_row.zone, chargeable_weight,
                              service=service, category="PARCEL")
    if result is None:
        return None

    base_cost = result["base_cost"]
    return {
        "base_cost": base_cost,
        "rate_per_kg": result.get("rate_per_kg", round(base_cost / chargeable_weight, 2) if chargeable_weight else 0.0),
        "zone": zone_row.zone,
        "service": service or "",
        "rate_basis": result["rate_basis"],
    }


def get_partner_quote(db: Session, partner: DeliveryPartner, country: str, chargeable_weight: float,
                       postal_code: Optional[str] = None, is_document: bool = False,
                       reference_cost: Optional[float] = None) -> Optional[Dict]:
    """Return {base_cost, rate_per_kg, zone, service, rate_basis} vendor cost for any partner mode."""
    if partner.pricing_mode == "DERIVED":
        if reference_cost is None:
            return None
        base_cost = round(reference_cost * _f(partner.derived_multiplier, 1.0), 2)
        return {
            "base_cost": base_cost,
            "rate_per_kg": round(base_cost / chargeable_weight, 2) if chargeable_weight else 0.0,
            "zone": None,
            "service": partner.default_service or "",
            "rate_basis": "DERIVED",
        }
    return get_vendor_cost(db, partner, country, chargeable_weight, postal_code, is_document)


def compute_pickup_payout(config: PricingConfig, chargeable_weight: float, customer_price: float) -> float:
    """Pickup executive payout = max(flat minimum, per-kg rate, pct of customer price)."""
    flat = _f(config.pickup_payout_min_inr, 50.0)
    per_kg = _f(config.pickup_payout_per_kg_inr, 10.0) * chargeable_weight
    pct = _f(config.pickup_payout_pct, 2.0) / 100.0 * customer_price
    return round(max(flat, per_kg, pct), 2)
