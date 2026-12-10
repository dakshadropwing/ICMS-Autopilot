"""QA / Exception Agent — centralized request/service entry point.

Mirrors app/services/ai_pickup_service.py's shape exactly: no
anonymous/optional-auth path (app/api/ai_exception.py hard-requires staff in
EXCEPTION_STAFF_ROLES before this is ever called), so `user`/`tenant_id` are
always real. `actor_user_id` passed into the agent is always `user.id` — the
authenticated caller's own, server-resolved identity — the model never
supplies or influences it.
"""
import datetime
import logging
import uuid
from typing import Optional

from sqlalchemy.orm import Session

from app.ai.agents.qa_exception_conversation_agent import qa_exception_conversation_agent
from app.ai.llm_client import LLMProviderError
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.user import User
from app.schemas.ai import QAExceptionAgentResponse
from app.services import audit_service

logger = logging.getLogger("icms.ai.exception_service")

AGENT_TYPE = "qa_exception_agent"


def _get_or_create_conversation(db: Session, session_id: str, tenant_id: int, user: User) -> AIConversation:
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
    if conv is not None and conv.user_id is not None and conv.user_id != user.id:
        # Never let a second staff member reusing the same session_id
        # continue someone else's in-progress assign/escalate/resolve
        # confirmation.
        conv = None
    if conv is None:
        conv = AIConversation(
            tenant_id=tenant_id, user_id=user.id, session_id=session_id,
            agent_type=AGENT_TYPE, agent_state={},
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
    full_history = qa_exception_conversation_agent.get_session_history(session_id)
    new_turns = full_history[len(history_before):]
    for turn in new_turns:
        db.add(AIMessage(conversation_id=conversation.id, role=turn["role"], content=turn["content"]))
    conversation.last_message_at = datetime.datetime.utcnow()


async def handle_exception_request(
    db: Session,
    *,
    message: str,
    session_id: Optional[str],
    tenant_id: int,
    user: User,
    ip_address: Optional[str] = None,
) -> QAExceptionAgentResponse:
    session_id = session_id or uuid.uuid4().hex

    conversation = _get_or_create_conversation(db, session_id, tenant_id, user)
    history_before = _load_history(db, conversation)
    qa_exception_conversation_agent.hydrate_session(session_id, history_before, conversation.agent_state or {})

    try:
        result = await qa_exception_conversation_agent.handle_message(
            message=message, session_id=session_id, tenant_id=tenant_id, actor_user_id=user.id,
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
        logger.error("QA Exception agent provider failure (session=%s, tenant=%s): %s", session_id, tenant_id, e)
        return QAExceptionAgentResponse(
            session_id=session_id, status="unavailable",
            reply="I'm temporarily unable to help right now — please try again shortly, or use the Exceptions admin panel directly.",
        )

    state = qa_exception_conversation_agent.get_session_state(session_id)
    conversation.agent_state = state
    if result["status"] == "action_taken" and result.get("exception_id") and not conversation.linked_entity_id:
        conversation.linked_entity_type = "exception"
        conversation.linked_entity_id = result["exception_id"]

    if result["status"] == "action_taken":
        audit_service.record(
            db, action="ai.exception_action", actor=user,
            entity_type="exception", entity_id=result.get("exception_id"),
            new_value={"reply": result["reply"]},
            reason=f"qa_exception_agent session={session_id}",
            tenant_id=tenant_id, ip_address=ip_address,
        )

    _persist_new_turns(db, conversation, history_before, session_id)
    db.commit()

    return QAExceptionAgentResponse(
        session_id=session_id,
        status=result["status"],
        reply=result["reply"],
        exception_id=result.get("exception_id"),
        missing_fields=result.get("missing_fields", []),
    )
