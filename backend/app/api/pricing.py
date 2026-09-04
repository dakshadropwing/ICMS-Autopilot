from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import get_db, require_role
from app.schemas.pricing import PricingRequest, PricingResponse
from app.services.pricing_service import calculate_pricing
from app.models.pricing_rule import PricingConfig, CountryRateOverride
from app.models.user import User
from app.services import audit_service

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

    # Legacy carrier multipliers
    dhl_multiplier: Optional[float] = None
    fedex_multiplier: Optional[float] = None
    ups_multiplier: Optional[float] = None
    aramex_multiplier: Optional[float] = None


class CountryRateCreate(BaseModel):
    country_name: str
    per_kg_rate: float
    documents_base_rate: float = 850.0
    estimated_days: str = "3-5 Business Days"
    is_active: bool = True


@router.post("/calculate", response_model=PricingResponse)
def calculate_rate(req: PricingRequest, db: Session = Depends(get_db)):
    """Protected Price quote. Rates and margin rules come from the database."""
    return calculate_pricing(req, db)


@router.get("/config")
def get_pricing_config(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "finance")),
):
    """Get active pricing configuration (GST %, fuel surcharge %, courier multipliers)."""
    cfg = db.query(PricingConfig).first()
    if not cfg:
        cfg = PricingConfig()
        db.add(cfg)
        db.commit()
        db.refresh(cfg)

    rates = db.query(CountryRateOverride).filter(CountryRateOverride.is_active == True, CountryRateOverride.tenant_id == current_user.tenant_id).all()
    fields = [
        "gst_percentage", "gst_mode", "fuel_surcharge_percentage",
        "volumetric_divisor", "min_chargeable_weight_kg",
        "weight_mismatch_threshold_pct",
        "margin_percentage", "margin_flat_inr", "margin_per_kg_inr",
        "min_margin_floor_pct",
        "commercial_per_kg_inr", "commercial_cap_inr",
        "food_herbal_flat_inr", "insurance_percentage",
        "dhl_multiplier", "fedex_multiplier", "ups_multiplier",
        "aramex_multiplier",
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
    return cfg


@router.post("/rate-override")
def create_or_update_rate_override(
    req: CountryRateCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "finance")),
):
    """Admin: add or update custom per-country rate override."""
    c_name = req.country_name.strip()
    override = db.query(CountryRateOverride).filter(CountryRateOverride.country_name.ilike(c_name), CountryRateOverride.tenant_id == current_user.tenant_id).first()
    if not override:
        override = CountryRateOverride(country_name=c_name, tenant_id=current_user.tenant_id)
        db.add(override)

    override.per_kg_rate = req.per_kg_rate
    override.documents_base_rate = req.documents_base_rate
    override.estimated_days = req.estimated_days
    override.is_active = req.is_active

    db.commit()
    db.refresh(override)
    return override
