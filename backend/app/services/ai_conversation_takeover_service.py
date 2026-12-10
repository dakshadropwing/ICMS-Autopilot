"""Website Customer Assistant — real, persisted human takeover.

Fills the exact gap `app/services/ai_conversation_console_service.py` and
`app/api/ai_conversations_admin.py` both already flagged in their own
docstrings: "AIConversation has no assignment/status/takeover fields today
... building a fake 'assign to agent' or 'human takeover' action ... would
produce a button that updates nothing real". This module is the real thing.

Concurrency: claim/transfer/release/stale-reclaim are all implemented as a
single conditional `UPDATE ... WHERE <still-in-the-expected-state>` bulk
statement, checking the matched row count — an atomic compare-and-set that
guarantees only one caller can ever win a race for the same conversation,
without needing an explicit row lock (safe on both the SQLite used in tests
and the Postgres used in production). A caller who loses the race gets a
real `code="conflict"` error, never a silently-overwritten claim.

Authorization: every mutating function here re-checks the actor's role
against `app.api.ai_conversations_admin.STAFF_ROLES` (the same role set
already used to VIEW these conversations — not a new permission invented for
this feature) and the conversation's tenant_id — callers never trust a
pre-validated actor/tenant from elsewhere. `reply_as_staff` is deliberately
stricter than transfer/release: only the CURRENT assignee may post a reply
as themselves (not even an admin override) — speaking as a staff member in
the transcript is a stronger claim than administratively reassigning or
freeing a stuck conversation.

Escalation is untouched: `escalation_ticket_id` and the in-memory
`EscalationManager` ticket keep working exactly as before (see
app/models/ai_conversation.py's module docstring) — this module only adds
NEW state (`responder_status`/`assigned_to_id`) layered on top, never
replacing or fabricating a ticket record.
"""
import datetime
import logging
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.ai_conversation import AIConversation, AIConversationAssignmentEvent, AIMessage
from app.models.user import User
from app.services import audit_service

logger = logging.getLogger("icms.ai.conversation_takeover")

# Mirrors app.api.ai_conversations_admin.STAFF_ROLES exactly — the
# established "who may see these conversations" role set; claiming/replying
# to/transferring one is not a broader permission than viewing it.
STAFF_ROLES = ("superadmin", "admin", "operations", "crm", "marketing", "finance", "hub_manager", "support")
# Who may override the "must be the current assignee" rule for transfer/release.
ADMIN_OVERRIDE_ROLES = ("superadmin", "admin")

DEFAULT_STALE_AFTER_MINUTES = 30


class TakeoverError(Exception):
    def __init__(self, message: str, code: str = "error"):
        super().__init__(message)
        self.message = message
        self.code = code


def _get_conversation(db: Session, *, tenant_id: int, conversation_id: int) -> AIConversation:
    conv = (
        db.query(AIConversation)
        .filter(AIConversation.id == conversation_id, AIConversation.tenant_id == tenant_id)
        .first()
    )
    if conv is None:
        raise TakeoverError(f"Conversation {conversation_id} not found.", code="not_found")
    if conv.agent_type != "website_assistant":
        # responder_status is only ever consulted by
        # app.services.ai_assistant_service's chat guard — no other agent's
        # service checks it, so claiming one of their conversations would
        # set inert state with no real effect. Scoped out explicitly rather
        # than silently allowed.
        raise TakeoverError(
            "Human takeover is only available for Website Assistant conversations.", code="invalid_input",
        )
    return conv


def _require_staff(actor: User) -> None:
    if actor.role not in STAFF_ROLES:
        raise TakeoverError("Not authorized to act on this conversation.", code="forbidden")


def claim_conversation(db: Session, *, tenant_id: int, conversation_id: int, actor: User) -> AIConversation:
    _require_staff(actor)
    conv = _get_conversation(db, tenant_id=tenant_id, conversation_id=conversation_id)

    now = datetime.datetime.utcnow()
    updated = (
        db.query(AIConversation)
        .filter(
            AIConversation.id == conversation_id,
            AIConversation.tenant_id == tenant_id,
            AIConversation.responder_status != "human",
        )
        .update({"responder_status": "human", "assigned_to_id": actor.id, "assigned_at": now}, synchronize_session=False)
    )
    if updated == 0:
        db.refresh(conv)
        if conv.responder_status == "human" and conv.assigned_to_id == actor.id:
            return conv  # idempotent: you already hold this claim
        raise TakeoverError(
            f"Conversation is already claimed by staff member {conv.assigned_to_id}.", code="conflict",
        )
    db.commit()
    db.refresh(conv)

    db.add(AIConversationAssignmentEvent(
        conversation_id=conv.id, tenant_id=tenant_id, event_type="claimed",
        actor_id=actor.id, to_user_id=actor.id,
    ))
    audit_service.record(
        db, action="ai_conversation.claimed", actor=actor,
        entity_type="ai_conversation", entity_id=conv.id,
        new_value={"assigned_to_id": actor.id}, tenant_id=tenant_id,
    )
    db.commit()
    return conv


def transfer_conversation(
    db: Session, *, tenant_id: int, conversation_id: int, actor: User, to_user_id: int, reason: Optional[str] = None,
) -> AIConversation:
    _require_staff(actor)
    conv = _get_conversation(db, tenant_id=tenant_id, conversation_id=conversation_id)
    if conv.responder_status != "human":
        raise TakeoverError("Conversation is not currently assigned to a human — claim it first.", code="stale_state")
    if conv.assigned_to_id != actor.id and actor.role not in ADMIN_OVERRIDE_ROLES:
        raise TakeoverError("Only the current responder (or an admin) may transfer this conversation.", code="forbidden")

    target = db.query(User).filter(User.id == to_user_id, User.tenant_id == tenant_id).first()
    if target is None or target.role not in STAFF_ROLES:
        raise TakeoverError(f"No eligible staff member found matching id {to_user_id}.", code="invalid_input")

    from_user_id = conv.assigned_to_id
    now = datetime.datetime.utcnow()
    updated = (
        db.query(AIConversation)
        .filter(
            AIConversation.id == conversation_id, AIConversation.tenant_id == tenant_id,
            AIConversation.responder_status == "human", AIConversation.assigned_to_id == from_user_id,
        )
        .update({"assigned_to_id": target.id, "assigned_at": now}, synchronize_session=False)
    )
    if updated == 0:
        raise TakeoverError("Conversation assignment changed concurrently — please retry.", code="conflict")
    db.commit()
    db.refresh(conv)

    db.add(AIConversationAssignmentEvent(
        conversation_id=conv.id, tenant_id=tenant_id, event_type="transferred",
        actor_id=actor.id, from_user_id=from_user_id, to_user_id=target.id, reason=reason,
    ))
    audit_service.record(
        db, action="ai_conversation.transferred", actor=actor,
        entity_type="ai_conversation", entity_id=conv.id,
        old_value={"assigned_to_id": from_user_id}, new_value={"assigned_to_id": target.id},
        reason=reason, tenant_id=tenant_id,
    )
    db.commit()
    return conv


def release_conversation(
    db: Session, *, tenant_id: int, conversation_id: int, actor: User, target: str, reason: Optional[str] = None,
) -> AIConversation:
    if target not in ("ai", "queue"):
        raise TakeoverError("target must be 'ai' or 'queue'.", code="invalid_input")
    _require_staff(actor)
    conv = _get_conversation(db, tenant_id=tenant_id, conversation_id=conversation_id)
    if conv.responder_status != "human":
        raise TakeoverError("Conversation is not currently assigned to a human.", code="stale_state")
    if conv.assigned_to_id != actor.id and actor.role not in ADMIN_OVERRIDE_ROLES:
        raise TakeoverError("Only the current responder (or an admin) may release this conversation.", code="forbidden")

    from_user_id = conv.assigned_to_id
    new_status = "ai" if target == "ai" else "pending_human"
    updated = (
        db.query(AIConversation)
        .filter(
            AIConversation.id == conversation_id, AIConversation.tenant_id == tenant_id,
            AIConversation.responder_status == "human", AIConversation.assigned_to_id == from_user_id,
        )
        .update({"responder_status": new_status, "assigned_to_id": None, "assigned_at": None}, synchronize_session=False)
    )
    if updated == 0:
        raise TakeoverError("Conversation assignment changed concurrently — please retry.", code="conflict")
    db.commit()
    db.refresh(conv)

    event_type = "released_to_ai" if target == "ai" else "released_to_queue"
    db.add(AIConversationAssignmentEvent(
        conversation_id=conv.id, tenant_id=tenant_id, event_type=event_type,
        actor_id=actor.id, from_user_id=from_user_id, reason=reason,
    ))
    audit_service.record(
        db, action=f"ai_conversation.{event_type}", actor=actor,
        entity_type="ai_conversation", entity_id=conv.id,
        old_value={"assigned_to_id": from_user_id}, new_value={"responder_status": new_status},
        reason=reason, tenant_id=tenant_id,
    )
    db.commit()
    return conv


def reply_as_staff(db: Session, *, tenant_id: int, conversation_id: int, actor: User, message: str) -> AIMessage:
    _require_staff(actor)
    if not (message or "").strip():
        raise TakeoverError("A message is required.", code="invalid_input")
    conv = _get_conversation(db, tenant_id=tenant_id, conversation_id=conversation_id)
    if conv.responder_status != "human" or conv.assigned_to_id != actor.id:
        raise TakeoverError("You must be the current active responder to reply.", code="forbidden")

    msg = AIMessage(conversation_id=conv.id, role="staff", content=message.strip(), author_user_id=actor.id)
    db.add(msg)
    conv.last_message_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(msg)

    audit_service.record(
        db, action="ai_conversation.staff_reply", actor=actor,
        entity_type="ai_conversation", entity_id=conv.id,
        new_value={"message_id": msg.id}, tenant_id=tenant_id,
    )
    db.commit()
    return msg


def list_assignment_history(db: Session, *, tenant_id: int, conversation_id: int) -> List[AIConversationAssignmentEvent]:
    _get_conversation(db, tenant_id=tenant_id, conversation_id=conversation_id)  # 404s if wrong tenant
    return (
        db.query(AIConversationAssignmentEvent)
        .filter(AIConversationAssignmentEvent.conversation_id == conversation_id)
        .order_by(AIConversationAssignmentEvent.created_at.asc())
        .all()
    )


def reclaim_stale_assignments(
    db: Session,
    *,
    stale_after_minutes: int = DEFAULT_STALE_AFTER_MINUTES,
    tenant_enabled_fn=None,
) -> Dict[str, Any]:
    """System-initiated recovery policy: a conversation claimed by a human
    with NO activity at all (customer, AI-blocked-state, or staff reply —
    `last_message_at` is bumped by any of them) for `stale_after_minutes` is
    released back to the "pending_human" queue, never silently left
    orphaned after a staff disconnect or a process restart. When `tenant_enabled_fn`
    is provided by the scheduler, tenants with `ai_customer_concierge` OFF are skipped."""
    cutoff = datetime.datetime.utcnow() - datetime.timedelta(minutes=stale_after_minutes)
    stale = (
        db.query(AIConversation)
        .filter(AIConversation.responder_status == "human", AIConversation.last_message_at < cutoff)
        .all()
    )
    reclaimed_ids: List[int] = []
    for conv in stale:
        if tenant_enabled_fn is not None and conv.tenant_id is not None and not tenant_enabled_fn(conv.tenant_id):
            continue
        from_user_id = conv.assigned_to_id
        updated = (
            db.query(AIConversation)
            .filter(
                AIConversation.id == conv.id, AIConversation.responder_status == "human",
                AIConversation.assigned_to_id == from_user_id,
            )
            .update({"responder_status": "pending_human", "assigned_to_id": None, "assigned_at": None}, synchronize_session=False)
        )
        if not updated:
            continue  # someone else already acted on it this tick — not a failure
        db.add(AIConversationAssignmentEvent(
            conversation_id=conv.id, tenant_id=conv.tenant_id, event_type="auto_reclaimed_stale",
            from_user_id=from_user_id,
            reason=f"No activity for {stale_after_minutes}+ minutes.",
        ))
        audit_service.record(
            db, action="ai_conversation.auto_reclaimed_stale", actor=None,
            entity_type="ai_conversation", entity_id=conv.id,
            old_value={"assigned_to_id": from_user_id},
            reason=f"stale after {stale_after_minutes}m", tenant_id=conv.tenant_id,
        )
        reclaimed_ids.append(conv.id)
    db.commit()
    return {"reclaimed_count": len(reclaimed_ids), "reclaimed_ids": reclaimed_ids}
