"""Rate lock service — issue and consume the price a customer committed to.

The pricing engine is deliberately re-run server-side at booking time so a
client can never dictate a price. The problem that created was *drift*: the
quote call and the booking re-price used different inputs, so the customer was
charged something other than what they approved.

A lock closes that gap without trusting the client: the server stores the price
it computed, fingerprints the inputs that produced it, and at booking time only
reuses the stored price when the booking's pricing-relevant inputs hash
identically. Anything else re-quotes and asks the customer to confirm.
"""
import datetime
import hashlib
import json
import logging
import uuid
from typing import Optional, Tuple

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.rate_quote import RateQuote
from app.schemas.pricing import PricingRequest

logger = logging.getLogger("icms.ratelock")

# How long a quoted price stays bookable.
RATE_LOCK_TTL_HOURS = 24


def _norm_num(value: Optional[float]) -> str:
    """Stable numeric key: 2dp, so 5.0 and 5.00 fingerprint identically."""
    return f"{float(value or 0.0):.2f}"


def pricing_inputs_fingerprint(req: PricingRequest) -> str:
    """Hash every input that can change the price.

    Deliberately excludes anything cosmetic (labels, descriptions, addresses
    other than the destination postal code) so that filling in a street address
    later does NOT invalidate a lock, while changing weight, destination,
    category or declared value does.
    """
    boxes = sorted(
        (
            _norm_num(b.length), _norm_num(b.width),
            _norm_num(b.height), _norm_num(b.actual_weight),
        )
        for b in req.resolved_boxes()
    )
    payload = {
        "country": (req.destination_country or "").strip().lower(),
        "postal": (req.destination_postal_code or "").strip().upper(),
        "boxes": boxes,
        "actual_weight": _norm_num(req.actual_weight),
        "category": (req.category or "").strip().lower(),
        "commercial": bool(req.is_commercial),
        "food_herbal": bool(req.is_food_herbal),
        "medicine": bool(req.is_medicine),
        "electronics": bool(req.is_electronics),
        "declared_value": _norm_num(req.declared_value),
        "customer_id": req.customer_id or 0,
        "coupon": (req.coupon_code or "").strip().upper(),
    }
    blob = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()


def customer_safe_breakdown(
    total: float,
    gst_percent: float,
    insurance_amount: float = 0.0,
    surcharge_amount: float = 0.0,
    discount_amount: float = 0.0,
) -> dict:
    """Break the FINAL price into customer-meaningful lines that sum to `total`.

    The customer-facing quote intentionally zeroes every vendor-cost and margin
    field (see `pricing_service.calculate_pricing_for_customer`), so a breakdown
    cannot be assembled from those. Instead we decompose the price the customer
    actually pays: tax is computed on the inclusive total, and freight is the
    balancing term. Nothing here reveals base cost or margin.
    """
    total = round(float(total or 0.0), 2)
    rate = float(gst_percent or 0.0) / 100.0
    tax = round(total - (total / (1.0 + rate)), 2) if rate > 0 else 0.0
    insurance = round(float(insurance_amount or 0.0), 2)
    surcharges = round(float(surcharge_amount or 0.0), 2)
    discount = round(float(discount_amount or 0.0), 2)
    freight = round(total - tax - insurance - surcharges, 2)
    if freight < 0:
        # Degenerate inputs — keep the identity total = freight + rest.
        freight = round(total - tax, 2)
        insurance = surcharges = 0.0
    return {
        "freight_amount": freight,
        "surcharge_amount": surcharges,
        "insurance_amount": insurance,
        "discount_amount": discount,
        "tax_amount": tax,
        "total": total,
    }


def create_rate_lock(
    db: Session,
    req: PricingRequest,
    option,
    tenant_id: Optional[int],
    customer_id: Optional[int],
    gst_percent: float,
    ttl_hours: int = RATE_LOCK_TTL_HOURS,
    commit: bool = True,
) -> RateQuote:
    """Persist the chosen option as the locked price for this request."""
    breakdown = customer_safe_breakdown(
        total=option.total,
        gst_percent=gst_percent,
        insurance_amount=getattr(option, "insurance_fee", 0.0) or 0.0,
        surcharge_amount=getattr(option, "surcharges", 0.0) or 0.0,
        discount_amount=getattr(option, "discount_amount", 0.0) or 0.0,
    )
    quote = RateQuote(
        quote_ref=f"RQ-{uuid.uuid4().hex}",
        tenant_id=tenant_id,
        customer_id=customer_id,
        inputs_hash=pricing_inputs_fingerprint(req),
        request_snapshot=req.model_dump_json(),
        courier_name=option.courier_name,
        service_name=option.service_name,
        estimated_days=getattr(option, "estimated_days", None),
        actual_weight=getattr(option, "actual_weight", 0.0) or 0.0,
        volumetric_weight=getattr(option, "volumetric_weight", 0.0) or 0.0,
        chargeable_weight=getattr(option, "chargeable_weight", 0.0) or 0.0,
        total=round(float(option.total or 0.0), 2),
        currency=getattr(option, "currency", "INR") or "INR",
        freight_amount=breakdown["freight_amount"],
        surcharge_amount=breakdown["surcharge_amount"],
        insurance_amount=breakdown["insurance_amount"],
        discount_amount=breakdown["discount_amount"],
        tax_amount=breakdown["tax_amount"],
        status="active",
        expires_at=datetime.datetime.utcnow() + datetime.timedelta(hours=ttl_hours),
    )
    db.add(quote)
    if commit:
        db.commit()
        db.refresh(quote)
    else:
        db.flush()
    return quote


class RateLockInvalid(Exception):
    """Raised when a lock cannot be honoured; carries a machine-readable reason."""

    def __init__(self, reason: str, message: str):
        self.reason = reason
        self.message = message
        super().__init__(message)


def load_rate_lock(
    db: Session,
    quote_ref: str,
    tenant_id: Optional[int],
    customer_id: Optional[int],
    booking_req: PricingRequest,
) -> RateQuote:
    """Fetch and validate a lock for consumption, or raise RateLockInvalid.

    Locks the row so two concurrent bookings cannot consume the same quote.
    """
    quote = (
        db.query(RateQuote)
        .filter(RateQuote.quote_ref == quote_ref)
        .with_for_update()
        .first()
    )
    if quote is None:
        raise RateLockInvalid("NOT_FOUND", "That price quote could not be found.")
    if quote.tenant_id is not None and tenant_id is not None and quote.tenant_id != tenant_id:
        raise RateLockInvalid("NOT_FOUND", "That price quote could not be found.")
    # An anonymous quote may be claimed by the customer who books it; a quote
    # already owned by someone else may not be reused.
    if quote.customer_id is not None and customer_id is not None and quote.customer_id != customer_id:
        raise RateLockInvalid("NOT_FOUND", "That price quote could not be found.")
    if quote.status == "consumed":
        raise RateLockInvalid("ALREADY_USED", "That price quote has already been used for a booking.")
    if quote.status != "active" or quote.is_expired:
        raise RateLockInvalid("EXPIRED", "That price quote has expired. Please review the current price.")

    if quote.inputs_hash != pricing_inputs_fingerprint(booking_req):
        raise RateLockInvalid(
            "RATE_CHANGED",
            "The shipment details changed since this price was quoted.",
        )
    return quote


def consume_rate_lock(db: Session, quote: RateQuote, shipment_id: int, customer_id: Optional[int]) -> None:
    """Mark the lock used and bind it to the shipment it priced. Does not commit."""
    quote.status = "consumed"
    quote.consumed_shipment_id = shipment_id
    if quote.customer_id is None and customer_id is not None:
        quote.customer_id = customer_id
    logger.info(
        "RATE_LOCK_CONSUMED quote_ref=%s shipment_id=%s total=%.2f",
        quote.quote_ref, shipment_id, quote.total or 0.0,
    )
