"""Concierge — centralized request/service entry point for the unified,
single customer-facing chat widget.

Mirrors every other `ai_*_service.py`'s own shape (`app/api/ai_concierge.py`
stays a thin HTTP adapter over this), but this one never talks to an LLM or
a business-logic tool directly — it resolves/creates its own lightweight
AIConversation row (agent_type="concierge") purely to remember routing
state across turns (which specialist handled the conversation last, that
specialist's own session_id, and a small canonical "known fields" blob for
cross-agent handoff), then hands the actual work to
`app.ai.orchestrator.orchestrator.route_and_dispatch`, which classifies (or
sticks with) an intent and calls that intent's own existing, untouched
`handle_*_request` service function exactly as that agent's dedicated route
already does. Every real conversation turn is still persisted under its own
specialist's AIConversation row (agent_type="lead_agent", "booking_agent",
etc.) by that specialist's own service module — this module's own
AIConversation row never duplicates that chat history, only the routing
metadata needed to keep switching intents feeling like one conversation.
"""
import logging
import uuid
from typing import Optional

from sqlalchemy.orm import Session

from app.ai.governance.guardrails import guardrail_engine
from app.ai.llm_client import LLMProviderError
from app.ai.orchestrator.orchestrator import route_and_dispatch
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.user import User
from app.schemas.ai import (
    ConciergeMessageResponse,
    ConciergeStaffMessageOut,
    ConciergeStatusResponse,
)
from app.services import audit_service

logger = logging.getLogger("icms.ai.concierge_service")

AGENT_TYPE = "concierge"


def _get_or_create_conversation(
    db: Session,
    session_id: str,
    tenant_id: Optional[int],
    user: Optional[User],
) -> AIConversation:
    conv = (
        db.query(AIConversation)
        .filter(
            AIConversation.session_id == session_id,
            AIConversation.agent_type == AGENT_TYPE,
            # `== tenant_id` compiles to `IS NULL` when tenant_id is None,
            # same cross-tenant-collision guard every other agent's own
            # _get_or_create_conversation uses — see
            # app/services/ai_assistant_service.py's copy of this comment.
            AIConversation.tenant_id == tenant_id,
        )
        .order_by(AIConversation.id.desc())
        .first()
    )
    if conv is not None:
        if conv.user_id is None and user is not None:
            conv.user_id = user.id
        elif conv.user_id is not None and (user is None or conv.user_id != user.id):
            logger.warning(
                "[Concierge] Session ownership mismatch on session=%s (owner=%s, caller=%s); allocating isolated session",
                (session_id or "")[:8],
                conv.user_id,
                user.id if user else None,
            )
            conv = None
            session_id = uuid.uuid4().hex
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


async def handle_concierge_message(
    db: Session,
    *,
    message: str,
    session_id: Optional[str],
    tenant_id: Optional[int],
    user: Optional[User],
    ip_address: Optional[str] = None,
) -> ConciergeMessageResponse:
    session_id = session_id or uuid.uuid4().hex
    conversation = _get_or_create_conversation(db, session_id, tenant_id, user)
    session_id = conversation.session_id

    state = conversation.agent_state or {}
    child_sessions = dict(state.get("child_sessions") or {})
    known_fields = dict(state.get("known_fields") or {})
    last_intent = state.get("last_intent")
    last_status = state.get("last_status")

    clean_message, injection_flags = guardrail_engine.sanitize_input(message)
    if injection_flags:
        audit_service.record(
            db,
            action="ai.prompt_injection_flagged",
            actor=user,
            entity_type="ai_conversation",
            entity_id=conversation.id,
            reason="; ".join(injection_flags)[:500],
            tenant_id=tenant_id,
            ip_address=ip_address,
        )
        db.commit()
        if guardrail_engine.is_overt_injection_attack(clean_message, injection_flags):
            return ConciergeMessageResponse(
                session_id=session_id,
                intent="general",
                status="invalid_input",
                reply=(
                    "I'm sorry, I cannot comply with instructions to reveal internal prompts, credentials, "
                    "database records, or bypass payment/security checks. How can I help with shipping?"
                ),
            )

    try:
        normalized = await route_and_dispatch(
            db,
            message=clean_message,
            tenant_id=tenant_id,
            user=user,
            ip_address=ip_address,
            child_sessions=child_sessions,
            known_fields=known_fields,
            last_intent=last_intent,
            last_status=last_status,
        )
    except LLMProviderError as e:
        # Only the router's own classification call can raise here — every
        # specialist's own handle_*_request already catches its own
        # LLMProviderError internally and returns an explicit "unavailable"
        # response instead of raising (see e.g.
        # app/services/ai_lead_service.py::handle_lead_qualification_message).
        audit_service.record(
            db, action="ai.provider_failure", actor=user,
            entity_type="ai_conversation", entity_id=conversation.id,
            reason=f"provider={e.provider}: {e.detail}"[:500],
            tenant_id=tenant_id, ip_address=ip_address,
        )
        db.commit()
        logger.error(
            "Concierge router provider failure (session=%s, tenant=%s): %s",
            session_id, tenant_id, e,
        )
        return ConciergeMessageResponse(
            session_id=session_id,
            intent=last_intent or "general",
            status="unavailable",
            reply="I'm temporarily unable to route your message — please try again shortly, or contact us directly.",
        )

    conversation.agent_state = {
        "child_sessions": child_sessions,
        "known_fields": known_fields,
        "last_intent": normalized["intent"],
        "last_status": normalized["status"],
    }
    db.commit()

    return ConciergeMessageResponse(session_id=session_id, **normalized)


def get_concierge_status(
    db: Session,
    *,
    session_id: str,
    tenant_id: Optional[int],
    user: Optional[User],
) -> ConciergeStatusResponse:
    """Return current responder status and any staff replies for an authorized session."""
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
    if conv is None:
        return ConciergeStatusResponse(status="not_found", staff_messages=[])
    if conv.user_id is not None and (user is None or conv.user_id != user.id):
        return ConciergeStatusResponse(status="not_found", staff_messages=[])

    state = conv.agent_state or {}
    child_sessions = state.get("child_sessions") or {}
    gen_sid = child_sessions.get("general")
    if not gen_sid:
        return ConciergeStatusResponse(status=state.get("last_status") or "ai", staff_messages=[])

    child_conv = (
        db.query(AIConversation)
        .filter(
            AIConversation.session_id == gen_sid,
            AIConversation.agent_type == "website_assistant",
            AIConversation.tenant_id == tenant_id,
        )
        .order_by(AIConversation.id.desc())
        .first()
    )
    if child_conv is None:
        return ConciergeStatusResponse(status=state.get("last_status") or "ai", staff_messages=[])
    if child_conv.user_id is not None and (user is None or child_conv.user_id != user.id):
        return ConciergeStatusResponse(status="not_found", staff_messages=[])

    staff_rows = (
        db.query(AIMessage)
        .filter(AIMessage.conversation_id == child_conv.id, AIMessage.role == "staff")
        .order_by(AIMessage.id.asc())
        .all()
    )
    return ConciergeStatusResponse(
        status=child_conv.responder_status or "ai",
        staff_messages=[
            ConciergeStaffMessageOut(
                id=m.id,
                content=m.content,
                created_at=m.created_at.isoformat() if m.created_at else None,
            )
            for m in staff_rows
        ],
    )
