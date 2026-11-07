"""Usage metering API — internal endpoint for the monolith to push counters,
plus a superadmin read endpoint and quota-check helper.

The monolith calls POST /internal/usage/increment to record each shipment,
customer creation, or user add. The superadmin reads GET /superadmin/usage
to see per-tenant consumption vs. plan limits.
"""
import datetime
import hmac
import logging
import re
from typing import List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.core.config import settings
from app.core.deps import get_db
from app.core.rbac import require_permission
from app.models.usage import TenantUsage
from app.models.tenant import Tenant, Plan
from app.services import monolith_client

_log = logging.getLogger(__name__)

router = APIRouter(tags=["Usage Metering"])


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class UsageIncrementIn(BaseModel):
    tenant_id: int
    metric: str   # source-data and request/delivery usage metrics
    delta: int = 1


class TenantUsageOut(BaseModel):
    tenant_id: int
    company_name: str
    plan_name: str
    month_key: str
    shipments_used: int
    shipments_total: int = 0
    shipments_limit: int
    customers_used: int
    customers_limit: int
    users_used: int
    users_limit: int
    api_requests_used: int = 0
    tracking_queries_used: int = 0
    sms_notifications_used: int = 0
    whatsapp_notifications_used: int = 0


# ---------------------------------------------------------------------------
# Internal endpoint (monolith → superadmin service)
# ---------------------------------------------------------------------------

@router.post("/internal/usage/increment", include_in_schema=False)
def increment_usage(
    body: UsageIncrementIn,
    x_internal_secret: str = Header(..., alias="X-Internal-Secret"),
    db: Session = Depends(get_db),
):
    """Increment a usage counter for a tenant. Called by the monolith only."""
    if not hmac.compare_digest(x_internal_secret, settings.INTERNAL_SERVICE_SECRET):
        raise HTTPException(status_code=403, detail="Forbidden")

    allowed_metrics = {
        "shipments", "customers", "users", "api_requests", "tracking_queries",
        "sms_notifications", "whatsapp_notifications",
    }
    if body.metric not in allowed_metrics:
        raise HTTPException(status_code=400, detail=f"metric must be one of {allowed_metrics}")

    month_key = datetime.datetime.utcnow().strftime("%Y-%m")
    row = (
        db.query(TenantUsage)
        .filter(
            TenantUsage.tenant_id == body.tenant_id,
            TenantUsage.month_key == month_key,
            TenantUsage.metric == body.metric,
        )
        .with_for_update()
        .first()
    )
    if row:
        row.count += body.delta
        row.updated_at = datetime.datetime.utcnow()
    else:
        row = TenantUsage(
            tenant_id=body.tenant_id,
            month_key=month_key,
            metric=body.metric,
            count=max(0, body.delta),
        )
        db.add(row)
    db.commit()

    # Enforce quota: check if count exceeds plan limit after increment
    tenant = db.query(Tenant).filter(Tenant.id == body.tenant_id).first()
    if tenant and tenant.plan_id:
        plan = db.query(Plan).filter(Plan.id == tenant.plan_id).first()
        if plan:
            limit_map = {
                "shipments": plan.max_shipments_per_month,
                "customers": plan.max_customers,
                "users": plan.max_users,
            }
            limit = limit_map.get(body.metric, 0)
            if limit > 0 and row.count > limit:
                _log.warning(
                    "Tenant %d exceeded %s quota: %d/%d",
                    body.tenant_id, body.metric, row.count, limit,
                )
                return {
                    "ok": True,
                    "quota_exceeded": True,
                    "metric": body.metric,
                    "used": row.count,
                    "limit": limit,
                }

    return {"ok": True, "quota_exceeded": False, "metric": body.metric, "used": row.count}


@router.get("/internal/usage/check", include_in_schema=False)
def check_quota(
    tenant_id: int,
    metric: str,
    x_internal_secret: str = Header(..., alias="X-Internal-Secret"),
    db: Session = Depends(get_db),
):
    """Check whether a tenant has remaining quota for a metric (called pre-action)."""
    if not hmac.compare_digest(x_internal_secret, settings.INTERNAL_SERVICE_SECRET):
        raise HTTPException(status_code=403, detail="Forbidden")

    month_key = datetime.datetime.utcnow().strftime("%Y-%m")
    row = (
        db.query(TenantUsage)
        .filter(
            TenantUsage.tenant_id == tenant_id,
            TenantUsage.month_key == month_key,
            TenantUsage.metric == metric,
        )
        .first()
    )
    used = row.count if row else 0

    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    plan = db.query(Plan).filter(Plan.id == tenant.plan_id).first() if (tenant and tenant.plan_id) else None

    limit_map = {
        "shipments": plan.max_shipments_per_month if plan else 0,
        "customers": plan.max_customers if plan else 0,
        "users": plan.max_users if plan else 0,
    }
    limit = limit_map.get(metric, 0)
    has_quota = (limit == 0) or (used < limit)  # 0 = unlimited

    return {
        "tenant_id": tenant_id,
        "metric": metric,
        "used": used,
        "limit": limit,
        "has_quota": has_quota,
        "remaining": max(0, limit - used) if limit > 0 else None,
    }


# ---------------------------------------------------------------------------
# Superadmin read endpoint
# ---------------------------------------------------------------------------

@router.get("/superadmin/usage", response_model=List[TenantUsageOut])
def list_tenant_usage(
    month_key: Optional[str] = None,
    claims: dict = Depends(require_permission("billing.view")),
    db: Session = Depends(get_db),
):
    """Return per-tenant usage vs. plan limits for the given month (default: current)."""
    if not month_key:
        month_key = datetime.datetime.utcnow().strftime("%Y-%m")

    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month_key):
        raise HTTPException(status_code=422, detail="month_key must be YYYY-MM")

    tenants = db.query(Tenant).filter(Tenant.is_active == True).all()
    if not tenants:
        return []

    # Usage is read from the monolith's own shipment / user tables. The push counters in
    # TenantUsage depend on the monolith reporting every booking, which it does not, so
    # they stay at zero. A failure here surfaces as a clear error rather than fake zeros.
    live = monolith_client.get_monthly_usage(month_key, [t.id for t in tenants]) or {}

    # one query for all plans instead of one per tenant
    plan_ids = {t.plan_id for t in tenants if t.plan_id}
    plans_by_id = {p.id: p for p in db.query(Plan).filter(Plan.id.in_(plan_ids)).all()} if plan_ids else {}

    result = []
    for tenant in tenants:
        plan = plans_by_id.get(tenant.plan_id) if tenant.plan_id else None
        counts = live.get(str(tenant.id), {})

        def _used(metric: str) -> int:
            return int(counts.get(metric, 0) or 0)

        result.append({
            "tenant_id": tenant.id,
            "company_name": tenant.company_name,
            "plan_name": plan.name if plan else "unknown",
            "month_key": month_key,
            "shipments_used": _used("shipments"),
            "shipments_total": _used("shipments_total"),
            "shipments_limit": plan.max_shipments_per_month if plan else 0,
            "customers_used": _used("customers"),
            "customers_limit": plan.max_customers if plan else 0,
            "users_used": _used("users"),
            "users_limit": plan.max_users if plan else 0,
            "api_requests_used": _used("api_requests"),
            "tracking_queries_used": _used("tracking_queries"),
            "sms_notifications_used": _used("sms_notifications"),
            "whatsapp_notifications_used": _used("whatsapp_notifications"),
        })

    return result
