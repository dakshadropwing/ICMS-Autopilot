"""Customer Retention Agent — INTERNAL, STAFF-ONLY, read-only endpoint.

Mirrors the other agents' route shape: hard `require_role(*RETENTION_STAFF_ROLES)`
dependency, matching app/api/retention.py's own listing/viewing tier exactly.
"""
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_tenant_id, require_role
from app.core.tenant import require_tenant_feature
from app.middleware import limiter
from app.models.user import User
from app.schemas.ai import RetentionAgentRequestIn, RetentionAgentResponse
from app.services import ai_retention_service
from app.services.retention_service import RETENTION_STAFF_ROLES

router = APIRouter(
    prefix="/ai/retention",
    tags=["ai-retention"],
    dependencies=[Depends(require_tenant_feature("ai_growth_crm"))],
)


@router.post("/message", response_model=RetentionAgentResponse)
@limiter.limit(settings.API_RATE_LIMIT)
async def send_retention_message(
    request: Request,
    req: RetentionAgentRequestIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*RETENTION_STAFF_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return await ai_retention_service.handle_retention_request(
        db,
        message=req.message,
        session_id=req.session_id,
        tenant_id=tenant_id,
        user=current_user,
        ip_address=request.client.host if request.client else None,
    )
