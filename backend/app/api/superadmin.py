from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_current_user
from app.core.tenant import require_superadmin
from app.models.user import User
from app.schemas.superadmin import (
    TenantCreate, TenantUpdate, TenantStatusUpdate,
    PlanCreate, PlanUpdate, PlanOut, FeatureFlagUpdate,
    GlobalIntegrationOut, GlobalIntegrationUpdate, IntegrationTestRequest, IntegrationTestResponse,
    GlobalMasterDataCreate, GlobalMasterDataOut,
    SuperAdminDashboardStats, SystemHealthResponse, ImpersonateResponse,
    ImpersonateExchangeResponse,
    ExpiringTenantOut, AIReminderRequest, AIReminderResponse
)
from app.services import superadmin_service

router = APIRouter(prefix="/superadmin", tags=["Super Admin Platform"])


# --- Dashboard ---
@router.get("/dashboard", response_model=SuperAdminDashboardStats)
def get_dashboard(
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    return superadmin_service.get_superadmin_dashboard(db=db)


# --- Tenants ---
@router.get("/tenants")
def list_tenants(
    status: Optional[str] = Query(None),
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    return superadmin_service.list_tenants(db=db, status_filter=status)


@router.post("/tenants", status_code=status.HTTP_201_CREATED)
def create_tenant(
    tenant_in: TenantCreate,
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    t = superadmin_service.create_tenant(tenant_in=tenant_in, admin_user=superadmin, db=db)
    return {
        "success": True,
        "message": f"Tenant '{t.company_name}' successfully created with {tenant_in.subscription_duration_months or 1}-month subscription.",
        "tenant_id": t.id,
        "slug": t.slug,
        "subscription_ends_at": t.subscription_ends_at.isoformat() if t.subscription_ends_at else None,
    }


@router.get("/tenants/{tenant_id}")
def get_tenant(
    tenant_id: int,
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    tenants = superadmin_service.list_tenants(db=db)
    t = next((item for item in tenants if item["id"] == tenant_id), None)
    if not t:
        raise HTTPException(status_code=404, detail="Tenant not found")
    
    features = superadmin_service.list_tenant_features(tenant_id=tenant_id, db=db)
    t["features"] = [{"id": f.id, "key": f.feature_key, "enabled": f.is_enabled, "config": f.config} for f in features]
    return t


@router.patch("/tenants/{tenant_id}")
def update_tenant(
    tenant_id: int,
    tenant_in: TenantUpdate,
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    t = superadmin_service.update_tenant(tenant_id=tenant_id, tenant_in=tenant_in, admin_user=superadmin, db=db)
    return {"success": True, "tenant_id": t.id, "company_name": t.company_name, "status": t.status}


@router.post("/tenants/{tenant_id}/status")
def update_tenant_status(
    tenant_id: int,
    status_in: TenantStatusUpdate,
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    t = superadmin_service.update_tenant_status(tenant_id=tenant_id, status_in=status_in, admin_user=superadmin, db=db)
    return {"success": True, "tenant_id": t.id, "status": t.status}


# --- Features ---
@router.get("/tenants/{tenant_id}/features")
def list_features(
    tenant_id: int,
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    return superadmin_service.list_tenant_features(tenant_id=tenant_id, db=db)


@router.post("/tenants/{tenant_id}/features")
def update_feature(
    tenant_id: int,
    feat_in: FeatureFlagUpdate,
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    f = superadmin_service.update_tenant_feature(tenant_id=tenant_id, feat_in=feat_in, admin_user=superadmin, db=db)
    return {"success": True, "feature_key": f.feature_key, "is_enabled": f.is_enabled, "config": f.config}


@router.post("/tenants/{tenant_id}/features/batch")
def batch_update_features(
    tenant_id: int,
    flags: List[FeatureFlagUpdate],
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    feats = superadmin_service.batch_update_tenant_features(tenant_id=tenant_id, flags=flags, admin_user=superadmin, db=db)
    return {
        "success": True,
        "features": [{"feature_key": f.feature_key, "is_enabled": f.is_enabled, "config": f.config} for f in feats]
    }


# --- Plans (Fully Customizable) ---
@router.get("/plans", response_model=List[PlanOut])
def list_plans(
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    return superadmin_service.list_plans(db=db)


@router.post("/plans", response_model=PlanOut, status_code=status.HTTP_201_CREATED)
def create_plan(
    plan_in: PlanCreate,
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    return superadmin_service.create_plan(plan_in=plan_in, admin_user=superadmin, db=db)


@router.patch("/plans/{plan_id}", response_model=PlanOut)
def update_plan(
    plan_id: int,
    plan_in: PlanUpdate,
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    return superadmin_service.update_plan(plan_id=plan_id, plan_in=plan_in, admin_user=superadmin, db=db)


# --- Integrations (Dynamic Credentials & Tester) ---
@router.get("/integrations", response_model=List[GlobalIntegrationOut])
def list_integrations(
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    return superadmin_service.list_global_integrations(db=db)


@router.patch("/integrations/{provider_code}", response_model=GlobalIntegrationOut)
def update_integration(
    provider_code: str,
    gi_in: GlobalIntegrationUpdate,
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    return superadmin_service.update_global_integration(provider_code=provider_code, gi_in=gi_in, admin_user=superadmin, db=db)


@router.post("/integrations/{provider_code}/test", response_model=IntegrationTestResponse)
def test_integration(
    provider_code: str,
    test_req: IntegrationTestRequest,
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    test_req.provider_code = provider_code
    return superadmin_service.test_integration_connection(test_req=test_req, db=db)


# --- Subscription Expiration & AI Reminders ---
@router.get("/expiring-tenants", response_model=List[ExpiringTenantOut])
def get_expiring_tenants(
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    dash = superadmin_service.get_superadmin_dashboard(db=db)
    return dash.expiring_tenants


@router.post("/maintenance/check-expirations")
def trigger_expiration_scan(
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    return superadmin_service.check_and_lock_expired_tenants(db=db)


@router.post("/reminders/send", response_model=AIReminderResponse)
def send_reminder(
    req: AIReminderRequest,
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    return superadmin_service.send_ai_tenant_reminder(req=req, admin_user=superadmin, db=db)


# --- Master Data ---
@router.get("/master-data", response_model=List[GlobalMasterDataOut])
def list_master_data(
    category: Optional[str] = Query(None),
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    return superadmin_service.list_global_master_data(db=db, category=category)


@router.post("/master-data", response_model=GlobalMasterDataOut, status_code=status.HTTP_201_CREATED)
def create_master_data(
    m_in: GlobalMasterDataCreate,
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    return superadmin_service.create_global_master_data(m_in=m_in, admin_user=superadmin, db=db)


# --- Audit Logs ---
@router.get("/audit-logs")
def list_audit_logs(
    tenant_id: Optional[int] = Query(None),
    superadmin: User = Depends(require_superadmin),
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
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    return superadmin_service.get_system_health(db=db)


# --- Impersonation ---
@router.post("/impersonate/{tenant_id}", response_model=ImpersonateExchangeResponse)
def impersonate_tenant(
    tenant_id: int,
    superadmin: User = Depends(require_superadmin),
    db: Session = Depends(get_db),
):
    return superadmin_service.impersonate_tenant_admin(
        tenant_id=tenant_id,
        superadmin_user=superadmin,
        db=db,
    )
