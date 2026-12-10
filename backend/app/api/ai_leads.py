"""Lead Qualification Agent — authenticated-optional enquiry endpoint.

Same auth/tenant model as app/api/ai_assistant.py and app/api/tracking.py:
reachable by anonymous visitors (a sales enquiry is, by nature, often the
first contact a prospect has ever had with the platform) and by logged-in
customers, with the tenant resolved from the request's own domain/slug —
never from anything the caller or the model claims.
"""
from typing import Optional

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_current_user_optional, resolve_tenant_from_request
from app.core.tenant import require_public_tenant_feature
from app.middleware import limiter
from app.models.user import User
from app.schemas.ai import LeadQualifyRequest, LeadQualifyResponse
from app.services import ai_lead_service

router = APIRouter(
    prefix="/ai/leads",
    tags=["ai-leads"],
    dependencies=[Depends(require_public_tenant_feature("ai_customer_concierge"))],
)


@router.post("/qualify", response_model=LeadQualifyResponse)
@limiter.limit(settings.API_RATE_LIMIT)
async def qualify_lead(
    request: Request,
    req: LeadQualifyRequest,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    tenant_id = resolve_tenant_from_request(request, db)
    if tenant_id is None and current_user is not None:
        tenant_id = current_user.tenant_id
    if tenant_id is None and not settings.is_production:
        tenant_id = settings.DEFAULT_TENANT_ID

    return await ai_lead_service.handle_lead_qualification_message(
        db,
        message=req.message,
        session_id=req.session_id,
        tenant_id=tenant_id,
        user=current_user,
        ip_address=request.client.host if request.client else None,
    )
