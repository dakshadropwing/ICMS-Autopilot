"""Customer Support Agent — centralized request/service entry point.

Mirrors app/services/ai_quotation_service.py's shape exactly: resolve/create
the durable conversation, hydrate the agent, invoke it, persist only what it
actually produced, audit every ticket mutation. Unlike quotations, this agent
is useful even for a user whose tenant can't be resolved AND who isn't
logged in yet (e.g. "where's my package" before they've identified
themselves) — but ticket filing and payment lookups still degrade to an
explicit `auth_required`/guided-question state rather than silently using a
wrong tenant, exactly as the agent's own per-intent checks already enforce.
"""
import datetime
import logging
import uuid
from typing import Optional

from sqlalchemy.orm import Session

from app.ai.agents.customer_support_agent import customer_support_agent
from app.ai.llm_client import LLMProviderError
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.user import User
from app.schemas.ai import SupportRequestResponse
from app.services import audit_service

logger = logging.getLogger("icms.ai.support_service")

AGENT_TYPE = "customer_support_agent"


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
            # One-way promotion — mirrors ai_assistant_service.py's identical fix.
            conv.user_id = user.id
        elif conv.user_id is not None and user is not None and conv.user_id != user.id:
            # A different authenticated identity reusing this session_id —
            # never merge into someone else's conversation. This matters
            # especially here: this agent's `last_reference`/session state
            # can carry shipment/payment context from earlier turns, which
            # must never bleed from one real customer into another.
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
    full_history = customer_support_agent.get_session_history(session_id)
    new_turns = full_history[len(history_before):]
    for turn in new_turns:
        db.add(AIMessage(conversation_id=conversation.id, role=turn["role"], content=turn["content"]))
    conversation.last_message_at = datetime.datetime.utcnow()


async def handle_support_request(
    db: Session,
    *,
    message: str,
    session_id: Optional[str],
    tenant_id: Optional[int],
    user: Optional[User],
    ip_address: Optional[str] = None,
) -> SupportRequestResponse:
    if tenant_id is None:
        # No safe tenant-agnostic path exists for shipment/payment/ticket
        # lookups — every one of them is tenant-scoped data, unlike the
        # Website Assistant's purely informational tools.
        return SupportRequestResponse(
            session_id=session_id or uuid.uuid4().hex,
            status="unavailable",
            reply="I can't look up account details for this domain right now — please contact us directly.",
        )

    session_id = session_id or uuid.uuid4().hex

    conversation = _get_or_create_conversation(db, session_id, tenant_id, user)
    history_before = _load_history(db, conversation)
    # active_ticket_id lives in the conversation's own linked_entity_id
    # column (not agent_state) — merge it in before hydrating, or a ticket
    # created on turn 1 would be invisible to the dedup check on turn 2.
    hydrate_state = dict(conversation.agent_state or {})
    hydrate_state["active_ticket_id"] = conversation.linked_entity_id
    customer_support_agent.hydrate_session(session_id, history_before, hydrate_state)

    try:
        result = await customer_support_agent.handle_message(
            message=message, session_id=session_id, tenant_id=tenant_id, user=user,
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
        logger.error("Support agent provider failure (session=%s, tenant=%s): %s", session_id, tenant_id, e)
        return SupportRequestResponse(
            session_id=session_id,
            status="unavailable",
            reply="I'm temporarily unable to help right now — please try again shortly, or contact us directly.",
        )

    state = customer_support_agent.get_session_state(session_id)
    conversation.agent_state = {
        "collected": state["collected"],
        "last_reference": state["last_reference"],
        "active_ticket_number": state["active_ticket_number"],
    }
    if state["active_ticket_id"] and not conversation.linked_entity_id:
        conversation.linked_entity_type = "support_ticket"
        conversation.linked_entity_id = state["active_ticket_id"]

    if result["status"] in ("ok", "escalated") and result.get("ticket_id"):
        audit_service.record(
            db, action="ai.ticket_escalated" if result["status"] == "escalated" else "ai.ticket_created",
            actor=user, entity_type="support_ticket", entity_id=result["ticket_id"],
            new_value={"ticket_number": result.get("ticket_number"), "status": result["status"]},
            reason=f"customer_support_agent session={session_id}",
            tenant_id=tenant_id, ip_address=ip_address,
        )
    elif result["status"] == "unavailable":
        audit_service.record(
            db, action="ai.support_mutation_failure", actor=user,
            entity_type="ai_conversation", entity_id=conversation.id,
            reason=f"customer_support_agent session={session_id}: tool call did not succeed",
            tenant_id=tenant_id, ip_address=ip_address,
        )

    _persist_new_turns(db, conversation, history_before, session_id)
    db.commit()

    return SupportRequestResponse(
        session_id=session_id,
        status=result["status"],
        reply=result["reply"],
        ticket_id=result.get("ticket_id"),
        ticket_number=result.get("ticket_number"),
        missing_fields=result.get("missing_fields", []),
    )
