"""KYC Review Agent — centralized request/service entry point.

Zero-slot, same reasoning as app/services/ai_hub_service.py. Distinct from
the customer-facing `kyc_status` intent on customer_support_agent.py — this
is the STAFF reviewer's own pending-queue view, backed by
app/ai/tools/kyc_tools.py::list_pending_kyc_reviews.
"""
import datetime
import logging
import uuid
from typing import Optional

from sqlalchemy.orm import Session

from app.ai.tools.registry import tool_registry
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.user import User
from app.schemas.ai import KycReviewAgentResponse

logger = logging.getLogger("icms.ai.kyc_review_service")

AGENT_TYPE = "kyc_review_agent"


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
    if not data.get("success"):
        return data.get("error") or "KYC review data is unavailable right now."
    count = data.get("pending_count") or 0
    if count == 0:
        return "No KYC documents are waiting for review right now."
    docs = data.get("documents") or []
    lines = []
    for d in docs[:10]:
        lines.append(
            f"- {d['user_name'] or ('user #' + str(d['user_id']))} ({d['user_role']}): "
            f"{d['doc_type']}, waiting {d['waiting_hours']}h"
        )
    reply = f"{count} KYC document(s) waiting for review:\n" + "\n".join(lines)
    if count > 10:
        reply += f"\n...and {count - 10} more."
    return reply


async def handle_kyc_review_request(
    db: Session,
    *,
    message: str,
    session_id: Optional[str],
    tenant_id: int,
    user: User,
    ip_address: Optional[str] = None,
) -> KycReviewAgentResponse:
    requested_session_id = session_id or uuid.uuid4().hex
    conversation, session_id = _get_or_create_conversation(db, requested_session_id, tenant_id, user)
    db.add(AIMessage(conversation_id=conversation.id, role="user", content=message))

    result = await tool_registry.execute_tool("list_pending_kyc_reviews", {"tenant_id": tenant_id})
    data = result.get("result") or {}
    reply = _build_reply(data)

    db.add(AIMessage(conversation_id=conversation.id, role="assistant", content=reply))
    conversation.last_message_at = datetime.datetime.utcnow()
    db.commit()

    return KycReviewAgentResponse(session_id=session_id, status="ok", reply=reply)
