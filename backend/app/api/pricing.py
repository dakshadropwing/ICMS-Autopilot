from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import get_db, require_role
from app.schemas.pricing import PricingRequest, PricingResponse
from app.services.pricing_service import calculate_pricing
from app.models.pricing_rule import PricingConfig, CountryRateOverride
from app.models.user import User

router = APIRouter(prefix="/pricing", tags=["pricing"])


class PricingConfigUpdate(BaseModel):
    gst_percentage: Optional[float] = None
    fuel_surcharge_percentage: Optional[float] = None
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
def calculate_rate(req: PricingRequest):
    return calculate_pricing(req)


@router.get("/config")
def get_pricing_config(db: Session = Depends(get_db)):
    """Get active pricing configuration (GST %, fuel surcharge %, courier multipliers)."""
    cfg = db.query(PricingConfig).first()
    if not cfg:
        cfg = PricingConfig()
        db.add(cfg)
        db.commit()
        db.refresh(cfg)
    
    rates = db.query(CountryRateOverride).filter(CountryRateOverride.is_active == True).all()
    return {
        "gst_percentage": cfg.gst_percentage,
        "fuel_surcharge_percentage": cfg.fuel_surcharge_percentage,
        "dhl_multiplier": cfg.dhl_multiplier,
        "fedex_multiplier": cfg.fedex_multiplier,
        "ups_multiplier": cfg.ups_multiplier,
        "aramex_multiplier": cfg.aramex_multiplier,
        "country_overrides": rates,
    }


@router.patch("/config")
def update_pricing_config(
    req: PricingConfigUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "finance")),
):
    """Admin: update global fuel surcharge %, GST %, or courier rate multipliers."""
    cfg = db.query(PricingConfig).first()
    if not cfg:
        cfg = PricingConfig()
        db.add(cfg)

    for field, val in req.model_dump(exclude_unset=True).items():
        setattr(cfg, field, val)

    db.commit()
    db.refresh(cfg)
    return cfg


@router.post("/rate-override")
def create_or_update_rate_override(
    req: CountryRateCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "finance")),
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
