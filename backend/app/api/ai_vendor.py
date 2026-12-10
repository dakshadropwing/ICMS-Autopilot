"""Vendor/Carrier Performance Agent — INTERNAL, STAFF-ONLY endpoint.

Read-only, hard-gated to the exact same role tuple
`app/api/vendor_bills.py::ALLOWED_ROLES` already uses — not a new or
broader permission model. There is no mutation this route can trigger:
carrier selection stays in `app/carriers/registry.py`/`pricing_service.py`,
and bill settlement stays in `vendor_bills.py` — this agent only ever reads.
"""
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_tenant_id, require_role
from app.core.tenant import require_tenant_feature
from app.middleware import limiter
from app.models.user import User
from app.schemas.ai import VendorAgentRequestIn, VendorAgentResponse
from app.services import ai_vendor_service

# Mirrors app/api/vendor_bills.py::ALLOWED_ROLES exactly.
ALLOWED_ROLES = ("superadmin", "admin", "finance", "operations")

router = APIRouter(
    prefix="/ai/vendor",
    tags=["ai-vendor"],
    dependencies=[Depends(require_tenant_feature("ai_ops_copilot"))],
)


@router.post("/message", response_model=VendorAgentResponse)
@limiter.limit(settings.API_RATE_LIMIT)
async def send_vendor_message(
    request: Request,
    req: VendorAgentRequestIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return await ai_vendor_service.handle_vendor_request(
        db,
        message=req.message,
        session_id=req.session_id,
        tenant_id=tenant_id,
        user=current_user,
        ip_address=request.client.host if request.client else None,
    )
