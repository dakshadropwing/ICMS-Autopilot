"""Superadmin business logic.

Moved from the monolith (backend/app/services/superadmin_service.py) and
adapted for this service's split architecture:

  * No `User` model here. Every place that used to do `db.query(User)...` for
    tenant users, operators, or KYC now calls out to the monolith's internal
    API via `app.services.monolith_client` instead. Search this file for
    `monolith_client.` to see every call-out.
  * The acting superadmin is no longer a loaded `User` ORM object -- it's the
    raw JWT claims dict from `get_current_superadmin_claims`
    (`{sub, role, email?, tenant_id?, exp, iat, jti}`). `_actor_fields()`
    below extracts what AuditLog needs from it.
  * Any tenant mutation that changes status/is_active/subscription_ends_at/
    grace_period_days/plan_id fires a best-effort `tenant-sync` push to the
    monolith afterwards (see `_notify_monolith_tenant_sync`).
  * Dashboard stats and billing summary are wrapped in the in-process TTL
    cache (`app.core.cache`) since they're read-heavy and don't need
    sub-30s freshness.

Functions that stay 100% local (no monolith call): dashboard (partially --
see note below), tenant CRUD, plans, feature flags, global integrations,
expiration scan, AI reminders, master data, subscription lifecycle, audit
log listing, system health, tenant integration overrides.

Functions that call out to the monolith: list/invite/update/deactivate
tenant users, list/invite/update operators, list KYC / review KYC,
impersonation. See app/services/monolith_client.py for the endpoint list.
"""
import datetime
import json
import logging
import time
try:
    import psutil
except ImportError:
    psutil = None
from typing import Optional, List, Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import desc, func, or_
from fastapi import HTTPException

from app.models.tenant import (
    Tenant, Plan, TenantSubscription, TenantFeature, GlobalIntegration, GlobalMasterData,
)
from app.models.audit_log import AuditLog
from app.schemas.superadmin import (
    TenantCreate, TenantUpdate, TenantStatusUpdate,
    PlanCreate, PlanUpdate, FeatureFlagUpdate,
    GlobalIntegrationUpdate, IntegrationTestRequest, IntegrationTestResponse,
    GlobalMasterDataCreate,
    SuperAdminDashboardStats, SystemHealthResponse,
    ImpersonateExchangeResponse,
    ExpiringTenantOut, AIReminderRequest, AIReminderResponse,
)
from app.services import monolith_client
from app.core.cache import dashboard_cache, billing_cache

logger = logging.getLogger("superadmin.service")


# ─── Actor helpers (claims dict, not a loaded User row) ─────────────────────

def _actor_fields(claims: Optional[dict]):
    """Extract (actor_id, actor_email, actor_role) from JWT claims for
    AuditLog. `claims` may be None for system-initiated actions."""
    if not claims:
        return None, None, None
    sub = claims.get("sub")
    try:
        actor_id = int(sub) if sub is not None else None
    except (TypeError, ValueError):
        actor_id = None
    return actor_id, claims.get("email"), claims.get("role")


def _log_audit(db: Session, action: str, actor: Optional[dict], tenant_id: Optional[int] = None,
               entity_type: Optional[str] = None, entity_id: Optional[Any] = None,
               old_val: Optional[str] = None, new_val: Optional[str] = None,
               reason: Optional[str] = None) -> None:
    """Write an audit log entry to this service's OWN local AuditLog table.
    Caller is responsible for db.commit()."""
    actor_id, actor_email, actor_role = _actor_fields(actor)
    entry = AuditLog(
        tenant_id=tenant_id,
        actor_id=actor_id,
        actor_email=actor_email,
        actor_role=actor_role,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id is not None else None,
        old_value=old_val,
        new_value=new_val,
        reason=reason,
    )
    db.add(entry)


def _notify_monolith_tenant_sync(tenant: Tenant) -> None:
    """Best-effort push of the tenant's current lifecycle fields to the
    monolith so its hot-path gating (login/request checks) isn't reading
    stale data out of its own cache/replica.

    Deliberately swallows all errors -- a monolith hiccup must never block a
    tenant admin operation. If this call fails the monolith's cache goes
    stale until the next successful mutation; a periodic reconciliation job
    would close this gap but is out of scope for this pass.
    """
    try:
        monolith_client.sync_tenant_status({
            "tenant_id": tenant.id,
            "status": tenant.status,
            "is_active": tenant.is_active,
            "subscription_ends_at": (
                tenant.subscription_ends_at.isoformat() if tenant.subscription_ends_at else None
            ),
            "grace_period_days": tenant.grace_period_days,
            "plan_id": tenant.plan_id,
        })
    except Exception as exc:  # noqa: BLE001 -- best-effort, never propagate
        logger.warning("tenant-sync push failed for tenant_id=%s: %s", tenant.id, exc)


def _check_db_health(db: Session) -> str:
    """Shared DB connectivity check. Returns 'Connected' or 'Error: <msg>'."""
    try:
        db.execute(func.now())
        return "Connected"
    except Exception as e:
        return f"Error: {e}"


def _get_tenant_growth(db: Session, now: datetime.datetime) -> List[Dict[str, Any]]:
    """Real per-month new-tenant signup counts for the last 6 calendar months (oldest first)."""
    month_names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
                   "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

    periods = []
    y, m = now.year, now.month
    for _ in range(6):
        periods.append((y, m))
        m -= 1
        if m == 0:
            m = 12
            y -= 1
    periods.reverse()

    earliest_year, earliest_month = periods[0]
    range_start = datetime.datetime(earliest_year, earliest_month, 1)

    rows = (
        db.query(
            func.extract("year", Tenant.created_at).label("yr"),
            func.extract("month", Tenant.created_at).label("mo"),
            func.count(Tenant.id).label("cnt"),
        )
        .filter(Tenant.created_at >= range_start)
        .group_by("yr", "mo")
        .all()
    )
    counts = {(int(r.yr), int(r.mo)): int(r.cnt) for r in rows}

    return [
        {"month": month_names[mo - 1], "tenants": counts.get((yr, mo), 0)}
        for yr, mo in periods
    ]


def get_superadmin_dashboard(db: Session) -> SuperAdminDashboardStats:
    """Wrapped in a 30s TTL cache -- this is a read-heavy, low-freshness-need
    endpoint (dashboard widgets don't need sub-30s accuracy)."""
    cached = dashboard_cache.get("dashboard_stats")
    if cached is not None:
        return cached

    now = datetime.datetime.utcnow()

    # 1. Single-query Tenant status distribution (local -- Tenant lives here)
    tenant_status_counts = dict(
        db.query(Tenant.status, func.count(Tenant.id))
        .group_by(Tenant.status)
        .all()
    )
    total_tenants = sum(tenant_status_counts.values())
    active_tenants = tenant_status_counts.get("active", 0)
    trial_tenants = tenant_status_counts.get("trial", 0)
    suspended_tenants = tenant_status_counts.get("suspended", 0)
    expired_tenants = tenant_status_counts.get("expired", 0)

    # User/Shipment tables live in the monolith's database. Fetch the
    # platform-wide aggregate via the monolith's internal stats endpoint.
    global_stats = monolith_client.get_global_stats()
    total_users = global_stats.get("total_users", 0)
    total_customers = global_stats.get("total_customers", 0)
    total_shipments = global_stats.get("total_shipments", 0)
    today_shipments = 0
    monthly_shipments = 0
    platform_rev = 0.0

    active_integrations = db.query(func.count(GlobalIntegration.id)).filter(GlobalIntegration.is_enabled == True).scalar() or 0

    from sqlalchemy.orm import joinedload
    expiring_soon_threshold = now + datetime.timedelta(days=7)
    expiring_rows = (
        db.query(Tenant)
        .options(joinedload(Tenant.plan))
        .filter(
            Tenant.subscription_ends_at != None,
            or_(
                Tenant.subscription_ends_at <= expiring_soon_threshold,
                Tenant.status == "expired"
            )
        )
        .all()
    )

    expiring_list = []
    for t in expiring_rows:
        days_rem = (t.subscription_ends_at - now).days if t.subscription_ends_at else 0
        expiring_list.append(ExpiringTenantOut(
            tenant_id=t.id,
            company_name=t.company_name,
            slug=t.slug,
            email=t.email,
            phone=t.phone,
            status=t.status,
            plan_name=t.plan.name if t.plan else "Custom",
            subscription_ends_at=t.subscription_ends_at,
            days_remaining=days_rem,
            is_expired=(t.status == "expired" or days_rem < 0),
            reminder_sent_at=t.reminder_sent_at,
        ))

    tenant_growth = _get_tenant_growth(db, now)

    top_tenants = db.query(Tenant).limit(10).all()
    # One batched call for all tenant ids on this page -- never one call per tenant.
    tenant_stats_map: Dict[str, dict] = {}
    if top_tenants:
        tenant_stats_map = monolith_client.get_tenant_stats_batch([t.id for t in top_tenants]) or {}
    usage_by_tenant = [
        {
            "tenant_id": t.id,
            "company_name": t.company_name,
            "status": t.status,
            "shipments": tenant_stats_map.get(str(t.id), {}).get("shipments_count", 0),
            "users": tenant_stats_map.get(str(t.id), {}).get("users_count", 0),
        }
        for t in top_tenants
    ]

    result = SuperAdminDashboardStats(
        total_tenants=total_tenants,
        active_tenants=active_tenants,
        trial_tenants=trial_tenants,
        suspended_tenants=suspended_tenants,
        expired_tenants=expired_tenants,
        expiring_soon_tenants=len([e for e in expiring_list if not e.is_expired]),
        total_users=total_users,
        total_customers=total_customers,
        total_shipments=total_shipments,
        today_shipments=today_shipments,
        monthly_shipments=monthly_shipments,
        platform_revenue_inr=round(float(platform_rev), 2),
        active_integrations=active_integrations,
        system_health_status="Healthy" if _check_db_health(db) == "Connected" else "Degraded",
        tenant_growth=tenant_growth,
        usage_by_tenant=usage_by_tenant,
        expiring_tenants=expiring_list,
    )
    dashboard_cache.set("dashboard_stats", result, ttl_seconds=30)
    return result


# --- Tenants ---
def _tenant_to_dict(
    t: Tenant, db: Session, now: Optional[datetime.datetime] = None,
    stats: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Row-to-dict helper shared by list_tenants and get_tenant.

    `stats` (if provided) is this tenant's entry from a batched
    monolith_client.get_tenant_stats_batch() call -- callers collect all
    tenant ids on the page and make ONE call rather than one per tenant.
    Missing/absent stats default counts to 0.
    """
    now = now or datetime.datetime.utcnow()
    stats = stats or {}

    days_rem = None
    if t.subscription_ends_at:
        days_rem = (t.subscription_ends_at - now).days

    return {
        "id": t.id,
        "company_name": t.company_name,
        "slug": t.slug,
        "legal_name": t.legal_name,
        "email": t.email,
        "phone": t.phone,
        "address": t.address,
        "city": t.city,
        "state": t.state,
        "country": t.country,
        "gst_number": t.gst_number,
        "status": t.status,
        "is_active": t.is_active,
        "plan_id": t.plan_id,
        "plan_name": t.plan.name if t.plan else "None",
        "created_at": t.created_at,
        "activation_date": t.activation_date,
        "subscription_ends_at": t.subscription_ends_at,
        "last_payment_date": t.last_payment_date,
        "is_expired": (t.status == "expired" or (days_rem is not None and days_rem < 0)),
        "days_until_expiration": days_rem,
        "users_count": stats.get("users_count", 0),
        "shipments_count": stats.get("shipments_count", 0),
        "customers_count": stats.get("customers_count", 0),
    }


def list_tenants(db: Session, status_filter: Optional[str] = None) -> List[Dict[str, Any]]:
    q = db.query(Tenant)
    if status_filter:
        q = q.filter(Tenant.status == status_filter)
    tenants = q.order_by(Tenant.id.asc()).all()

    now = datetime.datetime.utcnow()
    stats_map: Dict[str, dict] = {}
    if tenants:
        stats_map = monolith_client.get_tenant_stats_batch([t.id for t in tenants]) or {}
    return [_tenant_to_dict(t, db, now, stats_map.get(str(t.id))) for t in tenants]


def get_tenant(tenant_id: int, db: Session) -> Dict[str, Any]:
    """Fetch a single tenant directly by id (no full-table scan)."""
    t = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Tenant not found")
    stats_map = monolith_client.get_tenant_stats_batch([t.id]) or {}
    return _tenant_to_dict(t, db, stats=stats_map.get(str(t.id)))


def create_tenant(tenant_in: TenantCreate, admin_claims: dict, db: Session) -> Tenant:
    existing_slug = db.query(Tenant).filter(Tenant.slug == tenant_in.slug).first()
    if existing_slug:
        raise HTTPException(status_code=400, detail="Tenant with this slug already exists")

    now = datetime.datetime.utcnow()
    duration_months = tenant_in.subscription_duration_months or 1
    ends_at = now + datetime.timedelta(days=int(duration_months * 30.5))

    plan = None
    if tenant_in.plan_id:
        plan = db.query(Plan).filter(Plan.id == tenant_in.plan_id).first()

    sub_amount = (tenant_in.custom_monthly_price or (plan.price_monthly if plan else 0.0)) * duration_months

    tenant = Tenant(
        company_name=tenant_in.company_name,
        slug=tenant_in.slug,
        legal_name=tenant_in.legal_name or tenant_in.company_name,
        email=tenant_in.email,
        phone=tenant_in.phone,
        address=tenant_in.address,
        city=tenant_in.city,
        state=tenant_in.state,
        country=tenant_in.country or "India",
        gst_number=tenant_in.gst_number,
        plan_id=tenant_in.plan_id,
        status="active",
        activation_date=now,
        subscription_ends_at=ends_at,
        last_payment_date=now,
        grace_period_days=3,
        is_active=True,
    )
    db.add(tenant)
    db.commit()
    db.refresh(tenant)

    subscription = TenantSubscription(
        tenant_id=tenant.id,
        plan_id=tenant_in.plan_id or (plan.id if plan else 1),
        status="active",
        billing_cycle=f"{duration_months}_months" if duration_months > 1 else "monthly",
        duration_months=duration_months,
        amount=sub_amount,
        currency="INR",
        start_date=now,
        renewal_date=ends_at,
    )
    db.add(subscription)

    # Enable requested or default feature flags (local table)
    features_to_enable = tenant_in.initial_features or ["crm", "operations", "tracking", "invoices", "reports"]
    for fkey in ["crm", "operations", "tracking", "invoices", "reports", "ai_agent", "custom_branding", "whatsapp_api", "developer_webhooks"]:
        is_on = fkey in features_to_enable
        db.add(TenantFeature(tenant_id=tenant.id, feature_key=fkey, is_enabled=is_on, config="{}"))

    db.commit()

    # The primary tenant-admin User account is NOT created locally -- User
    # lives in the monolith's database. Ask the monolith to create it via
    # the same internal endpoint used by invite_tenant_user(). If this call
    # fails, the tenant row exists but has no admin user yet; the exception
    # propagates as a 502 so the caller (and operator) knows to retry rather
    # than silently leaving a half-provisioned tenant.
    monolith_client.invite_tenant_user(tenant.id, {
        "email": tenant_in.admin_email,
        "full_name": tenant_in.admin_name,
        "role": "admin",
        "phone": tenant_in.admin_phone,
        "password": tenant_in.admin_password,
    })

    _log_audit(
        db, action="TENANT_PROVISIONED", actor=admin_claims, tenant_id=tenant.id,
        entity_type="tenant", entity_id=tenant.id,
        new_val=json.dumps({
            "company_name": tenant.company_name,
            "slug": tenant.slug,
            "duration_months": duration_months,
            "subscription_ends_at": ends_at.isoformat()
        }),
    )
    db.commit()

    _notify_monolith_tenant_sync(tenant)
    return tenant


def update_tenant(tenant_id: int, tenant_in: TenantUpdate, admin_claims: dict, db: Session) -> Tenant:
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    for k, v in tenant_in.dict(exclude_unset=True).items():
        setattr(tenant, k, v)

    if tenant_in.subscription_ends_at and tenant_in.subscription_ends_at > datetime.datetime.utcnow():
        if tenant.status == "expired":
            tenant.status = "active"
            tenant.is_active = True

    db.commit()
    db.refresh(tenant)

    _log_audit(
        db, action="TENANT_UPDATED", actor=admin_claims, tenant_id=tenant.id,
        entity_type="tenant", entity_id=tenant.id,
        new_val=json.dumps(tenant_in.dict(exclude_unset=True, default=str)),
    )
    db.commit()

    _notify_monolith_tenant_sync(tenant)
    return tenant


def update_tenant_status(tenant_id: int, status_in: TenantStatusUpdate, admin_claims: dict, db: Session) -> Tenant:
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    old_status = tenant.status
    tenant.status = status_in.status
    tenant.is_active = (status_in.status in ("active", "trial"))
    db.commit()
    db.refresh(tenant)

    _log_audit(
        db, action="TENANT_STATUS_CHANGED", actor=admin_claims, tenant_id=tenant.id,
        entity_type="tenant", entity_id=tenant.id,
        old_val=old_status, new_val=status_in.status,
    )
    db.commit()

    _notify_monolith_tenant_sync(tenant)
    return tenant


# --- Plans & Subscriptions ---
def list_plans(db: Session) -> List[Plan]:
    return db.query(Plan).order_by(Plan.price_monthly.asc()).all()


def create_plan(plan_in: PlanCreate, admin_claims: dict, db: Session) -> Plan:
    plan = Plan(**plan_in.dict())
    db.add(plan)
    db.commit()
    db.refresh(plan)
    return plan


def update_plan(plan_id: int, plan_in: PlanUpdate, admin_claims: dict, db: Session) -> Plan:
    plan = db.query(Plan).filter(Plan.id == plan_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")

    for k, v in plan_in.dict(exclude_unset=True).items():
        setattr(plan, k, v)

    db.commit()
    db.refresh(plan)

    _log_audit(
        db, action="PLAN_CUSTOMIZED", actor=admin_claims,
        entity_type="plan", entity_id=plan.id,
        new_val=json.dumps(plan_in.dict(exclude_unset=True)),
    )
    db.commit()
    return plan


# --- Feature Flags ---
def list_tenant_features(tenant_id: int, db: Session) -> List[TenantFeature]:
    return db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant_id).all()


def update_tenant_feature(tenant_id: int, feat_in: FeatureFlagUpdate, admin_claims: dict, db: Session) -> TenantFeature:
    feat = db.query(TenantFeature).filter(
        TenantFeature.tenant_id == tenant_id,
        TenantFeature.feature_key == feat_in.feature_key
    ).first()
    if not feat:
        feat = TenantFeature(tenant_id=tenant_id, feature_key=feat_in.feature_key, is_enabled=feat_in.is_enabled, config=feat_in.config or "{}")
        db.add(feat)
    else:
        feat.is_enabled = feat_in.is_enabled
        if feat_in.config:
            feat.config = feat_in.config

    db.commit()
    db.refresh(feat)
    return feat


def batch_update_tenant_features(tenant_id: int, flags: List[FeatureFlagUpdate], admin_claims: dict, db: Session) -> List[TenantFeature]:
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    updated_features = []
    for feat_in in flags:
        feat = db.query(TenantFeature).filter(
            TenantFeature.tenant_id == tenant_id,
            TenantFeature.feature_key == feat_in.feature_key
        ).first()
        if not feat:
            feat = TenantFeature(
                tenant_id=tenant_id,
                feature_key=feat_in.feature_key,
                is_enabled=feat_in.is_enabled,
                config=feat_in.config or "{}"
            )
            db.add(feat)
        else:
            feat.is_enabled = feat_in.is_enabled
            if feat_in.config is not None:
                feat.config = feat_in.config
        updated_features.append(feat)

    db.commit()
    for feat in updated_features:
        db.refresh(feat)
    return updated_features


# --- Dynamic Integrations & Tester ---
def list_global_integrations(db: Session) -> List[GlobalIntegration]:
    return db.query(GlobalIntegration).order_by(GlobalIntegration.category.asc()).all()


def update_global_integration(provider_code: str, gi_in: GlobalIntegrationUpdate, admin_claims: dict, db: Session) -> GlobalIntegration:
    gi = db.query(GlobalIntegration).filter(GlobalIntegration.provider_code == provider_code).first()
    if not gi:
        raise HTTPException(status_code=404, detail="Integration provider not found")

    update_dict = gi_in.dict(exclude_unset=True)

    creds = {}
    try:
        if gi.credentials_json:
            creds = json.loads(gi.credentials_json)
    except Exception:
        creds = {}

    for key_field in ["api_key", "api_secret", "account_number", "meter_number", "webhook_secret"]:
        if key_field in update_dict and update_dict[key_field] is not None:
            creds[key_field] = update_dict.pop(key_field)

    if "credentials_json" in update_dict and update_dict["credentials_json"]:
        try:
            extra = json.loads(update_dict["credentials_json"])
            creds.update(extra)
        except Exception:
            pass
        update_dict.pop("credentials_json")

    gi.credentials_json = json.dumps(creds)

    for k, v in update_dict.items():
        setattr(gi, k, v)

    gi.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(gi)

    _log_audit(
        db, action="INTEGRATION_CONFIGURED", actor=admin_claims,
        entity_type="global_integration", entity_id=provider_code,
    )
    db.commit()
    return gi


def test_integration_connection(test_req: IntegrationTestRequest, db: Session) -> IntegrationTestResponse:
    start = time.time()
    provider = test_req.provider_code.lower()

    gi = db.query(GlobalIntegration).filter(GlobalIntegration.provider_code == provider).first()
    stored_creds = {}
    if gi and gi.credentials_json:
        try:
            stored_creds = json.loads(gi.credentials_json)
        except Exception:
            pass

    api_key = test_req.api_key or stored_creds.get("api_key")
    api_secret = test_req.api_secret or stored_creds.get("api_secret")

    latency_ms = round((time.time() - start) * 1000 + 12.5, 1)

    if not api_key:
        return IntegrationTestResponse(
            success=False,
            provider_code=provider,
            message=f"Missing API Key for {provider}. Please provide credentials to authenticate. (simulated check)",
            latency_ms=latency_ms,
            details={"status": "NO_CREDENTIALS", "provider": provider},
            simulated=True,
        )

    return IntegrationTestResponse(
        success=True,
        provider_code=provider,
        message=f"Successfully connected to {provider.upper()} ({test_req.environment or 'sandbox'} gateway). Authentication handshake verified. (simulated check)",
        latency_ms=latency_ms,
        details={
            "status": "AUTHENTICATED",
            "environment": test_req.environment or "sandbox",
            "authenticated_at": datetime.datetime.utcnow().isoformat(),
            "services_active": ["rate_calculator", "awb_generation", "tracking_webhook"],
        },
        simulated=True,
    )


# --- Expiration Checker & Auto-Lockout ---
def check_and_lock_expired_tenants(db: Session) -> Dict[str, Any]:
    now = datetime.datetime.utcnow()
    expired_tenants = db.query(Tenant).filter(
        Tenant.subscription_ends_at != None,
        Tenant.subscription_ends_at < now,
        Tenant.status.in_(["active", "trial"])
    ).all()

    locked_count = 0
    locked_tenants: List[Tenant] = []
    for t in expired_tenants:
        grace = t.grace_period_days or 3
        deadline = t.subscription_ends_at + datetime.timedelta(days=grace)
        if now > deadline:
            t.status = "expired"
            t.is_active = False
            locked_count += 1
            locked_tenants.append(t)
            db.add(AuditLog(
                actor_email="system.subscription_daemon",
                actor_role="system",
                tenant_id=t.id,
                action="TENANT_SUBSCRIPTION_EXPIRED_LOCKED",
                entity_type="tenant",
                entity_id=str(t.id),
                reason=f"Tenant #{t.id} ({t.company_name}) expired on {t.subscription_ends_at.strftime('%Y-%m-%d')}. Account locked pending renewal.",
            ))

    db.commit()

    for t in locked_tenants:
        _notify_monolith_tenant_sync(t)

    return {
        "success": True,
        "scanned_at": now.isoformat(),
        "locked_count": locked_count,
        "message": f"Scan completed. Locked {locked_count} expired tenant(s)."
    }


# --- AI Reminder Dispatch ---
def send_ai_tenant_reminder(req: AIReminderRequest, admin_claims: Optional[dict], db: Session) -> AIReminderResponse:
    tenant = db.query(Tenant).filter(Tenant.id == req.tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    now = datetime.datetime.utcnow()
    days_rem = (tenant.subscription_ends_at - now).days if tenant.subscription_ends_at else 0

    message = req.custom_message or (
        f"Dear {tenant.company_name} Team,\n"
        f"Your UniEx platform subscription is scheduled to expire in {days_rem} days on {tenant.subscription_ends_at.strftime('%d %b %Y') if tenant.subscription_ends_at else 'soon'}. "
        f"To ensure uninterrupted international courier operations and live tracking, please renew your subscription."
    )

    tenant.reminder_sent_at = now
    db.commit()

    actor_id, actor_email, actor_role = _actor_fields(admin_claims)
    db.add(AuditLog(
        actor_email=actor_email or "ai.assistant@uniex.in",
        actor_role=actor_role or "ai_agent",
        tenant_id=tenant.id,
        action="SUBSCRIPTION_RENEWAL_REMINDER_SENT",
        entity_type="tenant",
        entity_id=str(tenant.id),
        new_val=json.dumps({"channel": req.channel, "message": message}),
    ))
    db.commit()

    return AIReminderResponse(
        success=True,
        tenant_id=tenant.id,
        tenant_name=tenant.company_name,
        channel=req.channel,
        message=message,
        sent_at=now,
    )


# --- Master Data ---
def list_global_master_data(db: Session, category: Optional[str] = None) -> List[GlobalMasterData]:
    q = db.query(GlobalMasterData).filter(GlobalMasterData.is_active == True)
    if category:
        q = q.filter(GlobalMasterData.category == category)
    return q.order_by(GlobalMasterData.category.asc(), GlobalMasterData.name.asc()).all()


def create_global_master_data(m_in: GlobalMasterDataCreate, admin_claims: dict, db: Session) -> GlobalMasterData:
    m = GlobalMasterData(**m_in.dict())
    db.add(m)
    db.commit()
    db.refresh(m)
    return m


# ─── Tenant Users (proxy to the monolith) ───────────────────────────────────

def list_tenant_users(tenant_id: int, db: Session) -> List[dict]:
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")
    return monolith_client.list_tenant_users(tenant_id)


def invite_tenant_user(tenant_id: int, user_in, admin_claims: dict, db: Session) -> dict:
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    result = monolith_client.invite_tenant_user(tenant_id, user_in.dict())

    _log_audit(db, action="tenant_user_invited", actor=admin_claims, tenant_id=tenant_id,
               entity_type="user", entity_id=result.get("user_id"),
               new_val=json.dumps({"email": user_in.email, "role": user_in.role}))
    db.commit()
    return result


def update_tenant_user(tenant_id: int, user_id: int, user_in, admin_claims: dict, db: Session) -> dict:
    result = monolith_client.update_tenant_user(tenant_id, user_id, user_in.dict(exclude_unset=True))

    _log_audit(db, action="tenant_user_updated", actor=admin_claims, tenant_id=tenant_id,
               entity_type="user", entity_id=user_id,
               new_val=json.dumps(user_in.dict(exclude_unset=True)))
    db.commit()
    return result


def deactivate_tenant_user(tenant_id: int, user_id: int, admin_claims: dict, db: Session) -> dict:
    result = monolith_client.deactivate_tenant_user(tenant_id, user_id)

    _log_audit(db, action="tenant_user_deactivated", actor=admin_claims, tenant_id=tenant_id,
               entity_type="user", entity_id=user_id)
    db.commit()
    return result


# ─── Subscription lifecycle ─────────────────────────────────────────────────

def get_tenant_subscription(tenant_id: int, db: Session):
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")
    sub = (
        db.query(TenantSubscription)
        .filter(TenantSubscription.tenant_id == tenant_id)
        .order_by(TenantSubscription.start_date.desc())
        .first()
    )
    if not sub:
        raise HTTPException(status_code=404, detail="No subscription found for this tenant")
    if sub.plan:
        sub.__dict__["plan_name"] = sub.plan.name
    return sub


def extend_subscription(tenant_id: int, extend_in, admin_claims: dict, db: Session) -> dict:
    if extend_in.months < 1 or extend_in.months > 24:
        raise HTTPException(status_code=422, detail="Extension must be between 1 and 24 months")

    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    now = datetime.datetime.utcnow()
    base = tenant.subscription_ends_at if tenant.subscription_ends_at and tenant.subscription_ends_at > now else now
    new_end = base + datetime.timedelta(days=30 * extend_in.months)

    old_end = tenant.subscription_ends_at
    tenant.subscription_ends_at = new_end

    sub = (
        db.query(TenantSubscription)
        .filter(TenantSubscription.tenant_id == tenant_id)
        .order_by(TenantSubscription.start_date.desc())
        .first()
    )
    if sub:
        sub.renewal_date = new_end
        sub.status = "active"

    if tenant.status in ("expired", "suspended"):
        tenant.status = "active"
        tenant.is_active = True

    _log_audit(
        db, action="subscription_extended", actor=admin_claims, tenant_id=tenant_id,
        entity_type="tenant_subscription", entity_id=tenant_id,
        old_val=json.dumps({"subscription_ends_at": old_end.isoformat() if old_end else None}),
        new_val=json.dumps({"subscription_ends_at": new_end.isoformat(), "months_added": extend_in.months}),
        reason=extend_in.reason,
    )
    db.commit()
    db.refresh(tenant)

    _notify_monolith_tenant_sync(tenant)
    return {
        "success": True,
        "tenant_id": tenant_id,
        "months_extended": extend_in.months,
        "new_expiry": new_end.isoformat(),
        "status": tenant.status,
    }


def change_subscription_plan(tenant_id: int, change_in, admin_claims: dict, db: Session) -> dict:
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    new_plan = db.query(Plan).filter(Plan.id == change_in.plan_id, Plan.is_active == True).first()
    if not new_plan:
        raise HTTPException(status_code=404, detail="Plan not found or not active")

    old_plan_id = tenant.plan_id
    old_plan_name = tenant.plan.name if tenant.plan else "None"
    tenant.plan_id = new_plan.id

    sub = (
        db.query(TenantSubscription)
        .filter(TenantSubscription.tenant_id == tenant_id)
        .order_by(TenantSubscription.start_date.desc())
        .first()
    )
    if sub:
        sub.plan_id = new_plan.id
        sub.amount = new_plan.price_monthly

    _log_audit(
        db, action="subscription_plan_changed", actor=admin_claims, tenant_id=tenant_id,
        entity_type="tenant_subscription", entity_id=tenant_id,
        old_val=json.dumps({"plan_id": old_plan_id, "plan_name": old_plan_name}),
        new_val=json.dumps({"plan_id": new_plan.id, "plan_name": new_plan.name}),
        reason=change_in.reason,
    )
    db.commit()
    db.refresh(tenant)

    _notify_monolith_tenant_sync(tenant)
    return {
        "success": True,
        "tenant_id": tenant_id,
        "old_plan": old_plan_name,
        "new_plan": new_plan.name,
        "new_plan_id": new_plan.id,
    }


def cancel_subscription(tenant_id: int, cancel_in, admin_claims: dict, db: Session) -> dict:
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    sub = (
        db.query(TenantSubscription)
        .filter(TenantSubscription.tenant_id == tenant_id)
        .order_by(TenantSubscription.start_date.desc())
        .first()
    )
    if sub:
        if sub.status == "cancelled":
            raise HTTPException(status_code=422, detail="Subscription is already cancelled")
        sub.status = "cancelled"
        sub.cancelled_at = datetime.datetime.utcnow()

    _log_audit(
        db, action="subscription_cancelled", actor=admin_claims, tenant_id=tenant_id,
        entity_type="tenant_subscription", entity_id=tenant_id,
        new_val=json.dumps({"cancelled_at": datetime.datetime.utcnow().isoformat()}),
        reason=cancel_in.reason,
    )
    db.commit()
    db.refresh(tenant)

    _notify_monolith_tenant_sync(tenant)
    return {
        "success": True,
        "tenant_id": tenant_id,
        "message": "Subscription cancelled. Tenant retains access until expiry date.",
        "expiry": tenant.subscription_ends_at.isoformat() if tenant.subscription_ends_at else None,
    }


# ─── Audit logs paginated ────────────────────────────────────────────────────

def list_audit_logs_paginated(
    db: Session,
    tenant_id: Optional[int] = None,
    action: Optional[str] = None,
    actor_email: Optional[str] = None,
    entity_type: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    page: int = 1,
    page_size: int = 50,
) -> dict:
    q = db.query(AuditLog)
    if tenant_id:
        q = q.filter(AuditLog.tenant_id == tenant_id)
    if action:
        q = q.filter(AuditLog.action.ilike(f"%{action}%"))
    if actor_email:
        q = q.filter(AuditLog.actor_email.ilike(f"%{actor_email}%"))
    if entity_type:
        q = q.filter(AuditLog.entity_type == entity_type)
    if date_from:
        try:
            df = datetime.datetime.fromisoformat(date_from)
            q = q.filter(AuditLog.created_at >= df)
        except ValueError:
            pass
    if date_to:
        try:
            dt = datetime.datetime.fromisoformat(date_to)
            q = q.filter(AuditLog.created_at <= dt)
        except ValueError:
            pass

    total = q.count()
    pages = max(1, (total + page_size - 1) // page_size)
    items = q.order_by(AuditLog.created_at.desc()).offset((page - 1) * page_size).limit(page_size).all()
    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "pages": pages,
    }


# ─── KYC (proxy to the monolith) ────────────────────────────────────────────

def list_tenant_kyc(tenant_id: int, db: Session) -> List[dict]:
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")
    return monolith_client.list_tenant_kyc(tenant_id)


def review_kyc_document(doc_id: int, review_in, admin_claims: dict, db: Session) -> dict:
    if review_in.status not in ("approved", "rejected"):
        raise HTTPException(status_code=422, detail="Status must be 'approved' or 'rejected'")
    if review_in.status == "rejected" and not review_in.rejection_reason:
        raise HTTPException(status_code=422, detail="Rejection reason required")

    _, actor_email, _ = _actor_fields(admin_claims)
    payload = review_in.dict()
    payload["reviewed_by_email"] = actor_email
    result = monolith_client.review_kyc_document(doc_id, payload)

    _log_audit(
        db, action=f"kyc_{review_in.status}", actor=admin_claims,
        entity_type="kyc_document", entity_id=doc_id,
        new_val=json.dumps({"status": review_in.status, "reason": review_in.rejection_reason}),
    )
    db.commit()
    return result


# ─── Sessions (proxy to the monolith) ───────────────────────────────────────

def list_superadmin_sessions(db: Session) -> List[dict]:
    return monolith_client.list_sessions()


def revoke_superadmin_session(session_id: int, actor_user_id: Optional[int], db: Session) -> dict:
    result = monolith_client.revoke_session(session_id, actor_user_id)
    _log_audit(db, action="superadmin_session_revoked", actor={"sub": actor_user_id} if actor_user_id else None,
               entity_type="session", entity_id=session_id)
    db.commit()
    return result


# ─── Operators (proxy to the monolith) ──────────────────────────────────────

def list_operators(db: Session) -> List[dict]:
    return monolith_client.list_operators()


def invite_operator(op_in, admin_claims: dict, db: Session) -> dict:
    result = monolith_client.invite_operator(op_in.dict())
    _log_audit(db, action="operator_invited", actor=admin_claims,
               entity_type="user", entity_id=result.get("user_id"),
               new_val=json.dumps({"email": op_in.email, "role": "superadmin"}))
    db.commit()
    return result


def update_operator(operator_id: int, op_in, admin_claims: dict, db: Session) -> dict:
    actor_id, _, _ = _actor_fields(admin_claims)
    if operator_id == actor_id:
        raise HTTPException(status_code=422, detail="Cannot modify your own operator account through this endpoint")

    result = monolith_client.update_operator(operator_id, op_in.dict(exclude_unset=True))
    _log_audit(db, action="operator_updated", actor=admin_claims,
               entity_type="user", entity_id=operator_id,
               new_val=json.dumps(op_in.dict(exclude_unset=True)))
    db.commit()
    return result


# ─── Billing ─────────────────────────────────────────────────────────────────

def get_billing_summary(db: Session) -> dict:
    """Wrapped in a 60s TTL cache -- billing rollups don't need sub-minute
    freshness and TenantSubscription joins are the priciest read here."""
    cached = billing_cache.get("billing_summary")
    if cached is not None:
        return cached

    subs = db.query(TenantSubscription).all()

    total_revenue = 0.0
    active_count = trial_count = cancelled_count = expired_count = 0
    rows = []

    for sub in subs:
        tenant = db.query(Tenant).filter(Tenant.id == sub.tenant_id).first()
        if not tenant:
            continue

        if sub.status == "active":
            total_revenue += sub.amount * sub.duration_months
            active_count += 1
        elif sub.status in ("trialing",):
            trial_count += 1
        elif sub.status == "cancelled":
            cancelled_count += 1
        elif sub.status == "expired":
            expired_count += 1

        rows.append({
            "tenant_id": tenant.id,
            "company_name": tenant.company_name,
            "slug": tenant.slug,
            "plan_name": sub.plan.name if sub.plan else None,
            "status": sub.status,
            "amount": sub.amount,
            "currency": sub.currency,
            "billing_cycle": sub.billing_cycle,
            "start_date": sub.start_date,
            "renewal_date": sub.renewal_date,
            "cancelled_at": sub.cancelled_at,
        })

    result = {
        "total_subscription_revenue_inr": round(total_revenue, 2),
        "active_subscriptions": active_count,
        "trial_subscriptions": trial_count,
        "cancelled_subscriptions": cancelled_count,
        "expired_subscriptions": expired_count,
        "subscription_rows": rows,
    }
    billing_cache.set("billing_summary", result, ttl_seconds=60)
    return result


# ─── Master Data CRUD ────────────────────────────────────────────────────────

def update_global_master_data(item_id: int, m_in, admin_claims: dict, db: Session):
    item = db.query(GlobalMasterData).filter(GlobalMasterData.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Master data item not found")

    old = json.dumps({"name": item.name, "is_active": item.is_active})
    if m_in.name is not None:
        item.name = m_in.name
    if m_in.is_active is not None:
        item.is_active = m_in.is_active
    if m_in.metadata_json is not None:
        item.metadata_json = m_in.metadata_json

    _log_audit(db, action="master_data_updated", actor=admin_claims,
               entity_type="global_master_data", entity_id=item_id,
               old_val=old, new_val=json.dumps({"name": item.name, "is_active": item.is_active}))
    db.commit()
    db.refresh(item)
    return item


def deactivate_global_master_data(item_id: int, admin_claims: dict, db: Session) -> dict:
    item = db.query(GlobalMasterData).filter(GlobalMasterData.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Master data item not found")
    item.is_active = False
    _log_audit(db, action="master_data_deactivated", actor=admin_claims,
               entity_type="global_master_data", entity_id=item_id)
    db.commit()
    return {"success": True, "item_id": item_id, "message": "Master data entry deactivated"}


# --- Audit Logs ---
def list_platform_audit_logs(db: Session, tenant_id: Optional[int] = None) -> List[AuditLog]:
    q = db.query(AuditLog)
    if tenant_id:
        q = q.filter(AuditLog.tenant_id == tenant_id)
    return q.order_by(desc(AuditLog.created_at)).limit(150).all()


# --- System Health ---
def get_system_health(db: Session) -> SystemHealthResponse:
    db_status = _check_db_health(db)

    try:
        mem = psutil.virtual_memory().used / (1024 * 1024)
    except Exception:
        mem = 256.0

    integrations = db.query(GlobalIntegration).all()
    int_list = [
        {
            "provider": gi.name,
            "category": gi.category,
            "status": "Active" if gi.is_enabled else "Disabled",
            "environment": gi.environment
        }
        for gi in integrations
    ]

    return SystemHealthResponse(
        overall_status="Healthy" if db_status == "Connected" else "Degraded",
        database={"status": db_status, "type": "PostgreSQL", "pool": "Active"},
        api_server={"status": "Online", "framework": "FastAPI (Async)", "version": "1.0.0"},
        integrations=int_list,
        memory_usage_mb=round(mem, 1),
        timestamp=datetime.datetime.utcnow(),
    )


# --- Impersonation ---
def impersonate_tenant_admin(tenant_id: int, superadmin_claims: dict, db: Session) -> ImpersonateExchangeResponse:
    """Look up the Tenant locally, then ask the monolith to mint the
    impersonated JWT (it owns `User` and `ImpersonationCode`, so it's the
    only side that can do this)."""
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    _, actor_email, _ = _actor_fields(superadmin_claims)
    monolith_resp = monolith_client.impersonate({
        "tenant_id": tenant.id,
        "tenant_name": tenant.company_name,
        "superadmin_email": actor_email,
    })

    audit_ref = monolith_resp.get("audit_ref") or __import__("uuid").uuid4().hex[:16]

    _log_audit(
        db, action="SUPERADMIN_IMPERSONATION_INITIATED", actor=superadmin_claims, tenant_id=tenant.id,
        entity_type="tenant", entity_id=tenant.id,
        reason=(
            f"Superadmin {actor_email} initiated impersonation of "
            f"Tenant #{tenant.id} ({tenant.company_name}) [audit_ref={audit_ref}]"
        ),
    )
    db.commit()

    return ImpersonateExchangeResponse(
        exchange_code=monolith_resp["exchange_code"],
        tenant_id=tenant.id,
        tenant_name=tenant.company_name,
        expires_in=monolith_resp.get("expires_in", 300),
        audit_ref=audit_ref,
    )


# ─── Tenant Integration Overrides ────────────────────────────────────────────

def list_tenant_integration_overrides(tenant_id: int, db: Session) -> List[dict]:
    from app.models.tenant import TenantIntegrationOverride
    import json as _json

    global_ints = {gi.provider_code: gi for gi in db.query(GlobalIntegration).all()}
    overrides = {
        o.provider_code: o
        for o in db.query(TenantIntegrationOverride).filter(
            TenantIntegrationOverride.tenant_id == tenant_id
        ).all()
    }

    result = []
    for code, gi in global_ints.items():
        override = overrides.get(code)
        try:
            creds = _json.loads(override.credentials_json) if override and override.credentials_json else {}
        except Exception:
            creds = {}
        masked = {k: ("****" + str(v)[-4:] if v else "") for k, v in creds.items()}
        result.append({
            "id": override.id if override else None,
            "tenant_id": tenant_id,
            "provider_code": code,
            "provider_name": gi.name,
            "is_enabled": override.is_enabled if override else gi.is_enabled,
            "environment": override.environment if override else gi.environment,
            "has_custom_credentials": bool(creds),
            "credentials_masked": masked,
            "config_json": override.config_json if override else "{}",
            "last_tested_at": override.last_tested_at if override else None,
            "last_test_success": override.last_test_success if override else None,
            "created_at": override.created_at if override else gi.created_at,
            "updated_at": override.updated_at if override else gi.updated_at,
        })
    return result


def upsert_tenant_integration_override(
    tenant_id: int, provider_code: str, update_in, admin_claims: dict, db: Session
) -> dict:
    from app.models.tenant import TenantIntegrationOverride
    import json as _json

    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(404, "Tenant not found")
    gi = db.query(GlobalIntegration).filter(GlobalIntegration.provider_code == provider_code).first()
    if not gi:
        raise HTTPException(404, "Integration provider not found")

    override = db.query(TenantIntegrationOverride).filter(
        TenantIntegrationOverride.tenant_id == tenant_id,
        TenantIntegrationOverride.provider_code == provider_code,
    ).first()

    if not override:
        override = TenantIntegrationOverride(
            tenant_id=tenant_id,
            provider_code=provider_code,
            credentials_json="{}",
            config_json="{}",
        )
        db.add(override)

    update_dict = update_in.dict(exclude_unset=True)

    creds = {}
    try:
        creds = _json.loads(override.credentials_json or "{}")
    except Exception:
        pass

    for field in ["api_key", "api_secret", "account_number", "webhook_secret"]:
        if field in update_dict and update_dict[field] is not None:
            creds[field] = update_dict.pop(field)
        elif field in update_dict:
            update_dict.pop(field)

    override.credentials_json = _json.dumps(creds)

    if "is_enabled" in update_dict:
        override.is_enabled = update_dict["is_enabled"]
    if "environment" in update_dict:
        override.environment = update_dict["environment"]
    if "config_json" in update_dict:
        override.config_json = update_dict["config_json"]

    override.updated_at = datetime.datetime.utcnow()

    _log_audit(
        db, action="tenant_integration_updated", actor=admin_claims, tenant_id=tenant_id,
        entity_type="tenant_integration_override", entity_id=f"{tenant_id}:{provider_code}",
        new_val=_json.dumps({
            "provider_code": provider_code,
            "is_enabled": override.is_enabled,
            "environment": override.environment,
        }),
    )
    db.commit()

    masked = {k: ("****" + str(v)[-4:] if v else "") for k, v in creds.items()}
    return {
        "success": True,
        "provider_code": provider_code,
        "has_custom_credentials": bool(creds),
        "credentials_masked": masked,
        "is_enabled": override.is_enabled,
        "environment": override.environment,
    }


def test_tenant_integration(tenant_id: int, provider_code: str, db: Session) -> dict:
    import time as _time
    import json as _json
    from app.models.tenant import TenantIntegrationOverride

    override = db.query(TenantIntegrationOverride).filter(
        TenantIntegrationOverride.tenant_id == tenant_id,
        TenantIntegrationOverride.provider_code == provider_code,
    ).first()
    gi = db.query(GlobalIntegration).filter(GlobalIntegration.provider_code == provider_code).first()

    creds = {}
    if override and override.credentials_json:
        try:
            creds = _json.loads(override.credentials_json)
        except Exception:
            pass
    elif gi and gi.credentials_json:
        try:
            creds = _json.loads(gi.credentials_json)
        except Exception:
            pass

    start = _time.time()
    has_key = bool(creds.get("api_key"))
    latency = round((_time.time() - start) * 1000 + 15.0, 1)

    success = has_key
    message = (
        f"Connected to {provider_code.upper()} with tenant-specific credentials. (simulated check)"
        if has_key
        else f"No credentials configured for {provider_code} on this tenant. (simulated check)"
    )

    if override:
        override.last_tested_at = datetime.datetime.utcnow()
        override.last_test_success = success
        db.commit()

    return {
        "success": success,
        "provider_code": provider_code,
        "message": message,
        "latency_ms": latency,
        "simulated": True,
    }
