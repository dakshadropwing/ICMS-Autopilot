"""Pickup Agent — INTERNAL, STAFF-ONLY endpoint.

Like `ai_operations.py`, there is no optional-auth path here: `current_user`
is a hard `require_role(*OPS_ROLES)` dependency. `OPS_ROLES` here matches
`app/api/admin.py`'s own tuple exactly (`superadmin`, `admin`, `operations`,
`hub_manager`) — not the broader `app/api/operations.py` tuple — because the
mutating actions this agent exposes (reschedule, manual assignment) wrap the
exact same authorization boundary as `admin.py`'s own
`PATCH /admin/shipments/{id}/assign-pickup` route; a pickup_executive is the
one being assigned, not the one doing the assigning via this console tool.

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
from app.schemas.ai import PickupAgentRequestIn, PickupAgentResponse
from app.services import ai_pickup_service

# Mirrors app/api/admin.py::OPS_ROLES exactly — the real, already-enforced
# role set for the manual pickup-assignment route this agent wraps.
OPS_ROLES = ("superadmin", "admin", "operations", "hub_manager")

router = APIRouter(
    prefix="/ai/pickup",
    tags=["ai-pickup"],
    dependencies=[Depends(require_tenant_feature("ai_ops_copilot"))],
)


@router.post("/message", response_model=PickupAgentResponse)
@limiter.limit(settings.API_RATE_LIMIT)
async def send_pickup_message(
    request: Request,
    req: PickupAgentRequestIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*OPS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return await ai_pickup_service.handle_pickup_request(
        db,
        message=req.message,
        session_id=req.session_id,
        tenant_id=tenant_id,
        user=current_user,
        ip_address=request.client.host if request.client else None,
    )
