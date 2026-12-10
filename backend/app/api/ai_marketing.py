"""Marketing Agent — INTERNAL, STAFF-ONLY endpoint.

Mirrors app/api/ai_exception.py's shape: hard `require_role(*MARKETING_STAFF_ROLES)`
dependency, matching app/api/marketing.py's own drafting role set exactly —
not a broader or narrower one invented here. This route can never approve or
send a campaign; see app.ai.tools.marketing_tools's module docstring.
"""
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_tenant_id, require_role
from app.core.tenant import require_tenant_feature
from app.middleware import limiter
from app.models.user import User
from app.schemas.ai import MarketingAgentRequestIn, MarketingAgentResponse
from app.services import ai_marketing_service
from app.services.marketing_campaign_service import MARKETING_STAFF_ROLES

router = APIRouter(
    prefix="/ai/marketing",
    tags=["ai-marketing"],
    dependencies=[Depends(require_tenant_feature("ai_growth_crm"))],
)


@router.post("/message", response_model=MarketingAgentResponse)
@limiter.limit(settings.API_RATE_LIMIT)
async def send_marketing_message(
    request: Request,
    req: MarketingAgentRequestIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*MARKETING_STAFF_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return await ai_marketing_service.handle_marketing_request(
        db,
        message=req.message,
        session_id=req.session_id,
        tenant_id=tenant_id,
        user=current_user,
        ip_address=request.client.host if request.client else None,
    )
