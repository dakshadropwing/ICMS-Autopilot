"""Payment Agent — authenticated-only endpoint, reachable by customers and staff.

Unlike `ai_operations.py`/`ai_pickup.py` (hard-gated to a staff role tuple),
this route only requires ANY authenticated user (`Depends(get_current_user)`)
— the same auth model `app/api/payments.py`'s own customer-facing routes use
— because payment status/invoice/ledger lookups and starting a payment are
all legitimate customer self-service actions too, not staff-only ones. Which
specific actions actually succeed for a given caller is enforced inside
`app/ai/agents/payment_agent.py` and the tools it calls (ownership checks,
role checks), not by this route.
"""
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_current_user, get_tenant_id
from app.core.tenant import require_tenant_feature
from app.middleware import limiter
from app.models.user import User
from app.schemas.ai import PaymentAgentRequestIn, PaymentAgentResponse
from app.services import ai_payment_service

router = APIRouter(
    prefix="/ai/payment",
    tags=["ai-payment"],
    dependencies=[Depends(require_tenant_feature("ai_finance_copilot"))],
)


@router.post("/message", response_model=PaymentAgentResponse)
@limiter.limit(settings.API_RATE_LIMIT)
async def send_payment_message(
    request: Request,
    req: PaymentAgentRequestIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_tenant_id),
):
    return await ai_payment_service.handle_payment_request(
        db,
        message=req.message,
        session_id=req.session_id,
        tenant_id=tenant_id,
        user=current_user,
        ip_address=request.client.host if request.client else None,
    )
