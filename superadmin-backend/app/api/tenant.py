"""Tenant branding and domain configuration endpoints.

Called by the super-admin frontend with:
  Authorization: Bearer <superadmin-jwt>
  X-Tenant-ID: <tenant_id>
"""
import json
import re
import datetime
from typing import Optional, List

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_current_superadmin_claims
from app.models.tenant import Tenant, TenantBranding, TenantDomain
from app.models.audit_log import AuditLog
from app.services import monolith_client

router = APIRouter(prefix="/tenant", tags=["Tenant Config (Superadmin)"])


# ── Pydantic schemas ──────────────────────────────────────────────────────────

class BrandingOut(BaseModel):
    id: int
    tenant_id: int
    logo_url: Optional[str] = None
    favicon_url: Optional[str] = None
    primary_color: Optional[str] = None
    secondary_color: Optional[str] = None
    theme_css: Optional[str] = None
    white_label_portal_name: Optional[str] = None
    company_name: Optional[str] = None
    support_email: Optional[str] = None
    support_phone: Optional[str] = None

    class Config:
        from_attributes = True


class BrandingPatch(BaseModel):
    logo_url: Optional[str] = None
    favicon_url: Optional[str] = None
    primary_color: Optional[str] = None
    secondary_color: Optional[str] = None
    theme_css: Optional[str] = None
    white_label_portal_name: Optional[str] = None
    company_name: Optional[str] = None
    support_email: Optional[str] = None
    support_phone: Optional[str] = None


class DomainOut(BaseModel):
    id: int
    tenant_id: int
    domain: str
    is_primary: bool
    is_verified: bool
    ssl_status: str

    class Config:
        from_attributes = True


class DomainCreate(BaseModel):
    domain: str
    is_primary: bool = False


_HOSTNAME_RE = re.compile(r"^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$")


def normalise_domain(raw: str) -> str:
    """'HTTPS://Shop.Example.com/path:443' -> 'shop.example.com'; raises 422 for anything that is not a plain host name."""
    value = (raw or "").strip().lower()
    value = re.sub(r"^[a-z][a-z0-9+.-]*://", "", value)
    value = value.split("/")[0].split("?")[0].split("#")[0]
    if value.count(":") == 1:
        value = value.split(":")[0]
    value = value.rstrip(".")
    if not _HOSTNAME_RE.match(value):
        raise HTTPException(status_code=422, detail="Enter a plain domain name such as logistics.example.com (no http://, path or port).")
    if value.replace(".", "").isdigit():
        raise HTTPException(status_code=422, detail="Use a domain name, not an IP address.")
    if value in ("localhost",) or value.endswith((".local", ".internal", ".localhost", ".test", ".example", ".invalid")):
        raise HTTPException(status_code=422, detail="That is a reserved name and cannot be pointed at a tenant.")
    return value


# ── Helpers ───────────────────────────────────────────────────────────────────

def _get_tenant_or_404(tenant_id: int, db: Session) -> Tenant:
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail=f"Tenant {tenant_id} not found")
    return tenant


def _write_audit(
    db: Session,
    claims: dict,
    action: str,
    tenant_id: int,
    entity_type: str,
    entity_id: Optional[int] = None,
    old_value: Optional[str] = None,
    new_value: Optional[str] = None,
) -> None:
    actor_id = claims.get("sub")
    try:
        actor_id = int(actor_id) if actor_id is not None else None
    except (TypeError, ValueError):
        actor_id = None
    db.add(AuditLog(
        tenant_id=tenant_id,
        actor_id=actor_id,
        actor_email=claims.get("email"),
        actor_role=claims.get("role", "superadmin"),
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id is not None else None,
        old_value=old_value,
        new_value=new_value,
        created_at=datetime.datetime.utcnow(),
    ))


# ── Branding endpoints ────────────────────────────────────────────────────────

@router.get("/branding", response_model=BrandingOut)
def get_tenant_branding(
    x_tenant_id: int = Header(..., alias="X-Tenant-ID"),
    claims: dict = Depends(get_current_superadmin_claims),
    db: Session = Depends(get_db),
):
    tenant = _get_tenant_or_404(x_tenant_id, db)
    branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == x_tenant_id).first()
    if not branding:
        return BrandingOut(
            id=0,
            tenant_id=x_tenant_id,
            company_name=tenant.company_name,
            logo_url=tenant.logo_url,
            primary_color="#111827",
            secondary_color="#ffffff",
            white_label_portal_name=tenant.company_name,
            support_email=tenant.email,
            support_phone=tenant.phone,
        )
    return BrandingOut(
        id=branding.id,
        tenant_id=branding.tenant_id,
        logo_url=branding.logo_url or tenant.logo_url,
        favicon_url=branding.favicon_url,
        primary_color=branding.primary_color or "#111827",
        secondary_color=branding.secondary_color or "#ffffff",
        theme_css=branding.theme_css,
        white_label_portal_name=branding.white_label_portal_name or tenant.company_name,
        company_name=branding.white_label_portal_name or tenant.company_name,
        support_email=tenant.email,
        support_phone=tenant.phone,
    )


@router.patch("/branding", response_model=BrandingOut)
def upsert_tenant_branding(
    patch: BrandingPatch,
    x_tenant_id: int = Header(..., alias="X-Tenant-ID"),
    claims: dict = Depends(get_current_superadmin_claims),
    db: Session = Depends(get_db),
):
    tenant = _get_tenant_or_404(x_tenant_id, db)
    branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == x_tenant_id).first()

    old_snapshot = None
    if branding:
        old_snapshot = json.dumps({
            "logo_url": branding.logo_url,
            "favicon_url": branding.favicon_url,
            "primary_color": branding.primary_color,
            "secondary_color": branding.secondary_color,
            "white_label_portal_name": branding.white_label_portal_name,
        })
    else:
        branding = TenantBranding(tenant_id=x_tenant_id)
        db.add(branding)

    patch_data = patch.model_dump(exclude_none=True)

    if "company_name" in patch_data:
        comp_name = patch_data.pop("company_name")
        branding.white_label_portal_name = comp_name
    if "support_email" in patch_data:
        tenant.email = patch_data.pop("support_email")
    if "support_phone" in patch_data:
        tenant.phone = patch_data.pop("support_phone")
    if "logo_url" in patch_data and patch_data["logo_url"]:
        tenant.logo_url = patch_data["logo_url"]

    for field, value in patch_data.items():
        if hasattr(branding, field):
            setattr(branding, field, value)

    if "theme_css" not in patch_data:
        prim = branding.primary_color or "#2563EB"
        sec = branding.secondary_color or "#FACC15"
        branding.theme_css = f":root {{ --brand-primary: {prim}; --brand-accent: {sec}; --brand-yellow: {sec}; }}"

    db.flush()
    _write_audit(
        db, claims, "tenant_branding_updated", x_tenant_id,
        "tenant_branding", branding.id,
        old_snapshot, json.dumps(patch.model_dump(exclude_none=True)),
    )
    db.commit()
    db.refresh(branding)
    db.refresh(tenant)

    # Sync branding and tenant status to monolith so customer/admin portals update instantly
    try:
        monolith_client.sync_tenant_branding(x_tenant_id, {
            "logo_url": branding.logo_url,
            "favicon_url": branding.favicon_url,
            "primary_color": branding.primary_color,
            "secondary_color": branding.secondary_color,
            "theme_css": branding.theme_css,
            "white_label_portal_name": branding.white_label_portal_name,
        })
        monolith_client.sync_tenant_status({
            "tenant_id": tenant.id,
            "company_name": tenant.company_name,
            "slug": tenant.slug,
            "email": tenant.email,
            "phone": tenant.phone,
            "status": tenant.status,
            "is_active": tenant.is_active,
            "subscription_ends_at": tenant.subscription_ends_at.isoformat() if tenant.subscription_ends_at else None,
            "grace_period_days": tenant.grace_period_days,
            "plan_id": tenant.plan_id,
        })
    except Exception as exc:
        pass

    return BrandingOut(
        id=branding.id,
        tenant_id=branding.tenant_id,
        logo_url=branding.logo_url or tenant.logo_url,
        favicon_url=branding.favicon_url,
        primary_color=branding.primary_color or "#111827",
        secondary_color=branding.secondary_color or "#ffffff",
        theme_css=branding.theme_css,
        white_label_portal_name=branding.white_label_portal_name or tenant.company_name,
        company_name=branding.white_label_portal_name or tenant.company_name,
        support_email=tenant.email,
        support_phone=tenant.phone,
    )


# ── Domain endpoints ──────────────────────────────────────────────────────────

@router.get("/domains", response_model=List[DomainOut])
def list_tenant_domains(
    x_tenant_id: int = Header(..., alias="X-Tenant-ID"),
    claims: dict = Depends(get_current_superadmin_claims),
    db: Session = Depends(get_db),
):
    _get_tenant_or_404(x_tenant_id, db)
    return db.query(TenantDomain).filter(TenantDomain.tenant_id == x_tenant_id).all()


@router.post("/domains", response_model=DomainOut, status_code=status.HTTP_201_CREATED)
def add_tenant_domain(
    body: DomainCreate,
    x_tenant_id: int = Header(..., alias="X-Tenant-ID"),
    claims: dict = Depends(get_current_superadmin_claims),
    db: Session = Depends(get_db),
):
    _get_tenant_or_404(x_tenant_id, db)
    body.domain = normalise_domain(body.domain)

    existing = db.query(TenantDomain).filter(TenantDomain.domain == body.domain).first()
    if existing:
        owner = "this tenant" if existing.tenant_id == x_tenant_id else "another tenant"
        raise HTTPException(status_code=409, detail=f"'{body.domain}' is already registered to {owner}.")

    if body.is_primary:
        db.query(TenantDomain).filter(TenantDomain.tenant_id == x_tenant_id).update({"is_primary": False})

    new_domain = TenantDomain(
        tenant_id=x_tenant_id,
        domain=body.domain,
        is_primary=body.is_primary,
        is_verified=False,
        ssl_status="pending",
    )
    db.add(new_domain)
    db.flush()
    _write_audit(
        db, claims, "tenant_domain_added", x_tenant_id,
        "tenant_domain", new_domain.id,
        None, json.dumps({"domain": body.domain, "is_primary": body.is_primary}),
    )
    db.commit()
    db.refresh(new_domain)

    # Sync domain to monolith
    try:
        monolith_client.sync_tenant_domain(x_tenant_id, {
            "domain": body.domain,
            "is_primary": body.is_primary,
            "is_verified": False,
        })
    except Exception:
        pass

    return new_domain


@router.delete("/domains/{domain_id}", status_code=status.HTTP_200_OK)
def delete_tenant_domain(
    domain_id: int,
    x_tenant_id: int = Header(..., alias="X-Tenant-ID"),
    claims: dict = Depends(get_current_superadmin_claims),
    db: Session = Depends(get_db),
):
    _get_tenant_or_404(x_tenant_id, db)

    domain = db.query(TenantDomain).filter(TenantDomain.id == domain_id).first()
    if not domain:
        raise HTTPException(status_code=404, detail="Domain not found")
    if domain.tenant_id != x_tenant_id:
        raise HTTPException(status_code=403, detail="Domain does not belong to this tenant")

    domain_name = domain.domain
    _write_audit(
        db, claims, "tenant_domain_deleted", x_tenant_id,
        "tenant_domain", domain_id,
        json.dumps({"domain": domain.domain, "is_primary": domain.is_primary}), None,
    )
    db.delete(domain)
    db.commit()

    # Sync deletion to monolith
    try:
        monolith_client.delete_tenant_domain_sync(x_tenant_id, domain_name)
    except Exception:
        pass

    return {"success": True, "deleted_domain_id": domain_id}
