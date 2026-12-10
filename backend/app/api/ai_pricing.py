"""Pricing Agent — authenticated-optional instant pricing endpoint.

Same auth/tenant model as app/api/ai_quotations.py: reachable by anonymous
visitors (an instant price check is, like a shipping quote request, often a
prospect's first contact) and by logged-in customers AND staff, with the
tenant resolved from the request's own domain/slug — never from anything the
caller or the model claims. Staff-vs-customer response shaping happens
entirely inside app/services/ai_pricing_service.py (mirrors the existing
staff/customer split already enforced in app/api/pricing.py), not here.
"""
from typing import Optional

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_current_user_optional, resolve_tenant_from_request
from app.core.tenant import require_public_tenant_feature
from app.middleware import limiter
from app.models.user import User
from app.schemas.ai import PricingAgentRequestIn, PricingAgentResponse
from app.services import ai_pricing_service

router = APIRouter(
    prefix="/ai/pricing",
    tags=["ai-pricing"],
    dependencies=[Depends(require_public_tenant_feature("ai_ops_copilot"))],
)


@router.post("/quote", response_model=PricingAgentResponse)
@limiter.limit(settings.API_RATE_LIMIT)
async def request_pricing_quote(
    request: Request,
    req: PricingAgentRequestIn,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    tenant_id = resolve_tenant_from_request(request, db)
    if tenant_id is None and current_user is not None:
        tenant_id = current_user.tenant_id
    if tenant_id is None and not settings.is_production:
        tenant_id = settings.DEFAULT_TENANT_ID

    return await ai_pricing_service.handle_pricing_request(
        db,
        message=req.message,
        session_id=req.session_id,
        tenant_id=tenant_id,
        user=current_user,
        ip_address=request.client.host if request.client else None,
    )
