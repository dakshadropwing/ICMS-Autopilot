"""Service-to-service routes for the separate superadmin-backend service.

superadmin-backend owns tenant/plan/billing CRUD (its own database, its own
`/api/superadmin/*` API for the super-admin frontend) but has no direct
access to this monolith's `users`/`kyc_documents` tables — those stay here,
close to shipments/tracking/payments. These routes are the narrow, explicit
seam superadmin-backend calls through for the handful of operations that
genuinely need both sides (inviting a tenant's staff, reviewing KYC,
impersonating a tenant admin, keeping this DB's `tenants`/`plans` mirror rows
in sync for the foreign keys shipments/users/etc. still hold against them).

Every route here is gated by `require_internal_secret` — a shared secret in
both services' env, never a user JWT. Nothing here is reachable from a
browser; it is not mounted behind CORS-relevant paths and carries no
`response_model` meant for public API docs. Do not add a route here that a
frontend should call directly — that belongs in a public router instead.
"""
import datetime
import hmac
import json
import secrets as _secrets
from typing import Optional, List, Dict, Any

from fastapi import APIRouter, Depends, HTTPException, Header, status
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session

from app.core.deps import get_db
from app.core.config import settings
from app.core.security import get_password_hash, create_access_token
from app.core.impersonation import create_exchange_code
from app.models.user import User
from app.models.tenant import Tenant, Plan, TenantSubscription
from app.models.audit_log import AuditLog

router = APIRouter(prefix="/internal", tags=["internal (service-to-service only)"])


def require_internal_secret(x_internal_secret: Optional[str] = Header(default=None)) -> None:
    if not x_internal_secret or not hmac.compare_digest(x_internal_secret, settings.INTERNAL_SERVICE_SECRET):
        # Same 404 either way as an unmounted route would give — a bad secret
        # should not confirm to a prober that this path even exists.
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")


def _log_audit(db: Session, action: str, actor: Optional[User], tenant_id: Optional[int] = None,
               entity_type: Optional[str] = None, entity_id: Optional[str] = None,
               old_val: Optional[str] = None, new_val: Optional[str] = None) -> None:
    db.add(AuditLog(
        tenant_id=tenant_id,
        actor_id=actor.id if actor else None,
        actor_email=actor.email if actor else None,
        actor_role=actor.role if actor else "superadmin",
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id is not None else None,
        old_value=old_val,
        new_value=new_val,
    ))


def _load_actor(db: Session, actor_user_id: Optional[int]) -> Optional[User]:
    """The calling superadmin's identity, passed by superadmin-backend from its
    JWT claims (it has no local User row to load — accounts still live here)."""
    if actor_user_id is None:
        return None
    return db.query(User).filter(User.id == actor_user_id).first()


# ── Tenant mirror sync ───────────────────────────────────────────────────────
# superadmin-backend is the source of truth for tenant/plan data; this upserts
# into this DB's own (pre-existing) `tenants`/`plans`/`tenant_subscriptions`
# tables so the foreign keys users/shipments/coupons/media/... already hold
# against `tenants.id` keep resolving, and `get_current_tenant`
# (app/core/tenant.py) keeps reading a local row on every request instead of
# calling out to another service on the hot path.

class TenantSyncIn(BaseModel):
    tenant_id: int
    company_name: Optional[str] = None
    slug: Optional[str] = None
    legal_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    country: Optional[str] = None
    gst_number: Optional[str] = None
    rate_limit_rpm: Optional[int] = None
    status: str
    is_active: bool = True
    subscription_ends_at: Optional[datetime.datetime] = None
    grace_period_days: int = 3
    plan_id: Optional[int] = None
    plan_name: Optional[str] = None
    plan_code: Optional[str] = None
    plan_price_monthly: Optional[float] = None
    plan_price_annual: Optional[float] = None
    plan_max_users: Optional[int] = None
    plan_max_shipments_per_month: Optional[int] = None
    plan_max_customers: Optional[int] = None
    plan_features: Optional[str] = None
    branding: Optional[Dict[str, Any]] = None
    domains: Optional[List[str]] = None


@router.post("/tenant-sync", dependencies=[Depends(require_internal_secret)])
def sync_tenant(body: TenantSyncIn, db: Session = Depends(get_db)):
    from app.models.tenant import Tenant, Plan, TenantBranding, TenantDomain
    tenant = db.query(Tenant).filter(Tenant.id == body.tenant_id).first()
    company = body.company_name or (tenant.company_name if tenant else f"Tenant {body.tenant_id}")
    slug = body.slug or (tenant.slug if tenant else f"tenant-{body.tenant_id}")
    if tenant is None:
        tenant = Tenant(id=body.tenant_id, company_name=company, slug=slug)
        db.add(tenant)
    else:
        tenant.company_name = company
        tenant.slug = slug

    if body.legal_name is not None:
        tenant.legal_name = body.legal_name
    if body.email is not None:
        tenant.email = body.email
    if body.phone is not None:
        tenant.phone = body.phone
    if body.address is not None:
        tenant.address = body.address
    if body.city is not None:
        tenant.city = body.city
    if body.state is not None:
        tenant.state = body.state
    if body.country is not None:
        tenant.country = body.country
    if body.gst_number is not None:
        tenant.gst_number = body.gst_number
    if body.rate_limit_rpm is not None:
        tenant.rate_limit_rpm = body.rate_limit_rpm

    tenant.status = body.status
    tenant.is_active = body.is_active
    tenant.subscription_ends_at = body.subscription_ends_at
    tenant.grace_period_days = body.grace_period_days
    tenant.plan_id = body.plan_id

    if body.plan_id is not None:
        plan = db.query(Plan).filter(Plan.id == body.plan_id).first()
        if plan is None and body.plan_name:
            code = body.plan_code or body.plan_name.lower().replace(" ", "-")
            plan = Plan(
                id=body.plan_id,
                name=body.plan_name,
                code=code,
                price_monthly=body.plan_price_monthly or 0.0,
                price_annual=body.plan_price_annual or 0.0,
                max_users=body.plan_max_users if body.plan_max_users is not None else 10,
                max_shipments_per_month=body.plan_max_shipments_per_month if body.plan_max_shipments_per_month is not None else 500,
                max_customers=body.plan_max_customers if body.plan_max_customers is not None else 1000,
                features=body.plan_features or "{}",
            )
            db.add(plan)
            db.flush()
        elif plan is not None and body.plan_name:
            plan.name = body.plan_name
            if body.plan_code:
                plan.code = body.plan_code
            if body.plan_price_monthly is not None:
                plan.price_monthly = body.plan_price_monthly
            if body.plan_price_annual is not None:
                plan.price_annual = body.plan_price_annual
            if body.plan_max_users is not None:
                plan.max_users = body.plan_max_users
            if body.plan_max_shipments_per_month is not None:
                plan.max_shipments_per_month = body.plan_max_shipments_per_month
            if body.plan_max_customers is not None:
                plan.max_customers = body.plan_max_customers
            if body.plan_features is not None:
                plan.features = body.plan_features

        # Keep latest TenantSubscription mirror in sync as well
        sub = db.query(TenantSubscription).filter(TenantSubscription.tenant_id == body.tenant_id).order_by(TenantSubscription.start_date.desc()).first()
        if sub is None:
            sub = TenantSubscription(
                tenant_id=body.tenant_id,
                plan_id=body.plan_id,
                status=body.status,
                renewal_date=body.subscription_ends_at,
                amount=body.plan_price_monthly or 0.0,
            )
            db.add(sub)
        else:
            sub.plan_id = body.plan_id
            sub.status = body.status
            if body.subscription_ends_at is not None:
                sub.renewal_date = body.subscription_ends_at
            if body.plan_price_monthly is not None:
                sub.amount = body.plan_price_monthly

    if body.branding:
        tb = db.query(TenantBranding).filter(TenantBranding.tenant_id == body.tenant_id).first()
        if not tb:
            tb = TenantBranding(tenant_id=body.tenant_id)
            db.add(tb)
        for k, v in body.branding.items():
            if hasattr(tb, k) and v is not None:
                setattr(tb, k, v)

    if body.domains:
        for d in body.domains:
            if not db.query(TenantDomain).filter(TenantDomain.domain == d).first():
                db.add(TenantDomain(tenant_id=body.tenant_id, domain=d, is_verified=True, is_primary=False))

    db.commit()
    from app.core import tenant_gate
    tenant_gate.invalidate(body.tenant_id)  # a status change must apply to the very next request
    return {"ok": True}


class FeatureSyncItem(BaseModel):
    feature_key: str
    is_enabled: bool
    config: Optional[str] = "{}"


class FeatureBatchSyncIn(BaseModel):
    features: List[FeatureSyncItem]


@router.post("/tenants/{tenant_id}/features", dependencies=[Depends(require_internal_secret)])
def internal_sync_tenant_features(tenant_id: int, body: FeatureBatchSyncIn, db: Session = Depends(get_db)):
    """Sync feature flag states from superadmin-backend to monolith's local database."""
    from app.models.tenant import Tenant, TenantFeature
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        tenant = Tenant(id=tenant_id, company_name=f"Tenant {tenant_id}", slug=f"tenant-{tenant_id}")
        db.add(tenant)
        db.flush()

    for f in body.features:
        tf = db.query(TenantFeature).filter(
            TenantFeature.tenant_id == tenant_id,
            TenantFeature.feature_key == f.feature_key
        ).first()
        if not tf:
            tf = TenantFeature(
                tenant_id=tenant_id,
                feature_key=f.feature_key,
                is_enabled=f.is_enabled,
                config=f.config or "{}",
            )
            db.add(tf)
        else:
            tf.is_enabled = f.is_enabled
            if f.config is not None:
                tf.config = f.config
    db.commit()
    return {"success": True, "count": len(body.features)}


@router.delete("/tenants/{tenant_id}/features/{feature_key}", dependencies=[Depends(require_internal_secret)])
def internal_delete_tenant_feature(tenant_id: int, feature_key: str, db: Session = Depends(get_db)):
    from app.models.tenant import TenantFeature
    deleted = db.query(TenantFeature).filter(
        TenantFeature.tenant_id == tenant_id, TenantFeature.feature_key == feature_key,
    ).delete(synchronize_session=False)
    db.commit()
    return {"success": True, "deleted": deleted}


class BrandingSyncIn(BaseModel):
    logo_url: Optional[str] = None
    favicon_url: Optional[str] = None
    primary_color: Optional[str] = None
    secondary_color: Optional[str] = None
    theme_css: Optional[str] = None
    white_label_portal_name: Optional[str] = None


@router.post("/tenants/{tenant_id}/branding", dependencies=[Depends(require_internal_secret)])
def internal_sync_tenant_branding(tenant_id: int, body: BrandingSyncIn, db: Session = Depends(get_db)):
    """Sync branding changes from superadmin-backend to monolith."""
    from app.models.tenant import TenantBranding
    branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == tenant_id).first()
    if not branding:
        branding = TenantBranding(tenant_id=tenant_id)
        db.add(branding)
    for k, v in body.model_dump(exclude_unset=True).items():
        if v is not None:
            setattr(branding, k, v)
    db.commit()
    return {"success": True, "tenant_id": tenant_id}


class DomainSyncIn(BaseModel):
    domain: str
    is_primary: bool = False
    is_verified: bool = True


@router.post("/tenants/{tenant_id}/domains", dependencies=[Depends(require_internal_secret)])
def internal_sync_tenant_domain(tenant_id: int, body: DomainSyncIn, db: Session = Depends(get_db)):
    """Sync custom domain from superadmin-backend to monolith."""
    from app.models.tenant import TenantDomain
    if body.is_primary:
        db.query(TenantDomain).filter(TenantDomain.tenant_id == tenant_id).update({"is_primary": False})
    td = db.query(TenantDomain).filter(TenantDomain.domain == body.domain).first()
    if not td:
        td = TenantDomain(
            tenant_id=tenant_id,
            domain=body.domain,
            is_primary=body.is_primary,
            is_verified=body.is_verified,
            ssl_status="provisioning" if body.is_verified else "pending",
        )
        db.add(td)
    else:
        td.tenant_id = tenant_id
        td.is_primary = body.is_primary
        td.is_verified = body.is_verified
    db.commit()
    return {"success": True, "domain": body.domain}


@router.delete("/tenants/{tenant_id}/domains/{domain:path}", dependencies=[Depends(require_internal_secret)])
def internal_delete_tenant_domain(tenant_id: int, domain: str, db: Session = Depends(get_db)):
    """Remove custom domain mapping in monolith."""
    from app.models.tenant import TenantDomain
    td = db.query(TenantDomain).filter(TenantDomain.tenant_id == tenant_id, TenantDomain.domain == domain).first()
    if td:
        db.delete(td)
        db.commit()
    return {"success": True, "domain": domain}


class IntegrationSyncIn(BaseModel):
    is_enabled: bool = True
    environment: str = "sandbox"
    credentials_json: Optional[str] = None
    config_json: Optional[str] = None
    last_tested_at: Optional[datetime.datetime] = None
    last_test_success: Optional[bool] = None


@router.post("/tenants/{tenant_id}/integrations/{provider_code}", dependencies=[Depends(require_internal_secret)])
def internal_sync_tenant_integration(tenant_id: int, provider_code: str, body: IntegrationSyncIn, db: Session = Depends(get_db)):
    """Sync tenant integration override (Razorpay, SMTP, FedEx, etc.) from superadmin-backend."""
    from app.models.tenant import TenantIntegrationOverride
    override = db.query(TenantIntegrationOverride).filter(
        TenantIntegrationOverride.tenant_id == tenant_id,
        TenantIntegrationOverride.provider_code == provider_code,
    ).first()
    if not override:
        override = TenantIntegrationOverride(tenant_id=tenant_id, provider_code=provider_code)
        db.add(override)

    override.is_enabled = body.is_enabled
    override.environment = body.environment
    if body.credentials_json is not None:
        override.credentials_json = body.credentials_json
    if body.config_json is not None:
        override.config_json = body.config_json
    if body.last_tested_at is not None:
        override.last_tested_at = body.last_tested_at
    if body.last_test_success is not None:
        override.last_test_success = body.last_test_success

    db.commit()
    return {"success": True, "tenant_id": tenant_id, "provider_code": provider_code}


@router.delete("/tenants/{tenant_id}/integrations/{provider_code}", dependencies=[Depends(require_internal_secret)])
def internal_delete_tenant_integration(tenant_id: int, provider_code: str, db: Session = Depends(get_db)):
    """Remove tenant integration override from monolith."""
    from app.models.tenant import TenantIntegrationOverride
    override = db.query(TenantIntegrationOverride).filter(
        TenantIntegrationOverride.tenant_id == tenant_id,
        TenantIntegrationOverride.provider_code == provider_code,
    ).first()
    if override:
        db.delete(override)
        db.commit()
    return {"success": True, "tenant_id": tenant_id, "provider_code": provider_code}


@router.delete("/tenants/{tenant_id}", dependencies=[Depends(require_internal_secret)])
def internal_delete_tenant(tenant_id: int, db: Session = Depends(get_db)):
    """Deactivate a tenant and lock out its users — NOT a physical delete.

    Shipments alone have 10+ non-cascading foreign keys into them (cash
    transactions, invoices, incentives, tracking events, POD/NDR records,
    coupon redemptions, release gates, documents...), and users have 20+
    more. A hard delete here either raises an unhandled IntegrityError in
    production (Postgres enforces these FKs; local SQLite dev doesn't,
    which is why this went unnoticed) or — worse — superadmin-backend
    swallows that failure and reports "deleted" while every bit of this
    tenant's data, and every one of its users, stays fully live.

    Deactivating preserves shipment/financial/audit history (needed for
    billing and compliance anyway) and is immediately effective:
    get_current_tenant (app/core/tenant.py) hard-blocks any tenant-scoped
    request once status == "cancelled".
    """
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if tenant:
        tenant.status = "cancelled"
        tenant.is_active = False

        users = db.query(User).filter(User.tenant_id == tenant_id).all()
        user_ids = [u.id for u in users]
        for u in users:
            u.is_active = False

        if user_ids:
            # Revoke refresh tokens so a deactivated user's session cannot
            # silently mint new access tokens via rotation. Already-issued
            # access tokens still expire naturally (stateless JWT) — same
            # as any other deactivation, not specific to this path.
            from app.models.refresh_token import RefreshToken
            db.query(RefreshToken).filter(
                RefreshToken.user_id.in_(user_ids), RefreshToken.revoked_at.is_(None),
            ).update({"revoked_at": datetime.datetime.utcnow()}, synchronize_session=False)

        # Single-use exchange codes are ephemeral and security-sensitive —
        # fine, and good practice, to purge immediately. Nothing else here
        # (shipments, invoices, KYC docs, support tickets, audit logs) is
        # touched: it all stays attached to the now-cancelled tenant.
        from app.models.impersonation import ImpersonationCode
        db.query(ImpersonationCode).filter(ImpersonationCode.tenant_id == tenant_id).delete(synchronize_session=False)

        db.commit()
    return {"ok": True, "tenant_id": tenant_id, "deactivated": bool(tenant)}


# ── Impersonation ────────────────────────────────────────────────────────────
# Only this monolith can mint an impersonated JWT — it owns the tenant admin's
# User row. superadmin-backend calls this after confirming the tenant exists
# in its own DB; this endpoint finds an admin user for the tenant, mints the
# token, and stores the single-use exchange code exactly as the old
# `/api/superadmin/impersonate/{id}` route used to.

class ImpersonateIn(BaseModel):
    tenant_id: int
    tenant_name: str
    superadmin_email: Optional[str] = None


@router.post("/impersonate", dependencies=[Depends(require_internal_secret)])
def internal_impersonate(body: ImpersonateIn, db: Session = Depends(get_db)):
    tenant_user = db.query(User).filter(
        User.tenant_id == body.tenant_id, User.role == "admin",
    ).first()
    if not tenant_user:
        tenant_user = db.query(User).filter(User.tenant_id == body.tenant_id).first()
    if not tenant_user:
        raise HTTPException(status_code=400, detail="No users exist in this tenant to impersonate")

    admin_email = body.superadmin_email or "superadmin@uniex.in"

    import datetime as _dt
    access_token = create_access_token(
        data={
            "sub": str(tenant_user.id),
            "email": tenant_user.email,
            "role": tenant_user.role,
            "tenant_id": body.tenant_id,
            "impersonated_by": admin_email,
            "imp": True,  # marks this as an impersonation session for downstream attribution
        },
        # Impersonation is a short, supervised session — not a full 8h login.
        expires_delta=_dt.timedelta(minutes=30),
    )
    session = create_exchange_code(
        db=db, access_token=access_token, tenant_id=body.tenant_id,
        tenant_name=body.tenant_name, superadmin_email=admin_email,
    )
    _log_audit(db, action="impersonation_started", actor=None, tenant_id=body.tenant_id,
               entity_type="tenant", entity_id=body.tenant_id,
               new_val=json.dumps({"by": admin_email, "audit_ref": session.audit_ref}))
    db.commit()
    return {"exchange_code": session.code, "expires_in": 300}


# ── Tenant staff (a tenant's own admin/pickup/customer users) ───────────────

class TenantUserInviteIn(BaseModel):
    email: EmailStr
    full_name: str
    phone: Optional[str] = None
    role: str
    password: Optional[str] = None
    actor_user_id: Optional[int] = None


class TenantUserUpdateIn(BaseModel):
    role: Optional[str] = None
    is_active: Optional[bool] = None
    full_name: Optional[str] = None
    phone: Optional[str] = None
    password: Optional[str] = None
    actor_user_id: Optional[int] = None


@router.get("/tenants/{tenant_id}/users", dependencies=[Depends(require_internal_secret)])
def internal_list_tenant_users(tenant_id: int, db: Session = Depends(get_db)):
    users = (
        db.query(User)
        .filter(User.tenant_id == tenant_id, User.role != "superadmin")
        .order_by(User.created_at.desc())
        .all()
    )
    return [
        {"id": u.id, "email": u.email, "full_name": u.full_name, "phone": u.phone,
         "role": u.role, "is_active": bool(u.is_active), "is_verified": bool(u.is_verified),
         "created_at": u.created_at}
        for u in users
    ]


@router.post("/tenants/{tenant_id}/users", dependencies=[Depends(require_internal_secret)])
def internal_invite_tenant_user(tenant_id: int, body: TenantUserInviteIn, db: Session = Depends(get_db)):
    allowed_roles = {"admin", "pickup_executive", "customer"}
    if body.role not in allowed_roles:
        raise HTTPException(status_code=422, detail=f"Role must be one of: {allowed_roles}")
    if db.query(User).filter(User.tenant_id == tenant_id, User.email == body.email.lower().strip()).first():
        raise HTTPException(status_code=409, detail="A user with this email already exists")

    if body.role != "customer":
        from app.core.tenant import check_tenant_user_quota
        t_obj = db.query(Tenant).filter(Tenant.id == tenant_id).first()
        if t_obj:
            check_tenant_user_quota(t_obj, db)
    else:
        from app.core.tenant import check_tenant_customer_quota
        t_obj = db.query(Tenant).filter(Tenant.id == tenant_id).first()
        if t_obj:
            check_tenant_customer_quota(t_obj, db)

    raw_password = body.password or _secrets.token_urlsafe(12)
    new_user = User(
        tenant_id=tenant_id, email=body.email, full_name=body.full_name, phone=body.phone,
        role=body.role, hashed_password=get_password_hash(raw_password),
        is_active=True, is_verified=True,
    )
    db.add(new_user)
    db.flush()
    _log_audit(db, action="tenant_user_invited", actor=_load_actor(db, body.actor_user_id),
               tenant_id=tenant_id, entity_type="user", entity_id=new_user.id,
               new_val=json.dumps({"email": body.email, "role": body.role}))
    db.commit()
    db.refresh(new_user)
    return {
        "success": True, "user_id": new_user.id, "email": new_user.email, "role": new_user.role,
        "temp_password": raw_password if not body.password else None,
    }


@router.patch("/tenants/{tenant_id}/users/{user_id}", dependencies=[Depends(require_internal_secret)])
def internal_update_tenant_user(tenant_id: int, user_id: int, body: TenantUserUpdateIn, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id, User.tenant_id == tenant_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found in this tenant")
    if user.role == "superadmin":
        raise HTTPException(status_code=403, detail="Cannot modify a super admin account through this endpoint")

    if body.is_active is False and user.role == "admin":
        active_admins = db.query(User).filter(
            User.tenant_id == tenant_id, User.role == "admin", User.is_active == True
        ).count()
        if active_admins <= 1:
            raise HTTPException(status_code=422, detail="Cannot deactivate the only active administrator of this tenant")

    old_snapshot = json.dumps({"role": user.role, "is_active": user.is_active})
    if body.role is not None:
        user.role = body.role
    if body.is_active is not None:
        user.is_active = body.is_active
    if body.full_name is not None:
        user.full_name = body.full_name
    if body.phone is not None:
        user.phone = body.phone
    if body.password:
        user.hashed_password = get_password_hash(body.password)

    _log_audit(db, action="tenant_user_updated", actor=_load_actor(db, body.actor_user_id),
               tenant_id=tenant_id, entity_type="user", entity_id=user.id,
               old_val=old_snapshot, new_val=json.dumps({"role": user.role, "is_active": user.is_active}))
    db.commit()
    return {"success": True, "user_id": user.id, "email": user.email, "role": user.role, "is_active": user.is_active}


@router.delete("/tenants/{tenant_id}/users/{user_id}", dependencies=[Depends(require_internal_secret)])
def internal_deactivate_tenant_user(tenant_id: int, user_id: int, actor_user_id: Optional[int] = None, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id, User.tenant_id == tenant_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.role == "superadmin":
        raise HTTPException(status_code=403, detail="Cannot deactivate a super admin")
    if user.role == "admin":
        active_admins = db.query(User).filter(
            User.tenant_id == tenant_id, User.role == "admin", User.is_active == True
        ).count()
        if active_admins <= 1:
            raise HTTPException(status_code=422, detail="Cannot deactivate the only active administrator of this tenant")

    user.is_active = False
    _log_audit(db, action="tenant_user_deactivated", actor=_load_actor(db, actor_user_id),
               tenant_id=tenant_id, entity_type="user", entity_id=user.id,
               new_val=json.dumps({"email": user.email, "role": user.role}))
    db.commit()
    return {"success": True, "message": f"User {user.email} deactivated"}


# ── Operators (superadmin accounts — still plain Users, role='superadmin') ──

class OperatorInviteIn(BaseModel):
    email: EmailStr
    full_name: str
    password: Optional[str] = None
    actor_user_id: Optional[int] = None


class OperatorUpdateIn(BaseModel):
    is_active: Optional[bool] = None
    actor_user_id: Optional[int] = None


@router.get("/operators", dependencies=[Depends(require_internal_secret)])
def internal_list_operators(db: Session = Depends(get_db)):
    ops = db.query(User).filter(User.role == "superadmin").order_by(User.created_at.desc()).all()
    return [
        {"id": u.id, "email": u.email, "full_name": u.full_name, "role": u.role,
         "is_active": u.is_active, "created_at": u.created_at}
        for u in ops
    ]


@router.post("/operators/invite", dependencies=[Depends(require_internal_secret)])
def internal_invite_operator(body: OperatorInviteIn, db: Session = Depends(get_db)):
    if db.query(User).filter(User.tenant_id.is_(None), User.email == body.email.lower().strip()).first():
        raise HTTPException(status_code=409, detail="A user with this email already exists")
    raw_password = body.password or _secrets.token_urlsafe(16)
    new_op = User(
        tenant_id=None, email=body.email, full_name=body.full_name, role="superadmin",
        hashed_password=get_password_hash(raw_password), is_active=True, is_verified=True,
    )
    db.add(new_op)
    db.flush()
    _log_audit(db, action="operator_invited", actor=_load_actor(db, body.actor_user_id),
               entity_type="user", entity_id=new_op.id,
               new_val=json.dumps({"email": body.email, "role": "superadmin"}))
    db.commit()
    db.refresh(new_op)
    return {
        "success": True, "user_id": new_op.id, "email": new_op.email,
        "temp_password": raw_password if not body.password else None,
    }


@router.patch("/operators/{operator_id}", dependencies=[Depends(require_internal_secret)])
def internal_update_operator(operator_id: int, body: OperatorUpdateIn, db: Session = Depends(get_db)):
    if body.actor_user_id == operator_id:
        raise HTTPException(status_code=422, detail="Cannot modify your own operator account through this endpoint")
    op = db.query(User).filter(User.id == operator_id, User.role == "superadmin").first()
    if not op:
        raise HTTPException(status_code=404, detail="Operator not found")
    if body.is_active is False:
        active_count = db.query(User).filter(User.role == "superadmin", User.is_active == True).count()
        if active_count <= 1:
            raise HTTPException(status_code=422, detail="Cannot deactivate the only active super admin operator")
    if body.is_active is not None:
        op.is_active = body.is_active
    _log_audit(db, action="operator_updated", actor=_load_actor(db, body.actor_user_id),
               entity_type="user", entity_id=operator_id,
               new_val=json.dumps({"is_active": op.is_active}))
    db.commit()
    return {"success": True, "operator_id": operator_id, "is_active": op.is_active}


@router.delete("/operators/{operator_id}", dependencies=[Depends(require_internal_secret)])
def internal_delete_operator(
    operator_id: int,
    actor_user_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    if actor_user_id == operator_id:
        raise HTTPException(status_code=422, detail="Cannot delete your own operator account")
    op = db.query(User).filter(User.id == operator_id, User.role == "superadmin").first()
    if not op:
        raise HTTPException(status_code=404, detail="Operator not found")
    active_count = db.query(User).filter(User.role == "superadmin", User.is_active == True).count()
    if active_count <= 1 and op.is_active:
        raise HTTPException(status_code=422, detail="Cannot delete the only active super admin operator")
    _log_audit(db, action="operator_deleted", actor=_load_actor(db, actor_user_id),
               entity_type="user", entity_id=operator_id,
               new_val=json.dumps({"email": op.email, "deleted": True}))
    db.delete(op)
    db.commit()
    return {"success": True, "operator_id": operator_id}


# ── KYC review (documents belong to tenant staff/customers — monolith data) ─

class KYCReviewIn(BaseModel):
    status: str
    rejection_reason: Optional[str] = None
    actor_user_id: Optional[int] = None


@router.get("/tenants/{tenant_id}/kyc", dependencies=[Depends(require_internal_secret)])
def internal_list_tenant_kyc(tenant_id: int, db: Session = Depends(get_db)):
    from app.models.kyc import KYCDocument
    tenant_user_ids = [u.id for u in db.query(User.id).filter(User.tenant_id == tenant_id).all()]
    if not tenant_user_ids:
        return []
    docs = db.query(KYCDocument).filter(KYCDocument.user_id.in_(tenant_user_ids)).all()
    result = []
    for doc in docs:
        user = db.query(User).filter(User.id == doc.user_id).first()
        reviewer = db.query(User).filter(User.id == doc.reviewed_by_id).first() if doc.reviewed_by_id else None
        result.append({
            "id": doc.id, "user_id": doc.user_id,
            "user_email": user.email if user else None,
            "doc_type": doc.doc_type, "status": doc.status,
            "rejection_reason": doc.rejection_reason, "reviewed_at": doc.reviewed_at,
            "reviewed_by_email": reviewer.email if reviewer else None,
            "created_at": doc.created_at,
            "file_url": doc.file_url,
            "mime_type": doc.mime_type,
        })
    return result


@router.get("/business-kyc", dependencies=[Depends(require_internal_secret)])
def internal_business_kyc_overview(db: Session = Depends(get_db)):
    """Every tenant's business-verification status, for the Super Admin review queue."""
    from app.models.tenant import Tenant
    from app.services import business_kyc as bk
    rows = []
    for t in db.query(Tenant).order_by(Tenant.company_name).all():
        s = bk.summary(db, t.id)
        rows.append({"tenant_id": t.id, "tenant_name": t.company_name, "slug": t.slug, "tenant_status": t.status, **s})
    return rows


@router.get("/tenants/{tenant_id}/business-kyc", dependencies=[Depends(require_internal_secret)])
def internal_tenant_business_kyc(tenant_id: int, db: Session = Depends(get_db)):
    """The checklist for one tenant with the current document per item and the earlier attempts."""
    from app.services import business_kyc as bk
    docs = bk.tenant_documents(db, tenant_id)
    current = bk.latest_by_type(docs)
    ids = {d.user_id for d in docs} | {d.reviewed_by_id for d in docs if d.reviewed_by_id}
    emails = {u.id: u.email for u in db.query(User).filter(User.id.in_(ids)).all()} if ids else {}
    items = []
    for r in bk.REQUIREMENTS:
        cur = current.get(r["doc_type"])
        history = [bk.doc_view(d, emails.get(d.user_id), emails.get(d.reviewed_by_id))
                   for d in docs if d.doc_type == r["doc_type"] and (cur is None or d.id != cur.id)]
        items.append({**r, "document": bk.doc_view(cur, emails.get(cur.user_id), emails.get(cur.reviewed_by_id)) if cur else None,
                      "history": history})
    return {"tenant_id": tenant_id, **bk.summary(db, tenant_id), "items": items}


@router.get("/kyc/{doc_id}/view", dependencies=[Depends(require_internal_secret)])
def internal_view_kyc_document(doc_id: int, db: Session = Depends(get_db)):
    """Stream a KYC document binary to the super-admin backend for proxied review."""
    import base64
    import mimetypes
    import os
    from fastapi.responses import FileResponse, Response, StreamingResponse
    from app.models.kyc import KYCDocument
    from app.core.config import settings

    doc = db.query(KYCDocument).filter(KYCDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="KYC document not found")

    if doc.file_url and doc.file_url.startswith("data:"):
        try:
            header, encoded = doc.file_url.split(",", 1)
            mime = header.split(";")[0].split(":")[1] if ":" in header else "application/pdf"
            data = base64.b64decode(encoded)
            return Response(content=data, media_type=mime)
        except Exception:
            pass

    # Only a file that really lies inside the upload root is streamed (no traversal or symlink escape).
    from app.api.kyc import _contained_file
    file_path = _contained_file(doc)

    if file_path is None:
        from app.api.kyc import generate_kyc_pdf
        pdf_bytes = generate_kyc_pdf(kyc_doc=doc, user=doc.user)
        return Response(content=pdf_bytes, media_type="application/pdf")

    mime = doc.mime_type or mimetypes.guess_type(file_path)[0] or "application/octet-stream"
    filename = doc.file_name or os.path.basename(file_path)
    return FileResponse(path=file_path, media_type=mime, filename=filename, content_disposition_type="inline")


@router.get("/stats/global", dependencies=[Depends(require_internal_secret)])
def internal_global_stats(db: Session = Depends(get_db)):
    """Platform-wide totals for superadmin-backend's dashboard — this data
    (users, shipments) lives only in this database."""
    from app.models.shipment import Shipment
    total_users = db.query(User).filter(User.role != "superadmin").count()
    total_customers = db.query(User).filter(User.role == "customer").count()
    total_shipments = db.query(Shipment).count()

    now = datetime.datetime.utcnow()
    today_start = datetime.datetime(now.year, now.month, now.day)
    month_start = datetime.datetime(now.year, now.month, 1)
    today_shipments = db.query(Shipment).filter(Shipment.created_at >= today_start).count()
    monthly_shipments = db.query(Shipment).filter(Shipment.created_at >= month_start).count()

    return {
        "total_users": total_users,
        "total_customers": total_customers,
        "total_shipments": total_shipments,
        "today_shipments": today_shipments,
        "monthly_shipments": monthly_shipments,
    }


@router.get("/tenants/stats", dependencies=[Depends(require_internal_secret)])
def internal_tenants_stats(tenant_ids: str, db: Session = Depends(get_db)):
    """Per-tenant users_count/shipments_count in one round trip.

    `tenant_ids` is a comma-separated list of ints (query param, not a JSON
    body, since this is a GET) — one batched call instead of superadmin-backend
    making an HTTP round trip per tenant per dashboard render.
    """
    from app.models.shipment import Shipment
    try:
        ids = [int(x) for x in tenant_ids.split(",") if x.strip()]
    except ValueError:
        raise HTTPException(status_code=422, detail="tenant_ids must be a comma-separated list of integers")
    if not ids:
        return {}

    from sqlalchemy import func as _func
    users_by_tenant = dict(
        db.query(User.tenant_id, _func.count(User.id))
        .filter(User.tenant_id.in_(ids))
        .group_by(User.tenant_id)
        .all()
    )
    customers_by_tenant = dict(
        db.query(User.tenant_id, _func.count(User.id))
        .filter(User.tenant_id.in_(ids), User.role == "customer")
        .group_by(User.tenant_id)
        .all()
    )
    shipments_by_tenant = dict(
        db.query(Shipment.tenant_id, _func.count(Shipment.id))
        .filter(Shipment.tenant_id.in_(ids))
        .group_by(Shipment.tenant_id)
        .all()
    )
    from app.services import business_kyc as _bk
    return {
        str(tid): {
            "users_count": users_by_tenant.get(tid, 0),
            "customers_count": customers_by_tenant.get(tid, 0),
            "shipments_count": shipments_by_tenant.get(tid, 0),
            "kyc_status": _bk.summary(db, tid)["status"],
        }
        for tid in ids
    }


@router.get("/usage/monthly", dependencies=[Depends(require_internal_secret)])
def internal_monthly_usage(month: str, tenant_ids: str, db: Session = Depends(get_db)):
    """Per-tenant plan-quota consumption for one calendar month (``YYYY-MM``, UTC), computed
    from the source data so it can never drift from reality.

    * shipments — bookings created within the month;
    * customers — customer accounts that existed by the end of the month;
    * users — active staff seats (everyone except customers and platform superadmins)
      that existed by the end of the month.
    """
    from app.models.shipment import Shipment
    from sqlalchemy import func as _func
    try:
        start = datetime.datetime.strptime(month, "%Y-%m")
    except ValueError:
        raise HTTPException(status_code=422, detail="month must be YYYY-MM")
    end = datetime.datetime(start.year + (start.month == 12), start.month % 12 + 1, 1)
    try:
        ids = [int(x) for x in tenant_ids.split(",") if x.strip()]
    except ValueError:
        raise HTTPException(status_code=422, detail="tenant_ids must be a comma-separated list of integers")
    if not ids:
        return {}

    shipments = dict(
        db.query(Shipment.tenant_id, _func.count(Shipment.id))
        .filter(Shipment.tenant_id.in_(ids), Shipment.created_at >= start, Shipment.created_at < end)
        .group_by(Shipment.tenant_id).all()
    )
    shipments_total = dict(
        db.query(Shipment.tenant_id, _func.count(Shipment.id))
        .filter(Shipment.tenant_id.in_(ids))
        .group_by(Shipment.tenant_id).all()
    )
    customers = dict(
        db.query(User.tenant_id, _func.count(User.id))
        .filter(User.tenant_id.in_(ids), User.role == "customer", User.created_at < end)
        .group_by(User.tenant_id).all()
    )
    staff = dict(
        db.query(User.tenant_id, _func.count(User.id))
        .filter(User.tenant_id.in_(ids), User.role.notin_(["customer", "superadmin"]),
                User.is_active.is_(True), User.created_at < end)
        .group_by(User.tenant_id).all()
    )
    from app.services.usage_service import monthly_usage_counts
    event_counts = monthly_usage_counts(db, ids, start, end)
    return {
        str(tid): {
            "shipments": shipments.get(tid, 0),
            "shipments_total": shipments_total.get(tid, 0),
            "customers": customers.get(tid, 0),
            "users": staff.get(tid, 0),
            **event_counts.get(tid, {}),
        }
        for tid in ids
    }


@router.get("/sessions", dependencies=[Depends(require_internal_secret)])
def internal_list_superadmin_sessions(current_sid: Optional[str] = None, db: Session = Depends(get_db)):
    """Signed-in platform operators, one entry per device (repeat sign-ins from the same device
    are merged; sessions idle past their timeout are not listed)."""
    from app.models.user import User
    from app.services import session_service
    operators = db.query(User).filter(User.role == "superadmin", User.is_active.is_(True)).all()
    out = []
    for u in operators:
        for d in session_service.list_sessions(db, u.id, current_sid):
            out.append({**d, "user_id": u.id, "user_email": u.email, "user_name": u.full_name, "role": u.role})
    out.sort(key=lambda d: d["last_seen_at"], reverse=True)
    return out


@router.post("/sessions/revoke", dependencies=[Depends(require_internal_secret)])
def internal_revoke_sessions(payload: dict, db: Session = Depends(get_db)):
    """End the given sign-in sessions (all ids of a device) so their access tokens stop working."""
    from app.models.user_session import UserSession
    from app.services import session_service
    ids = [str(i) for i in (payload.get("session_ids") or []) if i]
    if not ids:
        raise HTTPException(status_code=422, detail="session_ids is required")
    rows = db.query(UserSession).filter(UserSession.id.in_(ids), UserSession.revoked_at.is_(None)).all()
    if not rows:
        raise HTTPException(status_code=404, detail="Session not found or already ended")
    ended = 0
    for uid in {r.user_id for r in rows}:
        for r in [x for x in rows if x.user_id == uid]:
            ended += session_service.end_sessions(db, uid, "revoked_by_platform_admin", only_sid=r.id)
    _log_audit(db, action="superadmin_session_revoked", actor=_load_actor(db, payload.get("actor_user_id")),
               entity_type="session", entity_id=",".join(ids)[:200])
    db.commit()
    return {"success": True, "ended": ended, "message": f"Ended {ended} session(s)"}


def _revoke_legacy_superadmin_session(session_id: int, actor_user_id: Optional[int], db: Session):
    """Rows written by older sign-ins into `superadmin_sessions` (integer ids); kept so they can still be ended."""
    from app.models.superadmin import SuperAdminSession
    from app.models.refresh_token import RefreshToken
    from app.services import token_revocation
    session = db.query(SuperAdminSession).filter(SuperAdminSession.id == session_id).first()
    if not session:
        return None
    now = datetime.datetime.utcnow()
    session.is_revoked = True
    session.revoked_at = now
    if session.token_jti:
        token_revocation.revoke(db, session.token_jti, token_revocation.max_token_expiry(),
                                user_id=session.user_id, commit=False)
    db.query(RefreshToken).filter(
        RefreshToken.user_id == session.user_id, RefreshToken.revoked_at.is_(None),
    ).update({"revoked_at": now}, synchronize_session=False)
    _log_audit(db, action="session_revoked", actor=_load_actor(db, actor_user_id),
               entity_type="superadmin_session", entity_id=session_id)
    db.commit()
    return {"success": True, "session_id": session_id, "message": "Session revoked"}


@router.delete("/sessions/{session_id}", dependencies=[Depends(require_internal_secret)])
def internal_revoke_superadmin_session(session_id: str, actor_user_id: Optional[int] = None, db: Session = Depends(get_db)):
    if session_id.isdigit():
        legacy = _revoke_legacy_superadmin_session(int(session_id), actor_user_id, db)
        if legacy is not None:
            return legacy
    return internal_revoke_sessions({"session_ids": [session_id], "actor_user_id": actor_user_id}, db)


@router.post("/sessions/{token_jti}/revoke", dependencies=[Depends(require_internal_secret)])
def internal_revoke_session_by_jti(token_jti: str, actor_user_id: Optional[int] = None, db: Session = Depends(get_db)):
    from app.models.superadmin import SuperAdminSession
    from app.models.refresh_token import RefreshToken
    from app.services import token_revocation

    token_revocation.revoke(db, token_jti, token_revocation.max_token_expiry(), commit=False)
    session = db.query(SuperAdminSession).filter(SuperAdminSession.token_jti == token_jti).first()
    now = datetime.datetime.utcnow()
    session_id = None
    if session:
        session.is_revoked = True
        session.revoked_at = now
        session_id = session.id
        db.query(RefreshToken).filter(
            RefreshToken.user_id == session.user_id,
            RefreshToken.revoked_at.is_(None),
        ).update({"revoked_at": now}, synchronize_session=False)
    _log_audit(db, action="session_revoked_by_jti", actor=_load_actor(db, actor_user_id),
               entity_type="session", entity_id=str(session_id or token_jti))
    db.commit()
    return {"success": True, "token_jti": token_jti, "message": "Token JTI revoked"}


# ── Maintenance mode control ─────────────────────────────────────────────────

@router.get("/maintenance", dependencies=[Depends(require_internal_secret)])
def internal_get_maintenance():
    from app.middleware.maintenance import get_maintenance_state
    return get_maintenance_state()


@router.post("/maintenance/toggle", dependencies=[Depends(require_internal_secret)])
def internal_toggle_maintenance(payload: dict):
    from app.middleware.maintenance import set_maintenance_state
    enabled = payload.get("enabled", False)
    message = payload.get("message")
    updated_by = payload.get("updated_by")
    return set_maintenance_state(enabled=enabled, message=message, updated_by=updated_by)


@router.post("/maintenance/schedule", dependencies=[Depends(require_internal_secret)])
def internal_set_maintenance_schedule(payload: dict):
    import datetime as _dt
    from app.middleware.maintenance import set_maintenance_schedule

    def _parse(v):
        if not v:
            return None
        try:
            d = _dt.datetime.fromisoformat(str(v).replace("Z", "+00:00"))
        except ValueError:
            raise HTTPException(status_code=422, detail="Dates must be ISO-8601")
        if d.tzinfo is not None:
            d = d.astimezone(_dt.timezone.utc).replace(tzinfo=None)
        return d

    start, end = _parse(payload.get("start")), _parse(payload.get("end"))
    if (start is None) != (end is None):
        raise HTTPException(status_code=422, detail="Provide both a start and an end")
    if start and end <= start:
        raise HTTPException(status_code=422, detail="End must be after start")
    return set_maintenance_schedule(start, end, payload.get("note"), payload.get("updated_by"))


@router.post("/maintenance/bypass", dependencies=[Depends(require_internal_secret)])
def internal_set_maintenance_bypass(payload: dict):
    from app.middleware.maintenance import set_maintenance_bypass
    ips = payload.get("ips") or []
    if not isinstance(ips, list):
        raise HTTPException(status_code=422, detail="ips must be a list")
    return set_maintenance_bypass([str(i) for i in ips], payload.get("updated_by"))
@router.get("/maintenance/tenants", dependencies=[Depends(require_internal_secret)])
def internal_list_tenant_maintenance():
    from app.middleware.maintenance import list_tenant_maintenance
    return list_tenant_maintenance()


@router.post("/maintenance/tenants/{tenant_id}", dependencies=[Depends(require_internal_secret)])
def internal_set_tenant_maintenance(tenant_id: int, payload: dict, db: Session = Depends(get_db)):
    """Enable/disable maintenance for one tenant. `expires_at` is an optional ISO-8601 time (UTC if no offset)."""
    import datetime as _dt
    from app.models.tenant import Tenant
    from app.middleware.maintenance import set_tenant_maintenance

    if not db.query(Tenant.id).filter(Tenant.id == tenant_id).first():
        raise HTTPException(status_code=404, detail="Tenant not found")
    enabled = bool(payload.get("enabled", False))
    expires_at = None
    raw_expiry = payload.get("expires_at")
    if enabled and raw_expiry:
        try:
            parsed = _dt.datetime.fromisoformat(str(raw_expiry).replace("Z", "+00:00"))
        except ValueError:
            raise HTTPException(status_code=422, detail="expires_at must be an ISO-8601 datetime")
        if parsed.tzinfo is not None:
            parsed = parsed.astimezone(_dt.timezone.utc).replace(tzinfo=None)
        if parsed <= _dt.datetime.utcnow():
            raise HTTPException(status_code=422, detail="expires_at must be in the future")
        expires_at = parsed
    return set_tenant_maintenance(
        tenant_id=tenant_id,
        enabled=enabled,
        message=payload.get("message"),
        expires_at=expires_at,
        updated_by=payload.get("updated_by"),
    )


@router.post("/kyc/{doc_id}/review", dependencies=[Depends(require_internal_secret)])
def internal_review_kyc(doc_id: int, body: KYCReviewIn, db: Session = Depends(get_db)):
    from app.models.kyc import KYCDocument
    if body.status not in ("approved", "rejected"):
        raise HTTPException(status_code=422, detail="Status must be 'approved' or 'rejected'")
    if body.status == "rejected" and not body.rejection_reason:
        raise HTTPException(status_code=422, detail="Rejection reason required")

    doc = db.query(KYCDocument).filter(KYCDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="KYC document not found")

    actor = _load_actor(db, body.actor_user_id)
    old_status = doc.status
    doc.status = body.status
    doc.reviewed_by_id = actor.id if actor else None
    doc.reviewed_at = datetime.datetime.utcnow()
    if body.status == "rejected":
        doc.rejection_reason = body.rejection_reason
    else:
        doc.rejection_reason = None

    user = db.query(User).filter(User.id == doc.user_id).first()
    _log_audit(db, action=f"kyc_{body.status}", actor=actor, tenant_id=user.tenant_id if user else None,
               entity_type="kyc_document", entity_id=doc_id,
               old_val=json.dumps({"status": old_status}),
               new_val=json.dumps({"status": body.status, "reason": body.rejection_reason}))
    db.commit()
    return {"success": True, "doc_id": doc_id, "status": doc.status, "doc_type": doc.doc_type,
            "tenant_id": user.tenant_id if user else None}


# ── Tenant Security: Mass Session Revocation ──────────────────────────────────

@router.post("/tenants/{tenant_id}/revoke-sessions", dependencies=[Depends(require_internal_secret)])
def internal_revoke_tenant_sessions(tenant_id: int, actor_user_id: Optional[int] = None, db: Session = Depends(get_db)):
    """Force-terminate all active sessions and refresh tokens for all users in a tenant."""
    from app.models.user import User
    from app.models.refresh_token import RefreshToken
    from app.models.impersonation import ImpersonationCode

    users = db.query(User).filter(User.tenant_id == tenant_id).all()
    user_ids = [u.id for u in users]

    now = datetime.datetime.utcnow()
    revoked_count = 0
    sessions_ended = 0
    if user_ids:
        from app.services import session_service
        # End the sign-in sessions first: an ended session rejects its access token on the very next
        # request, instead of the user staying signed in until the token expires.
        for uid in user_ids:
            sessions_ended += session_service.end_sessions(db, uid, "revoked_by_platform_admin")
        revoked_count = db.query(RefreshToken).filter(
            RefreshToken.user_id.in_(user_ids),
            RefreshToken.revoked_at.is_(None),
        ).update({"revoked_at": now}, synchronize_session=False)

    # Also invalidate any pending impersonation codes
    db.query(ImpersonationCode).filter(ImpersonationCode.tenant_id == tenant_id).delete(synchronize_session=False)

    actor = _load_actor(db, actor_user_id)
    _log_audit(
        db,
        action="tenant_sessions_force_revoked",
        actor=actor,
        tenant_id=tenant_id,
        entity_type="tenant",
        entity_id=str(tenant_id),
        new_val=f"revoked_{revoked_count}_tokens",
    )
    db.commit()

    return {
        "status": "success",
        "success": True,
        "tenant_id": tenant_id,
        "users_affected": len(user_ids),
        "tokens_revoked": revoked_count,
        "revoked_refresh_tokens": revoked_count,
        "sessions_ended": sessions_ended,
        "timestamp": datetime.datetime.utcnow().isoformat(),
        "message": f"Signed out {len(user_ids)} user(s): ended {sessions_ended} active session(s) and {revoked_count} refresh token(s).",
    }


# ── Tenant Compliance: GDPR & Portability Data Takeout ───────────────────────

@router.get("/tenants/{tenant_id}/export", dependencies=[Depends(require_internal_secret)])
def internal_export_tenant_data(tenant_id: int, db: Session = Depends(get_db)):
    """Assemble a comprehensive compliance and portability data takeout for a tenant (GDPR/Takeout)."""
    from app.models.tenant import Tenant, TenantSubscription, TenantBranding, TenantDomain, TenantIntegrationOverride
    from app.models.user import User
    from app.models.address import Address
    from app.models.shipment import Shipment
    from app.models.invoice import Invoice
    from app.models.audit_log import AuditLog
    from app.models.claim import Claim

    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    users = db.query(User).filter(User.tenant_id == tenant_id).all()
    user_ids = [u.id for u in users]
    addresses = db.query(Address).filter(Address.user_id.in_(user_ids)).all() if user_ids else []
    shipments = db.query(Shipment).filter(Shipment.tenant_id == tenant_id).order_by(Shipment.created_at.desc()).limit(1000).all()
    invoices = db.query(Invoice).filter(Invoice.tenant_id == tenant_id).order_by(Invoice.created_at.desc()).limit(500).all()
    claims = db.query(Claim).filter(Claim.tenant_id == tenant_id).order_by(Claim.created_at.desc()).all()
    audit_logs = db.query(AuditLog).filter(AuditLog.tenant_id == tenant_id).order_by(AuditLog.created_at.desc()).limit(500).all()

    branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == tenant_id).first()
    domains = db.query(TenantDomain).filter(TenantDomain.tenant_id == tenant_id).all()
    subscriptions = db.query(TenantSubscription).filter(TenantSubscription.tenant_id == tenant_id).all()
    integrations = db.query(TenantIntegrationOverride).filter(TenantIntegrationOverride.tenant_id == tenant_id).all()

    export_bundle = {
        "metadata": {
            "platform": "UniEx SaaS Platform",
            "version": "1.0.0",
            "export_timestamp": datetime.datetime.utcnow().isoformat(),
            "format": "GDPR-Compliant B2B Data Portability Takeout",
            "tenant_id": tenant.id,
            "tenant_slug": tenant.slug,
            "company_name": tenant.company_name,
            "counts": {
                "users": len(users),
                "addresses": len(addresses),
                "shipments": len(shipments),
                "invoices": len(invoices),
                "claims": len(claims),
                "audit_records": len(audit_logs),
            },
        },
        "tenant": {
            "id": tenant.id,
            "company_name": tenant.company_name,
            "slug": tenant.slug,
            "legal_name": tenant.legal_name,
            "email": tenant.email,
            "phone": tenant.phone,
            "address": tenant.address,
            "city": tenant.city,
            "state": tenant.state,
            "country": tenant.country,
            "gst_number": tenant.gst_number,
            "status": tenant.status,
            "is_active": tenant.is_active,
            "created_at": tenant.created_at.isoformat() if tenant.created_at else None,
            "subscription_ends_at": tenant.subscription_ends_at.isoformat() if tenant.subscription_ends_at else None,
            "rate_limit_rpm": tenant.rate_limit_rpm,
        },
        "branding": {
            "logo_url": branding.logo_url if branding else None,
            "favicon_url": branding.favicon_url if branding else None,
            "primary_color": branding.primary_color if branding else None,
            "secondary_color": branding.secondary_color if branding else None,
            "white_label_portal_name": branding.white_label_portal_name if branding else None,
        } if branding else None,
        "domains": [{"domain": d.domain, "is_verified": d.is_verified, "is_primary": d.is_primary} for d in domains],
        "subscriptions": [
            {
                "id": s.id,
                "plan_id": s.plan_id,
                "status": s.status,
                "billing_cycle": s.billing_cycle,
                "amount": s.amount,
                "start_date": s.start_date.isoformat() if s.start_date else None,
                "renewal_date": s.renewal_date.isoformat() if s.renewal_date else None,
            }
            for s in subscriptions
        ],
        "users": [
            {
                "id": u.id,
                "email": u.email,
                "full_name": u.full_name,
                "phone": u.phone,
                "role": u.role,
                "is_active": u.is_active,
                "is_verified": u.is_verified,
                "created_at": u.created_at.isoformat() if u.created_at else None,
            }
            for u in users
        ],
        "addresses": [
            {
                "id": a.id,
                "user_id": a.user_id,
                "label": a.label,
                "full_name": a.full_name,
                "phone": a.phone,
                "address_line1": a.address_line1,
                "city": a.city,
                "state": a.state,
                "pincode": a.pincode,
                "country": a.country,
                "is_default": a.is_default,
                "address_type": a.address_type,
            }
            for a in addresses
        ],
        "shipments": [
            {
                "id": sh.id,
                "booking_number": sh.booking_number,
                "tracking_number": sh.tracking_number,
                "status": sh.status,
                "service_type": sh.service_type,
                "sender_name": sh.sender_name,
                "sender_city": sh.sender_city,
                "receiver_name": sh.receiver_name,
                "receiver_city": sh.receiver_city,
                "receiver_country": sh.receiver_country,
                "chargeable_weight": sh.chargeable_weight,
                "total_amount": sh.total_amount,
                "currency": sh.currency,
                "created_at": sh.created_at.isoformat() if sh.created_at else None,
            }
            for sh in shipments
        ],
        "invoices": [
            {
                "id": inv.id,
                "invoice_number": inv.invoice_number,
                "total_amount": inv.total_amount,
                "currency": inv.currency,
                "status": inv.status,
                "created_at": inv.created_at.isoformat() if inv.created_at else None,
            }
            for inv in invoices
        ],
        "claims": [
            {
                "id": cl.id,
                "claim_number": cl.claim_number,
                "claim_type": cl.claim_type,
                "status": cl.status,
                "claim_amount": cl.claim_amount,
                "approved_amount": cl.approved_amount,
                "created_at": cl.created_at.isoformat() if cl.created_at else None,
            }
            for cl in claims
        ],
        "integrations_summary": [
            {
                "provider_code": ig.provider_code,
                "is_enabled": ig.is_enabled,
                "environment": ig.environment,
            }
            for ig in integrations
        ],
        "audit_trail": [
            {
                "id": lg.id,
                "action": lg.action,
                "actor_email": lg.actor_email,
                "entity_type": lg.entity_type,
                "entity_id": lg.entity_id,
                "created_at": lg.created_at.isoformat() if lg.created_at else None,
            }
            for lg in audit_logs
        ],
        "audit_logs": [
            {
                "id": lg.id,
                "action": lg.action,
                "actor_email": lg.actor_email,
                "entity_type": lg.entity_type,
                "entity_id": lg.entity_id,
                "created_at": lg.created_at.isoformat() if lg.created_at else None,
            }
            for lg in audit_logs
        ],
    }
    return export_bundle


# ── System Announcements Sync ────────────────────────────────────────────────

class AnnouncementSyncIn(BaseModel):
    id: int
    title: str
    message: str
    severity: str = "info"
    target_tenant_id: Optional[int] = None
    target_role: Optional[str] = None
    is_active: bool = True
    is_dismissible: bool = True
    link_url: Optional[str] = None
    link_label: Optional[str] = None
    starts_at: Optional[datetime.datetime] = None
    expires_at: Optional[datetime.datetime] = None
    created_by: Optional[str] = None


@router.post("/announcements/sync", dependencies=[Depends(require_internal_secret)])
def internal_sync_announcement(body: AnnouncementSyncIn, db: Session = Depends(get_db)):
    """Sync a system announcement created in superadmin-backend to monolith."""
    from app.models.announcement import SystemAnnouncement

    ann = db.query(SystemAnnouncement).filter(SystemAnnouncement.id == body.id).first()
    if not ann:
        ann = SystemAnnouncement(
            id=body.id,
            title=body.title,
            message=body.message,
            severity=body.severity,
            target_tenant_id=body.target_tenant_id,
            target_role=body.target_role,
            is_active=body.is_active,
            is_dismissible=body.is_dismissible,
            link_url=body.link_url,
            link_label=body.link_label,
            starts_at=body.starts_at or datetime.datetime.utcnow(),
            expires_at=body.expires_at,
            created_by=body.created_by,
        )
        db.add(ann)
    else:
        ann.title = body.title
        ann.message = body.message
        ann.severity = body.severity
        ann.target_tenant_id = body.target_tenant_id
        ann.target_role = body.target_role
        ann.is_active = body.is_active
        ann.is_dismissible = body.is_dismissible
        ann.link_url = body.link_url
        ann.link_label = body.link_label
        if body.starts_at:
            ann.starts_at = body.starts_at
        ann.expires_at = body.expires_at
        ann.created_by = body.created_by

    db.commit()
    return {"success": True, "id": body.id}


@router.delete("/announcements/{announcement_id}", dependencies=[Depends(require_internal_secret)])
def internal_delete_announcement(announcement_id: int, db: Session = Depends(get_db)):
    """Delete an announcement synced from superadmin."""
    from app.models.announcement import SystemAnnouncement
    ann = db.query(SystemAnnouncement).filter(SystemAnnouncement.id == announcement_id).first()
    if ann:
        db.delete(ann)
        db.commit()
    return {"success": True, "id": announcement_id}

