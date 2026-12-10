"""CRM Pipeline Agent — centralized request/service entry point. Mirrors
app/services/ai_vendor_service.py's shape: staff-only, hard auth before this
is ever called.
"""
import datetime
import logging
import uuid
from typing import Optional

from sqlalchemy.orm import Session

from app.ai.agents.crm_conversation_agent import crm_conversation_agent
from app.ai.llm_client import LLMProviderError
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.user import User
from app.schemas.ai import CrmAgentResponse
from app.services import audit_service

logger = logging.getLogger("icms.ai.crm_service")

AGENT_TYPE = "crm_agent"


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
    full_history = crm_conversation_agent.get_session_history(session_id)
    new_turns = full_history[len(history_before):]
    for turn in new_turns:
        db.add(AIMessage(conversation_id=conversation.id, role=turn["role"], content=turn["content"]))
    conversation.last_message_at = datetime.datetime.utcnow()


async def handle_crm_request(
    db: Session,
    *,
    message: str,
    session_id: Optional[str],
    tenant_id: int,
    user: User,
    ip_address: Optional[str] = None,
) -> CrmAgentResponse:
    session_id = session_id or uuid.uuid4().hex

    conversation = _get_or_create_conversation(db, session_id, tenant_id, user)
    history_before = _load_history(db, conversation)
    crm_conversation_agent.hydrate_session(session_id, history_before, conversation.agent_state or {})

    try:
        result = await crm_conversation_agent.handle_message(
            message=message, session_id=session_id, tenant_id=tenant_id, actor_user_id=user.id, db=db,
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
        logger.error("CRM agent provider failure (session=%s, tenant=%s): %s", session_id, tenant_id, e)
        return CrmAgentResponse(
            session_id=session_id, status="unavailable",
            reply="I'm temporarily unable to help with that right now — please try again shortly.",
        )

    state = crm_conversation_agent.get_session_state(session_id)
    conversation.agent_state = state

    if result["status"] in ("ok", "action_taken") and result.get("lead_id"):
        action_type = result.get("action_type")
        if action_type == "create_lead":
            audit_action = "ai.crm_lead_created"
        elif action_type == "update_lead":
            audit_action = "ai.crm_lead_updated"
        else:
            audit_action = "ai.crm_pipeline_stage_moved"
        audit_service.record(
            db, action=audit_action, actor=user,
            entity_type="crm_lead", entity_id=result.get("lead_id"),
            new_value={"reply": result["reply"], "action_type": action_type},
            reason=f"crm_agent session={session_id}",
            tenant_id=tenant_id, ip_address=ip_address,
        )

    _persist_new_turns(db, conversation, history_before, session_id)
    db.commit()

    return CrmAgentResponse(
        session_id=session_id,
        status=result["status"],
        reply=result["reply"],
        lead_id=result.get("lead_id"),
        missing_fields=result.get("missing_fields", []),
    )
