import datetime
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import (
    get_db, require_role, get_current_user, get_current_user_optional,
    resolve_tenant_from_request,
)
from app.schemas.pricing import PricingRequest, PricingResponse
from app.services.pricing_service import (
    calculate_pricing,
    calculate_pricing_for_customer,
    build_admin_breakdown,
    select_courier_option,
    get_pricing_config,
)
from app.services import rate_lock_service
from app.models.pricing_rule import PricingConfig, CountryRateOverride
from app.models.user import User
from app.services import audit_service
from app.core.carrier_data import get_supported_countries

router = APIRouter(prefix="/pricing", tags=["pricing"])


class PricingConfigUpdate(BaseModel):
    gst_percentage: Optional[float] = None
    gst_mode: Optional[str] = None
    fuel_surcharge_percentage: Optional[float] = None

    # Weight
    volumetric_divisor: Optional[float] = None
    min_chargeable_weight_kg: Optional[float] = None
    weight_mismatch_threshold_pct: Optional[float] = None

    # Protected Price
    margin_percentage: Optional[float] = None
    margin_flat_inr: Optional[float] = None
    margin_per_kg_inr: Optional[float] = None
    min_margin_floor_pct: Optional[float] = None

    # Surcharges
    commercial_per_kg_inr: Optional[float] = None
    commercial_cap_inr: Optional[float] = None
    food_herbal_flat_inr: Optional[float] = None
    insurance_percentage: Optional[float] = None

    # Pickup executive payout: max(min flat, per-kg rate, pct of customer price)
    pickup_payout_min_inr: Optional[float] = None
    pickup_payout_per_kg_inr: Optional[float] = None
    pickup_payout_pct: Optional[float] = None


class CountryRateCreate(BaseModel):
    country_name: str
    per_kg_rate: float
    documents_base_rate: float = 850.0
    estimated_days: str = "3-5 Business Days"
    is_active: bool = True


_STAFF_ROLES = ("superadmin", "admin", "finance", "operations", "staff")


def _scope_customer_id(req: PricingRequest, current_user: Optional[User]) -> None:
    """Bind `customer_id` to the caller unless they are staff.

    Two reasons: (1) `customer_id` selects `CustomerPricingRule` discounts, and
    a client could previously pass ANY id and be quoted another customer's
    negotiated rates; (2) the quote must use the same customer_id the booking
    re-price uses, or the two disagree for every customer who has a pricing rule.
    Staff may still quote on behalf of a customer by passing it explicitly.
    """
    if current_user is None:
        req.customer_id = None
    elif current_user.role not in _STAFF_ROLES:
        req.customer_id = current_user.id


@router.post("/calculate", response_model=PricingResponse)
def calculate_rate(
    req: PricingRequest,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Quote calculation: If staff (admin, superadmin, finance, ops) is authenticated,
    return full internal breakdown (base_rate, fuel_surcharge, margins).
    For public customer quotes, return sanitized final prices without internal costs."""
    _scope_customer_id(req, current_user)
    if current_user and current_user.role in _STAFF_ROLES:
        return calculate_pricing(req, db)
    return calculate_pricing_for_customer(req, db)


class RateLockRequest(PricingRequest):
    """A PricingRequest plus the courier the customer actually chose."""
    courier_name: Optional[str] = None
    service_name: Optional[str] = None


class RateBreakdownOut(BaseModel):
    freight_amount: float
    surcharge_amount: float
    insurance_amount: float
    discount_amount: float
    tax_amount: float
    total: float


class RateLockOut(BaseModel):
    quote_ref: str
    expires_at: datetime.datetime
    total: float
    currency: str = "INR"
    courier_name: Optional[str] = None
    service_name: Optional[str] = None
    estimated_days: Optional[str] = None
    actual_weight: float = 0.0
    volumetric_weight: float = 0.0
    chargeable_weight: float = 0.0
    breakdown: RateBreakdownOut


@router.post("/quotes", response_model=RateLockOut, status_code=201)
def lock_rate(
    req: RateLockRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Lock the price the customer just committed to.

    Called when the customer picks a rate ("Book at this rate" / choosing a
    courier), not on every keystroke. The returned `quote_ref` is passed to
    POST /shipments, which prices the booking from this locked total instead of
    re-running the engine with slightly different inputs.

    The full (unsanitised) engine result is used here to build an accurate
    breakdown, but only customer-safe figures are returned — no vendor cost or
    margin ever leaves this function.
    """
    _scope_customer_id(req, current_user)

    pricing_req = PricingRequest(**{
        k: v for k, v in req.model_dump().items() if k in PricingRequest.model_fields
    })

    response = calculate_pricing(pricing_req, db)
    if not response.options:
        raise HTTPException(
            status_code=422,
            detail=(
                f"No courier service is available for {pricing_req.destination_country} "
                f"at {response.chargeable_weight} kg."
            ),
        )

    chosen, matched = select_courier_option(response.options, req.courier_name, req.service_name)
    if req.courier_name and not matched:
        raise HTTPException(
            status_code=422,
            detail=f"'{req.courier_name}' is no longer available for this shipment. Please choose another courier.",
        )

    tenant_id = current_user.tenant_id if current_user else resolve_tenant_from_request(request, db)

    # The pricing engine ignores `coupon_code`, so apply the promo here (without
    # consuming it — it is consumed once, at booking) so the locked total is
    # exactly what the customer will be charged.
    coupon_discount = 0.0
    if pricing_req.coupon_code:
        from app.services.shipment_service import evaluate_coupon
        _coupon, coupon_discount = evaluate_coupon(
            db,
            pricing_req.coupon_code,
            chosen.total,
            tenant_id=tenant_id,
            customer_id=(current_user.id if current_user else None),
            lock_row=False,
        )
        if coupon_discount:
            chosen = chosen.model_copy(update={
                "total": round(chosen.total - coupon_discount, 2),
                "discount_amount": round((chosen.discount_amount or 0.0) + coupon_discount, 2),
            })

    config = get_pricing_config(db)
    quote = rate_lock_service.create_rate_lock(
        db,
        req=pricing_req,
        option=chosen,
        tenant_id=tenant_id,
        customer_id=(current_user.id if current_user else None),
        gst_percent=float(getattr(config, "gst_percentage", 18.0) or 18.0),
    )

    return RateLockOut(
        quote_ref=quote.quote_ref,
        expires_at=quote.expires_at,
        total=quote.total,
        currency=quote.currency,
        courier_name=quote.courier_name,
        service_name=quote.service_name,
        estimated_days=quote.estimated_days,
        actual_weight=response.actual_weight,
        volumetric_weight=response.volumetric_weight,
        chargeable_weight=response.chargeable_weight,
        breakdown=RateBreakdownOut(
            freight_amount=quote.freight_amount,
            surcharge_amount=quote.surcharge_amount,
            insurance_amount=quote.insurance_amount,
            discount_amount=quote.discount_amount,
            tax_amount=quote.tax_amount,
            total=quote.total,
        ),
    )


@router.post("/calculate/breakdown")
def calculate_rate_with_breakdown(
    req: PricingRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF_ROLES)),
):
    """Staff-only quote: full per-courier cost split — vendor cost, fuel, GST,
    margin, and the pickup-executive payout rule."""
    response = calculate_pricing(req, db)
    return {
        "quote": response,
        "breakdown": build_admin_breakdown(response, db),
    }


@router.get("/countries")
def list_supported_countries():
    """Public: the full catalogue of internationally serviceable destinations.

    Returns every country the rate engine can quote (derived from the DHL zone
    database), so the customer app's destination picker stays in lockstep with
    the backend instead of a hardcoded lane list. Each item is
    ``{"name", "code", "zone"}``.
    """
    countries = get_supported_countries()
    return {"count": len(countries), "countries": countries}


@router.get("/config")
def get_pricing_config(
    include_inactive: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF_ROLES)),
):
    """Get active pricing configuration (GST %, fuel surcharge %, courier multipliers)."""
    cfg = db.query(PricingConfig).first()
    if not cfg:
        cfg = PricingConfig()
        db.add(cfg)
        db.commit()
        db.refresh(cfg)

    query = db.query(CountryRateOverride)
    if not include_inactive:
        query = query.filter(CountryRateOverride.is_active == True)
    rates = query.order_by(CountryRateOverride.country_name).all()

    fields = [
        "gst_percentage", "gst_mode", "fuel_surcharge_percentage",
        "volumetric_divisor", "min_chargeable_weight_kg",
        "weight_mismatch_threshold_pct",
        "margin_percentage", "margin_flat_inr", "margin_per_kg_inr",
        "min_margin_floor_pct",
        "commercial_per_kg_inr", "commercial_cap_inr",
        "food_herbal_flat_inr", "insurance_percentage",
        "pickup_payout_min_inr", "pickup_payout_per_kg_inr", "pickup_payout_pct",
    ]
    payload = {name: getattr(cfg, name) for name in fields}
    payload["country_overrides"] = rates
    return payload


@router.patch("/config")
def update_pricing_config(
    req: PricingConfigUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF_ROLES)),
):
    """Admin: update global fuel surcharge %, GST %, or courier rate multipliers."""
    cfg = db.query(PricingConfig).first()
    if not cfg:
        cfg = PricingConfig()
        db.add(cfg)

    changes = req.model_dump(exclude_unset=True)
    before = {field: getattr(cfg, field, None) for field in changes}

    for field, val in changes.items():
        setattr(cfg, field, val)

    # Spec 7.2: pricing changes must record user, old value, new value, time.
    audit_service.record(
        db, action="pricing_config.update", actor=current_user,
        entity_type="pricing_config", entity_id=cfg.id,
        old_value=before, new_value=changes,
    )

    db.commit()
    db.refresh(cfg)
    from app.services.pricing_service import invalidate_pricing_cache
    invalidate_pricing_cache()
    return cfg


@router.get("/country-overrides")
def list_country_overrides(
    include_inactive: bool = True,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF_ROLES)),
):
    """Admin: list all custom per-country rate overrides."""
    query = db.query(CountryRateOverride)
    if not include_inactive:
        query = query.filter(CountryRateOverride.is_active == True)
    if search:
        query = query.filter(CountryRateOverride.country_name.ilike(f"%{search}%"))
    return query.order_by(CountryRateOverride.country_name).all()


@router.post("/rate-override")
@router.post("/country-overrides")
def create_or_update_rate_override(
    req: CountryRateCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF_ROLES)),
):
    """Admin: add or update custom per-country rate override."""
    c_name = req.country_name.strip()
    override = db.query(CountryRateOverride).filter(CountryRateOverride.country_name.ilike(c_name)).first()
    if not override:
        override = CountryRateOverride(country_name=c_name)
        db.add(override)

    override.per_kg_rate = req.per_kg_rate
    override.documents_base_rate = req.documents_base_rate
    override.estimated_days = req.estimated_days
    override.is_active = req.is_active

    db.commit()
    db.refresh(override)
    return override


@router.delete("/rate-override/{override_id}")
@router.delete("/country-overrides/{override_id}")
def delete_rate_override(
    override_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF_ROLES)),
):
    override = db.query(CountryRateOverride).filter(CountryRateOverride.id == override_id).first()
    if not override:
        raise HTTPException(status_code=404, detail="Rate override not found")
    db.delete(override)
    db.commit()
    return {"message": "Rate override deleted successfully"}


