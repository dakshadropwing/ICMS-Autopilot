"""Pricing Agent — centralized request/service entry point.

Mirrors app/services/ai_quotation_service.py's shape exactly (resolve/create
the durable conversation, hydrate the agent, invoke it, persist only what it
actually produced, audit every quote generated). This agent never creates a
CRM/business record, so there is no `linked_entity_*` to set here — see
app/ai/agents/pricing_agent.py's module docstring for why.
"""
import datetime
import logging
import uuid
from typing import Optional

from sqlalchemy.orm import Session

from app.ai.agents.pricing_agent import pricing_agent
from app.ai.llm_client import LLMProviderError
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.user import User
from app.schemas.ai import PricingAgentResponse
from app.services import audit_service

logger = logging.getLogger("icms.ai.pricing_service")

AGENT_TYPE = "pricing_agent"

# Restricted to roles explicitly authorized to view internal buy costs and margins.
# Generic "staff" is intentionally excluded.
STAFF_ROLES = ("superadmin", "admin", "finance", "operations")


def _get_or_create_conversation(
    db: Session, session_id: str, tenant_id: Optional[int], user: Optional[User],
) -> AIConversation:
    conv = (
        db.query(AIConversation)
        .filter(
            AIConversation.session_id == session_id,
            AIConversation.agent_type == AGENT_TYPE,
            AIConversation.tenant_id == tenant_id,
        )
        .order_by(AIConversation.id.desc())
        .first()
    )
    if conv is not None:
        if conv.user_id is None and user is not None:
            # One-way promotion — mirrors ai_quotation_service.py's identical fix.
            conv.user_id = user.id
        elif conv.user_id is not None and user is not None and conv.user_id != user.id:
            # A different authenticated identity reusing this session_id —
            # never merge into someone else's conversation (could otherwise
            # leak one customer's collected shipment/pricing context to
            # another, or let a customer session silently become staff).
            conv = None
    if conv is None:
        conv = AIConversation(
            tenant_id=tenant_id,
            user_id=user.id if user else None,
            session_id=session_id,
            agent_type=AGENT_TYPE,
            agent_state={},
        )
        db.add(conv)
        db.commit()
        db.refresh(conv)
    return conv


def _load_history(db: Session, conversation: AIConversation):
    rows = (
        db.query(AIMessage)
        .filter(AIMessage.conversation_id == conversation.id)
        .order_by(AIMessage.created_at.asc(), AIMessage.id.asc())
        .limit(40)
        .all()
    )
    return [{"role": r.role, "content": r.content} for r in rows]


def _persist_new_turns(db: Session, conversation: AIConversation, history_before, session_id: str):
    full_history = pricing_agent.get_session_history(session_id)
    new_turns = full_history[len(history_before):]
    for turn in new_turns:
        db.add(AIMessage(conversation_id=conversation.id, role=turn["role"], content=turn["content"]))
    conversation.last_message_at = datetime.datetime.utcnow()


async def handle_pricing_request(
    db: Session,
    *,
    message: str,
    session_id: Optional[str],
    tenant_id: Optional[int],
    user: Optional[User],
    ip_address: Optional[str] = None,
) -> PricingAgentResponse:
    if tenant_id is None:
        # Pricing is real, tenant-owned business data (lane rates, country
        # overrides, customer-specific rules) — there is no safe
        # tenant-agnostic fallback, unlike the Website Assistant's purely
        # informational tools.
        return PricingAgentResponse(
            session_id=session_id or uuid.uuid4().hex,
            status="unavailable",
            reply="I can't calculate pricing for this domain right now — please contact us directly.",
        )

    session_id = session_id or uuid.uuid4().hex
    is_staff = bool(user and user.role in STAFF_ROLES)
    # Never let a logged-in customer's own id be anything other than their
    # own — and never any id at all for an anonymous visitor. Staff may
    # still ask the agent to quote "for customer X" via chat (see
    # pricing_agent.py's session.collected["customer_id"] handling), which
    # is a conscious, staff-only exception mirroring app/api/pricing.py's
    # own _scope_customer_id.
    customer_id = user.id if (user is not None and not is_staff) else None

    conversation = _get_or_create_conversation(db, session_id, tenant_id, user)
    history_before = _load_history(db, conversation)
    pricing_agent.hydrate_session(session_id, history_before, conversation.agent_state or {})

    try:
        result = await pricing_agent.request_pricing(
            message=message, session_id=session_id, is_staff=is_staff, customer_id=customer_id, tenant_id=tenant_id,
        )
    except LLMProviderError as e:
        _persist_new_turns(db, conversation, history_before, session_id)
        audit_service.record(
            db, action="ai.provider_failure", actor=user,
            entity_type="ai_conversation", entity_id=conversation.id,
            reason=f"provider={e.provider}: {e.detail}"[:500],
            tenant_id=tenant_id, ip_address=ip_address,
        )
        db.commit()
        logger.error("Pricing agent provider failure (session=%s, tenant=%s): %s", session_id, tenant_id, e)
        return PricingAgentResponse(
            session_id=session_id,
            status="unavailable",
            reply="I'm temporarily unable to calculate pricing — please try again shortly, or contact us directly.",
        )

    state = pricing_agent.get_session_state(session_id)
    conversation.agent_state = state["collected"]

    if result["status"] == "quoted":
        # Defense in depth: staff_breakdown/requires_ceo_approval must never
        # reach a non-staff caller even if an upstream bug forgot to gate
        # them — re-asserted here, at the outermost layer, not just in the
        # agent/tool.
        staff_breakdown = result.get("staff_breakdown") if is_staff else []
        requires_ceo_approval = bool(result.get("requires_ceo_approval")) if is_staff else False
        audit_service.record(
            db, action="ai.pricing_quote_generated", actor=user,
            entity_type="ai_conversation", entity_id=conversation.id,
            new_value={
                "destination_country": result.get("destination_country"),
                "chargeable_weight": result.get("chargeable_weight"),
                "is_staff": is_staff,
                "requires_ceo_approval": requires_ceo_approval,
                "cheapest_total": (result["options"][0]["total"] if result.get("options") else None),
            },
            reason=f"pricing_agent session={session_id}",
            tenant_id=tenant_id, ip_address=ip_address,
        )
    else:
        staff_breakdown = []
        requires_ceo_approval = False

    _persist_new_turns(db, conversation, history_before, session_id)
    db.commit()

    return PricingAgentResponse(
        session_id=session_id,
        status=result["status"],
        reply=result["reply"],
        destination_country=result.get("destination_country"),
        chargeable_weight=result.get("chargeable_weight"),
        options=result.get("options") or [],
        staff_breakdown=staff_breakdown,
        requires_ceo_approval=requires_ceo_approval,
        missing_fields=result.get("missing_fields", []),
    )
