"""Operations & Shipment Agent — centralized request/service entry point.

Unlike Agents 1-4's services, there is no anonymous/optional-auth path here
at all: `app/api/ai_operations.py` hard-requires an authenticated staff user
in `OPS_ROLES` before this function is ever called, so `user` and
`tenant_id` are always real and non-null. Mirrors the other services'
shape otherwise: resolve/create the durable conversation, hydrate the agent,
invoke it, persist only what it actually produced, audit every tool
execution.
"""
import datetime
import logging
import uuid
from typing import Optional

from sqlalchemy.orm import Session

from app.ai.agents.operations_agent import operations_agent
from app.ai.llm_client import LLMProviderError
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.user import User
from app.schemas.ai import OperationsRequestResponse
from app.services import audit_service

logger = logging.getLogger("icms.ai.operations_service")

AGENT_TYPE = "operations_agent"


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
        # Defense-in-depth: this route is always authenticated (no anonymous
        # path), so a conversation here always has a real owner from
        # creation — but never let a second staff member reusing the same
        # session_id (e.g. a shared browser) continue someone else's thread.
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
    full_history = operations_agent.get_session_history(session_id)
    new_turns = full_history[len(history_before):]
    for turn in new_turns:
        db.add(AIMessage(conversation_id=conversation.id, role=turn["role"], content=turn["content"]))
    conversation.last_message_at = datetime.datetime.utcnow()


async def handle_operations_request(
    db: Session,
    *,
    message: str,
    session_id: Optional[str],
    tenant_id: int,
    user: User,
    shipment_reference: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> OperationsRequestResponse:
    session_id = session_id or uuid.uuid4().hex

    conversation = _get_or_create_conversation(db, session_id, tenant_id, user)
    history_before = _load_history(db, conversation)
    operations_agent.hydrate_session(session_id, history_before, conversation.agent_state or {})

    try:
        result = await operations_agent.handle_message(
            message=message, session_id=session_id, tenant_id=tenant_id,
            actor_user_id=user.id, default_reference=shipment_reference,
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
        logger.error("Operations agent provider failure (session=%s, tenant=%s): %s", session_id, tenant_id, e)
        return OperationsRequestResponse(
            session_id=session_id, status="unavailable",
            reply="I'm temporarily unable to help right now — please try again shortly, or use the shipment detail view directly.",
        )

    state = operations_agent.get_session_state(session_id)
    conversation.agent_state = {
        "last_reference": state["last_reference"],
        "pending_confirmation": state.get("pending_confirmation", False),
        "pending_intent": state.get("pending_intent"),
        "pending_payload": state.get("pending_payload"),
        "pending_confirmation_record": state.get("pending_confirmation_record"),
    }

    if result["status"] == "action_taken":
        audit_service.record(
            db, action="ai.operations_action", actor=user,
            entity_type="shipment", entity_id=result.get("shipment_id") or state["last_reference"],
            new_value={"reply": result["reply"]},
            reason=f"operations_agent session={session_id}",
            tenant_id=tenant_id, ip_address=ip_address,
        )
    elif result["status"] == "unavailable":
        audit_service.record(
            db, action="ai.operations_action_failure", actor=user,
            entity_type="ai_conversation", entity_id=conversation.id,
            reason=f"operations_agent session={session_id}: tool call did not succeed",
            tenant_id=tenant_id, ip_address=ip_address,
        )

    _persist_new_turns(db, conversation, history_before, session_id)
    db.commit()

    return OperationsRequestResponse(
        session_id=session_id,
        status=result["status"],
        reply=result["reply"],
        shipment_id=result.get("shipment_id"),
        missing_fields=result.get("missing_fields", []),
    )
