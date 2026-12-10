"""Operations & Shipment Agent — INTERNAL, STAFF-ONLY endpoint.

Unlike every other `app/api/ai_*.py` route, there is no optional-auth path
here: `current_user` is a hard `require_role(*OPS_ROLES)` dependency, the
same role tuple `app/api/operations.py` already uses for shipment-adjacent
staff endpoints. Tenant is resolved via `get_tenant_id` — the standard
staff-tenant-scoping dependency (self-tenant for everyone except
superadmin, who may override via `X-Tenant-ID`) — never via domain/slug
resolution, since this is never reachable by an unauthenticated caller.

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
from app.schemas.ai import OperationsRequestIn, OperationsRequestResponse
from app.services import ai_operations_service

# Reused as-is from app/api/operations.py — the real, already-enforced
# staff-role tuple for shipment-adjacent operations endpoints.
OPS_ROLES = ("superadmin", "admin", "pickup_executive", "operations", "finance", "hub_manager")

router = APIRouter(
    prefix="/ai/operations",
    tags=["ai-operations"],
    dependencies=[Depends(require_tenant_feature("ai_ops_copilot"))],
)


@router.post("/request", response_model=OperationsRequestResponse)
@limiter.limit(settings.API_RATE_LIMIT)
async def request_operations_assistance(
    request: Request,
    req: OperationsRequestIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*OPS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return await ai_operations_service.handle_operations_request(
        db,
        message=req.message,
        session_id=req.session_id,
        tenant_id=tenant_id,
        user=current_user,
        shipment_reference=req.shipment_reference,
        ip_address=request.client.host if request.client else None,
    )
