"""Service layer for section-scoped Sales & CRM AI Agents."""

from __future__ import annotations

import json
import logging
import uuid
from typing import Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.ai.agents.sales_crm_agent import (
    execute_confirmed_sales_crm_action,
    process_sales_crm_message,
)
from app.ai.llm_client import (
    LLMProviderError,
    reset_ai_tenant_context,
    set_ai_tenant_context,
)
from app.core.idempotency import (
    get_cached_idempotency_response,
    save_idempotency_response,
)
from app.core.tenant import has_tenant_feature
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.user import User
from app.schemas.sales_crm_agent import (
    SalesCrmAgentOut,
    SalesCrmOverviewOut,
    SalesCrmSection,
)
from app.services import audit_service, crm_service

logger = logging.getLogger("icms.ai.sales_crm_service")

AGENT_TYPE = "sales_crm_section_agent"

SECTION_ROLE_REQUIREMENTS = {
    "pipeline": ("superadmin", "admin", "crm", "marketing"),
    "leads": ("superadmin", "admin", "crm", "marketing"),
    "quotations": ("superadmin", "admin", "crm", "marketing"),
    "quotations_verify": ("superadmin", "admin", "crm", "marketing", "finance"),
    "customers": ("superadmin", "admin", "crm", "marketing", "operations"),
    "analytics": ("superadmin", "admin", "crm", "marketing", "finance"),
}

SECTION_FEATURE_REQUIREMENTS = {
    "pipeline": "crm_pipeline",
    "leads": "crm_leads",
    "quotations": "crm_quotes",
    "quotations_verify": "crm_quotes",
    "customers": "crm",
    "analytics": "rep_analytics",
}


def enforce_section_access(db: Session, *, tenant_id: int, user: User, section: SalesCrmSection) -> None:
    allowed_roles = SECTION_ROLE_REQUIREMENTS[section]
    if getattr(user, "role", None) not in allowed_roles:
        raise HTTPException(
            status_code=403,
            detail=f"Role '{getattr(user, 'role', None)}' cannot access Sales & CRM '{section}' AI assistant.",
        )
    req_feature = SECTION_FEATURE_REQUIREMENTS[section]
    if not has_tenant_feature(db, tenant_id, req_feature):
        raise HTTPException(
            status_code=403,
            detail=f"FEATURE_DISABLED: '{req_feature}' is not enabled for this tenant.",
        )


def _record_turn(db: Session, *, tenant_id: int, user: User, session_id: str, section: SalesCrmSection, user_msg: str, assistant_reply: str) -> None:
    conv = (
        db.query(AIConversation)
        .filter(
            AIConversation.session_id == session_id,
            AIConversation.agent_type == f"{AGENT_TYPE}:{section}",
            AIConversation.tenant_id == tenant_id,
            AIConversation.user_id == user.id,
        )
        .first()
    )
    if conv is None:
        conv = AIConversation(
            tenant_id=tenant_id,
            user_id=user.id,
            session_id=session_id,
            agent_type=f"{AGENT_TYPE}:{section}",
        )
        db.add(conv)
        db.flush()
    db.add(AIMessage(conversation_id=conv.id, role="user", content=user_msg))
    db.add(AIMessage(conversation_id=conv.id, role="assistant", content=assistant_reply))
    db.commit()


async def handle_sales_crm_message(
    db: Session,
    *,
    section: SalesCrmSection,
    message: str,
    session_id: Optional[str],
    tenant_id: int,
    user: User,
    context_id: Optional[int] = None,
    period: str = "30d",
    idempotency_key: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> SalesCrmAgentOut:
    enforce_section_access(db, tenant_id=tenant_id, user=user, section=section)
    sid = (session_id or "").strip() or uuid.uuid4().hex

    token_ctx = set_ai_tenant_context(tenant_id)
    try:
        raw = await process_sales_crm_message(
            db,
            section=section,
            message=message,
            session_id=sid,
            tenant_id=tenant_id,
            user=user,
            context_id=context_id,
            period=period or "30d",
        )
    except LLMProviderError as exc:
        audit_service.record(
            db,
            action="ai.provider_failure",
            actor=user,
            entity_type="sales_crm_ai",
            entity_id=section,
            reason=f"provider={exc.provider}: {exc.detail}"[:400],
            tenant_id=tenant_id,
            ip_address=ip_address,
        )
        db.commit()
        return SalesCrmAgentOut(
            reply="AI provider is temporarily unavailable — manual CRM controls remain fully operational.",
            session_id=sid,
            section=section,
            intent="unavailable",
            status="unavailable",
        )
    finally:
        reset_ai_tenant_context(token_ctx)

    _record_turn(
        db,
        tenant_id=tenant_id,
        user=user,
        session_id=sid,
        section=section,
        user_msg=message,
        assistant_reply=raw["reply"],
    )
    return SalesCrmAgentOut(**raw)


async def confirm_sales_crm_action(
    db: Session,
    *,
    confirmation_token: str,
    tenant_id: int,
    user: User,
    section: Optional[SalesCrmSection] = None,
    idempotency_key: Optional[str] = None,
) -> SalesCrmAgentOut:
    if section:
        enforce_section_access(db, tenant_id=tenant_id, user=user, section=section)

    body_bytes = json.dumps({"confirmation_token": confirmation_token}, sort_keys=True).encode("utf-8")
    if idempotency_key:
        cached = get_cached_idempotency_response(
            db,
            user_id=user.id,
            endpoint=f"sales_crm_confirm:{section or 'any'}",
            idempotency_key=idempotency_key,
            body_bytes=body_bytes,
        )
        if cached is not None:
            _status, cached_body = cached
            if isinstance(cached_body, dict):
                return SalesCrmAgentOut(**cached_body)

    result = execute_confirmed_sales_crm_action(
        db,
        confirmation_token=confirmation_token,
        tenant_id=tenant_id,
        user=user,
        expected_section=section,
    )
    if idempotency_key:
        save_idempotency_response(
            db,
            user_id=user.id,
            endpoint=f"sales_crm_confirm:{section or 'any'}",
            idempotency_key=idempotency_key,
            body_bytes=body_bytes,
            response_status=200,
            response_data=result,
        )
    return SalesCrmAgentOut(**result)


def get_sales_crm_overview(
    db: Session,
    *,
    section: SalesCrmSection,
    tenant_id: int,
    user: User,
    period: str = "30d",
) -> SalesCrmOverviewOut:
    enforce_section_access(db, tenant_id=tenant_id, user=user, section=section)

    if section == "pipeline":
        h = crm_service.get_pipeline_health(tenant_id=tenant_id, db=db)
        return SalesCrmOverviewOut(
            section=section,
            tenant_id=tenant_id,
            metrics={
                "open_leads": h["open_leads"],
                "stuck_leads": h["stuck_leads_count"],
                "due_followups": h["due_or_overdue_followups"],
                "open_value_inr": h["open_pipeline_value_inr"],
            },
            highlights=[f"{h['stuck_leads_count']} stuck deal(s) >7 days in stage; {h['due_or_overdue_followups']} due follow-up(s)."],
        )

    if section == "leads":
        dash = crm_service.get_crm_dashboard(tenant_id=tenant_id, db=db)
        return SalesCrmOverviewOut(
            section=section,
            tenant_id=tenant_id,
            metrics={
                "total_leads": dash.total_leads,
                "new_leads": dash.new_leads,
                "qualified_leads": dash.qualified_leads,
                "conversion_rate_pct": dash.conversion_rate_pct,
            },
            highlights=[f"{dash.new_leads} new lead(s) awaiting qualification; {dash.conversion_rate_pct}% conversion rate."],
        )

    if section == "quotations_verify":
        quotes = crm_service.list_quotations(tenant_id=tenant_id, db=db)
        awaiting = sum(1 for q in quotes if getattr(q, "verification_status", "pending_verification") == "pending_verification")
        corrections = sum(1 for q in quotes if getattr(q, "verification_status", "") == "requires_correction" or q.status == "requires_correction")
        pending_appr = sum(1 for q in quotes if getattr(q, "approval_status", "") == "pending_approval" or q.status == "pending_approval")
        low_margin = sum(1 for q in quotes if q.requires_margin_approval)
        return SalesCrmOverviewOut(
            section=section,
            tenant_id=tenant_id,
            metrics={
                "awaiting_verification": awaiting,
                "requires_correction": corrections,
                "pending_approval": pending_appr,
                "low_margin": low_margin,
            },
            highlights=[
                f"{awaiting} quote(s) awaiting cost audit · {corrections} require correction · {pending_appr} pending admin approval."
            ],
        )

    if section == "quotations":
        summary = crm_service.get_sales_crm_analytics(tenant_id=tenant_id, db=db, period=period)
        return SalesCrmOverviewOut(
            section=section,
            tenant_id=tenant_id,
            metrics={
                "total_quotes": summary["total_quotes"],
                "accepted_quotes": summary["accepted_quotes"],
                "avg_gross_margin_pct": summary["avg_gross_margin_pct"],
                "margin_flagged": summary["margin_approval_flagged_quotes"],
            },
            highlights=[f"Avg gross margin {summary['avg_gross_margin_pct']}%; {summary['margin_approval_flagged_quotes']} quote(s) require manager margin approval."],
        )

    if section == "customers":
        summary = crm_service.get_customer_dashboard_summary(tenant_id=tenant_id, db=db)
        customers = crm_service.list_crm_customers(tenant_id=tenant_id, db=db, limit=500)
        credit = sum(1 for c in customers if c["is_credit_approved"])
        return SalesCrmOverviewOut(
            section=section,
            tenant_id=tenant_id,
            metrics={
                "total_customers": summary["total_customers"],
                "active_customers": summary["active_customers"],
                "credit_approved": credit,
                "with_active_quotations": summary["with_active_quotations"],
                "requiring_followup": summary["requiring_followup"],
            },
            highlights=[
                f"{summary['total_customers']} tenant customer(s) ({summary['active_customers']} active, {summary['with_active_quotations']} w/ quotes, {summary['requiring_followup']} need follow-up)."
            ],
        )

    summary = crm_service.get_sales_crm_analytics(tenant_id=tenant_id, db=db, period=period)
    return SalesCrmOverviewOut(
        section=section,
        tenant_id=tenant_id,
        metrics={
            "lead_conversion_rate_pct": summary["lead_conversion_rate_pct"],
            "quote_win_rate_pct": summary["quote_win_rate_pct"],
            "avg_gross_margin_pct": summary["avg_gross_margin_pct"],
            "quoted_value_inr": summary["total_quoted_value_inr"],
        },
        highlights=[f"Quote win rate {summary['quote_win_rate_pct']}%; lead conversion {summary['lead_conversion_rate_pct']}% ({period})."],
    )
