"""Accounts Agent — INTERNAL, STAFF-ONLY endpoint.

Read-only, hard-gated to `ALLOWED_INVOICE_ROLES` — the exact same role tuple
`app/api/admin_invoices.py` already uses for its invoice routes, not a new
or broader permission model. There is no anonymous path and no action this
route can take beyond reading real shipment/invoice data; all invoice
mutations (confirm/reopen/edit) remain exclusively in admin_invoices.py.
"""
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_tenant_id, require_role
from app.core.tenant import require_tenant_feature
from app.middleware import limiter
from app.models.user import User
from app.schemas.ai import AccountsAgentRequestIn, AccountsAgentResponse
from app.services import ai_accounts_service

# Mirrors app/api/admin_invoices.py::ALLOWED_INVOICE_ROLES exactly.
ALLOWED_INVOICE_ROLES = ("admin", "superadmin", "operations", "finance", "hub_manager")

router = APIRouter(
    prefix="/ai/accounts",
    tags=["ai-accounts"],
    dependencies=[Depends(require_tenant_feature("ai_finance_copilot"))],
)


@router.post("/message", response_model=AccountsAgentResponse)
@limiter.limit(settings.API_RATE_LIMIT)
async def send_accounts_message(
    request: Request,
    req: AccountsAgentRequestIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ALLOWED_INVOICE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    return await ai_accounts_service.handle_accounts_request(
        db,
        message=req.message,
        session_id=req.session_id,
        tenant_id=tenant_id,
        user=current_user,
        ip_address=request.client.host if request.client else None,
    )
