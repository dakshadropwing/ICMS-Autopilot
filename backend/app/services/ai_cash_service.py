"""Cash Reconciliation Agent — centralized request/service entry point.

Zero-slot, same reasoning as app/services/ai_hub_service.py — no extraction
LLM call, no multi-turn state; every message resolves to the one real
action, `get_cash_reconciliation_discrepancies`.
"""
import datetime
import logging
import uuid
from typing import Optional

from sqlalchemy.orm import Session

from app.ai.tools.registry import tool_registry
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.user import User
from app.schemas.ai import CashAgentResponse

logger = logging.getLogger("icms.ai.cash_service")

AGENT_TYPE = "cash_agent"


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
        return data.get("error") or "Cash reconciliation data is unavailable right now."
    count = data.get("unreconciled_count") or 0
    if count == 0:
        return "No unreconciled cash transactions right now — everything is reconciled."
    txs = data.get("transactions") or []
    lines = []
    for t in txs[:10]:
        flag = " (exception already raised)" if t.get("already_flagged_as_exception") else ""
        lines.append(
            f"- {t['transaction_ref']} ({t['booking_number']}): INR {t['amount']:,.2f}, "
            f"outstanding {t['outstanding_hours']}h{flag}"
        )
    reply = f"{count} unreconciled cash transaction(s):\n" + "\n".join(lines)
    if count > 10:
        reply += f"\n...and {count - 10} more."
    return reply


async def handle_cash_request(
    db: Session,
    *,
    message: str,
    session_id: Optional[str],
    tenant_id: int,
    user: User,
    ip_address: Optional[str] = None,
) -> CashAgentResponse:
    requested_session_id = session_id or uuid.uuid4().hex
    conversation, session_id = _get_or_create_conversation(db, requested_session_id, tenant_id, user)
    db.add(AIMessage(conversation_id=conversation.id, role="user", content=message))

    result = await tool_registry.execute_tool(
        "get_cash_reconciliation_discrepancies", {"tenant_id": tenant_id, "requester_user_id": user.id},
    )
    data = result.get("result") or {}
    reply = _build_reply(data)

    db.add(AIMessage(conversation_id=conversation.id, role="assistant", content=reply))
    conversation.last_message_at = datetime.datetime.utcnow()
    db.commit()

    return CashAgentResponse(session_id=session_id, status="ok", reply=reply)
