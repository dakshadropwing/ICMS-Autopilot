"""Hub Agent — centralized request/service entry point.

Zero-slot (see app/schemas/ai.py::HubAgentResponse docstring): every message
resolves to the one real action, `get_hub_summary`, scoped by the caller's
own role/hub_id. No extraction LLM call is made — there is nothing to
extract, and nothing here composes prose with the model either; the reply
is a template over real, persisted numbers only.
"""
import datetime
import logging
import uuid
from typing import Optional

from sqlalchemy.orm import Session

from app.ai.tools.registry import tool_registry
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.user import User
from app.schemas.ai import HubAgentResponse

logger = logging.getLogger("icms.ai.hub_service")

AGENT_TYPE = "hub_agent"


def _get_or_create_conversation(db: Session, session_id: str, tenant_id: int, user: User) -> tuple[AIConversation, str]:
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
        conv = AIConversation(tenant_id=tenant_id, user_id=user.id, session_id=effective_session_id, agent_type=AGENT_TYPE)
        db.add(conv)
        db.commit()
        db.refresh(conv)
    return conv, effective_session_id


def _build_reply(data: dict) -> str:
    if not data.get("found"):
        return data.get("error") or "No hub information is available."
    hubs = data.get("hubs") or []
    if not hubs:
        return "No active hubs found for this tenant."
    if len(hubs) == 1:
        h = hubs[0]
        return (
            f"{h['hub_name']} ({h['hub_code'] or 'no code'}, {h['dispatch_mode']} dispatch): "
            f"{h['pending_pickups']} pending pickup(s), {h['open_exceptions']} open exception(s), "
            f"{h['unreconciled_cash_transactions']} unreconciled cash transaction(s)."
        )
    lines = [
        f"- {h['hub_name']}: {h['pending_pickups']} pending pickups, {h['open_exceptions']} open exceptions, "
        f"{h['unreconciled_cash_transactions']} unreconciled cash"
        for h in hubs
    ]
    return "Hub summary across the tenant:\n" + "\n".join(lines)


async def handle_hub_request(
    db: Session,
    *,
    message: str,
    session_id: Optional[str],
    tenant_id: int,
    user: User,
    ip_address: Optional[str] = None,
) -> HubAgentResponse:
    requested_session_id = session_id or uuid.uuid4().hex
    conversation, session_id = _get_or_create_conversation(db, requested_session_id, tenant_id, user)
    db.add(AIMessage(conversation_id=conversation.id, role="user", content=message))

    result = await tool_registry.execute_tool(
        "get_hub_summary", {"tenant_id": tenant_id, "requester_user_id": user.id},
    )
    data = result.get("result") or {}
    reply = _build_reply(data)

    db.add(AIMessage(conversation_id=conversation.id, role="assistant", content=reply))
    conversation.last_message_at = datetime.datetime.utcnow()
    db.commit()

    return HubAgentResponse(session_id=session_id, status="ok", reply=reply)
