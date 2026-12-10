"""Lead Qualification Agent — centralized request/service entry point.

Mirrors app/services/ai_assistant_service.py's shape exactly (resolve/create
the durable conversation, hydrate the agent, invoke it, persist only what it
actually produced, audit every CRM mutation) rather than inventing a second
pattern. The one real difference: this agent accumulates structured fields
across turns (`AIConversation.agent_state`), not just chat history.
"""
import datetime
import logging
import uuid
from typing import Optional

from sqlalchemy.orm import Session

from app.ai.agents.lead_agent import lead_qualification_agent
from app.ai.llm_client import LLMProviderError
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.user import User
from app.schemas.ai import LeadQualifyResponse
from app.services import audit_service

logger = logging.getLogger("icms.ai.lead_service")

AGENT_TYPE = "lead_agent"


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
            # One-way promotion: a visitor who started anonymously and then
            # logged in (same session_id) gets the rest of that conversation
            # attributed to their real account. Mirrors
            # ai_assistant_service.py's identical fix.
            conv.user_id = user.id
        elif conv.user_id is not None and user is not None and conv.user_id != user.id:
            # A DIFFERENT authenticated identity is reusing this session_id
            # (e.g. a shared browser where a second person logged in without
            # the frontend clearing its stored session_id first) — never
            # merge their messages into someone else's conversation. Treat
            # as not-found so a fresh, correctly-owned row gets created below.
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
    full_history = lead_qualification_agent.get_session_history(session_id)
    new_turns = full_history[len(history_before):]
    for turn in new_turns:
        db.add(AIMessage(conversation_id=conversation.id, role=turn["role"], content=turn["content"]))
    conversation.last_message_at = datetime.datetime.utcnow()


async def handle_lead_qualification_message(
    db: Session,
    *,
    message: str,
    session_id: Optional[str],
    tenant_id: Optional[int],
    user: Optional[User],
    ip_address: Optional[str] = None,
) -> LeadQualifyResponse:
    if tenant_id is None:
        # Unlike the Website Assistant's informational tools, every CRM
        # mutation here is tenant-scoped data — there is no safe "public,
        # tenant-agnostic" fallback for writing a lead record.
        return LeadQualifyResponse(
            session_id=session_id or uuid.uuid4().hex,
            status="unavailable",
            reply="I can't process enquiries from this domain right now — please contact us directly.",
        )

    session_id = session_id or uuid.uuid4().hex

    conversation = _get_or_create_conversation(db, session_id, tenant_id, user)
    history_before = _load_history(db, conversation)
    lead_qualification_agent.hydrate_session(
        session_id, history_before, conversation.agent_state or {}, conversation.linked_entity_id,
    )

    try:
        result = await lead_qualification_agent.qualify(
            message=message,
            session_id=session_id,
            tenant_id=tenant_id,
            created_by_user_id=user.id if user else None,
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
        logger.error("Lead agent provider failure (session=%s, tenant=%s): %s", session_id, tenant_id, e)
        return LeadQualifyResponse(
            session_id=session_id,
            status="unavailable",
            reply="I'm temporarily unable to process your enquiry — please try again shortly, or contact us directly.",
        )

    # Persist accumulated state (from the agent's in-memory session, the
    # source of truth for this turn) back onto the durable conversation row.
    state = lead_qualification_agent.get_session_state(session_id)
    conversation.agent_state = state["collected"]
    if state["lead_id"] and not conversation.linked_entity_id:
        conversation.linked_entity_type = "crm_lead"
        conversation.linked_entity_id = state["lead_id"]

    if result["status"] == "recorded":
        audit_service.record(
            db, action="ai.lead_qualification",
            actor=user, entity_type="crm_lead", entity_id=result["lead_id"],
            new_value={
                "created": result["created"],
                "lead_score": result.get("lead_score"),
                "score_category": result.get("score_category"),
                "pipeline_stage": result.get("pipeline_stage"),
                "fields": state["collected"],
            },
            reason=f"lead_agent session={session_id}",
            tenant_id=tenant_id, ip_address=ip_address,
        )
    elif result["status"] == "unavailable":
        audit_service.record(
            db, action="ai.crm_mutation_failure", actor=user,
            entity_type="ai_conversation", entity_id=conversation.id,
            reason=f"lead_agent session={session_id}: CRM mutation did not succeed",
            tenant_id=tenant_id, ip_address=ip_address,
        )

    _persist_new_turns(db, conversation, history_before, session_id)
    db.commit()

    return LeadQualifyResponse(
        session_id=session_id,
        status=result["status"],
        reply=result["reply"],
        lead_id=result.get("lead_id"),
        created=result.get("created", False),
        lead_score=result.get("lead_score"),
        score_category=result.get("score_category"),
        pipeline_stage=result.get("pipeline_stage"),
        missing_fields=result.get("missing_fields", []),
    )
