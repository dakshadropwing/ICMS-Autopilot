"""QA / Exception Agent — INTERNAL, STAFF-ONLY endpoint.

Like `ai_pickup.py`, there is no optional-auth path here: `current_user` is a
hard `require_role(*EXCEPTION_STAFF_ROLES)` dependency, matching
`app/api/exceptions.py`'s own role set exactly — not a broader or narrower
one invented here, since this agent wraps the exact same authorization
boundary as the plain REST exception-management routes.

This route must NEVER be mounted under a public-facing prefix or referenced
from the customer-facing unified-portal widget.
"""
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_tenant_id, require_role
from app.core.tenant import require_tenant_feature
from app.middleware import limiter
from app.models.user import User
from app.schemas.ai import QAExceptionAgentRequestIn, QAExceptionAgentResponse
from app.services import ai_exception_service
from app.services.exception_service import EXCEPTION_STAFF_ROLES

router = APIRouter(
    prefix="/ai/exceptions",
    tags=["ai-exceptions"],
    dependencies=[Depends(require_tenant_feature("ai_ops_copilot"))],
)


@router.post("/message", response_model=QAExceptionAgentResponse)
@limiter.limit(settings.API_RATE_LIMIT)
async def send_exception_message(
    request: Request,
    req: QAExceptionAgentRequestIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*EXCEPTION_STAFF_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return await ai_exception_service.handle_exception_request(
        db,
        message=req.message,
        session_id=req.session_id,
        tenant_id=tenant_id,
        user=current_user,
        ip_address=request.client.host if request.client else None,
    )
