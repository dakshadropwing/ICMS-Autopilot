from typing import Optional, List
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import get_db, require_role, get_current_user, get_current_user_optional, get_tenant_id
from app.core.tenant import assert_tenant_feature_enabled, require_tenant_feature
from app.schemas.pricing import PricingRequest, PricingResponse, RateSlabAuditSummary
from app.services.pricing_service import (
    calculate_pricing,
    calculate_pricing_for_customer,
    build_admin_breakdown,
    audit_rate_slabs_margin_integrity,
)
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

    # 3PL Carrier Assignment Policy ("auto" or "manual")
    carrier_assignment_mode: Optional[str] = None



class CountryRateCreate(BaseModel):
    country_name: str
    per_kg_rate: float
    documents_base_rate: float = 850.0
    estimated_days: str = "3-5 Business Days"
    is_active: bool = True


_STAFF_ROLES = ("superadmin", "admin", "finance", "operations", "staff")


def _scope_customer_id(
    req: PricingRequest,
    current_user: Optional[User],
    db: Session,
    tenant_id: Optional[int],
) -> None:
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
    elif req.customer_id is not None:
        customer = db.query(User).filter(
            User.id == req.customer_id,
            User.role == "customer",
        ).first()
        if not customer or (
            current_user.role != "superadmin" or tenant_id is not None
        ) and customer.tenant_id != tenant_id:
            raise HTTPException(status_code=404, detail="Customer not found")


@router.post("/calculate", response_model=PricingResponse)
def calculate_rate(
    req: PricingRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    """Quote calculation: If staff (admin, superadmin, finance, ops) is authenticated,
    return full internal breakdown (base_rate, fuel_surcharge, margins).
    For public customer quotes, return sanitized final prices without internal costs."""
    if current_user:
        tenant_id = getattr(current_user, "tenant_id", None)
    else:
        # Public quotes resolve the calling storefront the same way the public
        # tenant config/branding does (X-Tenant-ID/slug, then the browser Origin,
        # then Host). Every portal calls one shared API host, so a Host-only
        # lookup quoted every tenant's storefront with the API host's tenant.
        # Unmapped callers get the platform default (never tenant 1). Public
        # quotes are sanitized and carry no customer-specific rules, so a
        # spoofed header can only reveal what that tenant's own site shows.
        from app.core.deps import resolve_tenant_from_request
        tenant_id = resolve_tenant_from_request(request, db)
    if current_user and current_user.role == "superadmin" and x_tenant_id:
        try:
            tenant_id = int(x_tenant_id)
        except ValueError:
            raise HTTPException(status_code=400, detail="X-Tenant-ID header must be a valid integer.")
    if tenant_id is not None and not (
        current_user and current_user.role == "superadmin" and not x_tenant_id and not current_user.tenant_id
    ):
        assert_tenant_feature_enabled(db, tenant_id, "pricing")
    _scope_customer_id(req, current_user, db, tenant_id)
    if current_user and current_user.role in _STAFF_ROLES:
        return calculate_pricing(req, db, tenant_id=tenant_id)
    return calculate_pricing_for_customer(req, db, tenant_id=tenant_id)


@router.post("/calculate/breakdown", dependencies=[Depends(require_tenant_feature("pricing"))])
def calculate_rate_with_breakdown(
    req: PricingRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF_ROLES)),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    """Staff-only quote: full per-courier cost split — vendor cost, fuel, GST,
    margin, and the pickup-executive payout rule."""
    tenant_id = getattr(current_user, "tenant_id", None)
    if current_user.role == "superadmin" and x_tenant_id:
        try:
            tenant_id = int(x_tenant_id)
        except ValueError:
            raise HTTPException(status_code=400, detail="X-Tenant-ID header must be a valid integer.")
    _scope_customer_id(req, current_user, db, tenant_id)
    response = calculate_pricing(req, db, tenant_id=tenant_id)
    return {
        "quote": response,
        "breakdown": build_admin_breakdown(response, db, tenant_id=tenant_id),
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


@router.get("/config", dependencies=[Depends(require_tenant_feature("pricing"))])
def get_pricing_config_endpoint(
    include_inactive: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF_ROLES)),
):
    """Get tenant's own pricing configuration (GST %, fuel surcharge %, etc.).

    Superadmins see the platform default (tenant_id=NULL). Tenant admins see
    their own tenant's config, falling back to the platform default values.
    """
    from app.services.pricing_service import get_pricing_config as _get_cfg
    tenant_id = getattr(current_user, "tenant_id", None)
    cfg = _get_cfg(db, tenant_id=tenant_id)

    # Country overrides: tenant-specific rows + platform defaults for countries
    # the tenant has not overridden.
    query = db.query(CountryRateOverride)
    if tenant_id is not None:
        from sqlalchemy import or_
        query = query.filter(
            or_(CountryRateOverride.tenant_id == tenant_id, CountryRateOverride.tenant_id.is_(None))
        )
    else:
        query = query.filter(CountryRateOverride.tenant_id.is_(None))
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
        "carrier_assignment_mode",
    ]
    payload = {name: getattr(cfg, name) for name in fields}
    payload["tenant_id"] = cfg.tenant_id
    payload["country_overrides"] = rates
    return payload


@router.patch("/config", dependencies=[Depends(require_tenant_feature("pricing"))])
def update_pricing_config(
    req: PricingConfigUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF_ROLES)),
):
    """Admin: update this tenant's fuel surcharge %, GST %, or courier rate multipliers.

    Each tenant writes its own row. Superadmins update the platform default row
    (tenant_id=NULL). Changes do NOT affect any other tenant's pricing.
    """
    from app.services.pricing_service import invalidate_pricing_cache
    tenant_id = getattr(current_user, "tenant_id", None)

    # Fetch (or create) the row for this specific tenant.
    if tenant_id is not None:
        cfg = db.query(PricingConfig).filter(PricingConfig.tenant_id == tenant_id).first()
        if not cfg:
            # Clone the platform default as the new tenant-specific starting point.
            platform_cfg = db.query(PricingConfig).filter(PricingConfig.tenant_id.is_(None)).first()
            cfg = PricingConfig(tenant_id=tenant_id)
            if platform_cfg:
                for field in req.model_fields:
                    setattr(cfg, field, getattr(platform_cfg, field, None))
            db.add(cfg)
    else:
        # Superadmin — update the platform default row.
        cfg = db.query(PricingConfig).filter(PricingConfig.tenant_id.is_(None)).first()
        if not cfg:
            cfg = PricingConfig(tenant_id=None)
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
    invalidate_pricing_cache(tenant_id=tenant_id)
    return cfg


@router.get("/country-overrides", dependencies=[Depends(require_tenant_feature("pricing"))])
def list_country_overrides(
    include_inactive: bool = True,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF_ROLES)),
):
    """Admin: list this tenant's custom per-country rate overrides."""
    from sqlalchemy import or_
    tenant_id = getattr(current_user, "tenant_id", None)
    query = db.query(CountryRateOverride)
    if tenant_id is not None:
        query = query.filter(
            or_(CountryRateOverride.tenant_id == tenant_id, CountryRateOverride.tenant_id.is_(None))
        )
    else:
        query = query.filter(CountryRateOverride.tenant_id.is_(None))
    if not include_inactive:
        query = query.filter(CountryRateOverride.is_active == True)
    if search:
        query = query.filter(CountryRateOverride.country_name.ilike(f"%{search}%"))
    return query.order_by(CountryRateOverride.country_name).all()


@router.post("/rate-override", dependencies=[Depends(require_tenant_feature("pricing"))])
@router.post("/country-overrides", dependencies=[Depends(require_tenant_feature("pricing"))])
def create_or_update_rate_override(
    req: CountryRateCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF_ROLES)),
):
    """Admin: add or update a per-country rate override for this tenant only."""
    tenant_id = getattr(current_user, "tenant_id", None)
    c_name = req.country_name.strip()
    query = db.query(CountryRateOverride).filter(
        CountryRateOverride.country_name.ilike(c_name)
    )
    if tenant_id is not None:
        query = query.filter(CountryRateOverride.tenant_id == tenant_id)
    else:
        query = query.filter(CountryRateOverride.tenant_id.is_(None))
    override = query.first()

    if not override:
        override = CountryRateOverride(country_name=c_name, tenant_id=tenant_id)
        db.add(override)

    override.per_kg_rate = req.per_kg_rate
    override.documents_base_rate = req.documents_base_rate
    override.estimated_days = req.estimated_days
    override.is_active = req.is_active

    db.commit()
    db.refresh(override)
    from app.services.pricing_service import invalidate_pricing_cache
    invalidate_pricing_cache(tenant_id=tenant_id)
    return override


@router.delete("/rate-override/{override_id}", dependencies=[Depends(require_tenant_feature("pricing"))])
@router.delete("/country-overrides/{override_id}", dependencies=[Depends(require_tenant_feature("pricing"))])
def delete_rate_override(
    override_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF_ROLES)),
):
    """Admin: delete a rate override. Tenant admins can only delete their own rows."""
    tenant_id = getattr(current_user, "tenant_id", None)
    query = db.query(CountryRateOverride).filter(CountryRateOverride.id == override_id)
    if tenant_id is not None:
        # Prevent a tenant admin from deleting the platform default row.
        query = query.filter(CountryRateOverride.tenant_id == tenant_id)
    override = query.first()
    if not override:
        raise HTTPException(status_code=404, detail="Rate override not found")
    db.delete(override)
    db.commit()
    from app.services.pricing_service import invalidate_pricing_cache
    invalidate_pricing_cache(tenant_id=tenant_id)
    return {"message": "Rate override deleted successfully"}


@router.post("/refresh-cache", dependencies=[Depends(require_tenant_feature("pricing"))])
def refresh_pricing_cache(
    current_user: User = Depends(require_role(*_STAFF_ROLES)),
):
    """Admin: force refresh and clear cached pricing configurations and rates."""
    from app.services.pricing_service import invalidate_pricing_cache
    tenant_id = getattr(current_user, "tenant_id", None)
    invalidate_pricing_cache(tenant_id=tenant_id)
    return {"message": "Pricing cache cleared and refreshed successfully.", "tenant_id": tenant_id}


@router.get("/audit/slabs", response_model=RateSlabAuditSummary, dependencies=[Depends(require_tenant_feature("pricing"))])
@router.post("/audit/slabs", response_model=RateSlabAuditSummary, dependencies=[Depends(require_tenant_feature("pricing"))])
def audit_rate_slabs_endpoint(
    country: str = "United States",
    min_margin_floor_pct: float = 20.0,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF_ROLES)),
):
    """Staff only: Audit wholesale carrier rate slabs against customer selling rates across weight tiers.
    Enforces minimum gross margin floor (>= 20%) and validates surcharge markups."""
    tenant_id = getattr(current_user, "tenant_id", None)
    return audit_rate_slabs_margin_integrity(
        db,
        tenant_id=tenant_id,
        country=country,
        min_margin_floor_pct=min_margin_floor_pct,
    )



