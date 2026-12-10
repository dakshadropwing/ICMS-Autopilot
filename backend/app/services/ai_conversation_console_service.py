"""Admin-facing read access to AI agent conversations (Website Customer
Assistant, Lead Qualification, Sales & Quotation, Customer Support,
Operations & Shipment, and any future agent sharing the same
AIConversation/AIMessage tables).

operations_agent is the odd one out here: it never sets
linked_entity_type/linked_entity_id at all (see
app/services/ai_operations_service.py) — only a free-text `last_reference`
shipment reference inside agent_state, which _collected_fields below
surfaces as-is (it's already flat, not nested like customer_support_agent's
shape). Every operations_agent conversation also always has a real
`conv.user` (this agent has no anonymous path), so the customer-name
fallback logic below is never actually exercised for it — the name shown is
simply the staff member who had the conversation, not a customer.

A pure read layer over those tables (see app/models/ai_conversation.py) —
never a second conversation store. `agent_type` is an explicit, caller-
supplied filter (see ALLOWED_AGENT_TYPES in app/api/ai_conversations_admin.py
for which values are actually wired into the admin UI today); conversations
belonging to any other agent type are never merged into a result for a
different one.

Escalation detail is recovered from the real, durable AuditLog row written by
app/services/ai_assistant_service.py (action="ai.escalation") — the
EscalationTicket object itself is in-memory-only (app/ai/governance/
escalation.py) and does not survive a process restart, so that audit row is
the only durable source of the full ticket detail. `escalation_ticket_id` on
the conversation row itself is a plain string used only for filtering/listing.
Only the Website Assistant populates it today; always None for other agents.

Deliberately no WRITE functions exist here: this module stays a pure read
layer. `responder_status`/`assigned_to_id` are now real columns on
`AIConversation` (the human takeover feature) and are read/returned below
like every other field, but every mutation of them lives exclusively in
`app/services/ai_conversation_takeover_service.py` — claim/transfer/release/
reply — never here. Likewise, a linked CRM lead's/quotation's/support
ticket's own status, score, pricing, assignment, or SLA state is never read
or exposed here — those live only on the real CRMLead/CRMQuotation/
SupportTicket row, which staff must fetch through the existing,
independently-authorized APIs (app/api/crm.py's get_lead / get_quote_breakdown,
app/api/support.py's get_ticket), not through this console.
"""
import json
from typing import Any, Dict, List, Optional

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.ai.agents.lead_agent import REQUIRED_FIELDS as LEAD_REQUIRED_FIELDS
from app.ai.agents.quotation_agent import REQUIRED_FIELDS as QUOTATION_REQUIRED_FIELDS
from app.ai.agents.pricing_agent import REQUIRED_FIELDS as PRICING_REQUIRED_FIELDS
from app.ai.agents.booking_agent import REQUIRED_FIELDS as BOOKING_REQUIRED_FIELDS
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.audit_log import AuditLog
from app.models.user import User

DEFAULT_AGENT_TYPE = "website_assistant"

# Only agent types whose agent_state holds structured fields (rather than
# pure chat history) have a meaningful "missing required fields" concept.
# Keyed by agent_type so a future structured agent can add its own required
# list here without touching the list/detail query logic below.
_REQUIRED_FIELDS_BY_AGENT: Dict[str, List[str]] = {
    "lead_agent": LEAD_REQUIRED_FIELDS,
    "quotation_agent": QUOTATION_REQUIRED_FIELDS,
    "pricing_agent": PRICING_REQUIRED_FIELDS,
    "booking_agent": BOOKING_REQUIRED_FIELDS,
}


def _collected_fields(conv: AIConversation) -> Optional[Dict[str, Any]]:
    """The structured fields an agent has accumulated for this conversation,
    unwrapped to a flat dict regardless of each agent's own storage shape.

    lead_agent/quotation_agent store these flat on agent_state directly.
    customer_support_agent stores them nested under agent_state["collected"]
    instead (see app/services/ai_support_service.py), alongside sibling keys
    (last_reference, active_ticket_number) that belong to that agent's own
    session state, not to "what the visitor told us" — unwrapping here keeps
    this console's collected_fields output meaning the same thing for every
    agent type instead of leaking one agent's internal bookkeeping shape.
    """
    state = conv.agent_state or None
    if not state:
        return None
    nested = state.get("collected")
    if isinstance(nested, dict):
        return nested or None
    return state


def _customer_fields(conv: AIConversation) -> Dict[str, Optional[str]]:
    if conv.user:
        return {"customer_name": conv.user.full_name, "customer_email": conv.user.email}
    # No logged-in user on this conversation — for a structured agent (e.g.
    # Lead Qualification, Sales & Quotation, or Customer Support), fall back
    # to whatever name/email it has already collected from the visitor
    # directly, rather than always showing "Anonymous visitor" for someone
    # who in fact gave their name. Different agents use different field
    # names for the same concept (lead_agent: full_name/email;
    # quotation_agent/customer_support_agent: customer_name/customer_email) —
    # try both, on the unwrapped collected-fields shape (see
    # _collected_fields above), rather than hardcoding one agent's convention.
    collected = _collected_fields(conv) or {}
    name = collected.get("full_name") or collected.get("customer_name")
    email = collected.get("email") or collected.get("customer_email")
    return {"customer_name": name, "customer_email": email}


def _missing_fields(conv: AIConversation) -> List[str]:
    required = _REQUIRED_FIELDS_BY_AGENT.get(conv.agent_type)
    if not required:
        return []
    collected = _collected_fields(conv) or {}
    return [f for f in required if not collected.get(f)]


def list_conversations(
    db: Session,
    *,
    tenant_id: int,
    agent_type: str = DEFAULT_AGENT_TYPE,
    escalated_only: bool = False,
    search: Optional[str] = None,
    limit: int = 50,
    offset: int = 0,
) -> List[Dict[str, Any]]:
    q = db.query(AIConversation).filter(
        AIConversation.tenant_id == tenant_id,
        AIConversation.agent_type == agent_type,
    )
    if escalated_only:
        q = q.filter(AIConversation.escalation_ticket_id.isnot(None))
    if search and search.strip():
        term = f"%{search.strip()}%"
        q = q.outerjoin(User, AIConversation.user_id == User.id).filter(
            or_(
                AIConversation.session_id.ilike(term),
                AIConversation.escalation_ticket_id.ilike(term),
                User.full_name.ilike(term),
                User.email.ilike(term),
            )
        )
    rows = (
        q.order_by(AIConversation.last_message_at.desc())
        .offset(offset).limit(limit).all()
    )

    out = []
    for conv in rows:
        message_count = db.query(AIMessage).filter(AIMessage.conversation_id == conv.id).count()
        out.append({
            "id": conv.id,
            "session_id": conv.session_id,
            "agent_type": conv.agent_type,
            "tenant_id": conv.tenant_id,
            "user_id": conv.user_id,
            **_customer_fields(conv),
            "is_escalated": conv.escalation_ticket_id is not None,
            "escalation_ticket_id": conv.escalation_ticket_id,
            "responder_status": conv.responder_status,
            "assigned_to_id": conv.assigned_to_id,
            "assigned_to_name": (conv.assigned_to.full_name or conv.assigned_to.email) if conv.assigned_to else None,
            "linked_entity_type": conv.linked_entity_type,
            "linked_entity_id": conv.linked_entity_id,
            "message_count": message_count,
            "created_at": conv.created_at,
            "last_message_at": conv.last_message_at,
        })
    return out


def get_conversation_detail(
    db: Session, *, tenant_id: int, conversation_id: int, agent_type: str = DEFAULT_AGENT_TYPE,
) -> Optional[Dict[str, Any]]:
    conv = (
        db.query(AIConversation)
        .filter(
            AIConversation.id == conversation_id,
            AIConversation.tenant_id == tenant_id,
            AIConversation.agent_type == agent_type,
        )
        .first()
    )
    if not conv:
        return None

    messages = (
        db.query(AIMessage)
        .filter(AIMessage.conversation_id == conv.id)
        .order_by(AIMessage.created_at.asc(), AIMessage.id.asc())
        .all()
    )

    escalation_detail = None
    if conv.escalation_ticket_id:
        audit_row = (
            db.query(AuditLog)
            .filter(
                AuditLog.action == "ai.escalation",
                AuditLog.entity_type == "ai_conversation",
                AuditLog.entity_id == str(conv.id),
            )
            .order_by(AuditLog.created_at.desc())
            .first()
        )
        if audit_row and audit_row.new_value:
            try:
                escalation_detail = json.loads(audit_row.new_value)
            except (ValueError, TypeError):
                escalation_detail = None

    return {
        "id": conv.id,
        "session_id": conv.session_id,
        "agent_type": conv.agent_type,
        "tenant_id": conv.tenant_id,
        "user_id": conv.user_id,
        **_customer_fields(conv),
        "is_escalated": conv.escalation_ticket_id is not None,
        "escalation_ticket_id": conv.escalation_ticket_id,
        "escalation_detail": escalation_detail,
        "responder_status": conv.responder_status,
        "assigned_to_id": conv.assigned_to_id,
        "assigned_to_name": (conv.assigned_to.full_name or conv.assigned_to.email) if conv.assigned_to else None,
        "linked_entity_type": conv.linked_entity_type,
        "linked_entity_id": conv.linked_entity_id,
        "collected_fields": _collected_fields(conv),
        "missing_fields": _missing_fields(conv),
        "created_at": conv.created_at,
        "last_message_at": conv.last_message_at,
        "messages": [
            {
                "role": m.role, "content": m.content, "created_at": m.created_at,
                "author_user_id": m.author_user_id,
                "author_name": (m.author.full_name or m.author.email) if m.author else None,
            }
            for m in messages
        ],
    }
