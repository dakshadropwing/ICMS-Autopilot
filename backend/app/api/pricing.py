from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import get_db, require_role, get_current_user, get_current_user_optional
from app.schemas.pricing import PricingRequest, PricingResponse
from app.services.pricing_service import (
    calculate_pricing,
    calculate_pricing_for_customer,
    build_admin_breakdown,
)
from app.models.pricing_rule import PricingConfig, CountryRateOverride
from app.models.user import User
from app.services import audit_service
from app.core.cache import pricing_cache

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
    # B5: superadmin may target a specific tenant's rate card; NULL (default) is
    # the platform-wide rate every tenant inherits unless it has its own row.
    tenant_id: Optional[int] = None


@router.post("/calculate", response_model=PricingResponse)
def calculate_rate(
    req: PricingRequest,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Customer-facing quote: final price only — no margin/cost breakdown."""
    # B5: quote at the authenticated tenant's rates. Never trust a body-supplied
    # tenant_id (cross-tenant price probing); unauthenticated → global default.
    req.tenant_id = current_user.tenant_id if current_user else None
    return calculate_pricing_for_customer(req, db)


@router.post("/calculate/breakdown")
def calculate_rate_with_breakdown(
    req: PricingRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "finance")),
):
    """Staff-only quote: full per-courier cost split — vendor cost, fuel, GST,
    margin, and the pickup-executive payout rule."""
    # B5: staff breakdown reflects the acting tenant's rate card. Superadmin
    # without a tenant → global default.
    req.tenant_id = current_user.tenant_id
    response = calculate_pricing(req, db)
    return {
        "quote": response,
        "breakdown": build_admin_breakdown(response, db),
    }


@router.get("/config")
def get_pricing_config(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "finance")),
):
    """Get active pricing configuration (GST %, fuel surcharge %, courier multipliers)."""
    # B5: these admin endpoints manage the platform-wide default (tenant_id NULL).
    # Per-tenant overrides are resolved at quote time (prefer-tenant-then-global).
    cfg = db.query(PricingConfig).filter(PricingConfig.tenant_id.is_(None)).first()
    if not cfg:
        cfg = PricingConfig()
        db.add(cfg)
        db.commit()
        db.refresh(cfg)

    rates = db.query(CountryRateOverride).filter(
        CountryRateOverride.tenant_id.is_(None),
        CountryRateOverride.is_active == True,
    ).all()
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
    current_user: User = Depends(require_role("superadmin", "admin", "finance")),
):
    """Admin: update global fuel surcharge %, GST %, or courier rate multipliers."""
    cfg = db.query(PricingConfig).filter(PricingConfig.tenant_id.is_(None)).first()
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
    pricing_cache.clear()  # config change must be visible immediately
    return cfg


@router.post("/rate-override")
def create_or_update_rate_override(
    req: CountryRateCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "finance")),
):
    """Admin: add or update custom per-country rate override.

    B5: a superadmin may pass `tenant_id` to seed a specific tenant's rate card;
    otherwise the row is the platform default (`tenant_id` NULL). Lookup is
    scoped to that same tenant so a tenant override never collides with global.
    """
    c_name = req.country_name.strip()
    # Only a superadmin may target another tenant's rate card.
    scope_tid = req.tenant_id if current_user.role == "superadmin" else None
    q = db.query(CountryRateOverride).filter(CountryRateOverride.country_name.ilike(c_name))
    if scope_tid is None:
        q = q.filter(CountryRateOverride.tenant_id.is_(None))
    else:
        q = q.filter(CountryRateOverride.tenant_id == scope_tid)
    override = q.first()
    if not override:
        override = CountryRateOverride(country_name=c_name, tenant_id=scope_tid)
        db.add(override)

    override.per_kg_rate = req.per_kg_rate
    override.documents_base_rate = req.documents_base_rate
    override.estimated_days = req.estimated_days
    override.is_active = req.is_active

    db.commit()
    db.refresh(override)
    pricing_cache.clear()  # rate change must be visible immediately
    return override


@router.delete("/rate-override/{override_id}")
def delete_rate_override(
    override_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "finance")),
):
    override = db.query(CountryRateOverride).filter(CountryRateOverride.id == override_id).first()
    if not override:
        raise HTTPException(status_code=404, detail="Rate override not found")
    db.delete(override)
    db.commit()
    pricing_cache.clear()
    return {"message": "Rate override deleted successfully"}


