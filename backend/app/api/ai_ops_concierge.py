"""Ops Concierge — admin console's single staff-facing endpoint for the
eight simple, standalone staff tools (Pricing, Pickup, Payment, Accounts,
Vendor Performance, QA & Exception, Marketing, Retention).

Route-level gate is the UNION of every one of those eight tools' own role
requirement (see app/ai/orchestrator/ops_orchestrator.py::ROLE_REQUIREMENTS)
— this only guarantees the caller is SOME kind of staff member, never a
plain customer. Which SPECIFIC role a given message's classified intent
actually needs is re-checked inside the orchestrator itself, after
classification, mirroring each tool's own dedicated route's own
`require_role(...)` exactly. This route must NEVER be mounted under a
public-facing prefix or referenced from the customer-facing unified-portal
widget — same rule as ai_pickup.py/ai_accounts.py/etc.
"""
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_tenant_id, require_role
from app.core.tenant import require_tenant_feature
from app.middleware import limiter
from app.models.user import User
from app.schemas.ai import OpsConciergeMessageIn, OpsConciergeMessageResponse
from app.services import ai_ops_concierge_service

# Union of: ai_pickup.OPS_ROLES, ai_accounts.ALLOWED_INVOICE_ROLES,
# ai_vendor.ALLOWED_ROLES, exception_service.EXCEPTION_STAFF_ROLES,
# marketing_campaign_service.MARKETING_STAFF_ROLES,
# retention_service.RETENTION_STAFF_ROLES, and ai_pricing_service.STAFF_ROLES
# (Payment itself has no role restriction beyond "authenticated", so it adds
# nothing new to this union).
OPS_CONCIERGE_ROLES = ("superadmin", "admin", "operations", "hub_manager", "finance", "marketing", "crm", "staff")

router = APIRouter(
    prefix="/ai/ops-concierge",
    tags=["ai-ops-concierge"],
    dependencies=[Depends(require_tenant_feature("ai_ops_copilot"))],
)


@router.post("/message", response_model=OpsConciergeMessageResponse)
@limiter.limit(settings.API_RATE_LIMIT)
async def send_ops_concierge_message(
    request: Request,
    req: OpsConciergeMessageIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*OPS_CONCIERGE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return await ai_ops_concierge_service.handle_ops_concierge_message(
        db,
        message=req.message,
        session_id=req.session_id,
        tenant_id=tenant_id,
        user=current_user,
        ip_address=request.client.host if request.client else None,
    )
