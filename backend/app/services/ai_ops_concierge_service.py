"""Ops Concierge — centralized request/service entry point for the admin
console's single "Ops Assistant" tool.

Mirrors ai_concierge_service.py's shape exactly: resolves/creates its own
lightweight AIConversation row (agent_type="ops_concierge") purely to
remember routing state across turns (which of the eight staff tools
handled the conversation last, and that tool's own session_id), then hands
the actual work to app.ai.orchestrator.ops_orchestrator.route_and_dispatch,
which classifies (or sticks with) an intent, enforces that intent's own
staff role requirement, and calls that intent's own existing, untouched
`handle_*_request` service function exactly as that tool's dedicated route
already does. Every real conversation turn is still persisted under its own
tool's own AIConversation row (agent_type="pickup_agent", "vendor_agent",
etc.) by that tool's own service module — this module's own row never
duplicates that, only the routing metadata.
"""
import logging
import uuid
from typing import Optional

from sqlalchemy.orm import Session

from app.ai.llm_client import LLMProviderError
from app.ai.orchestrator.ops_orchestrator import route_and_dispatch
from app.models.ai_conversation import AIConversation
from app.models.user import User
from app.schemas.ai import OpsConciergeMessageResponse
from app.services import audit_service

logger = logging.getLogger("icms.ai.ops_concierge_service")

AGENT_TYPE = "ops_concierge"


def _get_or_create_conversation(
    db: Session,
    session_id: str,
    tenant_id: int,
    user: User,
) -> tuple[AIConversation, str]:
    """Scope Ops Concierge conversations strictly by (session_id, agent_type, tenant_id, user_id).

    If another employee already owns this session_id in the same tenant, never
    reuse or transfer it — isolate the caller onto a fresh session_id.
    """
    conv = (
        db.query(AIConversation)
        .filter(
            AIConversation.session_id == session_id,
            AIConversation.agent_type == AGENT_TYPE,
            AIConversation.tenant_id == tenant_id,
            AIConversation.user_id == user.id,
        )
        .order_by(AIConversation.id.desc())
        .first()
    )
    effective_session_id = session_id
    if conv is None:
        other_owner = (
            db.query(AIConversation.id)
            .filter(
                AIConversation.session_id == session_id,
                AIConversation.agent_type == AGENT_TYPE,
                AIConversation.tenant_id == tenant_id,
                AIConversation.user_id != user.id,
            )
            .first()
        )
        if other_owner is not None:
            effective_session_id = uuid.uuid4().hex
        conv = AIConversation(
            tenant_id=tenant_id,
            user_id=user.id,
            session_id=effective_session_id,
            agent_type=AGENT_TYPE,
            agent_state={},
        )
        db.add(conv)
        db.commit()
        db.refresh(conv)
    return conv, effective_session_id


async def handle_ops_concierge_message(
    db: Session,
    *,
    message: str,
    session_id: Optional[str],
    tenant_id: int,
    user: User,
    ip_address: Optional[str] = None,
) -> OpsConciergeMessageResponse:
    requested_session_id = session_id or uuid.uuid4().hex
    conversation, session_id = _get_or_create_conversation(db, requested_session_id, tenant_id, user)

    state = conversation.agent_state or {}
    child_sessions = dict(state.get("child_sessions") or {})
    last_intent = state.get("last_intent")
    last_status = state.get("last_status")

    try:
        normalized = await route_and_dispatch(
            db,
            message=message,
            tenant_id=tenant_id,
            user=user,
            ip_address=ip_address,
            child_sessions=child_sessions,
            last_intent=last_intent,
            last_status=last_status,
        )
    except LLMProviderError as e:
        # Only the router's own classification call can raise here — every
        # specialist's own handle_*_request already catches its own
        # LLMProviderError internally and returns an explicit "unavailable"
        # response instead of raising.
        audit_service.record(
            db, action="ai.provider_failure", actor=user,
            entity_type="ai_conversation", entity_id=conversation.id,
            reason=f"provider={e.provider}: {e.detail}"[:500],
            tenant_id=tenant_id, ip_address=ip_address,
        )
        db.commit()
        logger.error(
            "Ops concierge router provider failure (session=%s, tenant=%s): %s",
            session_id, tenant_id, e,
        )
        return OpsConciergeMessageResponse(
            session_id=session_id,
            intent=last_intent or "pricing",
            status="unavailable",
            reply="I'm temporarily unable to route your message — please try again shortly.",
        )

    if normalized["status"] == "forbidden":
        audit_service.record(
            db,
            action="ai.ops_concierge_forbidden",
            actor=user,
            entity_type="ai_conversation",
            entity_id=conversation.id,
            new_value={"intent": normalized["intent"], "role": user.role},
            reason=f"Role '{user.role}' denied intent '{normalized['intent']}'",
            tenant_id=tenant_id,
            ip_address=ip_address,
        )

    conversation.agent_state = {
        "child_sessions": child_sessions,
        "last_intent": normalized["intent"],
        "last_status": normalized["status"],
    }
    db.commit()

    return OpsConciergeMessageResponse(session_id=session_id, **normalized)
