"""Section-scoped Sales & CRM AI Agent REST API (/api/ai/sales-crm/*)."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Header, Query, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_tenant_id, require_role
from app.core.tenant import require_tenant_feature
from app.middleware import limiter
from app.models.user import User
from app.schemas.sales_crm_agent import (
    SalesCrmAgentConfirmIn,
    SalesCrmAgentMessageIn,
    SalesCrmAgentOut,
    SalesCrmOverviewOut,
    SalesCrmSection,
)
from app.services import ai_sales_crm_service

_SALES_CRM_AGENT_ROLES = ("superadmin", "admin", "crm", "marketing", "operations", "finance")

router = APIRouter(
    prefix="/ai/sales-crm",
    tags=["ai-sales-crm"],
    dependencies=[Depends(require_tenant_feature("ai_growth_crm"))],
)


@router.post("/message", response_model=SalesCrmAgentOut)
@limiter.limit(settings.API_RATE_LIMIT)
async def send_sales_crm_message(
    request: Request,
    req: SalesCrmAgentMessageIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_SALES_CRM_AGENT_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return await ai_sales_crm_service.handle_sales_crm_message(
        db,
        section=req.section,
        message=req.message,
        session_id=req.session_id,
        tenant_id=tenant_id,
        user=current_user,
        context_id=req.context_id,
        period=req.period or "30d",
        idempotency_key=req.idempotency_key,
        ip_address=request.client.host if request.client else None,
    )


@router.post("/confirm", response_model=SalesCrmAgentOut)
@limiter.limit(settings.API_RATE_LIMIT)
async def confirm_sales_crm_action(
    request: Request,
    req: SalesCrmAgentConfirmIn,
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_SALES_CRM_AGENT_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return await ai_sales_crm_service.confirm_sales_crm_action(
        db,
        confirmation_token=req.confirmation_token,
        tenant_id=tenant_id,
        user=current_user,
        section=req.section,
        idempotency_key=req.idempotency_key or idempotency_key,
    )


@router.get("/overview", response_model=SalesCrmOverviewOut)
@limiter.limit(settings.API_RATE_LIMIT)
def get_sales_crm_overview(
    request: Request,
    section: SalesCrmSection = Query(...),
    period: str = Query(default="30d"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_SALES_CRM_AGENT_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return ai_sales_crm_service.get_sales_crm_overview(
        db,
        section=section,
        tenant_id=tenant_id,
        user=current_user,
        period=period,
    )
