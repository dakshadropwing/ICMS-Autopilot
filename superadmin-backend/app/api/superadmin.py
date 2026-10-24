"""Superadmin routes -- moved from the monolith (backend/app/api/superadmin.py).

Same paths, same request/response shapes as the monolith's version, so the
existing apps/super-admin frontend's API client
(packages/api-client/src/superadmin.ts) keeps working unchanged against the
new base URL.

The only structural difference: every route depends on
`get_current_superadmin_claims` (JWT signature + role check, no DB query)
instead of the monolith's `get_current_user` + `require_superadmin`
(DB-loaded User row).
"""
import hmac
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_current_superadmin_claims
from app.core.rbac import require_permission
from app.middleware import limiter
from app.core.security import decode_access_token
from app.schemas.superadmin import (
    TenantCreate, TenantUpdate, TenantStatusUpdate, TenantOut,
    PlanCreate, PlanUpdate, PlanOut, FeatureFlagUpdate,
    PlatformFeatureCreate, PlatformFeatureUpdate, PlatformFeatureOut,
    GlobalIntegrationOut, GlobalIntegrationUpdate, IntegrationTestRequest, IntegrationTestResponse,
    GlobalMasterDataCreate, GlobalMasterDataOut,
    SuperAdminDashboardStats, SystemHealthResponse,
    ImpersonateExchangeResponse,
    ExpiringTenantOut, AIReminderRequest, AIReminderResponse,
)
from app.services import superadmin_service
from app.services import monolith_client
import app.schemas.superadmin as schemas

router = APIRouter(prefix="/superadmin", tags=["Super Admin Platform"])


# --- Dashboard ---
@router.get("/dashboard", response_model=SuperAdminDashboardStats)
def get_dashboard(
    claims: dict = Depends(require_permission("tenants.view")),
    db: Session = Depends(get_db),
):
    return superadmin_service.get_superadmin_dashboard(db=db)


# --- Tenants ---
@router.get("/tenants", response_model=List[TenantOut])
def list_tenants(
    status: Optional[str] = Query(None),
    claims: dict = Depends(require_permission("tenants.view")),
    db: Session = Depends(get_db),
):
    return superadmin_service.list_tenants(db=db, status_filter=status)


@router.post("/tenants", status_code=status.HTTP_201_CREATED)
@limiter.limit(settings.MUTATION_RATE_LIMIT)
def create_tenant(
    request: Request,
    tenant_in: TenantCreate,
    claims: dict = Depends(require_permission("tenants.create")),
    db: Session = Depends(get_db),
):
    t = superadmin_service.create_tenant(tenant_in=tenant_in, admin_claims=claims, db=db)
    return {
        "success": True,
        "message": f"Tenant '{t.company_name}' successfully created with {tenant_in.subscription_duration_months or 1}-month subscription.",
        "tenant_id": t.id,
        "slug": t.slug,
        "subscription_ends_at": t.subscription_ends_at.isoformat() if t.subscription_ends_at else None,
        "provisioning_status": t.provisioning_status,
    }


@router.get("/tenants/{tenant_id}/provisioning", response_model=schemas.TenantProvisioningOut)
def get_tenant_provisioning(
    tenant_id: int,
    claims: dict = Depends(require_permission("tenants.view")),
    db: Session = Depends(get_db),
):
    return superadmin_service.get_tenant_provisioning(tenant_id=tenant_id, db=db)


@router.post("/tenants/{tenant_id}/provisioning/retry")
@limiter.limit(settings.MUTATION_RATE_LIMIT)
def retry_tenant_provisioning(
    request: Request,
    tenant_id: int,
    claims: dict = Depends(require_permission("tenants.create")),
    db: Session = Depends(get_db),
):
    t = superadmin_service.retry_tenant_provisioning(tenant_id=tenant_id, admin_claims=claims, db=db)
    return {"success": True, "tenant_id": t.id, "provisioning_status": t.provisioning_status,
            "provisioning_error": t.provisioning_error}


@router.get("/tenants/{tenant_id}", response_model=TenantOut)
def get_tenant(
    tenant_id: int,
    claims: dict = Depends(require_permission("tenants.view")),
    db: Session = Depends(get_db),
):
    t = superadmin_service.get_tenant(tenant_id=tenant_id, db=db)

    features = superadmin_service.list_tenant_features(tenant_id=tenant_id, db=db)
    t["features"] = [{"id": f.id, "key": f.feature_key, "enabled": f.is_enabled, "config": f.config} for f in features]
    return t


@router.patch("/tenants/{tenant_id}")
def update_tenant(
    tenant_id: int,
    tenant_in: TenantUpdate,
    claims: dict = Depends(require_permission("tenants.update")),
    db: Session = Depends(get_db),
):
    t = superadmin_service.update_tenant(tenant_id=tenant_id, tenant_in=tenant_in, admin_claims=claims, db=db)
    return {"success": True, "tenant_id": t.id, "company_name": t.company_name, "status": t.status}


@router.post("/tenants/{tenant_id}/status")
def update_tenant_status(
    tenant_id: int,
    status_in: TenantStatusUpdate,
    claims: dict = Depends(require_permission("tenants.suspend")),
    db: Session = Depends(get_db),
):
    t = superadmin_service.update_tenant_status(tenant_id=tenant_id, status_in=status_in, admin_claims=claims, db=db)
    return {"success": True, "tenant_id": t.id, "status": t.status}


@router.delete("/tenants/{tenant_id}")
@limiter.limit(settings.MUTATION_RATE_LIMIT)
def delete_tenant(
    request: Request,
    tenant_id: int,
    claims: dict = Depends(require_permission("tenants.suspend")),
    db: Session = Depends(get_db),
):
    return superadmin_service.delete_tenant(tenant_id=tenant_id, superadmin_claims=claims, db=db)



# --- Features ---
@router.get("/tenants/{tenant_id}/features")
def list_features(
    tenant_id: int,
    claims: dict = Depends(require_permission("features.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.list_tenant_features(tenant_id=tenant_id, db=db)


@router.post("/tenants/{tenant_id}/features")
def update_feature(
    tenant_id: int,
    feat_in: FeatureFlagUpdate,
    claims: dict = Depends(require_permission("features.manage")),
    db: Session = Depends(get_db),
):
    f = superadmin_service.update_tenant_feature(tenant_id=tenant_id, feat_in=feat_in, admin_claims=claims, db=db)
    return {"success": True, "feature_key": f.feature_key, "is_enabled": f.is_enabled, "config": f.config}


@router.post("/tenants/{tenant_id}/features/batch")
def batch_update_features(
    tenant_id: int,
    flags: List[FeatureFlagUpdate],
    claims: dict = Depends(require_permission("features.manage")),
    db: Session = Depends(get_db),
):
    feats = superadmin_service.batch_update_tenant_features(tenant_id=tenant_id, flags=flags, admin_claims=claims, db=db)
    return {
        "success": True,
        "features": [{"feature_key": f.feature_key, "is_enabled": f.is_enabled, "config": f.config} for f in feats]
    }


# --- Plans (Fully Customizable) ---
@router.get("/plans", response_model=List[PlanOut])
def list_plans(
    claims: dict = Depends(require_permission("plans.view")),
    db: Session = Depends(get_db),
):
    return superadmin_service.list_plans(db=db)


@router.post("/plans", response_model=PlanOut, status_code=status.HTTP_201_CREATED)
def create_plan(
    plan_in: PlanCreate,
    claims: dict = Depends(require_permission("plans.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.create_plan(plan_in=plan_in, admin_claims=claims, db=db)


@router.patch("/plans/{plan_id}", response_model=PlanOut)
def update_plan(
    plan_id: int,
    plan_in: PlanUpdate,
    claims: dict = Depends(require_permission("plans.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.update_plan(plan_id=plan_id, plan_in=plan_in, admin_claims=claims, db=db)


@router.delete("/plans/{plan_id}")
def delete_plan(
    plan_id: int,
    claims: dict = Depends(require_permission("plans.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.delete_plan(plan_id=plan_id, admin_claims=claims, db=db)


# --- Platform Feature Catalog (add/remove the feature keys tenants can be
# toggled on/off for -- distinct from /tenants/{id}/features, which toggles
# a specific tenant's flags against this catalog) ---
@router.get("/platform-features", response_model=List[PlatformFeatureOut])
def list_platform_features(
    claims: dict = Depends(require_permission("features.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.list_platform_features(db=db)


@router.post("/platform-features", response_model=PlatformFeatureOut, status_code=status.HTTP_201_CREATED)
@limiter.limit(settings.MUTATION_RATE_LIMIT)
def create_platform_feature(
    request: Request,
    feat_in: PlatformFeatureCreate,
    claims: dict = Depends(require_permission("features.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.create_platform_feature(feat_in=feat_in, admin_claims=claims, db=db)


@router.patch("/platform-features/{feature_id}", response_model=PlatformFeatureOut)
def update_platform_feature(
    feature_id: int,
    feat_in: PlatformFeatureUpdate,
    claims: dict = Depends(require_permission("features.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.update_platform_feature(feature_id=feature_id, feat_in=feat_in, admin_claims=claims, db=db)


@router.delete("/platform-features/{feature_id}")
def delete_platform_feature(
    feature_id: int,
    claims: dict = Depends(require_permission("features.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.delete_platform_feature(feature_id=feature_id, admin_claims=claims, db=db)


# --- Integrations (Dynamic Credentials & Tester) ---
@router.get("/integrations", response_model=List[GlobalIntegrationOut])
def list_integrations(
    claims: dict = Depends(require_permission("integrations.view")),
    db: Session = Depends(get_db),
):
    return superadmin_service.list_global_integrations(db=db)


@router.patch("/integrations/{provider_code}", response_model=GlobalIntegrationOut)
def update_integration(
    provider_code: str,
    gi_in: GlobalIntegrationUpdate,
    claims: dict = Depends(require_permission("integrations.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.update_global_integration(provider_code=provider_code, gi_in=gi_in, admin_claims=claims, db=db)


@router.post("/integrations/{provider_code}/test", response_model=IntegrationTestResponse)
def test_integration(
    provider_code: str,
    test_req: IntegrationTestRequest,
    claims: dict = Depends(require_permission("integrations.manage")),
    db: Session = Depends(get_db),
):
    test_req.provider_code = provider_code
    return superadmin_service.test_integration_connection(test_req=test_req, db=db)


# --- Subscription Expiration & AI Reminders ---
@router.get("/expiring-tenants", response_model=List[ExpiringTenantOut])
def get_expiring_tenants(
    claims: dict = Depends(require_permission("tenants.view")),
    db: Session = Depends(get_db),
):
    dash = superadmin_service.get_superadmin_dashboard(db=db)
    return dash.expiring_tenants


@router.post("/maintenance/check-expirations")
def trigger_expiration_scan(
    claims: dict = Depends(require_permission("maintenance.run")),
    db: Session = Depends(get_db),
):
    return superadmin_service.check_and_lock_expired_tenants(db=db)


@router.post("/reminders/send", response_model=AIReminderResponse)
def send_reminder(
    req: AIReminderRequest,
    claims: dict = Depends(require_permission("maintenance.run")),
    db: Session = Depends(get_db),
):
    return superadmin_service.send_ai_tenant_reminder(req=req, admin_claims=claims, db=db)


# --- Master Data ---
@router.get("/master-data", response_model=List[GlobalMasterDataOut])
def list_master_data(
    category: Optional[str] = Query(None),
    claims: dict = Depends(require_permission("masterdata.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.list_global_master_data(db=db, category=category)


@router.post("/master-data", response_model=GlobalMasterDataOut, status_code=status.HTTP_201_CREATED)
def create_master_data(
    m_in: GlobalMasterDataCreate,
    claims: dict = Depends(require_permission("masterdata.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.create_global_master_data(m_in=m_in, admin_claims=claims, db=db)


# --- Audit Logs ---
@router.get("/audit-logs")
def list_audit_logs(
    tenant_id: Optional[int] = Query(None),
    claims: dict = Depends(require_permission("audit.view")),
    db: Session = Depends(get_db),
):
    logs = superadmin_service.list_platform_audit_logs(db=db, tenant_id=tenant_id)
    return [
        {
            "id": l.id,
            "tenant_id": l.tenant_id,
            "actor_id": l.actor_id,
            "actor_email": l.actor_email,
            "actor_role": l.actor_role,
            "action": l.action,
            "entity_type": l.entity_type,
            "entity_id": l.entity_id,
            "old_value": l.old_value,
            "new_value": l.new_value,
            "reason": l.reason,
            "created_at": l.created_at.isoformat() if l.created_at else None,
        }
        for l in logs
    ]


# --- System Health ---
@router.get("/system-health", response_model=SystemHealthResponse)
def get_system_health(
    request: Request,
    db: Session = Depends(get_db),
):
    health_key = request.headers.get("x-system-health-key")
    if health_key:
        configured_key = getattr(settings, "SYSTEM_HEALTH_KEY", None)
        if not configured_key:
            raise HTTPException(status_code=503, detail="System health key is not configured")
        if hmac.compare_digest(health_key, configured_key):
            return superadmin_service.get_system_health(db=db)

    auth_header = request.headers.get("authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
        payload = decode_access_token(token)
        if payload and payload.get("role") == "superadmin":
            return superadmin_service.get_system_health(db=db)
        raise HTTPException(status_code=403, detail="Superadmin access required")

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication required: provide Super Admin Bearer token or X-System-Health-Key header",
    )


# --- Operational Maintenance Mode ---
@router.get("/maintenance")
def get_maintenance_mode(
    claims: dict = Depends(require_permission("maintenance.run")),
):
    return monolith_client.get_maintenance_mode()


@router.post("/maintenance/toggle")
def toggle_maintenance_mode(
    payload: Dict[str, Any],
    claims: dict = Depends(require_permission("maintenance.run")),
    db: Session = Depends(get_db),
):
    enabled = payload.get("enabled", False)
    if not isinstance(enabled, bool):
        raise HTTPException(status_code=422, detail="enabled must be true or false")
    message = payload.get("message")
    if message is not None:
        message = str(message).strip()
        if len(message) > 500:
            raise HTTPException(status_code=422, detail="The maintenance message must be 500 characters or fewer")
    updated_by = claims.get("email")
    result = monolith_client.set_maintenance_mode(enabled=enabled, message=message, updated_by=updated_by)

    actor_id = claims.get("sub")
    try:
        actor_id = int(actor_id) if actor_id is not None else None
    except (TypeError, ValueError):
        actor_id = None

    import json as _json
    from app.models.audit_log import AuditLog
    import datetime
    db.add(AuditLog(
        tenant_id=None,
        actor_id=actor_id,
        actor_email=updated_by,
        actor_role=claims.get("role", "superadmin"),
        action="maintenance_mode_toggled",
        entity_type="system",
        new_value=_json.dumps({"enabled": enabled, "message": message}),
        created_at=datetime.datetime.utcnow(),
    ))
    db.commit()
    return result


# --- Impersonation ---
@router.post("/impersonate/{tenant_id}", response_model=ImpersonateExchangeResponse)
@limiter.limit(settings.MUTATION_RATE_LIMIT)
def impersonate_tenant(
    request: Request,
    tenant_id: int,
    claims: dict = Depends(require_permission("tenants.impersonate")),
    db: Session = Depends(get_db),
):
    return superadmin_service.impersonate_tenant_admin(
        tenant_id=tenant_id,
        superadmin_claims=claims,
        db=db,
    )


@router.post("/impersonation/end")
def log_impersonation_end(
    payload: Dict[str, Any],
    claims: dict = Depends(require_permission("tenants.impersonate")),
    db: Session = Depends(get_db),
):
    """Record that a super admin has explicitly ended an impersonation session.
    Called by the frontend when the operator clicks 'End session' after returning
    from the tenant admin portal."""
    import datetime as _dt
    from app.models.audit_log import AuditLog
    tenant_id = payload.get("tenant_id")
    audit_ref = payload.get("audit_ref", "")
    actor_email = claims.get("email") or claims.get("sub") or "superadmin"
    actor_id = claims.get("sub")
    try:
        actor_id = int(actor_id) if actor_id is not None else None
    except (TypeError, ValueError):
        actor_id = None

    db.add(AuditLog(
        tenant_id=tenant_id,
        actor_id=actor_id,
        actor_email=actor_email,
        actor_role=claims.get("role", "superadmin"),
        action="SUPERADMIN_IMPERSONATION_ENDED",
        entity_type="tenant",
        entity_id=str(tenant_id) if tenant_id else None,
        reason=f"Superadmin {actor_email} ended impersonation session [audit_ref={audit_ref}]",
        created_at=_dt.datetime.utcnow(),
    ))
    db.commit()
    token_jti = payload.get("token_jti")
    if token_jti:
        superadmin_service.revoke_superadmin_session_by_jti(
            token_jti=str(token_jti), actor_user_id=actor_id, db=db
        )
    return {"success": True, "action": "SUPERADMIN_IMPERSONATION_ENDED", "audit_ref": audit_ref}


# --- Maintenance: scheduled window & IP bypass (stored and enforced by the monolith) ---
def _maintenance_audit(db: Session, claims: dict, action: str, new_value: dict) -> None:
    import datetime as _dt, json as _json
    from app.models.audit_log import AuditLog
    actor_id = claims.get("sub")
    try:
        actor_id = int(actor_id) if actor_id is not None else None
    except (TypeError, ValueError):
        actor_id = None
    db.add(AuditLog(
        actor_id=actor_id, actor_email=claims.get("email") or "superadmin",
        actor_role=claims.get("role", "superadmin"),
        action=action, entity_type="system",
        new_value=_json.dumps(new_value), created_at=_dt.datetime.utcnow(),
    ))
    db.commit()


def _schedule_view(state: dict) -> dict:
    return {
        "start": state.get("scheduled_start"),
        "end": state.get("scheduled_end"),
        "note": state.get("schedule_note") or "",
        "active": bool(state.get("scheduled_active")),
    }


def _parse_utc(value, label: str):
    import datetime as _dt
    if not value:
        return None
    try:
        d = _dt.datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        raise HTTPException(status_code=422, detail=f"{label} is not a valid date and time")
    if d.tzinfo is not None:
        d = d.astimezone(_dt.timezone.utc).replace(tzinfo=None)
    return d


@router.get("/maintenance/scheduled")
def get_maintenance_scheduled(
    claims: dict = Depends(require_permission("maintenance.run")),
):
    return _schedule_view(monolith_client.get_maintenance_mode())


@router.post("/maintenance/scheduled")
def set_maintenance_scheduled(
    payload: Dict[str, Any],
    claims: dict = Depends(require_permission("maintenance.run")),
    db: Session = Depends(get_db),
):
    import datetime as _dt
    start, end = _parse_utc(payload.get("start"), "Start"), _parse_utc(payload.get("end"), "End")
    note = (payload.get("note") or "").strip()
    if len(note) > 300:
        raise HTTPException(status_code=422, detail="The announcement note must be 300 characters or fewer")
    if (start is None) != (end is None):
        raise HTTPException(status_code=422, detail="Set both a start and an end, or clear the window")
    if start and end:
        if end <= start:
            raise HTTPException(status_code=422, detail="End must be after start")
        if end <= _dt.datetime.utcnow():
            raise HTTPException(status_code=422, detail="The window has already ended — choose a future end time")
        if end - start > _dt.timedelta(days=14):
            raise HTTPException(status_code=422, detail="A maintenance window can be at most 14 days long")
    state = monolith_client.set_maintenance_schedule(
        start.isoformat() if start else None, end.isoformat() if end else None, note, claims.get("email"),
    )
    result = _schedule_view(state)
    _maintenance_audit(db, claims, "maintenance_scheduled_updated", result)
    return result


@router.get("/maintenance/ip-bypass")
def get_maintenance_ip_bypass(
    claims: dict = Depends(require_permission("maintenance.run")),
):
    return {"ip_list": monolith_client.get_maintenance_mode().get("bypass_ips", [])}


@router.post("/maintenance/ip-bypass")
def set_maintenance_ip_bypass(
    payload: Dict[str, Any],
    claims: dict = Depends(require_permission("maintenance.run")),
    db: Session = Depends(get_db),
):
    import ipaddress
    ips = payload.get("ip_list", [])
    if not isinstance(ips, list) or not all(isinstance(i, str) for i in ips):
        raise HTTPException(status_code=422, detail="ip_list must be a list of strings")
    cleaned: list = []
    for raw in ips:
        value = raw.strip()
        if not value:
            continue
        try:
            ipaddress.ip_network(value, strict=False)
        except ValueError:
            raise HTTPException(status_code=422, detail=f"'{value}' is not a valid IP address or CIDR range")
        if value not in cleaned:
            cleaned.append(value)
    if len(cleaned) > 50:
        raise HTTPException(status_code=422, detail="At most 50 bypass entries are allowed")
    state = monolith_client.set_maintenance_bypass(cleaned, claims.get("email"))
    result = state.get("bypass_ips", [])
    _maintenance_audit(db, claims, "maintenance_ip_bypass_updated", {"ip_list": result})
    return {"ip_list": result}


# ─── Tenant Users (proxied to the monolith) ─────────────────────────────────

@router.get("/tenants/{tenant_id}/users", response_model=List[schemas.TenantUserOut])
def list_tenant_users(
    tenant_id: int,
    claims: dict = Depends(require_permission("users.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.list_tenant_users(tenant_id=tenant_id, db=db)


@router.post("/tenants/{tenant_id}/users", status_code=status.HTTP_201_CREATED)
def invite_tenant_user(
    tenant_id: int,
    user_in: schemas.TenantUserInvite,
    claims: dict = Depends(require_permission("users.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.invite_tenant_user(
        tenant_id=tenant_id, user_in=user_in, admin_claims=claims, db=db
    )


@router.patch("/tenants/{tenant_id}/users/{user_id}")
def update_tenant_user(
    tenant_id: int,
    user_id: int,
    user_in: schemas.TenantUserUpdate,
    claims: dict = Depends(require_permission("users.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.update_tenant_user(
        tenant_id=tenant_id, user_id=user_id, user_in=user_in, admin_claims=claims, db=db
    )


@router.delete("/tenants/{tenant_id}/users/{user_id}")
def deactivate_tenant_user(
    tenant_id: int,
    user_id: int,
    claims: dict = Depends(require_permission("users.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.deactivate_tenant_user(
        tenant_id=tenant_id, user_id=user_id, admin_claims=claims, db=db
    )


# ─── Subscription lifecycle ──────────────────────────────────────────────────

@router.post("/tenants/{tenant_id}/subscription/extend")
def extend_subscription(
    tenant_id: int,
    extend_in: schemas.SubscriptionExtend,
    claims: dict = Depends(require_permission("subscriptions.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.extend_subscription(
        tenant_id=tenant_id, extend_in=extend_in, admin_claims=claims, db=db
    )


@router.post("/tenants/{tenant_id}/subscription/change-plan")
def change_subscription_plan(
    tenant_id: int,
    change_in: schemas.SubscriptionChangePlan,
    claims: dict = Depends(require_permission("subscriptions.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.change_subscription_plan(
        tenant_id=tenant_id, change_in=change_in, admin_claims=claims, db=db
    )


@router.post("/tenants/{tenant_id}/subscription/cancel")
def cancel_subscription(
    tenant_id: int,
    cancel_in: schemas.SubscriptionCancel,
    claims: dict = Depends(require_permission("subscriptions.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.cancel_subscription(
        tenant_id=tenant_id, cancel_in=cancel_in, admin_claims=claims, db=db
    )


@router.get("/tenants/{tenant_id}/subscription", response_model=schemas.SubscriptionOut)
def get_tenant_subscription(
    tenant_id: int,
    claims: dict = Depends(require_permission("billing.view")),
    db: Session = Depends(get_db),
):
    return superadmin_service.get_tenant_subscription(tenant_id=tenant_id, db=db)


# ─── Audit logs (paginated + filtered) ─────────────────────────────────────

@router.get("/audit-logs/paginated", response_model=schemas.AuditLogPage)
def list_audit_logs_paginated(
    tenant_id: Optional[int] = Query(None),
    action: Optional[str] = Query(None),
    actor_email: Optional[str] = Query(None),
    entity_type: Optional[str] = Query(None),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    claims: dict = Depends(require_permission("audit.view")),
    db: Session = Depends(get_db),
):
    return superadmin_service.list_audit_logs_paginated(
        db=db, tenant_id=tenant_id, action=action, actor_email=actor_email,
        entity_type=entity_type, date_from=date_from, date_to=date_to,
        page=page, page_size=page_size,
    )


# ─── KYC super-admin (proxied to the monolith) ─────────────────────────────

@router.get("/tenants/{tenant_id}/kyc", response_model=List[schemas.KYCDocOut])
def list_tenant_kyc(
    tenant_id: int,
    claims: dict = Depends(require_permission("kyc.review")),
    db: Session = Depends(get_db),
):
    return superadmin_service.list_tenant_kyc(tenant_id=tenant_id, db=db)


@router.get("/kyc/business")
def business_kyc_overview(
    claims: dict = Depends(require_permission("kyc.review")),
):
    """Every agency's business-verification status (one row per tenant)."""
    return monolith_client.list_business_kyc()


@router.get("/tenants/{tenant_id}/business-kyc")
def tenant_business_kyc(
    tenant_id: int,
    claims: dict = Depends(require_permission("kyc.review")),
    db: Session = Depends(get_db),
):
    from app.models.tenant import Tenant
    t = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Tenant not found")
    return {**monolith_client.get_tenant_business_kyc(tenant_id), "tenant_name": t.company_name, "tenant_email": t.email}


@router.post("/kyc/{doc_id}/review")
def review_kyc_document(
    doc_id: int,
    review_in: schemas.KYCReviewIn,
    claims: dict = Depends(require_permission("kyc.review")),
    db: Session = Depends(get_db),
):
    return superadmin_service.review_kyc_document(
        doc_id=doc_id, review_in=review_in, admin_claims=claims, db=db
    )


@router.get("/kyc/{doc_id}/document")
def view_kyc_document(
    doc_id: int,
    request: Request,
    claims: dict = Depends(require_permission("kyc.review")),
):
    """Proxy a KYC document binary from the monolith so the Super Admin browser
    can preview it without a direct route to the monolith."""
    from fastapi.responses import StreamingResponse
    from app.services import monolith_client

    resp = monolith_client.stream_kyc_document(doc_id)
    content_type = resp.headers.get("content-type", "application/octet-stream")
    content_disposition = resp.headers.get("content-disposition", "inline")
    headers = {
        "Content-Disposition": content_disposition,
        "Cross-Origin-Resource-Policy": "cross-origin",
        "Content-Security-Policy": "frame-ancestors *",
    }
    origin = request.headers.get("origin")
    if origin and origin in settings.get_allowed_origins():
        headers["Access-Control-Allow-Origin"] = origin
        headers["Access-Control-Allow-Credentials"] = "true"
        headers["Vary"] = "Origin"
    return StreamingResponse(iter([resp.content]), media_type=content_type, headers=headers)


# ─── Operators / Access Control (proxied to the monolith) ──────────────────

@router.get("/operators", response_model=List[schemas.OperatorOut])
def list_operators(
    claims: dict = Depends(require_permission("operators.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.list_operators(db=db)


@router.post("/operators/invite", status_code=status.HTTP_201_CREATED)
def invite_operator(
    op_in: schemas.OperatorInvite,
    claims: dict = Depends(require_permission("operators.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.invite_operator(op_in=op_in, admin_claims=claims, db=db)


@router.patch("/operators/{operator_id}")
def update_operator(
    operator_id: int,
    op_in: schemas.OperatorRoleUpdate,
    claims: dict = Depends(require_permission("operators.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.update_operator(
        operator_id=operator_id, op_in=op_in, admin_claims=claims, db=db
    )


@router.delete("/operators/{operator_id}")
def delete_operator(
    operator_id: int,
    claims: dict = Depends(require_permission("operators.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.delete_operator(
        operator_id=operator_id, admin_claims=claims, db=db
    )


# ─── Sessions (proxied to the monolith) ─────────────────────────────────────

@router.get("/sessions")
def list_sessions(
    claims: dict = Depends(require_permission("sessions.manage")),
    db: Session = Depends(get_db),
):
    """Signed-in operators, one row per device; the row for the caller's own session is flagged."""
    return superadmin_service.list_superadmin_sessions(db=db, current_sid=claims.get("sid"))


@router.post("/sessions/revoke")
def revoke_sessions(
    payload: Dict[str, Any],
    claims: dict = Depends(require_permission("sessions.manage")),
    db: Session = Depends(get_db),
):
    ids = payload.get("session_ids")
    if not isinstance(ids, list) or not ids or not all(isinstance(i, str) for i in ids):
        raise HTTPException(status_code=422, detail="session_ids must be a non-empty list")
    actor_id = claims.get("sub")
    try:
        actor_id = int(actor_id) if actor_id is not None else None
    except (TypeError, ValueError):
        actor_id = None
    return superadmin_service.revoke_superadmin_sessions(ids, actor_id, db)


@router.delete("/sessions/{session_id}")
def revoke_session(
    session_id: str,
    claims: dict = Depends(require_permission("sessions.manage")),
    db: Session = Depends(get_db),
):
    return revoke_sessions({"session_ids": [session_id]}, claims, db)


@router.post("/sessions/{token_jti}/revoke")
def revoke_session_by_jti(
    token_jti: str,
    claims: dict = Depends(require_permission("sessions.manage")),
    db: Session = Depends(get_db),
):
    actor_id = claims.get("sub")
    try:
        actor_id = int(actor_id) if actor_id is not None else None
    except (TypeError, ValueError):
        actor_id = None
    return superadmin_service.revoke_superadmin_session_by_jti(
        token_jti=token_jti, actor_user_id=actor_id, db=db
    )


# ─── Billing ─────────────────────────────────────────────────────────────────

@router.get("/billing/summary", response_model=schemas.BillingSummaryOut)
def get_billing_summary(
    claims: dict = Depends(require_permission("billing.view")),
    db: Session = Depends(get_db),
):
    return superadmin_service.get_billing_summary(db=db)


# ─── Master Data CRUD ────────────────────────────────────────────────────────

@router.patch("/master-data/{item_id}", response_model=schemas.GlobalMasterDataOut)
def update_master_data(
    item_id: int,
    m_in: schemas.GlobalMasterDataUpdate,
    claims: dict = Depends(require_permission("masterdata.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.update_global_master_data(item_id=item_id, m_in=m_in, admin_claims=claims, db=db)


@router.delete("/master-data/{item_id}")
def deactivate_master_data(
    item_id: int,
    claims: dict = Depends(require_permission("masterdata.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.deactivate_global_master_data(item_id=item_id, admin_claims=claims, db=db)


# ─── Tenant Integration Overrides ────────────────────────────────────────────

@router.get("/tenants/{tenant_id}/integrations")
def list_tenant_integrations(
    tenant_id: int,
    claims: dict = Depends(require_permission("integrations.view")),
    db: Session = Depends(get_db),
):
    return superadmin_service.list_tenant_integration_overrides(tenant_id=tenant_id, db=db)


@router.patch("/tenants/{tenant_id}/integrations/{provider_code}")
def update_tenant_integration(
    tenant_id: int,
    provider_code: str,
    update_in: schemas.TenantIntegrationOverrideUpdate,
    claims: dict = Depends(require_permission("integrations.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.upsert_tenant_integration_override(
        tenant_id=tenant_id, provider_code=provider_code,
        update_in=update_in, admin_claims=claims, db=db,
    )


@router.delete("/tenants/{tenant_id}/integrations/{provider_code}")
def reset_tenant_integration(
    tenant_id: int,
    provider_code: str,
    claims: dict = Depends(require_permission("integrations.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.reset_tenant_integration_override(
        tenant_id=tenant_id, provider_code=provider_code, admin_claims=claims, db=db)


@router.post("/tenants/{tenant_id}/integrations/{provider_code}/test")
def test_tenant_integration(
    tenant_id: int,
    provider_code: str,
    claims: dict = Depends(require_permission("integrations.manage")),
    db: Session = Depends(get_db),
):
    return superadmin_service.test_tenant_integration(
        tenant_id=tenant_id, provider_code=provider_code, db=db
    )


@router.post("/tenants/{tenant_id}/revoke-sessions")
def revoke_tenant_sessions(
    tenant_id: int,
    claims: dict = Depends(require_permission("tenants.update")),
    db: Session = Depends(get_db),
):
    """Force terminate all active sessions and refresh tokens for all users of this tenant."""
    from app.models.tenant import Tenant
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")
    actor_id = claims.get("user_id") or claims.get("sub")
    actor_user_id = int(actor_id) if actor_id and str(actor_id).isdigit() else None
    return monolith_client.revoke_tenant_sessions(tenant_id=tenant_id, actor_user_id=actor_user_id)


@router.get("/tenants/{tenant_id}/export")
def export_tenant_data(
    tenant_id: int,
    claims: dict = Depends(require_permission("tenants.view")),
    db: Session = Depends(get_db),
):
    """Generate and return a complete GDPR / portability data takeout bundle for this tenant."""
    from app.models.tenant import Tenant
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")
    return monolith_client.export_tenant_data(tenant_id=tenant_id)

