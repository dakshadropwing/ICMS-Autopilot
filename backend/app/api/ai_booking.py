"""Booking Agent — authenticated-only conversational booking endpoint.

Unlike every other customer-facing agent route in this subsystem
(ai_quotations.py, ai_leads.py, ai_support.py — all optional-auth), this one
hard-requires a real logged-in customer via `Depends(get_current_user)`,
mirroring the real booking form's own `POST /shipments` route exactly: a
shipment always needs a real `customer_id`, and there is no anonymous
booking path in the existing product for this agent to preserve.

`Idempotency-Key` support reuses the exact existing convention from
app/core/idempotency.py (already used by app/api/fulfilment.py and
app/api/payments.py) — a defense-in-depth layer against a literal duplicate
HTTP submission (double-click, network retry) racing the session-level
`shipment_result` check inside app/ai/agents/booking_agent.py, which only
protects against a repeated *conversational* confirmation, not a raced
concurrent request carrying the identical body.
"""
from typing import Optional

from fastapi import APIRouter, Depends, Header, Request
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_current_user, get_tenant_id
from app.core.tenant import require_tenant_feature
from app.core.idempotency import get_cached_idempotency_response, save_idempotency_response
from app.middleware import limiter
from app.core.config import settings
from app.models.user import User
from app.schemas.ai import BookingAgentRequestIn, BookingAgentResponse
from app.services import ai_booking_service

router = APIRouter(
    prefix="/ai/booking",
    tags=["ai-booking"],
    dependencies=[Depends(require_tenant_feature("ai_customer_concierge"))],
)


@router.post("/message", response_model=BookingAgentResponse)
@limiter.limit(settings.API_RATE_LIMIT)
async def send_booking_message(
    request: Request,
    req: BookingAgentRequestIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_tenant_id),
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
):
    endpoint = "POST /ai/booking/message"
    body_bytes = req.model_dump_json().encode("utf-8")
    cached = get_cached_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes)
    if cached:
        _, data = cached
        return data

    result = await ai_booking_service.handle_booking_request(
        db,
        message=req.message,
        session_id=req.session_id,
        tenant_id=tenant_id,
        user=current_user,
        ip_address=request.client.host if request.client else None,
        approval_token=req.approval_token,
    )

    save_idempotency_response(
        db, current_user.id, endpoint, idempotency_key, body_bytes, 200, result.model_dump(mode="json"),
    )
    return result
