"""Payment Agent — centralized request/service entry point.

Mirrors app/services/ai_pickup_service.py's shape. Reachable by any
authenticated user (customer or staff) — there is no anonymous path, since
payment data is sensitive financial information for every caller, not just
staff. `tenant_id` comes from `get_tenant_id` (self-tenant, superadmin may
override), `user_id`/`role` are always the real, server-resolved
authenticated caller — never supplied or influenced by the model.
"""
import datetime
import logging
import uuid
from typing import Optional

from sqlalchemy.orm import Session

from app.ai.agents.payment_agent import payment_agent
from app.ai.llm_client import LLMProviderError
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.user import User
from app.schemas.ai import PaymentAgentResponse
from app.services import audit_service

logger = logging.getLogger("icms.ai.payment_service")

AGENT_TYPE = "payment_agent"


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
        # Never let a second identity reusing the same session_id continue
        # someone else's payment conversation — this is financial data.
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
    full_history = payment_agent.get_session_history(session_id)
    new_turns = full_history[len(history_before):]
    for turn in new_turns:
        db.add(AIMessage(conversation_id=conversation.id, role=turn["role"], content=turn["content"]))
    conversation.last_message_at = datetime.datetime.utcnow()


async def handle_payment_request(
    db: Session,
    *,
    message: str,
    session_id: Optional[str],
    tenant_id: int,
    user: User,
    ip_address: Optional[str] = None,
) -> PaymentAgentResponse:
    session_id = session_id or uuid.uuid4().hex

    conversation = _get_or_create_conversation(db, session_id, tenant_id, user)
    history_before = _load_history(db, conversation)
    payment_agent.hydrate_session(session_id, history_before, conversation.agent_state or {})

    try:
        result = await payment_agent.handle_message(
            message=message, session_id=session_id, tenant_id=tenant_id, user_id=user.id, role=user.role,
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
        logger.error("Payment agent provider failure (session=%s, tenant=%s): %s", session_id, tenant_id, e)
        return PaymentAgentResponse(
            session_id=session_id, status="unavailable",
            reply="I'm temporarily unable to help with payments right now — please try again shortly, or use the payment page directly.",
        )

    state = payment_agent.get_session_state(session_id)
    conversation.agent_state = state
    if result["status"] == "action_taken" and result.get("shipment_id") and not conversation.linked_entity_id:
        conversation.linked_entity_type = "shipment"
        conversation.linked_entity_id = result["shipment_id"]

    if result["status"] == "action_taken" and result.get("order_id") and result.get("newly_created"):
        audit_service.record(
            db, action="ai.payment_order_requested", actor=user,
            entity_type="shipment", entity_id=result.get("shipment_id"),
            new_value={"order_id": result.get("order_id"), "booking_number": result.get("booking_number")},
            reason=f"payment_agent session={session_id}",
            tenant_id=tenant_id, ip_address=ip_address,
        )

    _persist_new_turns(db, conversation, history_before, session_id)
    db.commit()

    return PaymentAgentResponse(
        session_id=session_id,
        status=result["status"],
        reply=result["reply"],
        shipment_id=result.get("shipment_id"),
        booking_number=result.get("booking_number"),
        payment_status=result.get("payment_status"),
        total_price=result.get("total_price"),
        order_id=result.get("order_id"),
        missing_fields=result.get("missing_fields", []),
    )
