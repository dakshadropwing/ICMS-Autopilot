"""Operations & Logistics AI Agent — INTERNAL, STAFF-ONLY FastAPI endpoints."""
from typing import List, Optional

from fastapi import APIRouter, Depends, Header, Query, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_tenant_id, require_role
from app.core.tenant import require_tenant_feature
from app.middleware import limiter
from app.models.user import User
from app.schemas.ops_logistics import (
    OpsLogisticsCapabilitiesOut,
    OpsLogisticsConfirmIn,
    OpsLogisticsConversationDetailOut,
    OpsLogisticsConversationItemOut,
    OpsLogisticsMessageIn,
    OpsLogisticsMessageOut,
    OpsLogisticsOverviewOut,
)
from app.services import ai_ops_logistics_service
from app.services.ai_ops_logistics_service import OPS_LOGISTICS_ROLES

router = APIRouter(
    prefix="/ai/ops-logistics",
    tags=["ai-ops-logistics"],
    dependencies=[
        Depends(require_tenant_feature("ai_agent")),
        Depends(require_tenant_feature("ai_ops_copilot")),
    ],
)


@router.post("/message", response_model=OpsLogisticsMessageOut)
@limiter.limit(settings.API_RATE_LIMIT)
async def send_ops_logistics_message(
    request: Request,
    req: OpsLogisticsMessageIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*OPS_LOGISTICS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return await ai_ops_logistics_service.handle_ops_logistics_message(
        db,
        message=req.message,
        session_id=req.session_id,
        tenant_id=tenant_id,
        user=current_user,
        idempotency_key=req.idempotency_key,
        ip_address=request.client.host if request.client else None,
    )


@router.post("/confirm", response_model=OpsLogisticsMessageOut)
@limiter.limit(settings.API_RATE_LIMIT)
async def confirm_ops_logistics_action(
    request: Request,
    req: OpsLogisticsConfirmIn,
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*OPS_LOGISTICS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return await ai_ops_logistics_service.confirm_ops_logistics_action(
        db,
        confirmation_token=req.confirmation_token,
        tenant_id=tenant_id,
        user=current_user,
        idempotency_key=req.idempotency_key or idempotency_key,
        ip_address=request.client.host if request.client else None,
    )


@router.get("/overview", response_model=OpsLogisticsOverviewOut)
@limiter.limit(settings.API_RATE_LIMIT)
def get_ops_logistics_overview(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*OPS_LOGISTICS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return ai_ops_logistics_service.get_ops_logistics_overview(
        db, tenant_id=tenant_id, user=current_user
    )


@router.get("/capabilities", response_model=OpsLogisticsCapabilitiesOut)
@limiter.limit(settings.API_RATE_LIMIT)
def get_ops_logistics_capabilities(
    request: Request,
    current_user: User = Depends(require_role(*OPS_LOGISTICS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return ai_ops_logistics_service.get_capabilities(current_user, tenant_id=tenant_id)


@router.get("/history", response_model=List[OpsLogisticsConversationItemOut])
@limiter.limit(settings.API_RATE_LIMIT)
def get_ops_logistics_history(
    request: Request,
    limit: int = Query(20, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*OPS_LOGISTICS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return ai_ops_logistics_service.list_conversations(
        db, tenant_id=tenant_id, user=current_user, limit=limit
    )


@router.get("/conversations/{session_id}", response_model=OpsLogisticsConversationDetailOut)
@limiter.limit(settings.API_RATE_LIMIT)
def get_ops_logistics_conversation(
    request: Request,
    session_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*OPS_LOGISTICS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return ai_ops_logistics_service.get_conversation_detail(
        db, session_id=session_id, tenant_id=tenant_id, user=current_user
    )
