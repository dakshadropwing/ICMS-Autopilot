from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy.orm import Session
from typing import List

from app.core.deps import get_db, get_current_user, require_role, get_tenant_id
from app.models.tenant import Tenant, TenantDomain, TenantBranding
from app.models.user import User
from app.schemas.tenant import (
    TenantDomainCreate, TenantDomainOut,
    TenantBrandingUpdate, TenantBrandingOut
)
from app.core.storage import get_storage
from app.core.config import settings
from fastapi import Request
from app.core.deps import resolve_tenant_from_request
from pydantic import BaseModel
from typing import Optional

router = APIRouter(prefix="/tenant", tags=["Tenant Management"])
public_router = APIRouter(prefix="/public/tenant", tags=["Public Tenant"])

class PublicBrandingOut(BaseModel):
    logo_url: Optional[str] = None
    favicon_url: Optional[str] = None
    primary_color: Optional[str] = None
    secondary_color: Optional[str] = None
    theme_css: Optional[str] = None
    white_label_portal_name: Optional[str] = None

    model_config = {"from_attributes": True}

class PublicConfigOut(BaseModel):
    tenant_id: int
    company_name: str
    email: Optional[str] = None
    phone: Optional[str] = None
    branding: PublicBrandingOut
    payment_mock_mode: bool
    is_production: bool

@public_router.get("/config", response_model=PublicConfigOut)
@router.get("/public/config", response_model=PublicConfigOut)
def get_public_config(
    request: Request,
    db: Session = Depends(get_db)
):
    """Fetch public configuration and branding for the tenant based on request domain."""
    tenant_id = resolve_tenant_from_request(request, db)
    if not tenant_id:
        tenant_id = getattr(settings, "DEFAULT_TENANT_ID", 1) or 1

    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first() if tenant_id else None
    if not tenant:
        tenant = db.query(Tenant).first()

    if not tenant:
        return PublicConfigOut(
            tenant_id=1,
            company_name="UniEx Express",
            email="support@uniex.in",
            phone="+91 98765 43210",
            branding=TenantBranding(tenant_id=1),
            payment_mock_mode=settings.PAYMENT_MOCK_MODE,
            is_production=settings.is_production
        )

    branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == tenant.id).first()
    if not branding:
        branding = TenantBranding(tenant_id=tenant.id)

    return PublicConfigOut(
        tenant_id=tenant.id,
        company_name=tenant.company_name,
        email=tenant.email,
        phone=tenant.phone,
        branding=branding,
        payment_mock_mode=settings.PAYMENT_MOCK_MODE,
        is_production=settings.is_production
    )

@router.get("/domains", response_model=List[TenantDomainOut])
def get_domains(
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin"))
):
    """List all custom domains configured for this tenant."""
    return db.query(TenantDomain).filter(TenantDomain.tenant_id == tenant_id).all()

@router.post("/domains", response_model=TenantDomainOut, status_code=201)
def add_domain(
    payload: TenantDomainCreate,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin"))
):
    """Add a new custom domain for white-labeling."""
    existing = db.query(TenantDomain).filter(TenantDomain.domain == payload.domain).first()
    if existing:
        raise HTTPException(status_code=400, detail="Domain already registered.")
    
    # If this is set as primary, unset others
    if payload.is_primary:
        db.query(TenantDomain).filter(TenantDomain.tenant_id == tenant_id).update({"is_primary": False})
        
    domain = TenantDomain(
        tenant_id=tenant_id,
        domain=payload.domain,
        is_primary=payload.is_primary
    )
    db.add(domain)
    db.commit()
    db.refresh(domain)
    return domain

@router.delete("/domains/{domain_id}", status_code=204)
def delete_domain(
    domain_id: int,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin"))
):
    domain = db.query(TenantDomain).filter(TenantDomain.id == domain_id, TenantDomain.tenant_id == tenant_id).first()
    if not domain:
        raise HTTPException(status_code=404, detail="Domain not found.")
    db.delete(domain)
    db.commit()

@router.get("/branding", response_model=TenantBrandingOut)
def get_branding(
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(get_current_user)
):
    """Get branding details for the current tenant."""
    branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == tenant_id).first()
    if not branding:
        branding = TenantBranding(tenant_id=tenant_id)
        db.add(branding)
        db.commit()
        db.refresh(branding)
    return branding

@router.patch("/branding", response_model=TenantBrandingOut)
def update_branding(
    payload: TenantBrandingUpdate,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin"))
):
    branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == tenant_id).first()
    if not branding:
        branding = TenantBranding(tenant_id=tenant_id)
        db.add(branding)
    
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(branding, k, v)
    
    db.commit()
    db.refresh(branding)
    return branding

@router.post("/branding/upload-logo", response_model=TenantBrandingOut)
def upload_branding_logo(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin"))
):
    branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == tenant_id).first()
    if not branding:
        branding = TenantBranding(tenant_id=tenant_id)
        db.add(branding)
        
    storage = get_storage()
    stored = storage.save(file, subdir=f"branding/tenant_{tenant_id}")
    branding.logo_url = stored.url
    
    db.commit()
    db.refresh(branding)
    return branding


# ── Feature flags — public endpoint for tenant frontends ──────────────────────

class FeatureFlagsOut(BaseModel):
    """Public feature flags for this tenant.

    Tenant frontends call GET /api/public/tenant/features at boot and use this
    to conditionally render nav items and route segments — no code forks.
    """
    crm: bool = True
    operations: bool = True
    tracking: bool = True
    invoices: bool = True
    reports: bool = True
    ai_agent: bool = False
    custom_branding: bool = True
    whatsapp_api: bool = False
    developer_webhooks: bool = False
    wallet: bool = True


@public_router.get("/features", response_model=FeatureFlagsOut)
@router.get("/public/features", response_model=FeatureFlagsOut)
def get_public_features(
    request: Request,
    db: Session = Depends(get_db),
):
    """Return feature flags for this tenant's frontend.

    Resolved from request domain / X-Tenant-ID header.
    Defaults to True for core features when no explicit flag row exists.
    """
    from app.models.tenant import TenantFeature
    tenant_id = resolve_tenant_from_request(request, db)
    if not tenant_id:
        tenant_id = getattr(settings, "DEFAULT_TENANT_ID", 1) or 1

    feature_rows = db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant_id).all() if tenant_id else []
    flags: dict = {}
    for row in feature_rows:
        flags[row.feature_key] = row.is_enabled

    out = FeatureFlagsOut()
    for field in FeatureFlagsOut.model_fields:
        if field in flags:
            setattr(out, field, flags[field])
    return out
