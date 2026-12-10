"""Staff-only Profit & Routing Decision AI Agent endpoint.

Read-only, hard-gated to FINANCE_ROLES (`superadmin`, `admin`, `finance`) and
scoped strictly by `get_tenant_id`. Never exposes vendor buy costs or margin
internal figures to non-finance roles or customers, and never mutates pricing
or shipment tables.
"""
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.ai.agents.profit_decision_agent import profit_decision_agent
from app.core.config import settings
from app.core.deps import get_db, get_tenant_id, require_role
from app.core.tenant import require_tenant_feature
from app.middleware import limiter
from app.models.user import User
from app.schemas.profit_decision import ProfitDecisionMessageIn, ProfitDecisionMessageOut

FINANCE_ROLES = ("superadmin", "admin", "finance")

router = APIRouter(
    prefix="/ai/profit-decision",
    tags=["ai-profit-decision"],
    dependencies=[Depends(require_tenant_feature("ai_command_center"))],
)


@router.post("/message", response_model=ProfitDecisionMessageOut)
@limiter.limit(settings.API_RATE_LIMIT)
def ask_profit_decision_agent(
    request: Request,
    req: ProfitDecisionMessageIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FINANCE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Answer staff routing & profit optimization queries deterministically."""
    reply, decision = profit_decision_agent.handle_staff_query(
        db,
        tenant_id=tenant_id,
        message=req.message,
        origin_country=req.origin_country,
        origin_postal_code=req.origin_postal_code,
        country=req.country,
        postal_code=req.postal_code,
        weight_kg=req.weight_kg,
        category=req.category,
        discount_percentage=req.discount_percentage,
        period_days=req.period_days,
    )
    return ProfitDecisionMessageOut(reply=reply, decision=decision)
