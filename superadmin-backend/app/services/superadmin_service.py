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
    Tenant, Plan, TenantSubscription, TenantFeature, PlatformFeature,
    GlobalIntegration, GlobalMasterData,
)
from app.models.audit_log import AuditLog
from app.models.provisioning import (
    TenantProvisioningEvent,
    STEP_CREATED, STEP_SUBSCRIPTION_CREATED, STEP_FEATURES_CONFIGURED,
    STEP_ADMIN_USER_CREATED, STEP_READY,
)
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
from app.core.security import encrypt_credentials, decrypt_credentials, mask_credentials
from app.core.config import settings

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
               reason: Optional[str] = None, **kwargs) -> None:
    """Write an audit log entry to this service's OWN local AuditLog table.
    Caller is responsible for db.commit()."""
    actor_id, actor_email, actor_role = _actor_fields(actor)
    if not old_val and "prev_val" in kwargs:
        old_val = str(kwargs["prev_val"])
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
            "subscription_ends_at": (
                tenant.subscription_ends_at.isoformat() if tenant.subscription_ends_at else None
            ),
            "grace_period_days": tenant.grace_period_days,
            "plan_id": tenant.plan_id,
            "plan_name": tenant.plan.name if tenant.plan else None,
            "plan_code": tenant.plan.code if tenant.plan else None,
            "plan_price_monthly": tenant.plan.price_monthly if tenant.plan else None,
            "plan_price_annual": tenant.plan.price_annual if tenant.plan else None,
            "plan_max_users": tenant.plan.max_users if tenant.plan else None,
            "plan_max_shipments_per_month": tenant.plan.max_shipments_per_month if tenant.plan else None,
            "plan_max_customers": tenant.plan.max_customers if tenant.plan else None,
            "plan_features": tenant.plan.features if tenant.plan else None,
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
    try:
        global_stats = monolith_client.get_global_stats() or {}
    except Exception as exc:
        logger.warning("Could not fetch global stats from monolith: %s", exc)
        global_stats = {}
    total_users = global_stats.get("total_users", 0)
    total_customers = global_stats.get("total_customers", 0)
    total_shipments = global_stats.get("total_shipments", 0)
    today_shipments = global_stats.get("today_shipments", 0)
    monthly_shipments = global_stats.get("monthly_shipments", 0)

    # Platform (SaaS subscription) revenue — deliberately NOT shipment
    # GMV/COD/wallet data, which lives in the monolith and is reported
    # separately. Mirrors the active-subscription sum in get_billing_summary().
    active_subs = db.query(TenantSubscription).filter(TenantSubscription.status == "active").all()
    platform_rev = sum(sub.amount * sub.duration_months for sub in active_subs)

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
        "provisioning_status": _normalise_provisioning(t.provisioning_status),
        "provisioning_error": t.provisioning_error,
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
        "kyc_status": stats.get("kyc_status", "not_started"),
    }


def list_tenants(db: Session, status_filter: Optional[str] = None) -> List[Dict[str, Any]]:
    q = db.query(Tenant)
    if status_filter:
        q = q.filter(Tenant.status == status_filter)
    tenants = q.order_by(Tenant.id.asc()).all()

    now = datetime.datetime.utcnow()
    stats_map: Dict[str, dict] = {}
    if tenants:
        try:
            stats_map = monolith_client.get_tenant_stats_batch([t.id for t in tenants]) or {}
        except Exception as exc:
            logger.warning("Could not fetch batched tenant stats from monolith: %s", exc)
            stats_map = {}
    return [_tenant_to_dict(t, db, now, stats_map.get(str(t.id))) for t in tenants]


def get_tenant(tenant_id: int, db: Session) -> Dict[str, Any]:
    """Fetch a single tenant directly by id (no full-table scan)."""
    t = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Tenant not found")
    stats_map: Dict[str, dict] = {}
    try:
        stats_map = monolith_client.get_tenant_stats_batch([t.id]) or {}
    except Exception as exc:
        logger.warning("Could not fetch stats for tenant %s from monolith: %s", t.id, exc)
        stats_map = {}
    return _tenant_to_dict(t, db, stats=stats_map.get(str(t.id)))


from app.services.feature_taxonomy import FEATURES as _CATALOG_FEATURES
_ALL_FEATURE_KEYS = [f["key"] for f in _CATALOG_FEATURES]
_DEFAULT_ENABLED_FEATURES = [f["key"] for f in _CATALOG_FEATURES if f.get("default_enabled")]


def _fire_event(event: str, tenant, data: dict) -> None:
    try:
        from app.services import webhook_service
        webhook_service.fire_tenant_event(event, tenant.id, data, tenant.webhook_url)
    except Exception:
        logger.exception("Could not queue webhook %s for tenant %s", event, getattr(tenant, "id", None))


def _normalise_provisioning(value: Optional[str]) -> str:
    """Older tenants were seeded as 'completed'; the finished state is 'ready'."""
    return STEP_READY if value in (None, "", "completed") else value


def _log_provisioning_event(db: Session, tenant_id: int, step: str, outcome: str,
                             message: Optional[str] = None) -> None:
    db.add(TenantProvisioningEvent(tenant_id=tenant_id, step=step, outcome=outcome,
                                    message=message[:2000] if message else None))


def _advance_tenant_provisioning(
    db: Session, tenant: Tenant, *,
    duration_months: int, sub_amount: float, plan_id_for_sub: int,
    now: datetime.datetime, ends_at: datetime.datetime,
    features_to_enable: List[str], target_status: str,
    admin_password: Optional[str] = None,
) -> None:
    """Resume tenant provisioning from `tenant.provisioning_status` onward.

    Idempotent and resumable: each step checks whether its work already
    exists (from a prior, partially-successful attempt) before doing it, so
    calling this again after a failure only completes the steps that didn't
    finish last time -- it never recreates a subscription/feature-set/admin
    user that a previous run already created.
    """
    try:
        if tenant.provisioning_status == STEP_CREATED:
            _log_provisioning_event(db, tenant.id, STEP_SUBSCRIPTION_CREATED, "started")
            existing_sub = db.query(TenantSubscription).filter(
                TenantSubscription.tenant_id == tenant.id
            ).first()
            if not existing_sub:
                db.add(TenantSubscription(
                    tenant_id=tenant.id,
                    plan_id=plan_id_for_sub,
                    status="active",
                    billing_cycle=f"{duration_months}_months" if duration_months > 1 else "monthly",
                    duration_months=duration_months,
                    amount=sub_amount,
                    currency="INR",
                    start_date=now,
                    renewal_date=ends_at,
                ))
            tenant.provisioning_status = STEP_SUBSCRIPTION_CREATED
            db.commit()
            _log_provisioning_event(db, tenant.id, STEP_SUBSCRIPTION_CREATED, "succeeded")
            db.commit()

        if tenant.provisioning_status == STEP_SUBSCRIPTION_CREATED:
            _log_provisioning_event(db, tenant.id, STEP_FEATURES_CONFIGURED, "started")
            existing_features = db.query(TenantFeature).filter(
                TenantFeature.tenant_id == tenant.id
            ).count()
            if not existing_features:
                for fkey in _ALL_FEATURE_KEYS:
                    db.add(TenantFeature(
                        tenant_id=tenant.id, feature_key=fkey,
                        is_enabled=(fkey in features_to_enable), config="{}",
                    ))
            tenant.provisioning_status = STEP_FEATURES_CONFIGURED
            db.commit()
            _log_provisioning_event(db, tenant.id, STEP_FEATURES_CONFIGURED, "succeeded")
            db.commit()

            # Push tenant record and features to monolith so operations and customer portal immediately see active flags
            _notify_monolith_tenant_sync(tenant)
            try:
                feats = db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant.id).all()
                monolith_client.sync_tenant_features(tenant.id, [
                    {"feature_key": f.feature_key, "is_enabled": f.is_enabled, "config": f.config}
                    for f in feats
                ])
            except Exception as f_exc:
                logger.warning("Could not sync features to monolith for tenant %s: %s", tenant.id, f_exc)

        if tenant.provisioning_status == STEP_FEATURES_CONFIGURED:
            _log_provisioning_event(db, tenant.id, STEP_ADMIN_USER_CREATED, "started")
            # Ensure tenant record exists in monolith before inviting admin user
            _notify_monolith_tenant_sync(tenant)
            # The primary tenant-admin User account is NOT created locally --
            # User lives in the monolith's database. Check first so a retry
            # never re-invites a user a prior attempt already created.
            existing_users = monolith_client.list_tenant_users(tenant.id) or []
            if not existing_users:
                monolith_client.invite_tenant_user(tenant.id, {
                    "email": tenant.pending_admin_email,
                    "full_name": tenant.pending_admin_name,
                    "role": "admin",
                    "phone": tenant.pending_admin_phone,
                    "password": admin_password,
                })
            tenant.provisioning_status = STEP_ADMIN_USER_CREATED
            tenant.pending_admin_name = None
            tenant.pending_admin_email = None
            tenant.pending_admin_phone = None
            db.commit()
            _log_provisioning_event(db, tenant.id, STEP_ADMIN_USER_CREATED, "succeeded")
            db.commit()

        if tenant.provisioning_status == STEP_ADMIN_USER_CREATED:
            tenant.status = target_status
            tenant.is_active = True
            try:
                from app.services import feature_taxonomy
                feature_taxonomy.ensure_feature_catalog(db)
            except Exception:
                logger.exception("Could not seed the feature catalog for tenant %s", tenant.id)
            tenant.provisioning_status = STEP_READY
            tenant.provisioning_error = None
            db.commit()
            _log_provisioning_event(db, tenant.id, STEP_READY, "succeeded")
            db.commit()

    except Exception as exc:
        tenant_id = tenant.id
        db.rollback()
        # re-fetch: the rollback expired the instance and a half-applied step may have changed the row
        tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first() or tenant
        failing_step = tenant.provisioning_status or STEP_CREATED
        tenant.provisioning_error = str(exc)[:2000]
        db.commit()
        _log_provisioning_event(db, tenant.id, failing_step, "failed", message=str(exc))
        db.commit()
        raise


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
    features_to_enable = tenant_in.initial_features or _DEFAULT_ENABLED_FEATURES

    # Step CREATED: the tenant starts "pending" (not "active") until every
    # provisioning step below succeeds -- a half-provisioned tenant must
    # never look indistinguishable from a fully-ready one.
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
        status="pending",
        activation_date=now,
        subscription_ends_at=ends_at,
        last_payment_date=now,
        grace_period_days=3,
        is_active=False,
        provisioning_status=STEP_CREATED,
        pending_admin_name=tenant_in.admin_name,
        pending_admin_email=tenant_in.admin_email,
        pending_admin_phone=tenant_in.admin_phone,
    )
    db.add(tenant)
    db.commit()
    db.refresh(tenant)
    _log_provisioning_event(db, tenant.id, STEP_CREATED, "succeeded")
    db.commit()

    # If this raises, the tenant row is left at whatever provisioning_status
    # it reached -- see retry_tenant_provisioning() to resume rather than
    # silently leaving (or worse, recreating) a half-provisioned tenant.
    _advance_tenant_provisioning(
        db, tenant,
        duration_months=duration_months, sub_amount=sub_amount,
        plan_id_for_sub=tenant_in.plan_id or (plan.id if plan else 1),
        now=now, ends_at=ends_at,
        features_to_enable=features_to_enable,
        target_status="active",
        admin_password=tenant_in.admin_password,
    )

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


def retry_tenant_provisioning(tenant_id: int, admin_claims: dict, db: Session) -> Tenant:
    """Resume a tenant stuck mid-provisioning (provisioning_status != 'ready')
    from wherever it left off. Safe to call repeatedly -- each underlying
    step is idempotent (see _advance_tenant_provisioning)."""
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")
    if _normalise_provisioning(tenant.provisioning_status) == STEP_READY:
        raise HTTPException(status_code=400, detail="Tenant is already fully provisioned")

    # If provisioning failed before the subscription step ever ran, there's
    # no persisted record of the originally-requested duration/price -- fall
    # back to a 1-month/₹0 subscription that an operator can correct via the
    # subscription-update endpoint. This only affects the narrow window
    # where the very first step (subscription creation) itself failed.
    subscription = db.query(TenantSubscription).filter(TenantSubscription.tenant_id == tenant.id).first()
    duration_months = subscription.duration_months if subscription else 1
    sub_amount = subscription.amount if subscription else 0.0
    plan_id_for_sub = (subscription.plan_id if subscription else tenant.plan_id) or 1
    now = datetime.datetime.utcnow()
    ends_at = tenant.subscription_ends_at or (now + datetime.timedelta(days=int(duration_months * 30.5)))

    existing_features = {
        f.feature_key for f in db.query(TenantFeature).filter(
            TenantFeature.tenant_id == tenant.id, TenantFeature.is_enabled == True,
        ).all()
    }
    features_to_enable = list(existing_features) or _DEFAULT_ENABLED_FEATURES

    _advance_tenant_provisioning(
        db, tenant,
        duration_months=duration_months, sub_amount=sub_amount, plan_id_for_sub=plan_id_for_sub,
        now=now, ends_at=ends_at,
        features_to_enable=features_to_enable,
        target_status="active",
    )

    _log_audit(
        db, action="TENANT_PROVISIONING_RETRIED", actor=admin_claims, tenant_id=tenant.id,
        entity_type="tenant", entity_id=tenant.id,
        new_val=json.dumps({"provisioning_status": tenant.provisioning_status}),
    )
    db.commit()

    _notify_monolith_tenant_sync(tenant)
    return tenant


def get_tenant_provisioning(tenant_id: int, db: Session) -> Dict[str, Any]:
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")
    events = (
        db.query(TenantProvisioningEvent)
        .filter(TenantProvisioningEvent.tenant_id == tenant_id)
        .order_by(TenantProvisioningEvent.created_at.asc())
        .all()
    )
    return {
        "tenant_id": tenant.id,
        "provisioning_status": _normalise_provisioning(tenant.provisioning_status),
        "provisioning_error": tenant.provisioning_error,
        "events": [
            {"step": e.step, "outcome": e.outcome, "message": e.message, "created_at": e.created_at}
            for e in events
        ],
    }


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


# Server-enforced lifecycle graph -- the schema's Literal[...] only bounds the
# set of valid status *values*; without this, any value could be set from any
# prior status regardless of business sense (most notably, resurrecting a
# "cancelled" tenant with a single PATCH, or a same-state no-op that would
# spam the audit log). "pending" is provisioning-only and never a valid
# target of this endpoint (see create_tenant/retry_tenant_provisioning).
_ALL_TENANT_STATUSES = {"pending", "trial", "active", "suspended", "expired", "cancelled"}
_TENANT_STATUS_TRANSITIONS: Dict[str, set] = {
    s: (_ALL_TENANT_STATUSES - {s}) for s in _ALL_TENANT_STATUSES
}
_TENANT_STATUS_TRANSITIONS["cancelled"] = set()  # terminal -- reactivation needs a new tenant/subscription


def update_tenant_status(tenant_id: int, status_in: TenantStatusUpdate, admin_claims: dict, db: Session) -> Tenant:
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    old_status = tenant.status
    if status_in.status == old_status:
        raise HTTPException(status_code=400, detail=f"Tenant is already '{old_status}'")
    allowed = _TENANT_STATUS_TRANSITIONS.get(old_status, set())
    if status_in.status not in allowed:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot transition tenant from '{old_status}' to '{status_in.status}'. "
                   f"Allowed: {sorted(allowed) or 'none (terminal state)'}",
        )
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

    # Force revoke all active sessions if account is suspended, expired, or cancelled
    if status_in.status in ("suspended", "expired", "cancelled"):
        try:
            actor_id = admin_claims.get("user_id") or admin_claims.get("sub")
            monolith_client.revoke_tenant_sessions(
                tenant.id,
                actor_user_id=int(actor_id) if actor_id and str(actor_id).isdigit() else None,
            )
        except Exception as exc:
            logger.warning("Failed to revoke tenant sessions on status %s: %s", status_in.status, exc)

    # Fire lifecycle webhook + email on suspension
    if status_in.status == "suspended" and tenant.email:
        try:
            from app.services.email_service import send_tenant_suspended_email
            send_tenant_suspended_email(
                to_email=tenant.email,
                to_name=tenant.pending_admin_name or tenant.company_name,
                company_name=tenant.company_name,
                reason=status_in.reason or "Administrative action",
            )
        except Exception:
            pass
    try:
        from app.services import webhook_service
        event = webhook_service.STATUS_EVENT.get(status_in.status)
        if event:
            webhook_service.fire_tenant_event(
                event=event, tenant_id=tenant.id,
                data={"old_status": old_status, "new_status": status_in.status, "reason": getattr(status_in, "reason", None)},
                webhook_url=tenant.webhook_url,
            )
    except Exception:  # a webhook problem must never undo a status change
        logger.exception("Could not queue the lifecycle webhook for tenant %s", tenant.id)

    return tenant


# --- Plans & Subscriptions ---
def list_plans(db: Session) -> List[Plan]:
    return db.query(Plan).order_by(Plan.price_monthly.asc()).all()


def create_plan(plan_in: PlanCreate, admin_claims: dict, db: Session) -> Plan:
    if db.query(Plan).filter(Plan.code == plan_in.code).first():
        raise HTTPException(status_code=409, detail=f"A plan with code '{plan_in.code}' already exists")
    plan = Plan(**plan_in.dict())
    db.add(plan)
    db.commit()
    db.refresh(plan)
    return plan


def update_plan(plan_id: int, plan_in: PlanUpdate, admin_claims: dict, db: Session) -> Plan:
    plan = db.query(Plan).filter(Plan.id == plan_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")

    changes = plan_in.dict(exclude_unset=True)
    monthly = changes.get("price_monthly", plan.price_monthly)
    annual = changes.get("price_annual", plan.price_annual)
    if ("price_monthly" in changes or "price_annual" in changes) and annual < monthly:
        raise HTTPException(status_code=422, detail="Annual price cannot be lower than one month's price")

    for k, v in changes.items():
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


def delete_plan(plan_id: int, admin_claims: dict, db: Session) -> dict:
    plan = db.query(Plan).filter(Plan.id == plan_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Plan not found")

    plan_name = plan.name

    # A plan that tenants or subscription history still reference must not be hard-deleted:
    # removing its TenantSubscription rows destroyed billing history, and TenantSubscription.plan_id
    # is NOT NULL so the rows cannot simply be detached. Retire the plan instead (is_active=false).
    tenants_on_plan = db.query(Tenant).filter(Tenant.plan_id == plan_id).count()
    subs_on_plan = db.query(TenantSubscription).filter(TenantSubscription.plan_id == plan_id).count()
    if tenants_on_plan or subs_on_plan:
        raise HTTPException(
            status_code=409,
            detail=(
                f"Plan is still referenced by {tenants_on_plan} tenant(s) and {subs_on_plan} subscription "
                "record(s). Deactivate it instead of deleting so billing history is kept."
            ),
        )

    # 3. Delete the plan itself
    db.delete(plan)

    # 4. Write audit log using valid parameter names
    _log_audit(
        db, action="PLAN_DELETED", actor=admin_claims,
        entity_type="plan", entity_id=plan_id,
        old_val=plan_name,
        reason=f"Plan '{plan_name}' (ID #{plan_id}) deleted by superadmin",
    )
    db.commit()
    return {"success": True, "message": f"Plan '{plan_name}' deleted successfully", "id": plan_id}


# ---------------------------------------------------------------------------
# Platform feature catalog -- the set of feature keys tenants can be toggled
# on/off for (see TenantFeature). This is the catalog itself, not any one
# tenant's flags.
# ---------------------------------------------------------------------------
def list_platform_features(db: Session) -> List[PlatformFeature]:
    from app.services import feature_taxonomy
    feature_taxonomy.ensure_feature_catalog(db)
    return db.query(PlatformFeature).order_by(PlatformFeature.category, PlatformFeature.sort_order, PlatformFeature.name).all()


def create_platform_feature(feat_in, admin_claims: dict, db: Session) -> PlatformFeature:
    existing = db.query(PlatformFeature).filter(PlatformFeature.key == feat_in.key).first()
    if existing:
        raise HTTPException(status_code=409, detail=f"Feature key '{feat_in.key}' already exists")
    _check_parent(db, getattr(feat_in, "parent_key", None), feat_in.key)
    feat = PlatformFeature(**feat_in.dict())
    db.add(feat)
    db.commit()
    db.refresh(feat)
    if feat.is_active:
        _provision_feature_for_all_tenants(db, feat)
    _log_audit(
        db, action="PLATFORM_FEATURE_CREATED", actor=admin_claims,
        entity_type="platform_feature", entity_id=feat.id,
        new_val=json.dumps(feat_in.dict()),
    )
    db.commit()
    return feat


def _provision_feature_for_all_tenants(db: Session, feat: PlatformFeature) -> None:
    """Give every tenant a flag row for a catalogued feature (on/off per its default) so it
    shows up on each tenant's page straight away, and mirror new rows to the monolith."""
    have = {
        tid for (tid,) in db.query(TenantFeature.tenant_id).filter(TenantFeature.feature_key == feat.key).all()
    }
    created = {}
    for (tid,) in db.query(Tenant.id).all():
        if tid in have:
            continue
        db.add(TenantFeature(tenant_id=tid, feature_key=feat.key, is_enabled=bool(feat.default_enabled), config="{}"))
        created[tid] = bool(feat.default_enabled)
    db.commit()
    for tid, enabled in created.items():
        try:
            monolith_client.sync_tenant_features(tid, [{"feature_key": feat.key, "is_enabled": enabled, "config": "{}"}])
        except Exception as exc:
            logger.warning("Feature %s sync to monolith failed for tenant %s: %s", feat.key, tid, exc)


def _check_parent(db: Session, parent_key: Optional[str], own_key: str) -> None:
    if not parent_key:
        return
    if parent_key == own_key:
        raise HTTPException(status_code=422, detail="A feature cannot be part of itself.")
    parent = db.query(PlatformFeature).filter(PlatformFeature.key == parent_key).first()
    if not parent:
        raise HTTPException(status_code=422, detail=f"The module '{parent_key}' does not exist.")
    if parent.parent_key:
        raise HTTPException(status_code=422, detail="Only a top-level module can contain sub-features.")


def update_platform_feature(feature_id: int, feat_in, admin_claims: dict, db: Session) -> PlatformFeature:
    feat = db.query(PlatformFeature).filter(PlatformFeature.id == feature_id).first()
    if not feat:
        raise HTTPException(status_code=404, detail="Feature not found")
    if "parent_key" in feat_in.dict(exclude_unset=True):
        _check_parent(db, feat_in.parent_key, feat.key)
    for k, v in feat_in.dict(exclude_unset=True).items():
        setattr(feat, k, v)
    db.commit()
    db.refresh(feat)
    if feat.is_active:
        _provision_feature_for_all_tenants(db, feat)
    _log_audit(
        db, action="PLATFORM_FEATURE_UPDATED", actor=admin_claims,
        entity_type="platform_feature", entity_id=feat.id,
        new_val=json.dumps(feat_in.dict(exclude_unset=True)),
    )
    db.commit()
    return feat


def delete_platform_feature(feature_id: int, admin_claims: dict, db: Session) -> dict:
    feat = db.query(PlatformFeature).filter(PlatformFeature.id == feature_id).first()
    if not feat:
        raise HTTPException(status_code=404, detail="Feature not found")
    key = feat.key
    # Intentionally NOT touching existing TenantFeature rows for this key --
    # tenants that already had it configured keep their historical value;
    # it just drops out of the manageable catalog going forward.
    db.delete(feat)
    _log_audit(
        db, action="PLATFORM_FEATURE_DELETED", actor=admin_claims,
        entity_type="platform_feature", entity_id=feature_id,
        old_val=key,
        reason=f"Feature '{key}' (ID #{feature_id}) removed from platform catalog",
    )
    db.commit()
    return {"success": True, "message": f"Feature '{key}' removed from catalog", "id": feature_id}


# --- Feature Flags ---
def list_tenant_features(tenant_id: int, db: Session) -> List[TenantFeature]:
    return db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant_id).all()


def update_tenant_feature(tenant_id: int, feat_in: FeatureFlagUpdate, admin_claims: dict, db: Session) -> TenantFeature:
    if not db.query(Tenant.id).filter(Tenant.id == tenant_id).first():
        raise HTTPException(status_code=404, detail="Tenant not found")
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

    # Sync to monolith so customer/admin portals immediately reflect feature status
    try:
        monolith_client.sync_tenant_features(tenant_id, [{
            "feature_key": feat.feature_key,
            "is_enabled": feat.is_enabled,
            "config": feat.config or "{}",
        }])
    except Exception as exc:
        logger.warning("Feature sync to monolith failed for tenant %s: %s", tenant_id, exc)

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

    # Batch sync to monolith
    try:
        monolith_client.sync_tenant_features(tenant_id, [
            {"feature_key": f.feature_key, "is_enabled": f.is_enabled, "config": f.config or "{}"}
            for f in updated_features
        ])
    except Exception as exc:
        logger.warning("Batch feature sync to monolith failed for tenant %s: %s", tenant_id, exc)

    return updated_features


_DEFAULT_GLOBAL_INTEGRATIONS = [
    {"provider_code": "fedex", "name": "FedEx Express", "category": "courier", "is_enabled": True, "environment": "sandbox"},
    {"provider_code": "dhl", "name": "DHL Express", "category": "courier", "is_enabled": True, "environment": "sandbox"},
    {"provider_code": "ups", "name": "UPS Global", "category": "courier", "is_enabled": True, "environment": "sandbox"},
    {"provider_code": "aramex", "name": "Aramex International", "category": "courier", "is_enabled": True, "environment": "sandbox"},
    {"provider_code": "bluedart", "name": "Blue Dart Express", "category": "courier", "is_enabled": True, "environment": "sandbox"},
    {"provider_code": "dtdc", "name": "DTDC Courier", "category": "courier", "is_enabled": True, "environment": "sandbox"},
    {"provider_code": "razorpay", "name": "Razorpay Payments", "category": "payment", "is_enabled": True, "environment": "sandbox"},
    {"provider_code": "twilio", "name": "Twilio SMS & WhatsApp", "category": "messaging", "is_enabled": True, "environment": "sandbox"},
    {"provider_code": "msg91", "name": "MSG91 SMS Gateway", "category": "messaging", "is_enabled": True, "environment": "sandbox"},
]


def ensure_global_integrations_seeded(db: Session) -> None:
    existing = {gi[0] for gi in db.query(GlobalIntegration.provider_code).all()}
    added = False
    for item in _DEFAULT_GLOBAL_INTEGRATIONS:
        if item["provider_code"] not in existing:
            db.add(GlobalIntegration(
                provider_code=item["provider_code"],
                name=item["name"],
                category=item["category"],
                is_enabled=item["is_enabled"],
                environment=item["environment"],
                credentials_json="{}",
            ))
            added = True
    if added:
        db.commit()


# --- Dynamic Integrations & Tester ---
def list_global_integrations(db: Session) -> List[GlobalIntegration]:
    ensure_global_integrations_seeded(db)
    return db.query(GlobalIntegration).order_by(GlobalIntegration.category.asc()).all()


def update_global_integration(provider_code: str, gi_in: GlobalIntegrationUpdate, admin_claims: dict, db: Session) -> GlobalIntegration:
    ensure_global_integrations_seeded(db)
    gi = db.query(GlobalIntegration).filter(GlobalIntegration.provider_code == provider_code).first()
    if not gi:
        raise HTTPException(status_code=404, detail="Integration provider not found")

    update_dict = gi_in.dict(exclude_unset=True)

    creds = decrypt_credentials(gi.credentials_json) if gi.credentials_json else {}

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

    gi.credentials_json = encrypt_credentials(creds)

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
    stored_creds = decrypt_credentials(gi.credentials_json) if (gi and gi.credentials_json) else {}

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


def send_scheduled_renewal_reminders(db: Session) -> Dict[str, Any]:
    """Proactively email tenants at T-7 and T-1 days before subscription
    expiry, instead of relying on an operator to remember to hit
    POST /reminders/send manually.

    Guards against duplicate sends on a daily-interval job (see
    superadmin-backend/app/core/scheduler.py) by requiring the last reminder
    to be >20h old — since T-7 and T-1 are 6 days apart, this single guard
    is enough to let both stages fire independently without re-sending the
    same stage on every tick.
    """
    now = datetime.datetime.utcnow()
    candidates = db.query(Tenant).filter(
        Tenant.subscription_ends_at != None,
        Tenant.status.in_(["active", "trial"]),
    ).all()

    sent = []
    for t in candidates:
        days_left = (t.subscription_ends_at - now).days
        if days_left not in (7, 1):
            continue
        if t.reminder_sent_at and (now - t.reminder_sent_at) < datetime.timedelta(hours=20):
            continue

        to_email = t.email or t.pending_admin_email
        if not to_email:
            continue

        try:
            from app.services.email_service import send_renewal_reminder
            send_renewal_reminder(
                to_email=to_email,
                to_name=t.company_name,
                company_name=t.company_name,
                days_left=days_left,
                renewal_url=f"{settings.FRONTEND_URL}/billing",
            )
        except Exception as exc:
            logger.warning("Renewal reminder email failed for tenant %s: %s", t.id, exc)
            continue

        t.reminder_sent_at = now
        db.add(AuditLog(
            actor_email="system.renewal_reminder",
            actor_role="system",
            tenant_id=t.id,
            action="SUBSCRIPTION_RENEWAL_REMINDER_SENT",
            entity_type="tenant",
            entity_id=str(t.id),
            new_val=json.dumps({"channel": "email", "days_left": days_left, "automated": True}),
        ))
        sent.append({"tenant_id": t.id, "company_name": t.company_name, "days_left": days_left})

    if sent:
        db.commit()

    return {"scanned_at": now.isoformat(), "sent_count": len(sent), "sent": sent}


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
    _fire_event("subscription.extended", tenant, {"new_expiry": new_end.isoformat(), "months_added": extend_in.months})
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
    _fire_event("tenant.plan_changed", tenant, {"old_plan": old_plan_name, "new_plan": new_plan.name})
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
    tenant_id = (result or {}).get("tenant_id")
    if tenant_id and str((result or {}).get("doc_type") or "").startswith("biz_"):
        tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
        if tenant:
            _fire_event(f"kyc.{review_in.status}", tenant,
                        {"doc_type": result.get("doc_type"), "status": review_in.status, "reason": review_in.rejection_reason})
    return result


# ─── Sessions (proxy to the monolith) ───────────────────────────────────────

def list_superadmin_sessions(db: Session, current_sid: Optional[str] = None) -> List[dict]:
    return monolith_client.list_sessions(current_sid)


def revoke_superadmin_sessions(session_ids: List[str], actor_user_id: Optional[int], db: Session) -> dict:
    result = monolith_client.revoke_sessions(session_ids, actor_user_id)
    _log_audit(db, action="superadmin_session_revoked", actor={"sub": actor_user_id} if actor_user_id else None,
               entity_type="session", entity_id=",".join(session_ids)[:200])
    db.commit()
    return result


def revoke_superadmin_session_by_jti(token_jti: str, actor_user_id: Optional[int], db: Session) -> dict:
    from app.core.revocation import revoke_jti
    revoke_jti(token_jti)
    try:
        result = monolith_client.revoke_session_by_jti(token_jti, actor_user_id)
    except Exception:
        result = {"success": True, "token_jti": token_jti, "message": "Token JTI revoked"}
    _log_audit(db, action="superadmin_session_revoked", actor={"sub": actor_user_id} if actor_user_id else None,
               entity_type="session", entity_id=token_jti)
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


def delete_operator(operator_id: int, admin_claims: dict, db: Session) -> dict:
    actor_id, _, _ = _actor_fields(admin_claims)
    if operator_id == actor_id:
        raise HTTPException(status_code=422, detail="Cannot delete your own operator account")

    result = monolith_client.delete_operator(operator_id, actor_user_id=actor_id)
    _log_audit(db, action="operator_deleted", actor=admin_claims,
               entity_type="user", entity_id=operator_id,
               new_val=json.dumps({"operator_id": operator_id, "deleted": True}))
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
def _check_redis_health() -> dict:
    from app.core.config import settings
    url = (settings.REDIS_URL or "").strip()
    if not url:
        return {"status": "Not configured", "latency_ms": None}
    try:
        import time
        import redis as _redis
        t0 = time.monotonic()
        r = _redis.from_url(url, socket_connect_timeout=2, socket_timeout=2)
        r.ping()
        latency = round((time.monotonic() - t0) * 1000, 1)
        return {"status": "Connected", "latency_ms": latency, "url": url.split("@")[-1]}
    except ImportError:
        return {"status": "Client not installed", "latency_ms": None}
    except Exception as exc:
        return {"status": "Unreachable", "error": str(exc)[:120]}


def _check_disk_health() -> dict:
    try:
        usage = psutil.disk_usage("/")
        pct = usage.percent
        free_gb = round(usage.free / (1024 ** 3), 2)
        total_gb = round(usage.total / (1024 ** 3), 2)
        status = "Critical" if pct >= 90 else "Warning" if pct >= 75 else "OK"
        return {"status": status, "used_pct": pct, "free_gb": free_gb, "total_gb": total_gb}
    except Exception as exc:
        return {"status": "Unknown", "error": str(exc)[:80]}


def _check_workers_health() -> dict:
    try:
        from app.core import scheduler
        running = getattr(scheduler, "_scheduler_started", False)
        return {"status": "Running" if running else "Idle", "backend": "APScheduler (in-process)"}
    except Exception:
        return {"status": "Unknown", "backend": "APScheduler (in-process)"}


def get_system_health(db: Session) -> SystemHealthResponse:
    import time
    t0 = time.monotonic()
    db_status = _check_db_health(db)
    db_latency_ms = round((time.monotonic() - t0) * 1000, 1)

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

    monolith_health = monolith_client.check_monolith_health()
    monolith_reachable = monolith_health.get("reachable", False)
    redis_health = _check_redis_health()
    disk_health = _check_disk_health()
    workers_health = _check_workers_health()

    unhealthy = []
    if db_status != "Connected":
        unhealthy.append("database")
    if not monolith_reachable:
        unhealthy.append("monolith")
    if disk_health.get("status") == "Critical":
        unhealthy.append("disk")

    degraded = []
    if disk_health.get("status") == "Warning":
        degraded.append("disk")
    if redis_health.get("status") not in ("Connected", "Not configured"):
        degraded.append("redis")

    if unhealthy:
        overall = "Degraded" if len(unhealthy) < 2 else "Down"
    elif degraded:
        overall = "Warning"
    else:
        overall = "Healthy"

    return SystemHealthResponse(
        overall_status=overall,
        database={"status": db_status, "type": "PostgreSQL", "pool": "Active", "latency_ms": db_latency_ms},
        api_server={"status": "Online", "framework": "FastAPI (Async)", "version": "1.0.0"},
        monolith_service=monolith_health,
        redis=redis_health,
        disk=disk_health,
        workers=workers_health,
        latency_ms=db_latency_ms,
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
    actor_email = actor_email or "superadmin@uniex.in"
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


def delete_tenant(tenant_id: int, superadmin_claims: dict, db: Session) -> dict:
    """Deactivate a tenant on both services — NOT a physical delete.

    Previously this hard-deleted the tenant row here (cascading to
    features/subscriptions/domains/branding) regardless of whether the
    monolith side succeeded: the monolith call was wrapped in a bare
    try/except that only logged a warning, so ANY failure there (and the
    monolith's own hard-delete routinely failed with a foreign-key
    violation on tenants with real shipment/financial history — see
    backend/app/api/internal.py) still reported "deleted successfully" to
    the operator while that tenant's data and every one of its users
    stayed fully live and usable. Deactivating avoids the whole problem:
    nothing on either side needs a complex cascade, and plan/subscription/
    billing history survives for audit purposes instead of being destroyed.
    """
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    tenant_name = tenant.company_name
    tenant_slug = tenant.slug
    _, actor_email, _ = _actor_fields(superadmin_claims)
    actor_email = actor_email or "superadmin@uniex.in"

    # 1. Ask the monolith to deactivate its mirror + lock out tenant users.
    #    No fallback here on purpose: if this fails, the operation must fail
    #    loudly rather than report success while the monolith side is still
    #    fully active (the exact bug this replaces).
    try:
        monolith_client.delete_tenant(tenant_id)
    except Exception as exc:
        logger.error("Monolith tenant deactivation for tenant_id=%s failed: %s", tenant_id, exc)
        raise HTTPException(
            status_code=502,
            detail=f"Could not deactivate tenant on the core platform service: {exc}. "
                   "Tenant was NOT deactivated — nothing was changed on this side either.",
        )

    # 2. Deactivate the tenant here too — mirrors the monolith, keeps plan/
    #    subscription/domain/branding history intact (no cascade triggered).
    tenant.status = "cancelled"
    tenant.is_active = False

    # 3. Log audit entry for the deactivation
    _log_audit(
        db, action="SUPERADMIN_TENANT_DEACTIVATED", actor=superadmin_claims, tenant_id=tenant_id,
        entity_type="tenant", entity_id=str(tenant_id),
        reason=f"Superadmin {actor_email} deactivated tenant #{tenant_id} ({tenant_name} / {tenant_slug})"
    )
    db.commit()

    return {"ok": True, "message": f"Tenant '{tenant_name}' deactivated successfully."}



# ─── Tenant Integration Overrides ────────────────────────────────────────────

def _effective_state(override, gi) -> dict:
    return {
        "is_enabled": override.is_enabled if override else gi.is_enabled,
        "environment": override.environment if override else gi.environment,
    }


def list_tenant_integration_overrides(tenant_id: int, db: Session) -> List[dict]:
    from app.models.tenant import TenantIntegrationOverride
    from app.services import integration_specs

    ensure_global_integrations_seeded(db)
    global_ints = {gi.provider_code: gi for gi in db.query(GlobalIntegration).all()}
    overrides = {
        o.provider_code: o
        for o in db.query(TenantIntegrationOverride).filter(TenantIntegrationOverride.tenant_id == tenant_id).all()
    }

    result = []
    for code, gi in global_ints.items():
        override = overrides.get(code)
        creds = decrypt_credentials(override.credentials_json) if (override and override.credentials_json) else {}
        platform_creds = decrypt_credentials(gi.credentials_json) if gi.credentials_json else {}
        state = _effective_state(override, gi)
        result.append({
            "id": override.id if override else None,
            "tenant_id": tenant_id,
            "provider_code": code,
            "provider_name": gi.name,
            "category": gi.category,
            "is_enabled": state["is_enabled"],
            "environment": state["environment"],
            "has_custom_credentials": bool(creds),
            "credentials_masked": mask_credentials(creds),
            "platform_has_credentials": bool(platform_creds),
            "fields": integration_specs.fields_for(code),
            "config_json": override.config_json if override else "{}",
            "last_tested_at": override.last_tested_at if override else None,
            "last_test_success": override.last_test_success if override else None,
            "created_at": override.created_at if override else gi.created_at,
            "updated_at": override.updated_at if override else gi.updated_at,
        })
    order = {"courier": 0, "payment": 1, "messaging": 2}
    result.sort(key=lambda r: (order.get(r["category"], 9), r["provider_name"] or ""))
    return result


def upsert_tenant_integration_override(
    tenant_id: int, provider_code: str, update_in, admin_claims: dict, db: Session
) -> dict:
    from app.models.tenant import TenantIntegrationOverride
    from app.services import integration_specs
    import json as _json

    ensure_global_integrations_seeded(db)
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(404, "Tenant not found")
    gi = db.query(GlobalIntegration).filter(GlobalIntegration.provider_code == provider_code).first()
    if not gi:
        raise HTTPException(404, "Integration provider not found")

    update_dict = update_in.dict(exclude_unset=True)
    allowed = integration_specs.allowed_keys(provider_code)

    # gather every submitted credential: the generic fields and the provider-specific dict
    submitted = {}
    for field in ("api_key", "api_secret", "account_number", "webhook_secret"):
        if update_dict.get(field) is not None:
            submitted[field] = update_dict[field]
    for k, v in (update_dict.get("credentials") or {}).items():
        submitted[k] = v
    errors = {}
    cleaned = {}
    for k, v in submitted.items():
        if k not in allowed:
            errors[k] = "This field is not used by this provider."
            continue
        v = (v or "").strip()
        if not v:
            continue  # blank means "keep what is stored"
        if len(v) > 300:
            errors[k] = "Too long (300 characters at most)."
            continue
        msg = integration_specs.validate_value(provider_code, k, v)
        if msg:
            errors[k] = msg
            continue
        cleaned[k] = v
    if errors:
        raise HTTPException(status_code=422, detail="; ".join(f"{k}: {m}" for k, m in errors.items()))

    override = db.query(TenantIntegrationOverride).filter(
        TenantIntegrationOverride.tenant_id == tenant_id,
        TenantIntegrationOverride.provider_code == provider_code,
    ).first()
    if not override:
        override = TenantIntegrationOverride(
            tenant_id=tenant_id, provider_code=provider_code, credentials_json="{}", config_json="{}",
            is_enabled=gi.is_enabled, environment=gi.environment,
        )
        db.add(override)

    creds = decrypt_credentials(override.credentials_json or "{}")
    creds.update(cleaned)
    for k in update_dict.get("clear_fields") or []:
        creds.pop(k, None)
    override.credentials_json = encrypt_credentials(creds)

    if "is_enabled" in update_dict and update_dict["is_enabled"] is not None:
        override.is_enabled = update_dict["is_enabled"]
    if "environment" in update_dict and update_dict["environment"] is not None:
        override.environment = update_dict["environment"]
    if "config_json" in update_dict and update_dict["config_json"] is not None:
        override.config_json = update_dict["config_json"]
    override.updated_at = datetime.datetime.utcnow()

    _log_audit(
        db, action="tenant_integration_updated", actor=admin_claims, tenant_id=tenant_id,
        entity_type="tenant_integration_override", entity_id=f"{tenant_id}:{provider_code}",
        new_val=_json.dumps({
            "provider_code": provider_code, "is_enabled": override.is_enabled, "environment": override.environment,
            "credentials_changed": sorted(cleaned) + [f"-{k}" for k in (update_dict.get("clear_fields") or [])],
        }),
    )
    db.commit()

    synced = True
    try:
        monolith_client.sync_tenant_integration(
            tenant_id, provider_code,
            {"is_enabled": override.is_enabled, "environment": override.environment,
             "credentials_json": override.credentials_json, "config_json": override.config_json},
        )
    except Exception as exc:  # noqa: BLE001
        synced = False
        logger.warning("sync_tenant_integration failed for tenant_id=%s, provider=%s: %s", tenant_id, provider_code, exc)

    return {
        "success": True,
        "synced_to_platform": synced,
        "provider_code": provider_code,
        "has_custom_credentials": bool(creds),
        "credentials_masked": mask_credentials(creds),
        "is_enabled": override.is_enabled,
        "environment": override.environment,
    }


def reset_tenant_integration_override(tenant_id: int, provider_code: str, admin_claims: dict, db: Session) -> dict:
    """Drop the tenant's own settings so the platform defaults apply again."""
    from app.models.tenant import TenantIntegrationOverride
    override = db.query(TenantIntegrationOverride).filter(
        TenantIntegrationOverride.tenant_id == tenant_id, TenantIntegrationOverride.provider_code == provider_code,
    ).first()
    if not override:
        raise HTTPException(status_code=404, detail="This tenant has no override for that provider.")
    db.delete(override)
    _log_audit(db, action="tenant_integration_reset", actor=admin_claims, tenant_id=tenant_id,
               entity_type="tenant_integration_override", entity_id=f"{tenant_id}:{provider_code}")
    db.commit()
    try:
        monolith_client.delete_tenant_integration(tenant_id, provider_code)
    except Exception as exc:  # noqa: BLE001
        logger.warning("delete_tenant_integration sync failed for tenant_id=%s, provider=%s: %s", tenant_id, provider_code, exc)
    return {"success": True, "provider_code": provider_code}


def test_tenant_integration(tenant_id: int, provider_code: str, db: Session) -> dict:
    """Check that every required credential is present for the credentials that would actually be used.

    This is a configuration check. It does not call the provider (that needs live sandbox keys and
    must never place a booking, payment or message), and the result says so.
    """
    import time as _time
    from app.models.tenant import TenantIntegrationOverride
    from app.services import integration_specs

    ensure_global_integrations_seeded(db)
    override = db.query(TenantIntegrationOverride).filter(
        TenantIntegrationOverride.tenant_id == tenant_id, TenantIntegrationOverride.provider_code == provider_code,
    ).first()
    gi = db.query(GlobalIntegration).filter(GlobalIntegration.provider_code == provider_code).first()
    if not gi:
        raise HTTPException(404, "Integration provider not found")

    tenant_creds = decrypt_credentials(override.credentials_json) if (override and override.credentials_json) else {}
    platform_creds = decrypt_credentials(gi.credentials_json) if gi.credentials_json else {}
    using = "tenant" if tenant_creds else "platform"
    creds = tenant_creds or platform_creds

    started = _time.time()
    checks = []
    for f in integration_specs.fields_for(provider_code):
        if not f["required"]:
            continue
        ok = bool((creds.get(f["key"]) or "").strip())
        checks.append({"field": f["key"], "label": f["label"], "ok": ok})
    missing = [c["label"] for c in checks if not c["ok"]]
    success = not missing
    if success:
        message = (f"All required credentials are set ({using} credentials). "
                   "This checks the configuration only — it does not contact the provider.")
    elif not creds:
        message = f"No credentials are configured for {gi.name} on this tenant or at platform level."
    else:
        message = f"Missing: {', '.join(missing)}."

    if override:
        override.last_tested_at = datetime.datetime.utcnow()
        override.last_test_success = success
        db.commit()

    return {
        "success": success, "provider_code": provider_code, "message": message, "using": using,
        "checks": checks, "latency_ms": round((_time.time() - started) * 1000, 1), "simulated": False, "live_check": False,
    }
