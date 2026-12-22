"""Staff Incentive API: personal summary, policies CRUD, performance calculation,
workflow transitions (Calculated -> Accrued -> Pending Approval -> Approved -> Scheduled -> Paid/Rejected),
deductions/adjustments, and read-only Incentives Agent.
"""
import datetime
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.ai.agents import incentives_agent
from app.core.deps import get_db, get_current_user, require_role
from app.services import incentive_service
from app.models.user import User

router = APIRouter(prefix="/incentives", tags=["incentives"])


class PolicyCreateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field("Field Staff Performance Policy", max_length=150)
    pickup_bonus_amount: float = Field(50.0, ge=0)
    delivery_bonus_amount: float = Field(75.0, ge=0)
    ontime_bonus_amount: float = Field(25.0, ge=0)
    monthly_pickup_target: int = Field(50, ge=0)
    monthly_delivery_target: int = Field(50, ge=0)
    target_bonus_amount: float = Field(1000.0, ge=0)
    max_monthly_cap: Optional[float] = Field(None, ge=0)
    slabs: List[Dict[str, Any]] = Field(default_factory=list)
    extra_categories: List[Dict[str, Any]] = Field(default_factory=list)
    eligibility_roles: List[str] = Field(default_factory=lambda: ["pickup_executive", "driver", "rider"])
    is_active: bool = True


class CalculatePeriodIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    period_month: Optional[str] = None
    dry_run: bool = True


class WorkflowActionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: str  # submit | approve | schedule | pay | reject
    reason: Optional[str] = None
    scheduled_payment_date: Optional[datetime.datetime] = None


class AdjustIncentiveIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    deduction_amount: float = Field(..., ge=0)
    reason: str = Field(..., min_length=2)


class AgentQueryIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: str = Field(..., min_length=1)
    period_month: Optional[str] = None


def _resolve_tenant(current_user: User, x_tenant_id: Optional[str]) -> int:
    tid = getattr(current_user, "tenant_id", None)
    if current_user.role == "superadmin" and x_tenant_id:
        try:
            tid = int(x_tenant_id)
        except ValueError:
            raise HTTPException(400, "X-Tenant-ID must be an integer.")
    if not tid and current_user.role == "superadmin":
        tid = 1
    if not tid:
        raise HTTPException(403, "Tenant context required.")
    return tid


@router.get("/my-incentives")
def get_my_incentives(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return incentive_service.get_staff_incentive_summary(db, user_id=current_user.id)


@router.get("/admin/summary")
def get_admin_incentives_summary(
    staff_id: Optional[int] = None,
    period_month: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations", "hub_manager")),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    s_id = staff_id if isinstance(staff_id, int) and not hasattr(staff_id, "default") else None
    scope_tenant = None if (current_user.role == "superadmin" and not x_tenant_id) else _resolve_tenant(current_user, x_tenant_id)
    return incentive_service.get_staff_incentive_summary(db, user_id=s_id, tenant_id=scope_tenant, period_month=period_month)


@router.get("/admin/policies")
def list_policies(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations", "hub_manager")),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    return incentive_service.list_policies(db, tenant_id)


@router.post("/admin/policies", status_code=201)
def create_policy(
    payload: PolicyCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "finance")),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    p = incentive_service.create_or_version_policy(db, tenant_id, payload.model_dump(), current_user)
    return incentive_service.serialize_policy(p)


@router.post("/admin/calculate")
def calculate_incentives(
    payload: CalculatePeriodIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations", "hub_manager")),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    return incentive_service.compute_period_incentives(
        db, tenant_id, period_month=payload.period_month, dry_run=payload.dry_run, actor=current_user
    )


@router.post("/admin/agent/query")
def query_incentives_agent(
    payload: AgentQueryIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations", "hub_manager")),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    return incentives_agent.answer_incentives_query(
        db, tenant_id=tenant_id, message=payload.message, period_month=payload.period_month
    )


@router.post("/admin/{incentive_id}/workflow")
def transition_incentive(
    incentive_id: int,
    body: WorkflowActionIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations", "hub_manager")),
):
    item = incentive_service.transition_incentive_workflow(
        db,
        incentive_id=incentive_id,
        action=body.action,
        actor=current_user,
        reason=body.reason,
        scheduled_payment_date=body.scheduled_payment_date,
    )
    return {"success": True, "id": item.id, "status": item.status, "payment_id": item.payment_id}


@router.post("/admin/{incentive_id}/adjust")
def adjust_incentive(
    incentive_id: int,
    body: AdjustIncentiveIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "finance")),
):
    item = incentive_service.adjust_incentive_deduction(
        db,
        incentive_id=incentive_id,
        deduction_amount=body.deduction_amount,
        reason=body.reason,
        actor=current_user,
    )
    return {"success": True, "id": item.id, "deduction_amount": item.deduction_amount}


@router.post("/admin/{incentive_id}/settle")
def settle_incentive(
    incentive_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "finance")),
):
    item = incentive_service.transition_incentive_workflow(
        db, incentive_id=incentive_id, action="pay", actor=current_user
    )
    return {"success": True, "id": item.id, "status": item.status, "payment_id": item.payment_id}
