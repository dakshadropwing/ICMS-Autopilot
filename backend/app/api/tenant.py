from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Request, Response
from sqlalchemy.orm import Session
from typing import List

from app.core.deps import get_db, get_current_user, require_role, get_tenant_id
from app.core.tenant import require_tenant_feature
from app.models.tenant import Tenant, TenantDomain, TenantBranding
from app.models.user import User
from app.schemas.tenant import (
    TenantDomainCreate, TenantDomainOut,
    TenantBrandingUpdate, TenantBrandingOut,
    TenantSubscriptionOverviewOut, UpgradeRequestIn, PlanItemOut,
    SmtpConfigIn, SmtpConfigOut, SmtpTestIn,
    RazorpayConfigIn, RazorpayConfigOut,
    PluginItemOut, PluginToggleIn, PluginConfigUpdateIn,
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

@router.post("/domains", response_model=TenantDomainOut, status_code=201, dependencies=[Depends(require_tenant_feature("custom_branding"))])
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

@router.delete("/domains/{domain_id}", status_code=204, dependencies=[Depends(require_tenant_feature("custom_branding"))])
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


@router.get("/domains/{domain_id}/challenge")
def get_domain_challenge(
    domain_id: int,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin")),
):
    """Returns DNS challenge token and CNAME instructions for custom domain ownership verification."""
    from app.services import custom_domain_service
    domain = db.query(TenantDomain).filter(TenantDomain.id == domain_id, TenantDomain.tenant_id == tenant_id).first()
    if not domain:
        raise HTTPException(status_code=404, detail="Domain not found.")

    token = custom_domain_service.generate_domain_challenge_token(tenant_id, domain.domain)
    return {
        "domain": domain.domain,
        "is_verified": domain.is_verified,
        "ssl_status": domain.ssl_status,
        "txt_record_name": f"_uniex-verify.{domain.domain}",
        "txt_record_value": token,
        "cname_target": settings.CUSTOM_DOMAIN_CNAME_TARGET,
        "instructions": (
            f"Add a DNS TXT record at '_uniex-verify.{domain.domain}' with value '{token}', "
            f"and a CNAME record pointing '{domain.domain}' to '{settings.CUSTOM_DOMAIN_CNAME_TARGET}'."
        ),
    }


@router.post("/domains/{domain_id}/verify")
def verify_custom_domain(
    domain_id: int,
    skip_dns: bool = False,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin")),
):
    """Verifies DNS ownership and initiates automated SSL provisioning."""
    from app.services import custom_domain_service
    domain = db.query(TenantDomain).filter(TenantDomain.id == domain_id, TenantDomain.tenant_id == tenant_id).first()
    if not domain:
        raise HTTPException(status_code=404, detail="Domain not found.")

    res = custom_domain_service.verify_and_provision_domain(db, domain, skip_dns=skip_dns)
    return res


@router.post("/domains/{domain_id}/check-ssl")
def check_custom_domain_ssl(
    domain_id: int,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin")),
):
    """Actively probes TLS certificate validity on port 443 and updates ssl_status."""
    from app.services import custom_domain_service
    domain = db.query(TenantDomain).filter(TenantDomain.id == domain_id, TenantDomain.tenant_id == tenant_id).first()
    if not domain:
        raise HTTPException(status_code=404, detail="Domain not found.")

    probe = custom_domain_service.probe_tls_certificate(domain.domain)
    if probe.get("valid"):
        domain.ssl_status = "active"
        db.commit()
    elif domain.ssl_status == "provisioning" and probe.get("error"):
        # Keep provisioning unless explicit failure
        pass

    return {
        "domain": domain.domain,
        "ssl_status": domain.ssl_status,
        "tls_probe": probe,
    }


@public_router.get("/caddy-check-domain")
def caddy_on_demand_tls_ask(domain: str, db: Session = Depends(get_db)):
    """
    On-Demand TLS authorization endpoint for Caddy reverse proxy.
    Caddy queries: GET /api/public/tenant/caddy-check-domain?domain={host}
    Returns 200 OK if the domain is verified, allowing automated Let's Encrypt certificate issuance.
    """
    clean = domain.strip().lower().split(":")[0]
    matched = db.query(TenantDomain).filter(
        TenantDomain.domain == clean,
        TenantDomain.is_verified == True,
    ).first()
    if not matched:
        raise HTTPException(status_code=404, detail="Domain not authorized for on-demand TLS")
    return Response(content="Domain authorized", status_code=200, media_type="text/plain")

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

@router.patch("/branding", response_model=TenantBrandingOut, dependencies=[Depends(require_tenant_feature("custom_branding"))])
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

@router.post("/branding/upload-logo", response_model=TenantBrandingOut, dependencies=[Depends(require_tenant_feature("custom_branding"))])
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


@public_router.get("/maintenance")
def get_public_maintenance():
    """Status of platform maintenance for login screens and already-open pages.

    Always reachable (the maintenance middleware allow-lists it) so clients can show the
    configured message and notice when maintenance ends.
    """
    from app.middleware.maintenance import get_maintenance_state
    s = get_maintenance_state()
    return {
        "active": s["active"],
        "message": s["message"],
        "scheduled_start": s["scheduled_start"],
        "scheduled_end": s["scheduled_end"],
        "note": s["schedule_note"],
    }


@public_router.get("/features")
@router.get("/public/features")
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

    from app.core.feature_flags import effective_flags
    feature_rows = db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant_id).all() if tenant_id else []
    stored = {row.feature_key: bool(row.is_enabled) for row in feature_rows}
    # Every flag the platform knows about (modules and their sub-features), already resolved so a
    # sub-feature is off whenever its module is off. Tenant apps just read the keys they need.
    return effective_flags(stored, tenant_id=tenant_id)


# ── Subscription & Quota Overview (Tenant Admin) ──────────────────────────────

@router.get("/subscription", response_model=TenantSubscriptionOverviewOut)
def get_tenant_subscription_overview(
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin")),
):
    """Retrieve active plan, subscription validity, and quota meters for current tenant."""
    import datetime as _dt
    from app.models.tenant import Tenant, Plan, TenantSubscription, TenantFeature
    from app.models.shipment import Shipment

    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    plan = tenant.plan or (db.query(Plan).filter(Plan.id == tenant.plan_id).first() if tenant.plan_id else None)
    sub = (
        db.query(TenantSubscription)
        .filter(TenantSubscription.tenant_id == tenant_id)
        .order_by(TenantSubscription.id.desc())
        .first()
    )

    now = _dt.datetime.utcnow()
    days_rem = None
    if tenant.subscription_ends_at:
        days_rem = max(0, (tenant.subscription_ends_at - now).days)

    # Metering counts
    staff_count = db.query(User).filter(
        User.tenant_id == tenant_id,
        User.role.in_(["admin", "manager", "staff", "driver", "operator"]),
        User.is_active == True,
    ).count()

    customer_count = db.query(User).filter(
        User.tenant_id == tenant_id,
        User.role == "customer",
    ).count()

    start_of_month = _dt.datetime(now.year, now.month, 1)
    month_shipments = db.query(Shipment).filter(
        Shipment.tenant_id == tenant_id,
        Shipment.created_at >= start_of_month,
    ).count()

    # Feature map
    feat_rows = db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant_id).all()
    features_dict = {f.feature_key: f.is_enabled for f in feat_rows}

    return TenantSubscriptionOverviewOut(
        tenant_id=tenant.id,
        company_name=tenant.company_name,
        status=tenant.status or "active",
        is_active=tenant.is_active,
        plan_id=tenant.plan_id,
        plan_name=plan.name if plan else "Starter Plan",
        plan_code=plan.code if plan else "starter",
        price_monthly=plan.price_monthly if plan else 0.0,
        billing_cycle=sub.billing_cycle if sub else "monthly",
        subscription_ends_at=tenant.subscription_ends_at.isoformat() if tenant.subscription_ends_at else None,
        days_remaining=days_rem,
        grace_period_days=tenant.grace_period_days or 3,
        max_users=plan.max_users if plan else 5,
        current_users_count=staff_count,
        max_shipments_per_month=plan.max_shipments_per_month if plan else 250,
        current_month_shipments=month_shipments,
        max_customers=plan.max_customers if plan else 500,
        current_customers_count=customer_count,
        features=features_dict,
    )


@router.post("/subscription/upgrade-request")
def request_subscription_upgrade(
    payload: UpgradeRequestIn,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin")),
):
    """Submit a plan upgrade inquiry to platform operators."""
    import json
    from app.models.tenant import Tenant
    from app.models.audit_log import AuditLog

    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    db.add(AuditLog(
        tenant_id=tenant_id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role,
        action="TENANT_SUBSCRIPTION_UPGRADE_REQUESTED",
        entity_type="tenant_subscription",
        entity_id=str(tenant.id),
        new_value=json.dumps({
            "target_plan": payload.target_plan_code,
            "phone": payload.contact_phone,
            "notes": payload.notes,
        }),
    ))
    db.commit()

    return {
        "success": True,
        "message": f"Upgrade request for '{payload.target_plan_code}' submitted successfully.",
    }


@router.get("/subscription/plans", response_model=List[PlanItemOut])
def list_available_subscription_plans(
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin")),
):
    """Retrieve all available subscription plans with pricing, quotas, and feature flags."""
    import json
    from app.models.tenant import Plan

    plans = db.query(Plan).filter(Plan.is_active == True).order_by(Plan.price_monthly.asc()).all()
    results = []
    for p in plans:
        parsed_features = {}
        if p.features:
            try:
                parsed_features = json.loads(p.features) if isinstance(p.features, str) else p.features
            except Exception:
                parsed_features = {}
        results.append(PlanItemOut(
            id=p.id,
            name=p.name,
            code=p.code,
            price_monthly=p.price_monthly,
            price_annual=p.price_annual,
            max_users=p.max_users,
            max_shipments_per_month=p.max_shipments_per_month,
            max_customers=p.max_customers,
            features=parsed_features,
            is_active=p.is_active,
        ))
    return results


# ── White-Label Custom SMTP Gateway ──────────────────────────────────────────

@router.get("/integrations/smtp", response_model=SmtpConfigOut)
def get_tenant_smtp_config(
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin")),
):
    """Retrieve custom SMTP gateway settings for white-label outbound emails."""
    import json as _json
    from app.models.tenant import TenantIntegrationOverride

    override = db.query(TenantIntegrationOverride).filter(
        TenantIntegrationOverride.tenant_id == tenant_id,
        TenantIntegrationOverride.provider_code == "smtp",
    ).first()

    if not override or not override.credentials_json:
        return SmtpConfigOut(is_enabled=False)

    try:
        creds = _json.loads(override.credentials_json)
    except Exception:
        creds = {}

    return SmtpConfigOut(
        is_enabled=override.is_enabled or False,
        host=creds.get("host"),
        port=int(creds.get("port", 587)),
        user=creds.get("user"),
        from_email=creds.get("from_email"),
        from_name=creds.get("from_name"),
        password_set=bool(creds.get("pass")),
        last_tested_at=override.last_tested_at.isoformat() if override.last_tested_at else None,
        last_test_success=override.last_test_success,
    )


@router.post("/integrations/smtp", response_model=SmtpConfigOut)
def update_tenant_smtp_config(
    payload: SmtpConfigIn,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin")),
):
    """Save or update custom SMTP credentials for white-label outbound emails."""
    import json as _json
    import datetime as _dt
    from app.models.tenant import TenantIntegrationOverride

    override = db.query(TenantIntegrationOverride).filter(
        TenantIntegrationOverride.tenant_id == tenant_id,
        TenantIntegrationOverride.provider_code == "smtp",
    ).first()

    existing_creds = {}
    if override and override.credentials_json:
        try:
            existing_creds = _json.loads(override.credentials_json)
        except Exception:
            existing_creds = {}

    # Merge password: if user sent a new password, use it; otherwise preserve existing
    password = payload.password if payload.password else existing_creds.get("pass", "")

    new_creds = {
        "host": payload.host.strip(),
        "port": payload.port,
        "user": payload.user.strip(),
        "pass": password,
        "from_email": payload.from_email.strip() if payload.from_email else payload.user.strip(),
        "from_name": payload.from_name.strip() if payload.from_name else "Shipping Notifications",
    }

    if not override:
        override = TenantIntegrationOverride(
            tenant_id=tenant_id,
            provider_code="smtp",
            is_enabled=payload.is_enabled,
            credentials_json=_json.dumps(new_creds),
            environment="production",
        )
        db.add(override)
    else:
        override.is_enabled = payload.is_enabled
        override.credentials_json = _json.dumps(new_creds)
        override.updated_at = _dt.datetime.utcnow()

    db.commit()
    db.refresh(override)

    return SmtpConfigOut(
        is_enabled=override.is_enabled,
        host=new_creds["host"],
        port=new_creds["port"],
        user=new_creds["user"],
        from_email=new_creds["from_email"],
        from_name=new_creds["from_name"],
        password_set=bool(new_creds["pass"]),
        last_tested_at=override.last_tested_at.isoformat() if override.last_tested_at else None,
        last_test_success=override.last_test_success,
    )


@router.post("/integrations/smtp/test")
def test_tenant_smtp_config(
    payload: SmtpTestIn,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin")),
):
    """Send a live test verification email through configured custom SMTP credentials."""
    import json as _json
    import datetime as _dt
    from app.models.tenant import TenantIntegrationOverride
    from app.services.email_service import test_smtp_connection

    override = db.query(TenantIntegrationOverride).filter(
        TenantIntegrationOverride.tenant_id == tenant_id,
        TenantIntegrationOverride.provider_code == "smtp",
    ).first()

    if not override or not override.credentials_json:
        raise HTTPException(status_code=400, detail="Custom SMTP is not yet configured. Please save credentials first.")

    try:
        creds = _json.loads(override.credentials_json)
    except Exception:
        raise HTTPException(status_code=400, detail="Corrupted SMTP configuration credentials.")

    host = creds.get("host")
    port = int(creds.get("port", 587))
    user = creds.get("user")
    password = creds.get("pass")
    from_email = creds.get("from_email") or user

    if not host or not user or not password:
        raise HTTPException(status_code=400, detail="Incomplete SMTP settings (host, user, or password missing).")

    success, message = test_smtp_connection(
        host=host,
        port=port,
        user=user,
        password=password,
        from_email=from_email,
        test_to=payload.test_email.strip(),
    )

    override.last_tested_at = _dt.datetime.utcnow()
    override.last_test_success = success
    db.commit()

    if not success:
        raise HTTPException(status_code=502, detail=f"SMTP Handshake / Auth Failed: {message}")

    return {
        "success": True,
        "message": f"Verification email successfully sent to {payload.test_email}.",
        "detail": message,
    }


# ── Razorpay Payment Gateway Integration ──────────────────────────────────────

@router.get("/integrations/razorpay", response_model=RazorpayConfigOut)
def get_tenant_razorpay_config(
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin")),
):
    """Retrieve custom Razorpay payment gateway credentials for this tenant."""
    import json as _json
    from app.models.tenant import TenantIntegrationOverride

    override = db.query(TenantIntegrationOverride).filter(
        TenantIntegrationOverride.tenant_id == tenant_id,
        TenantIntegrationOverride.provider_code == "razorpay",
    ).first()

    if not override or not override.credentials_json:
        return RazorpayConfigOut(is_enabled=False)

    try:
        creds = _json.loads(override.credentials_json)
    except Exception:
        creds = {}

    return RazorpayConfigOut(
        is_enabled=override.is_enabled or False,
        key_id=creds.get("key_id"),
        key_secret_set=bool(creds.get("key_secret")),
        webhook_secret_set=bool(creds.get("webhook_secret")),
        last_tested_at=override.last_tested_at.isoformat() if override.last_tested_at else None,
        last_test_success=override.last_test_success,
    )


@router.post("/integrations/razorpay", response_model=RazorpayConfigOut)
def update_tenant_razorpay_config(
    payload: RazorpayConfigIn,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin")),
):
    """Save or update custom Razorpay credentials for direct tenant merchant settlement."""
    import json as _json
    import datetime as _dt
    from app.models.tenant import TenantIntegrationOverride

    override = db.query(TenantIntegrationOverride).filter(
        TenantIntegrationOverride.tenant_id == tenant_id,
        TenantIntegrationOverride.provider_code == "razorpay",
    ).first()

    existing_creds = {}
    if override and override.credentials_json:
        try:
            existing_creds = _json.loads(override.credentials_json)
        except Exception:
            existing_creds = {}

    # Merge secret: if user provided a new key_secret, use it; otherwise keep existing
    key_secret = payload.key_secret.strip() if payload.key_secret else existing_creds.get("key_secret", "")
    webhook_secret = payload.webhook_secret.strip() if payload.webhook_secret else existing_creds.get("webhook_secret", "")

    new_creds = {
        "key_id": payload.key_id.strip(),
        "key_secret": key_secret,
        "webhook_secret": webhook_secret,
    }

    if not override:
        override = TenantIntegrationOverride(
            tenant_id=tenant_id,
            provider_code="razorpay",
            is_enabled=payload.is_enabled,
            credentials_json=_json.dumps(new_creds),
            environment="production",
        )
        db.add(override)
    else:
        override.is_enabled = payload.is_enabled
        override.credentials_json = _json.dumps(new_creds)
        override.updated_at = _dt.datetime.utcnow()

    db.commit()
    db.refresh(override)

    return RazorpayConfigOut(
        is_enabled=override.is_enabled,
        key_id=new_creds["key_id"],
        key_secret_set=bool(new_creds["key_secret"]),
        webhook_secret_set=bool(new_creds["webhook_secret"]),
        last_tested_at=override.last_tested_at.isoformat() if override.last_tested_at else None,
        last_test_success=override.last_test_success,
    )


@router.post("/integrations/razorpay/test")
def test_tenant_razorpay_config(
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin")),
):
    """Test Razorpay authentication credentials by pinging Razorpay API."""
    import json as _json
    import datetime as _dt
    import razorpay
    from app.models.tenant import TenantIntegrationOverride

    override = db.query(TenantIntegrationOverride).filter(
        TenantIntegrationOverride.tenant_id == tenant_id,
        TenantIntegrationOverride.provider_code == "razorpay",
    ).first()

    if not override or not override.credentials_json:
        raise HTTPException(status_code=400, detail="Custom Razorpay integration is not yet configured.")

    try:
        creds = _json.loads(override.credentials_json)
    except Exception:
        raise HTTPException(status_code=400, detail="Corrupted Razorpay configuration credentials.")

    key_id = (creds.get("key_id") or "").strip()
    key_secret = (creds.get("key_secret") or "").strip()

    if not key_id or not key_secret:
        raise HTTPException(status_code=400, detail="Incomplete Razorpay settings (key_id or key_secret missing).")

    success = False
    message = ""
    try:
        if key_id.startswith("mock_") or (not settings.is_production and "mock" in key_id.lower()):
            success = True
            message = "Mock merchant credentials validated successfully."
        else:
            client = razorpay.Client(auth=(key_id, key_secret))
            client.order.all({"count": 1})
            success = True
            message = "Razorpay API authentication handshake succeeded."
    except Exception as exc:
        success = False
        message = str(exc)

    override.last_tested_at = _dt.datetime.utcnow()
    override.last_test_success = success
    db.commit()

    if not success:
        raise HTTPException(status_code=502, detail=f"Razorpay API Auth Failed: {message}")

    return {
        "success": True,
        "message": message,
    }


# ── ICMS AUTOPILOT Modular Plugins, AI Agents & Automations ───────────────

@router.get("/plugins", response_model=List[PluginItemOut])
def list_modular_plugins(
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin")),
):
    """List all canonical ICMS AUTOPILOT modules, AI agents, automations, and software add-ons."""
    from app.core.plugins import get_plugin_status_for_tenant
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant organization not found")
    return get_plugin_status_for_tenant(tenant, db)


@router.get("/plugins/{plugin_key}", response_model=PluginItemOut)
def get_modular_plugin(
    plugin_key: str,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin")),
):
    """Retrieve details and enablement status for a specific plugin."""
    from app.core.plugins import get_plugin_status_for_tenant, PLUGINS_BY_KEY
    if plugin_key not in PLUGINS_BY_KEY:
        raise HTTPException(status_code=404, detail=f"Plugin '{plugin_key}' not recognized in canonical registry")

    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant organization not found")

    plugins = get_plugin_status_for_tenant(tenant, db)
    for p in plugins:
        if p["key"] == plugin_key:
            return p
    raise HTTPException(status_code=404, detail=f"Plugin '{plugin_key}' not found")


@router.post("/plugins/{plugin_key}/toggle")
def toggle_modular_plugin(
    plugin_key: str,
    payload: PluginToggleIn,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin")),
):
    """Activate or deactivate a modular plugin, AI agent, or automation workflow for the tenant organization."""
    import json
    from app.core.feature_flags import (
        PARENTS,
        is_ai_feature,
        is_global_ai_enabled,
        is_tenant_allowed_for_pilot,
    )
    from app.core.plugins import PLUGINS_BY_KEY
    from app.core.tenant import has_tenant_feature
    from app.models.tenant import TenantFeature
    from app.models.audit_log import AuditLog

    if plugin_key not in PLUGINS_BY_KEY:
        raise HTTPException(status_code=404, detail=f"Plugin '{plugin_key}' not recognized in canonical registry")

    plugin = PLUGINS_BY_KEY[plugin_key]
    if payload.enabled:
        if is_ai_feature(plugin_key):
            if not is_global_ai_enabled():
                raise HTTPException(
                    status_code=403,
                    detail="AI_DISABLED_GLOBAL: Cannot enable AI module while platform global AI kill-switch is OFF.",
                )
            if not is_tenant_allowed_for_pilot(tenant_id):
                raise HTTPException(
                    status_code=403,
                    detail="AI_PILOT_RESTRICTED: Tenant is not included in the approved AI pilot allowlist.",
                )
        parent_key = PARENTS.get(plugin_key)
        if parent_key and not has_tenant_feature(db, tenant_id, parent_key):
            raise HTTPException(
                status_code=403,
                detail=f"PARENT_DISABLED: Enable parent module '{parent_key}' before activating '{plugin_key}'.",
            )
    feat = db.query(TenantFeature).filter(
        TenantFeature.tenant_id == tenant_id,
        TenantFeature.feature_key == plugin_key,
    ).first()

    # With no override row the effective state is the plan entitlement, not False.
    old_state = feat.is_enabled if feat else _plugin_effective_state(db, tenant_id, plugin_key)["is_enabled"]
    new_state = payload.enabled

    if not feat:
        initial_cfg = json.dumps(payload.config or plugin.default_config)
        feat = TenantFeature(
            tenant_id=tenant_id,
            feature_key=plugin_key,
            is_enabled=new_state,
            config=initial_cfg,
        )
        db.add(feat)
    else:
        feat.is_enabled = new_state
        if payload.config is not None:
            feat.config = json.dumps(payload.config)

    db.add(AuditLog(
        tenant_id=tenant_id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role,
        action="PLUGIN_TOGGLED",
        entity_type="TenantFeature",
        entity_id=str(tenant_id),
        old_value=json.dumps({"plugin": plugin_key, "enabled": old_state}),
        new_value=json.dumps({"plugin": plugin_key, "enabled": new_state}),
    ))
    db.commit()

    return {
        "success": True,
        "key": plugin_key,
        "name": plugin.name,
        "is_enabled": new_state,
        "message": f"Plugin '{plugin.name}' has been {'activated' if new_state else 'deactivated'} successfully.",
    }


@router.patch("/plugins/{plugin_key}/config")
def update_modular_plugin_config(
    plugin_key: str,
    payload: PluginConfigUpdateIn,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin")),
):
    """Replace the configuration of a modular plugin.

    Saving a config never changes whether the plugin is enabled (that is a
    billing decision made only through /toggle), and the saved object
    replaces the previous one, so keys removed in the editor are removed."""
    import json
    from app.core.plugins import PLUGINS_BY_KEY
    from app.models.tenant import TenantFeature
    from app.models.audit_log import AuditLog

    if plugin_key not in PLUGINS_BY_KEY:
        raise HTTPException(status_code=404, detail=f"Plugin '{plugin_key}' not recognized in canonical registry")

    before = _plugin_effective_state(db, tenant_id, plugin_key)
    feat = db.query(TenantFeature).filter(
        TenantFeature.tenant_id == tenant_id,
        TenantFeature.feature_key == plugin_key,
    ).first()

    if not feat:
        feat = TenantFeature(
            tenant_id=tenant_id,
            feature_key=plugin_key,
            is_enabled=before["is_enabled"],
            config=json.dumps(payload.config),
        )
        db.add(feat)
    else:
        feat.config = json.dumps(payload.config)

    db.add(AuditLog(
        tenant_id=tenant_id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role,
        action="PLUGIN_CONFIG_UPDATED",
        entity_type="TenantFeature",
        entity_id=str(tenant_id),
        old_value=json.dumps({"plugin": plugin_key, "config": before["config"]}),
        new_value=json.dumps({"plugin": plugin_key, "config": payload.config}),
    ))
    db.commit()

    after = _plugin_effective_state(db, tenant_id, plugin_key)
    return {
        "success": True,
        "key": plugin_key,
        "config": after["config"],
        "is_enabled": after["is_enabled"],
        "message": "Plugin configuration updated successfully.",
    }


def _plugin_effective_state(db: Session, tenant_id: int, plugin_key: str) -> dict:
    """The plugin's current effective state (plan entitlement + overrides),
    as GET /plugins reports it."""
    from app.core.plugins import get_plugin_status_for_tenant
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant organization not found")
    return next(p for p in get_plugin_status_for_tenant(tenant, db) if p["key"] == plugin_key)


