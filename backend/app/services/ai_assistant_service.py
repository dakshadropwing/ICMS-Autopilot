"""Website Customer Assistant — centralized request/service entry point.

This is the single place that resolves/creates the durable conversation,
hydrates the agent's in-memory session from it, invokes the agent, persists
the new turn, and writes an audit record for every tool execution and
provider failure. `app/api/ai_assistant.py` stays a thin HTTP adapter over
this — matching the existing convention where routes call a service module,
not the other way around.

Deliberately not a general-purpose "AI orchestrator": there is one agent
today, so there is nothing to route between yet. See
UNIEX_AI_INTEGRATION_AUDIT.md §2.2/§6 — that decision is for whoever wires in
agent 2, not duplicated here speculatively.

Human takeover: when `conversation.responder_status` is "human" (claimed) or
"pending_human" (escalated, queued), the AI agent is NEVER invoked for a new
user turn — see the guard at the top of `handle_chat_message`. Only the
customer's real message is persisted, plus one canned, non-AI-generated
status reply ("approved system message" in the task's own words) — never a
fabricated assistant answer. See
app/services/ai_conversation_takeover_service.py for the claim/transfer/
release/reply mutations that change `responder_status`.
"""
import datetime
import logging
import uuid
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.ai.agents.website_assistant import website_assistant_agent
from app.ai.governance.guardrails import guardrail_engine
from app.ai.llm_client import LLMProviderError, reset_ai_tenant_context, set_ai_tenant_context
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.user import User
from app.schemas.ai import (
    AIAssistantChatResponse,
    AIAssistantSourceOut,
    AIAssistantToolResultOut,
)
from app.services import audit_service

logger = logging.getLogger("icms.ai.assistant_service")

# The exact tools this agent may invoke — mirrors WebsiteAssistantAgent.tools.
# Checked again here, independently of the agent's own internal dispatch, so
# a future change inside the agent can't silently start invoking a tool this
# service layer was never told about (defense in depth; tool authorization is
# otherwise entirely absent today — see UNIEX_AI_INTEGRATION_AUDIT.md §8).
ALLOWED_TOOLS = frozenset(website_assistant_agent.tools)

MAX_HISTORY_MESSAGES = 40  # matches WebsiteAssistantSession's own 20-turn trim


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
            AIConversation.agent_type == "website_assistant",
            # Without this, a session_id that collided or was guessed across
            # tenants would load — and let the caller continue — a different
            # tenant's conversation history. `== tenant_id` compiles to
            # `IS NULL` when tenant_id is None (SQLAlchemy special-cases
            # comparison to Python None), so anonymous/no-tenant visitors
            # still match correctly against their own prior NULL-tenant rows.
            AIConversation.tenant_id == tenant_id,
        )
        .order_by(AIConversation.id.desc())
        .first()
    )
    if conv is not None:
        # One-way promotion only: a visitor who started chatting anonymously
        # and then logs in (same browser tab, same session_id) should have
        # the rest of that same conversation attributed to their real
        # account — otherwise it stays "Anonymous" forever even after
        # login, which is confusing in any admin view of these
        # conversations. Never the reverse (never clear an existing
        # user_id) and never reassign to a *different* user than whoever
        # it's already attributed to — tenant_id+session_id already scope
        # this tightly, but this keeps it a strictly one-way, same-identity
        # promotion rather than a transfer.
        if conv.user_id is None and user is not None:
            conv.user_id = user.id
    if conv is None:
        conv = AIConversation(
            tenant_id=tenant_id,
            user_id=user.id if user else None,
            session_id=session_id,
            agent_type="website_assistant",
        )
        db.add(conv)
        db.commit()
        db.refresh(conv)
    return conv


def _load_history(db: Session, conversation: AIConversation) -> List[Dict[str, str]]:
    rows = (
        db.query(AIMessage)
        .filter(AIMessage.conversation_id == conversation.id)
        .order_by(AIMessage.created_at.asc(), AIMessage.id.asc())
        .limit(MAX_HISTORY_MESSAGES)
        .all()
    )
    # "staff" (a real human's reply, written while responder_status=="human")
    # is presented to the LLM as "assistant" context — once a conversation is
    # released back to AI handling, it needs to know what was already said,
    # whichever responder said it. The stored row itself is never rewritten;
    # this mapping only affects what the model sees, not the transcript.
    return [{"role": "assistant" if r.role == "staff" else r.role, "content": r.content} for r in rows]


def _persist_new_turns(
    db: Session,
    conversation: AIConversation,
    history_before: List[Dict[str, str]],
    session_id: str,
    tool_summary: Optional[List[Dict[str, Any]]] = None,
) -> None:
    """Persist only the messages `chat()` actually appended.

    Reads the agent's own post-call history rather than re-deriving a message
    from the raw request, so what's stored durably is exactly what the model
    saw (post guardrail-sanitization), never a reconstruction.
    """
    full_history = website_assistant_agent.get_session_history(session_id)
    new_turns = full_history[len(history_before):]
    for i, turn in enumerate(new_turns):
        is_last = i == len(new_turns) - 1
        db.add(AIMessage(
            conversation_id=conversation.id,
            role=turn["role"],
            content=turn["content"],
            tool_calls=tool_summary if (is_last and turn["role"] == "assistant") else None,
        ))
    conversation.last_message_at = datetime.datetime.utcnow()


async def handle_chat_message(
    db: Session,
    *,
    message: str,
    session_id: Optional[str],
    tenant_id: Optional[int],
    user: Optional[User],
    ip_address: Optional[str] = None,
) -> AIAssistantChatResponse:
    session_id = session_id or uuid.uuid4().hex

    conversation = _get_or_create_conversation(db, session_id, tenant_id, user)

    if conversation.responder_status in ("human", "pending_human"):
        # A human already owns this conversation (claimed) or it's waiting
        # to be claimed (queued) — the AI must never generate a reply here;
        # only the customer's real message is persisted, plus one canned,
        # non-AI-generated status line (the task's "explicitly approved
        # system message"). See this module's own docstring.
        clean_input, _ = guardrail_engine.sanitize_input(message)
        db.add(AIMessage(conversation_id=conversation.id, role="user", content=clean_input))
        conversation.last_message_at = datetime.datetime.utcnow()
        db.commit()

        if conversation.responder_status == "human":
            reply = "A team member is currently handling your conversation and will respond shortly."
            status = "human_assigned"
        else:
            reply = "Your message has been added to our support queue — a team member will join shortly."
            status = "pending_human"
        return AIAssistantChatResponse(
            session_id=session_id, response=reply, status=status,
            escalation_ticket_id=conversation.escalation_ticket_id,
        )

    history_before = _load_history(db, conversation)
    website_assistant_agent.hydrate_session(session_id, history_before)

    user_metadata: Optional[Dict[str, Any]] = None
    if user:
        user_metadata = {"user_id": user.id}
        if getattr(user, "full_name", None):
            user_metadata["name"] = user.full_name

    tenant_ctx_tok = set_ai_tenant_context(tenant_id)
    try:
        result = await website_assistant_agent.chat(
            message=message, session_id=session_id, user_metadata=user_metadata, tenant_id=tenant_id,
        )
    except LLMProviderError as e:
        # Persist the user's (now-sanitized) turn even on provider failure —
        # it's real and already in the agent's session history — but write no
        # assistant turn: there is no real answer to record.
        _persist_new_turns(db, conversation, history_before, session_id)
        audit_service.record(
            db, action="ai.provider_failure", actor=user,
            entity_type="ai_conversation", entity_id=conversation.id,
            reason=f"provider={e.provider}: {e.detail}"[:500],
            tenant_id=tenant_id, ip_address=ip_address,
        )
        db.commit()
        logger.error("Website assistant provider failure (session=%s, tenant=%s): %s", session_id, tenant_id, e)
        return AIAssistantChatResponse(
            session_id=session_id,
            response=(
                "I'm temporarily unable to answer right now — our AI assistant provider "
                "didn't respond. Please try again in a moment, or contact support directly."
            ),
            status="unavailable",
        )
    finally:
        reset_ai_tenant_context(tenant_ctx_tok)

    raw_tool_results = result.get("tool_results", [])
    # Enforce the tool allow-list independently of the agent's own dispatch.
    unauthorized = [t for t in raw_tool_results if t.get("tool_name") not in ALLOWED_TOOLS]
    if unauthorized:
        logger.error(
            "Website assistant invoked unregistered tool(s) %s outside its allow-list — dropping from response.",
            [t.get("tool_name") for t in unauthorized],
        )
    authorized_results = [t for t in raw_tool_results if t.get("tool_name") in ALLOWED_TOOLS]

    tool_summary = [
        {"tool_name": t.get("tool_name"), "success": bool(t.get("success"))}
        for t in authorized_results
    ]
    for t in authorized_results:
        audit_service.record(
            db, action="ai.tool_execution", actor=user,
            entity_type="ai_tool", entity_id=t.get("tool_name"),
            new_value={"success": t.get("success"), "result": t.get("result")},
            reason=f"website_assistant session={session_id}",
            tenant_id=tenant_id, ip_address=ip_address,
        )

    if result.get("escalated"):
        ticket = result.get("escalation_ticket") or {}
        conversation.escalation_ticket_id = ticket.get("ticket_id")
        # Enter the human takeover queue — never jump straight to "human"
        # (nobody has actually claimed it yet); a staff member must claim it
        # via app/services/ai_conversation_takeover_service.py. Only from
        # "ai": never override an existing human claim/queue state (e.g. a
        # second escalation trigger on an already-escalated conversation).
        if conversation.responder_status == "ai":
            conversation.responder_status = "pending_human"
        audit_service.record(
            db, action="ai.escalation", actor=user,
            entity_type="ai_conversation", entity_id=conversation.id,
            new_value=ticket,
            reason=ticket.get("issue_summary"),
            tenant_id=tenant_id, ip_address=ip_address,
        )

    _persist_new_turns(db, conversation, history_before, session_id, tool_summary=tool_summary)
    db.commit()

    return AIAssistantChatResponse(
        session_id=session_id,
        response=result["response"],
        status="escalated" if result.get("escalated") else "ok",
        escalation_ticket_id=conversation.escalation_ticket_id,
        tool_results=[
            AIAssistantToolResultOut(
                tool_name=t.get("tool_name"),
                success=bool(t.get("success")),
                data=t.get("result") if isinstance(t.get("result"), dict) else None,
            )
            for t in authorized_results
        ],
        sources=[
            AIAssistantSourceOut(title=s.get("title", ""), category=s.get("category", ""))
            for s in result.get("sources", [])
        ],
    )
