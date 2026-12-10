"""Concierge — authenticated-optional unified chat endpoint.

The single entry point the unified-portal widget talks to instead of
picking one of the seven customer-facing agents (website_assistant,
lead_agent, quotation_agent, pricing_agent, customer_support_agent,
payment_agent, booking_agent) itself. Same optional-auth + domain-resolved-
tenant pattern as app/api/ai_assistant.py — Payment/Booking's own hard
auth requirement is enforced inside the orchestrator (see
app/ai/orchestrator/orchestrator.py), not by this route, since which of the
seven agents a given message needs isn't known until it's classified.
"""
from typing import Optional

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_current_user_optional, resolve_tenant_from_request
from app.core.tenant import require_public_tenant_feature
from app.middleware import limiter
from app.models.user import User
from app.schemas.ai import (
    ConciergeMessageIn,
    ConciergeMessageResponse,
    ConciergeStatusResponse,
)
from app.services import ai_concierge_service

router = APIRouter(
    prefix="/ai/concierge",
    tags=["ai-concierge"],
    dependencies=[Depends(require_public_tenant_feature("ai_customer_concierge"))],
)


@router.post("/message", response_model=ConciergeMessageResponse)
@limiter.limit(settings.API_RATE_LIMIT)
async def send_concierge_message(
    request: Request,
    req: ConciergeMessageIn,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    tenant_id = resolve_tenant_from_request(request, db)
    if tenant_id is None and current_user is not None:
        tenant_id = current_user.tenant_id
    if tenant_id is None and not settings.is_production:
        tenant_id = settings.DEFAULT_TENANT_ID

    return await ai_concierge_service.handle_concierge_message(
        db,
        message=req.message,
        session_id=req.session_id,
        tenant_id=tenant_id,
        user=current_user,
        ip_address=request.client.host if request.client else None,
    )


@router.get("/status", response_model=ConciergeStatusResponse)
async def get_concierge_status_endpoint(
    request: Request,
    session_id: str,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    tenant_id = resolve_tenant_from_request(request, db)
    if tenant_id is None and current_user is not None:
        tenant_id = current_user.tenant_id
    if tenant_id is None and not settings.is_production:
        tenant_id = settings.DEFAULT_TENANT_ID

    return ai_concierge_service.get_concierge_status(
        db,
        session_id=session_id,
        tenant_id=tenant_id,
        user=current_user,
    )
