"""Website Customer Assistant — authenticated-optional chat endpoint.

Reachable by anonymous public visitors (the assistant's primary audience is
pre-sales/informational: rates, customs, branches) and by logged-in
customers — the same optional-auth + domain-resolved-tenant pattern already
used by app/api/tracking.py and app/api/pricing.py, not a new auth model.
"""
from typing import Optional

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_current_user_optional, resolve_tenant_from_request
from app.core.tenant import require_public_tenant_feature
from app.middleware import limiter
from app.models.user import User
from app.schemas.ai import AIAssistantChatRequest, AIAssistantChatResponse
from app.services import ai_assistant_service

router = APIRouter(
    prefix="/ai/assistant",
    tags=["ai-assistant"],
    dependencies=[Depends(require_public_tenant_feature("ai_customer_concierge"))],
)


@router.post("/chat", response_model=AIAssistantChatResponse)
@limiter.limit(settings.API_RATE_LIMIT)
async def chat(
    request: Request,
    req: AIAssistantChatRequest,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Send a message to the Website Customer Assistant.

    Tenant resolution mirrors the public tracking endpoint: domain/slug first,
    then the authenticated user's own tenant, then — only outside production —
    the configured default tenant, so local/dev requests from an unmapped
    `localhost` origin aren't simply rejected.
    """
    tenant_id = resolve_tenant_from_request(request, db)
    if tenant_id is None and current_user is not None:
        tenant_id = current_user.tenant_id
    if tenant_id is None and not settings.is_production:
        tenant_id = settings.DEFAULT_TENANT_ID

    return await ai_assistant_service.handle_chat_message(
        db,
        message=req.message,
        session_id=req.session_id,
        tenant_id=tenant_id,
        user=current_user,
        ip_address=request.client.host if request.client else None,
    )
