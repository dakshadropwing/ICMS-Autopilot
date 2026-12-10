"""Sales & Quotation Agent — authenticated-optional quote-request endpoint.

Same auth/tenant model as app/api/ai_assistant.py and app/api/ai_leads.py:
reachable by anonymous visitors (a shipping quote request is, like a sales
enquiry, often a prospect's first contact) and by logged-in customers, with
the tenant resolved from the request's own domain/slug — never from anything
the caller or the model claims.
"""
from typing import Optional

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_current_user_optional, resolve_tenant_from_request
from app.core.tenant import require_public_tenant_feature
from app.middleware import limiter
from app.models.user import User
from app.schemas.ai import QuotationRequestIn, QuotationRequestResponse
from app.services import ai_quotation_service

router = APIRouter(
    prefix="/ai/quotations",
    tags=["ai-quotations"],
    dependencies=[Depends(require_public_tenant_feature("ai_customer_concierge"))],
)


@router.post("/request", response_model=QuotationRequestResponse)
@limiter.limit(settings.API_RATE_LIMIT)
async def request_quotation(
    request: Request,
    req: QuotationRequestIn,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    tenant_id = resolve_tenant_from_request(request, db)
    if tenant_id is None and current_user is not None:
        tenant_id = current_user.tenant_id
    if tenant_id is None and not settings.is_production:
        tenant_id = settings.DEFAULT_TENANT_ID

    return await ai_quotation_service.handle_quotation_request(
        db,
        message=req.message,
        session_id=req.session_id,
        tenant_id=tenant_id,
        user=current_user,
        ip_address=request.client.host if request.client else None,
    )
