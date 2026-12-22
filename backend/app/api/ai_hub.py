"""Hub Management AI Agent — INTERNAL, STAFF-ONLY FastAPI endpoints (Prompt 2)."""

from typing import Optional

from fastapi import APIRouter, Depends, Header, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_tenant_id, require_role
from app.core.tenant import require_tenant_feature
from app.middleware import limiter
from app.models.user import User
from app.schemas.hub_agent import (
    HubAgentCapabilitiesOut,
    HubAgentConfirmIn,
    HubAgentContextOut,
    HubAgentMessageIn,
    HubAgentMessageOut,
    HubAgentOverviewOut,
)
from app.services import ai_hub_service
from app.services.ai_hub_service import HUB_AGENT_ROLES

router = APIRouter(
    prefix="/ai/hub",
    tags=["ai-hub"],
    dependencies=[
        Depends(require_tenant_feature("ai_agent")),
        Depends(require_tenant_feature("ops_hubs")),
    ],
)


@router.post("/message", response_model=HubAgentMessageOut)
@limiter.limit(settings.API_RATE_LIMIT)
async def send_hub_agent_message(
    request: Request,
    req: HubAgentMessageIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*HUB_AGENT_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return await ai_hub_service.handle_hub_agent_message(
        db,
        message=req.message,
        session_id=req.session_id,
        tenant_id=tenant_id,
        user=current_user,
        hub_id=req.hub_id,
        idempotency_key=req.idempotency_key,
        ip_address=request.client.host if request.client else None,
    )


@router.post("/confirm", response_model=HubAgentMessageOut)
@limiter.limit(settings.API_RATE_LIMIT)
async def confirm_hub_agent_action(
    request: Request,
    req: HubAgentConfirmIn,
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*HUB_AGENT_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return await ai_hub_service.confirm_hub_agent_action(
        db,
        confirmation_token=req.confirmation_token,
        tenant_id=tenant_id,
        user=current_user,
        idempotency_key=req.idempotency_key or idempotency_key,
        ip_address=request.client.host if request.client else None,
    )


@router.get("/overview", response_model=HubAgentOverviewOut)
@limiter.limit(settings.API_RATE_LIMIT)
def get_hub_agent_overview(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*HUB_AGENT_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return ai_hub_service.get_hub_agent_overview(
        db, tenant_id=tenant_id, user=current_user
    )


@router.get("/capabilities", response_model=HubAgentCapabilitiesOut)
@limiter.limit(settings.API_RATE_LIMIT)
def get_hub_agent_capabilities(
    request: Request,
    current_user: User = Depends(require_role(*HUB_AGENT_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return ai_hub_service.get_hub_agent_capabilities(current_user, tenant_id=tenant_id)


@router.get("/{hub_id}/context", response_model=HubAgentContextOut)
@limiter.limit(settings.API_RATE_LIMIT)
def get_hub_agent_context(
    request: Request,
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*HUB_AGENT_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return ai_hub_service.get_hub_agent_context(
        db, tenant_id=tenant_id, hub_id=hub_id, user=current_user
    )
