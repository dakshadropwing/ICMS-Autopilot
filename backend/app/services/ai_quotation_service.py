"""Sales & Quotation Agent — centralized request/service entry point.

Mirrors app/services/ai_lead_service.py's shape exactly (resolve/create the
durable conversation, hydrate the agent, invoke it, persist only what it
actually produced, audit every CRM mutation). Reuses the same generic
`AIConversation.agent_state`/`linked_entity_*` columns Agent 2 added, with
`linked_entity_type="crm_quotation"`.
"""
import datetime
import logging
import uuid
from typing import Optional

from sqlalchemy.orm import Session

from app.ai.agents.quotation_agent import sales_quotation_agent
from app.ai.llm_client import LLMProviderError
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.user import User
from app.schemas.ai import QuotationRequestResponse
from app.services import audit_service

logger = logging.getLogger("icms.ai.quotation_service")

AGENT_TYPE = "quotation_agent"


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
            # never merge into someone else's conversation.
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
    full_history = sales_quotation_agent.get_session_history(session_id)
    new_turns = full_history[len(history_before):]
    for turn in new_turns:
        db.add(AIMessage(conversation_id=conversation.id, role=turn["role"], content=turn["content"]))
    conversation.last_message_at = datetime.datetime.utcnow()


async def handle_quotation_request(
    db: Session,
    *,
    message: str,
    session_id: Optional[str],
    tenant_id: Optional[int],
    user: Optional[User],
    ip_address: Optional[str] = None,
) -> QuotationRequestResponse:
    if tenant_id is None:
        # Pricing and quotations are real, tenant-owned business data — there
        # is no safe tenant-agnostic fallback, unlike the Website Assistant's
        # purely informational tools.
        return QuotationRequestResponse(
            session_id=session_id or uuid.uuid4().hex,
            status="unavailable",
            reply="I can't generate quotes for this domain right now — please contact us directly.",
        )

    session_id = session_id or uuid.uuid4().hex

    conversation = _get_or_create_conversation(db, session_id, tenant_id, user)
    history_before = _load_history(db, conversation)
    sales_quotation_agent.hydrate_session(
        session_id, history_before, conversation.agent_state or {}, conversation.linked_entity_id,
    )

    try:
        result = await sales_quotation_agent.request_quote(
            message=message, session_id=session_id, tenant_id=tenant_id,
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
        logger.error("Quotation agent provider failure (session=%s, tenant=%s): %s", session_id, tenant_id, e)
        return QuotationRequestResponse(
            session_id=session_id,
            status="unavailable",
            reply="I'm temporarily unable to generate a quote — please try again shortly, or contact us directly.",
        )

    state = sales_quotation_agent.get_session_state(session_id)
    conversation.agent_state = state["collected"]
    if state["quote_id"] and not conversation.linked_entity_id:
        conversation.linked_entity_type = "crm_quotation"
        conversation.linked_entity_id = state["quote_id"]

    if result["status"] == "recorded" and result.get("quote_id"):
        audit_service.record(
            db, action="ai.quotation_created",
            actor=user, entity_type="crm_quotation", entity_id=result["quote_id"],
            new_value={
                "quote_number": result.get("quote_number"),
                "final_total": result.get("final_total"),
                "currency": result.get("currency"),
                "courier_name": result.get("courier_name"),
                "fields": state["collected"],
            },
            reason=f"quotation_agent session={session_id}",
            tenant_id=tenant_id, ip_address=ip_address,
        )
    elif result["status"] == "unavailable":
        audit_service.record(
            db, action="ai.crm_mutation_failure", actor=user,
            entity_type="ai_conversation", entity_id=conversation.id,
            reason=f"quotation_agent session={session_id}: CRM quotation creation did not succeed",
            tenant_id=tenant_id, ip_address=ip_address,
        )

    _persist_new_turns(db, conversation, history_before, session_id)
    db.commit()

    return QuotationRequestResponse(
        session_id=session_id,
        status=result["status"],
        reply=result["reply"],
        quote_id=result.get("quote_id"),
        quote_number=result.get("quote_number"),
        final_total=result.get("final_total"),
        currency=result.get("currency"),
        courier_name=result.get("courier_name"),
        service_name=result.get("service_name"),
        estimated_days=result.get("estimated_days"),
        valid_until=result.get("valid_until"),
        missing_fields=result.get("missing_fields", []),
    )
