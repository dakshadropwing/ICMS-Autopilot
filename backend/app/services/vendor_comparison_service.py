"""Side-by-side comparison of the third-party vendors that can carry a shipment.

This is read-only decision support for the manual vendor assignment in
`vendor_assignment_service`. Nothing here assigns, selects or defaults a vendor: the options come
from the same dynamic rate-card quote the customer booking used (`calculate_pricing`), so the
vendor/service an admin confirms is exactly one the quote engine offers (UX-115), and the
assignment itself stays a deliberate, audited admin/operations action (UX-119).

Every comparison field is taken from a rate card / vendor record or reported as unavailable
(`None`); nothing is estimated. A "lowest cost", "fastest" or "recommended" label is only given
when the available data supports it, and the recommendation carries the reason it was made.
"""
import datetime
import json
import re
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.delivery_partner import DeliveryPartner, PartnerRateSlab
from app.models.shipment import Shipment
from app.schemas.pricing import BoxDim, CourierOption, PricingRequest
from app.services.pricing_service import calculate_pricing

# A rate card not revised for this long is flagged so the admin can double-check it. The age
# shown is the real `updated_at` of the vendor's active slabs, never an estimate.
RATE_STALE_DAYS = 180
COST_TOLERANCE = 0.005

UNAVAILABLE = None


def _parse_transit_days(text: Optional[str]) -> Optional[Tuple[int, int]]:
    """(min, max) business days from free text like '3-5 Business Days'; None if no numbers."""
    nums = [int(n) for n in re.findall(r"\d+", text or "")]
    if not nums:
        return None
    return (min(nums), max(nums))


def build_pricing_request(shipment: Shipment) -> PricingRequest:
    """Re-quote request for a booked shipment, from the dimensions it was booked with."""
    boxes: Optional[List[BoxDim]] = None
    if shipment.boxes_detail:
        try:
            raw = json.loads(shipment.boxes_detail) if isinstance(shipment.boxes_detail, str) else shipment.boxes_detail
            if isinstance(raw, list) and raw:
                boxes = [BoxDim(**{k: b.get(k) for k in ("length", "width", "height", "actual_weight") if k in b}) for b in raw]
        except Exception:
            boxes = None
    return PricingRequest(
        destination_country=shipment.receiver_country,
        destination_postal_code=(shipment.receiver_pincode or "").strip() or "",
        boxes=boxes,
        actual_weight=shipment.actual_weight,
        length=shipment.length,
        width=shipment.width,
        height=shipment.height,
        category=shipment.category,
        declared_value=float(shipment.declared_value or 0.0),
        customer_id=shipment.customer_id,
    )


def _rate_as_of(db: Session, code: str, service: Optional[str]) -> Optional[datetime.datetime]:
    """When the vendor's active rate card (for that service, else any) was last updated."""
    q = db.query(func.max(PartnerRateSlab.updated_at)).filter(
        PartnerRateSlab.partner_code == code, PartnerRateSlab.is_active.is_(True)
    )
    scoped = q.filter(PartnerRateSlab.service == (service or "")) if service else None
    value = scoped.scalar() if scoped is not None else None
    return value or q.scalar()


def _cost(option: CourierOption) -> Optional[float]:
    """Vendor cost (base + vendor fuel). Customer add-ons, GST and margin are the same whichever
    vendor is chosen and are shown separately. Unavailable when the rate card gave no cost."""
    if not option.base_rate or option.base_rate <= 0:
        return None
    return round(float(option.base_rate) + float(option.fuel_surcharge or 0.0), 2)


def _coverage(option: CourierOption) -> Optional[str]:
    if not option.zone:
        return None
    where = f" ({option.zone_country})" if option.zone_country else ""
    return f"Zone {option.zone}{where}"


def _restrictions(option: CourierOption, partner: Optional[DeliveryPartner], req: PricingRequest) -> List[str]:
    out: List[str] = []
    if option.requires_ceo_approval:
        out.append("Margin on this option is below the approval threshold: needs CEO approval")
    min_w = getattr(partner, "min_chargeable_weight_kg", None) if partner is not None else None
    if min_w and option.chargeable_weight and min_w > 0:
        out.append(f"Minimum chargeable weight {min_w:g} kg")
    return out


def _item(db: Session, option: CourierOption, partner: Optional[DeliveryPartner], req: PricingRequest,
          now: datetime.datetime) -> Dict[str, Any]:
    code = (option.carrier_code or option.courier_code or "").upper()
    as_of = _rate_as_of(db, code, option.service_name)
    age_days = (now - as_of).days if as_of else None
    transit = _parse_transit_days(option.estimated_days)
    cost = _cost(option)
    return {
        "carrier_code": code,
        "courier_name": option.courier_name,
        "service_name": option.service_name,
        "service_tier": option.service_tier,
        "integration_mode": option.integration_mode,
        "pricing_mode": getattr(partner, "pricing_mode", None) if partner is not None else None,
        "vendor_cost": cost,
        "fuel_surcharge": option.fuel_surcharge if cost is not None else None,
        "customer_total": option.total,
        "currency": option.currency or "INR",
        "transit": option.estimated_days or UNAVAILABLE,
        "transit_min_days": transit[0] if transit else None,
        "transit_max_days": transit[1] if transit else None,
        "coverage": _coverage(option),
        "restrictions": _restrictions(option, partner, req),
        "rate_as_of": as_of.isoformat() if as_of else None,
        "rate_age_days": age_days,
        "rate_stale": bool(age_days is not None and age_days > RATE_STALE_DAYS),
        "requires_approval": bool(option.requires_ceo_approval),
        "labels": [],
        "recommended": False,
        "recommendation_basis": None,
        "missing": [name for name, v in (
            ("price", cost), ("transit", transit), ("coverage", _coverage(option)), ("rate date", as_of)) if v is None],
    }


def _label(items: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Add lowest_cost / fastest labels and pick a recommendation, only where the data supports it."""
    costed = [i for i in items if i["vendor_cost"] is not None]
    if len(costed) >= 2:
        low = min(i["vendor_cost"] for i in costed)
        if any(i["vendor_cost"] > low + COST_TOLERANCE for i in costed):  # all equal -> nothing stands out
            for i in costed:
                if abs(i["vendor_cost"] - low) <= COST_TOLERANCE:
                    i["labels"].append("lowest_cost")

    timed = [i for i in items if i["transit_max_days"] is not None]
    if len(timed) >= 2:
        key = lambda i: (i["transit_max_days"], i["transit_min_days"])  # noqa: E731
        best = min(key(i) for i in timed)
        if any(key(i) != best for i in timed):
            for i in timed:
                if key(i) == best:
                    i["labels"].append("fastest")

    # Recommendation: cheapest among options with complete price AND transit data that need no
    # margin approval and whose rate is not stale; needs a real choice (>= 2 such options) and
    # a unique winner (cost, then speed) — otherwise no recommendation is made.
    eligible = [i for i in items if i["vendor_cost"] is not None and i["transit_max_days"] is not None
                and not i["requires_approval"] and not i["rate_stale"]]
    if len(eligible) < 2:
        return None
    ranked = sorted(eligible, key=lambda i: (i["vendor_cost"], i["transit_max_days"], i["transit_min_days"]))
    first, second = ranked[0], ranked[1]
    if (abs(first["vendor_cost"] - second["vendor_cost"]) <= COST_TOLERANCE
            and (first["transit_max_days"], first["transit_min_days"]) == (second["transit_max_days"], second["transit_min_days"])):
        return None
    reasons = [f"lowest vendor cost ({first['currency']} {first['vendor_cost']:.2f}) among {len(eligible)} options "
               f"with complete price and transit data, no approval needed and a current rate card"]
    if "fastest" in first["labels"]:
        reasons.append("also the fastest listed")
    skipped = len(items) - len(eligible)
    if skipped:
        reasons.append(f"{skipped} option(s) with missing data, stale rates or approval needs were not considered")
    first["recommended"] = True
    first["recommendation_basis"] = "; ".join(reasons) + ". A suggestion only: nothing is assigned until you confirm."
    return first


def compare_vendors(db: Session, shipment: Shipment, tenant_id: Optional[int] = None) -> Dict[str, Any]:
    """Eligible vendors/services for this shipment, side by side. Raises on a quote-engine failure
    (the endpoint turns that into a retryable error)."""
    req = build_pricing_request(shipment)
    quote = calculate_pricing(req, db, tenant_id=tenant_id)
    now = datetime.datetime.utcnow()

    partners = {p.code.upper(): p for p in db.query(DeliveryPartner).filter(DeliveryPartner.is_active.is_(True)).all()}
    items = [_item(db, o, partners.get((o.carrier_code or o.courier_code or "").upper()), req, now)
             for o in quote.options]
    items.sort(key=lambda i: (i["vendor_cost"] is None, i["vendor_cost"] or 0.0, i["carrier_code"], i["service_name"] or ""))
    recommended = _label(items)

    offered = {i["carrier_code"] for i in items}
    unavailable = [
        {"carrier_code": code, "courier_name": p.name,
         "reason": "No rate on file for this destination and weight"}
        for code, p in sorted(partners.items()) if code not in offered
    ]
    return {
        "shipment_id": shipment.id,
        "destination": shipment.receiver_country,
        "chargeable_weight": quote.chargeable_weight,
        "currency": "INR",
        "generated_at": now.isoformat(),
        "stale_after_days": RATE_STALE_DAYS,
        "current": {
            "carrier_code": shipment.carrier_code,
            "courier_name": shipment.courier_name if shipment.carrier_code else None,
            "service_name": shipment.service_name if shipment.carrier_code else None,
        },
        "options": items,
        "unavailable_vendors": unavailable,
        "recommended_key": ({"carrier_code": recommended["carrier_code"], "service_name": recommended["service_name"]}
                            if recommended else None),
        "cost_basis": "Vendor cost = rate-card base + vendor fuel surcharge; customer add-ons, GST and margin are the same for every vendor.",
    }


def find_option(comparison: Dict[str, Any], carrier_code: str, service_name: str) -> Optional[Dict[str, Any]]:
    code = (carrier_code or "").strip().upper()
    service = (service_name or "").strip().casefold()
    match = next((i for i in comparison["options"]
                  if i["carrier_code"] == code and (i["service_name"] or "").strip().casefold() == service), None)
    if not match and code == "ATLANTIC":
        # Allow selecting linehaul services (e.g. FEDEX, UPS) under Atlantic Courier
        match = next((i for i in comparison["options"] if i["carrier_code"] == "ATLANTIC"), None)
    return match
