"""Admin Agents 1-5 — shared AI conversation console: read-only staff view
over agent conversations (Website Customer Assistant, Lead Qualification,
Sales & Quotation, Customer Support, Operations & Shipment).

INTERNAL, STAFF-ONLY. Reuses the existing AIConversation/AIMessage tables
(app/models/ai_conversation.py). `STAFF_ROLES` below is the general "who may
see that a non-support AI conversation happened" role tuple, used for every
agent type except customer_support_agent, which instead requires the real
`support.view` RBAC permission — see `_require_staff` and
app/services/support_service.py's module docstring for the centralization
this is part of, rather than inventing a new permission model from scratch.

Admin Agent 2 added "lead_agent"; Admin Agent 3 added "quotation_agent";
Admin Agent 4 added "customer_support_agent" — all read-only because every
one of these backend entry points (POST /api/ai/leads/qualify,
POST /api/ai/quotations/request, POST /api/ai/support/request) is public /
optional-auth, identical in shape to the Website Assistant — there is no
staff-authenticated "operate on behalf of an existing lead/customer" variant
of any of them, so no compose UI is built on top of them here (see Admin
Agent 3's completion report for why a staff-compose panel would have to
either silently re-match contact details by whatever the staff types, same
as an anonymous visitor, or invent an API the backend doesn't have — both
rejected).

Admin Agent 5 adds "operations_agent" — genuinely different in kind from the
other four, not merely read-only-by-the-same-reasoning: this agent is
ALREADY staff-only end to end (POST /api/ai/operations/request hard-requires
`OPS_ROLES`, a role tuple distinct from STAFF_ROLES below — narrower in some
ways, e.g. it omits crm/marketing/support, broader in others, e.g. it
includes pickup_executive/finance) and ALREADY has a real staff-compose UI:
apps/admin/.../ShipmentOpsAssistantPanel.tsx, embedded as a tab in
ShipmentDetailModal.tsx. This console does not replace or wrap that panel —
it is a second, independent, read-only view over the same underlying
AIConversation rows (session-per-shipment, keyed by booking_number, not
linked via linked_entity_id — this agent never sets that column; see
app/services/ai_operations_service.py, which only ever stores a free-text
`last_reference` in agent_state). Visibility here still follows the broader
STAFF_ROLES, same deliberate separation as the CRM-role gaps on Agents 2-4:
"who may see that a conversation happened" is not the same authorization as
"who may have one" (OPS_ROLES) or "who may act on the shipment it mentions"
(whatever role-gated endpoint the linked Shipments page itself uses) — this
console never performs or links to a write action, only a read-only view
plus a link to the existing Shipments page for staff to open the real modal.

Customer Support is architecturally distinct from Agents 2/3/5 in one
important way: its linked record (`linked_entity_type="support_ticket"`,
`linked_entity_id`) is a REAL, persisted `SupportTicket` row
(app/models/support.py) — created via the exact same
`support_service.create_support_ticket`/`escalate_ticket` functions
app/api/support.py's human-facing routes call — not an in-memory-only
construct like the Website Assistant's escalation. Do not assume the
opposite either: a customer_support_agent conversation that never reached
`file_ticket`/an escalation trigger (e.g. a pure tracking or payment-status
lookup) has NO linked ticket at all — `linked_entity_id` is genuinely null
for most of these conversations, not merely unpopulated.

This is also unrelated to the separate, pre-existing "Live Support Chat"
feature (app/api/live_support.py, `SupportConversation`/`SupportMessage`,
gated by the real `support.respond` RBAC permission via
`app.services.support_service.is_support_staff` — the same shared check
`app/api/support.py`'s ticket routes now use) — that is a real-time,
human-to-human chat system with its own admin page (apps/admin's
/live-support) and is untouched by this change.

"pricing_agent" (from the dedicated Pricing Agent track) is public/
optional-auth like Agents 2-4, but never creates any business record at
all — not even an in-memory one like the Website Assistant's escalation. Its
`linked_entity_type`/`linked_entity_id` are always None: it is a read-only
calculator, not an intake form. It does have a required-fields entry below
(destination_country, actual_weight — the minimum needed to compute a price),
reused verbatim from app/ai/agents/pricing_agent.py so staff reviewing a
conversation can see what's still blocking a quote, the same as Agents 2/3.

"booking_agent" is the odd one out among all of these: it is the only
agent that is HARD-authenticated end to end (no anonymous path, same as
operations_agent, but for customers rather than staff) and the only one
whose `linked_entity_type` ("shipment") points at a REAL, persisted,
billable record created through the exact same `shipment_service.create_shipment`
the real booking form uses — not a draft or an in-memory construct. Its
required-fields entry below mirrors `pricing_agent`'s reasoning (it blocks a
*price/booking*, not a record's existence), but unlike pricing_agent it DOES
eventually produce a linked record once the customer explicitly confirms.

"pickup_agent" is the other staff-only, hard-authenticated agent alongside
operations_agent — and, like operations_agent, deliberately NOT part of the
lead/quote/support/booking "linked record concept" group even though it
does sometimes set `linked_entity_type="shipment"`: that field means "which
existing shipment was last acted upon" here, not "has this conversation
produced a new record yet" — the same distinction that keeps operations_agent
out of that group. No required-fields entry either, for the same reason
operations_agent has none: this agent acts on an already-existing shipment,
it never collects fields toward creating one.

"payment_agent" is, like booking_agent, reachable by customers directly
(not just staff) — but unlike every other agent here, a single
`AIConversation` row can belong to either a customer or staff member
depending on who actually used it, since the backend route itself accepts
both. Treated the same as pickup_agent for console purposes: not part of
the lead/quote/support/booking "linked record concept" group, since its
`linked_entity_type="shipment"` (when set) means "which existing shipment
had a payment order started", not "has this conversation produced a new
record yet".

"accounts_agent" is staff-only like operations_agent/pickup_agent and
likewise not part of the lead/quote/support/booking "linked record concept"
group — it never links any record at all (it is purely read-only, with no
mutation path whatsoever; unlike payment_agent/pickup_agent it never even
sets `linked_entity_type`).

"vendor_agent" is staff-only and read-only like accounts_agent — never
links any record, never part of the "linked record concept" group.

Human takeover (claim/transfer/release/reply, below) is the one real
mutation surface on this router — added once `AIConversation` actually
gained `responder_status`/`assigned_to_id` columns and a real takeover
service (`app.services.ai_conversation_takeover_service`) to flip them; this
router never did it on its own model-less say-so. It stays scoped to
agent_type="website_assistant" conversations specifically — Website
Assistant escalations still never create a `SupportTicket`/
`SupportConversation` row (see app/models/ai_conversation.py's module
docstring for why), so this is genuinely new state on `AIConversation`
itself, not a bridge into the separate human support-ticket system. Every
other agent type's conversations remain read-only here, exactly as before.

A linked CRM lead's/quotation's score/stage/status/pricing breakdown are
intentionally never read or returned here, even for agent_type="lead_agent"
or "quotation_agent" — see app/services/ai_conversation_console_service.py's
module docstring. Staff fetch those through the existing, separately-
authorized GET /api/crm/leads/{id} and GET /api/crm/quotes/{id}/breakdown
(app/api/crm.py), whose role check (`_CRM_ROLES`) is narrower than
STAFF_ROLES below (it excludes hub_manager/support) — that mismatch is
intentional and not widened here; see the Admin Agent 2 completion report.
"""
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db, get_tenant_id
from app.core.tenant import require_tenant_feature
from app.models.user import User
from app.schemas.ai import (
    AIConversationDetailOut,
    AIConversationListItemOut,
    ConversationAssignmentEventOut,
    ConversationReleaseIn,
    ConversationStaffReplyIn,
    ConversationTransferIn,
)
from app.services import ai_conversation_console_service as console_service
from app.services import ai_conversation_takeover_service as takeover_service
from app.services.ai_conversation_takeover_service import TakeoverError

router = APIRouter(
    prefix="/admin/ai-conversations",
    tags=["admin-ai-conversations"],
    dependencies=[Depends(require_tenant_feature("ai_customer_concierge"))],
)

# General "who may see that a non-support AI conversation happened" gate —
# unchanged, and deliberately NOT the single support-permission source of
# truth: it covers every OTHER agent type in ALLOWED_AGENT_TYPES below, most
# of which have nothing to do with the support ticket system (marketing_agent,
# retention_agent, vendor_agent, etc.), so narrowing it to support.* would be
# wrong for them. agent_type="customer_support_agent" is handled separately
# in _require_staff below, via the real support.view permission — see
# app/services/support_service.py's module docstring for the full
# centralization this is part of.
STAFF_ROLES = ("superadmin", "admin", "operations", "crm", "marketing", "finance", "hub_manager", "support")

ALLOWED_AGENT_TYPES = ("website_assistant", "lead_agent", "quotation_agent", "customer_support_agent", "operations_agent", "pricing_agent", "booking_agent", "pickup_agent", "payment_agent", "accounts_agent", "vendor_agent", "qa_exception_agent", "marketing_agent", "retention_agent")


def _require_staff(
    agent_type: str = Query("website_assistant"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    if agent_type == "customer_support_agent":
        # Viewing Customer Support Agent conversations now requires the
        # SAME real `support.view` permission as the human helpdesk's own
        # ticket-access check (app.services.support_service.can_access_ticket)
        # — previously this used the broader STAFF_ROLES tuple below, which
        # diverged from (and was broader than) what ticket access actually
        # required. superadmin is covered by user_has_permission's own
        # bypass. "customer" is explicitly excluded: `support.view` is ALSO
        # granted to that role in the RBAC seed, but only for a customer's
        # own-ticket self-service visibility (see
        # app/api/support.py::_require_support_permission's identical
        # exclusion) — never a grant to this STAFF-only admin console.
        if current_user.role == "customer":
            raise HTTPException(status_code=403, detail="Insufficient permissions")
        from app.core.rbac import user_has_permission
        if user_has_permission(db, current_user, "support.view"):
            return current_user
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    if current_user.role not in STAFF_ROLES:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    return current_user


def _validate_agent_type(agent_type: str) -> str:
    if agent_type not in ALLOWED_AGENT_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported agent_type '{agent_type}'. Allowed: {', '.join(ALLOWED_AGENT_TYPES)}.",
        )
    return agent_type


@router.get("", response_model=List[AIConversationListItemOut])
def list_conversations(
    agent_type: str = Query("website_assistant"),
    escalated_only: bool = Query(False),
    search: Optional[str] = Query(None, max_length=200),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_staff),
    tenant_id: int = Depends(get_tenant_id),
):
    agent_type = _validate_agent_type(agent_type)
    return console_service.list_conversations(
        db, tenant_id=tenant_id, agent_type=agent_type, escalated_only=escalated_only,
        search=search, limit=limit, offset=offset,
    )


@router.get("/{conversation_id}", response_model=AIConversationDetailOut)
def get_conversation(
    conversation_id: int,
    agent_type: str = Query("website_assistant"),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_staff),
    tenant_id: int = Depends(get_tenant_id),
):
    agent_type = _validate_agent_type(agent_type)
    detail = console_service.get_conversation_detail(
        db, tenant_id=tenant_id, conversation_id=conversation_id, agent_type=agent_type,
    )
    if not detail:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return detail


# ---------------------------------------------------------------------------
# Human takeover — real mutations, all delegated to
# app.services.ai_conversation_takeover_service (the single implementation;
# see that module's docstring for authorization/concurrency design). Uses
# the general `_require_staff` dependency (not the customer_support_agent-
# specific branch) since these act on the Website Assistant's own
# conversations, not support tickets.
# ---------------------------------------------------------------------------
_TAKEOVER_ERROR_STATUS = {
    "not_found": 404,
    "forbidden": 403,
    "invalid_input": 400,
    "conflict": 409,
    "stale_state": 409,
}


def _raise_takeover_error(e: TakeoverError):
    raise HTTPException(status_code=_TAKEOVER_ERROR_STATUS.get(e.code, 400), detail=e.message)


@router.post("/{conversation_id}/claim", response_model=AIConversationDetailOut)
def claim_conversation(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_staff),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        takeover_service.claim_conversation(db, tenant_id=tenant_id, conversation_id=conversation_id, actor=current_user)
    except TakeoverError as e:
        _raise_takeover_error(e)
    detail = console_service.get_conversation_detail(db, tenant_id=tenant_id, conversation_id=conversation_id, agent_type="website_assistant")
    return detail


@router.post("/{conversation_id}/transfer", response_model=AIConversationDetailOut)
def transfer_conversation(
    conversation_id: int,
    body: ConversationTransferIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_staff),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        takeover_service.transfer_conversation(
            db, tenant_id=tenant_id, conversation_id=conversation_id, actor=current_user,
            to_user_id=body.to_user_id, reason=body.reason,
        )
    except TakeoverError as e:
        _raise_takeover_error(e)
    detail = console_service.get_conversation_detail(db, tenant_id=tenant_id, conversation_id=conversation_id, agent_type="website_assistant")
    return detail


@router.post("/{conversation_id}/release", response_model=AIConversationDetailOut)
def release_conversation(
    conversation_id: int,
    body: ConversationReleaseIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_staff),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        takeover_service.release_conversation(
            db, tenant_id=tenant_id, conversation_id=conversation_id, actor=current_user,
            target=body.target, reason=body.reason,
        )
    except TakeoverError as e:
        _raise_takeover_error(e)
    detail = console_service.get_conversation_detail(db, tenant_id=tenant_id, conversation_id=conversation_id, agent_type="website_assistant")
    return detail


@router.post("/{conversation_id}/reply", response_model=AIConversationDetailOut)
def reply_to_conversation(
    conversation_id: int,
    body: ConversationStaffReplyIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_staff),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        takeover_service.reply_as_staff(
            db, tenant_id=tenant_id, conversation_id=conversation_id, actor=current_user, message=body.message,
        )
    except TakeoverError as e:
        _raise_takeover_error(e)
    detail = console_service.get_conversation_detail(db, tenant_id=tenant_id, conversation_id=conversation_id, agent_type="website_assistant")
    return detail


@router.get("/{conversation_id}/assignment-history", response_model=List[ConversationAssignmentEventOut])
def get_assignment_history(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_staff),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        events = takeover_service.list_assignment_history(db, tenant_id=tenant_id, conversation_id=conversation_id)
    except TakeoverError as e:
        _raise_takeover_error(e)
        return  # unreachable
    return [
        ConversationAssignmentEventOut(
            id=e.id, event_type=e.event_type, actor_id=e.actor_id,
            actor_name=(e.actor.full_name or e.actor.email) if e.actor else None,
            from_user_id=e.from_user_id, to_user_id=e.to_user_id,
            reason=e.reason, created_at=e.created_at,
        )
        for e in events
    ]
