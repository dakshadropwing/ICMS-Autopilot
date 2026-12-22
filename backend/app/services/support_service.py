"""
Support ticket creation, access control, and escalation — the single
implementation shared by the human-facing routes in app/api/support.py and
the AI Customer Support Agent (app/ai/agents/customer_support_agent.py).

This used to be inline logic inside app/api/support.py::create_ticket —
every other domain in this codebase (CRM, shipments, payments, pricing) keeps
its business logic in a dedicated app/services/*.py module with the API layer
staying a thin HTTP adapter; support.py was the one outlier. Extracting it
here (verbatim behavior, no logic change) means the AI agent calls the exact
same ticket-creation/escalation path a human-triggered request does — not a
second, parallel implementation that could drift from it.

Authorization (centralized here, 2026 fix): this module used to define its
own flat `SUPPORT_STAFF_ROLES` tuple, while `app/api/support.py`'s own
`require_role(...)` route guards, `app/api/ai_conversations_admin.py`'s
`STAFF_ROLES`, and `app/api/live_support.py`'s `_is_staff` each hardcoded a
*different* set of roles for what was supposed to be the same concept —
four independently-drifted definitions for "who may work a support ticket".
The real, already-built, already-seeded single source of truth for this is
the RBAC permission system (`app.core.rbac` — `support.view` / "View support
tickets & conversations", `support.respond` / "Reply to support tickets &
live chat", and the new, narrower `support.assign` / "Assign support
tickets to other agents"). `is_support_staff`/`can_access_ticket` below now
check those permissions via `user_has_permission` instead of a hand-rolled
tuple; `app/api/support.py`'s three admin routes now use
`require_permission(...)` directly; `app/api/live_support.py::_is_staff` and
`app/api/ai_conversations_admin.py`'s customer_support_agent branch now
call this module instead of keeping their own copies. See this change's
completion report for the full role x action matrix and the two roles
("hub_manager", "pickup_executive") whose support access this narrows, plus
two legacy role strings ("manager", and "support" itself) flagged for a
product decision rather than guessed at.
"""
import datetime
import logging
import random
import string
from typing import Optional

from sqlalchemy.orm import Session

from app.models.crm import CRMLead
from app.models.notification import Notification
from app.models.support import SupportTicket, SupportTicketReply
from app.models.user import User
from app.schemas.enums import SLA_HOURS, TicketCategory, TicketPriority, TicketStatus

logger = logging.getLogger("icms.services.support")

# Allowed ticket status transitions (spec 6 lifecycle). Same-status is a
# no-op; resolved/closed may be reopened. Anything else is rejected.
TICKET_TRANSITIONS = {
    "new": {"open", "assigned", "in_progress", "waiting_customer", "waiting_internal", "waiting_vendor", "escalated", "resolved", "closed"},
    "open": {"assigned", "in_progress", "waiting_customer", "waiting_internal", "waiting_vendor", "escalated", "resolved", "closed"},
    "assigned": {"open", "in_progress", "waiting_customer", "waiting_internal", "waiting_vendor", "escalated", "resolved", "closed"},
    "in_progress": {"assigned", "waiting_customer", "waiting_internal", "waiting_vendor", "escalated", "resolved", "closed"},
    "waiting_customer": {"in_progress", "waiting_internal", "escalated", "resolved", "closed"},
    "waiting_internal": {"in_progress", "waiting_customer", "escalated", "resolved", "closed"},
    "waiting_vendor": {"in_progress", "waiting_customer", "escalated", "resolved", "closed"},
    "escalated": {"assigned", "in_progress", "waiting_customer", "waiting_internal", "waiting_vendor", "resolved", "closed"},
    "resolved": {"closed", "in_progress", "open"},   # reopen
    "closed": {"open", "in_progress"},               # reopen
}


def is_support_staff(db: Session, user: Optional[User]) -> bool:
    """Whether `user` holds `support.respond` — may reply to a ticket as
    staff, move it through its lifecycle, and be a valid assignment
    TARGET. Routes through the real RBAC permission system
    (`app.core.rbac.user_has_permission`, which itself short-circuits
    superadmin and falls back to the seeded `DEFAULT_ROLE_PERMISSIONS` for
    any role with no custom DB grant) — not a hardcoded role tuple."""
    if not user:
        return False
    from app.core.rbac import user_has_permission
    return user_has_permission(db, user, "support.respond")


def can_access_ticket(db: Session, ticket: SupportTicket, user: User) -> bool:
    """Whether `user` may read/reply to `ticket`.

    superadmin: always; staff holding `support.view`: within their own
    tenant; everyone else (including a plain customer, who is ALSO granted
    `support.view` in the RBAC seed — but only for their own ticket, not a
    tenant-wide staff grant): only their own ticket (by user_id, or matching
    guest_email).
    """
    if user.role == "superadmin":
        return True
    from app.core.rbac import user_has_permission
    if user.role != "customer" and user_has_permission(db, user, "support.view"):
        return ticket.tenant_id == user.tenant_id
    if ticket.user_id is not None and ticket.user_id == user.id:
        return True
    if ticket.guest_email and user.email and ticket.guest_email.lower() == user.email.lower():
        return True
    return False


def _generate_ticket_number(db: Session, tenant_id: int) -> str:
    while True:
        suffix = "".join(random.choices(string.ascii_uppercase + string.digits, k=6))
        candidate = f"TKT-{suffix}"
        exists = db.query(SupportTicket).filter(
            SupportTicket.ticket_number == candidate,
            SupportTicket.tenant_id == tenant_id,
        ).first()
        if not exists:
            return candidate


def create_support_ticket(
    db: Session,
    *,
    tenant_id: int,
    user: Optional[User],
    name: Optional[str] = None,
    email: Optional[str] = None,
    phone: Optional[str] = None,
    subject: Optional[str] = None,
    message: str,
    shipment_id: Optional[int] = None,
    category: TicketCategory = TicketCategory.GENERAL,
    priority: TicketPriority = TicketPriority.NORMAL,
    source: str = "contact_form",
) -> SupportTicket:
    """Create a real, persisted SupportTicket — identical behavior to the
    previous inline logic in app/api/support.py::create_ticket (ticket
    numbering, SLA deadline, in-app Notification, best-effort CRM lead
    capture, admin + customer email). Both the human-facing route and the AI
    agent call this one function, so there is exactly one place that creates
    a support ticket.

    NOTE: we deliberately do NOT auto-link an anonymous ticket to a
    registered account by matching an unverified email — doing so would let
    anyone file a ticket "as" a victim. Guest tickets stay guest tickets.
    """
    ticket_number = _generate_ticket_number(db, tenant_id)

    user_id = user.id if user else None
    sender_name = name or (user.full_name if user else None) or "Website Visitor"
    sender_email = email or (user.email if user else None) or ""
    sender_phone = phone or (user.phone if user else None)

    subject_text = (subject or "").strip()
    if not subject_text:
        subject_text = f"Inquiry from {sender_name}"

    ticket = SupportTicket(
        ticket_number=ticket_number,
        user_id=user_id,
        tenant_id=tenant_id,
        guest_name=sender_name,
        guest_email=sender_email,
        guest_phone=sender_phone,
        source=source,
        shipment_id=shipment_id,
        subject=subject_text,
        message=message,
        category=category.value if hasattr(category, "value") else str(category),
        priority=priority.value if hasattr(priority, "value") else str(priority),
        sla_deadline=(datetime.datetime.utcnow() + datetime.timedelta(hours=SLA_HOURS.get(priority, 24))),
    )
    db.add(ticket)

    if user_id:
        db.add(Notification(
            user_id=user_id,
            title="Support Ticket Raised",
            message=f"Ticket {ticket.ticket_number} ('{ticket.subject}') has been submitted. Our team will respond shortly.",
            type="support",
            reference_id=ticket.ticket_number,
        ))

    try:
        if sender_email or sender_phone:
            lead_query = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id)
            if sender_email and sender_phone:
                existing_lead = lead_query.filter((CRMLead.email == sender_email) | (CRMLead.phone == sender_phone)).first()
            elif sender_email:
                existing_lead = lead_query.filter(CRMLead.email == sender_email).first()
            else:
                existing_lead = lead_query.filter(CRMLead.phone == sender_phone).first()

            if existing_lead:
                if message and message not in (existing_lead.notes or ""):
                    existing_lead.notes = f"{existing_lead.notes or ''}\n\n[{datetime.datetime.utcnow().strftime('%Y-%m-%d %H:%M')}] Inbound Message ({ticket.ticket_number}): {message}".strip()
            elif sender_phone:
                # CRMLead.phone is NOT NULL — a new lead can only be created
                # when there's a real phone number to satisfy that. This
                # used to fall back to a literal "N/A" placeholder shared by
                # every phone-less ticket, which collided under the
                # tenant-scoped (tenant_id, phone) unique index Agent 6
                # added (a real bug the placeholder had always had, just
                # never surfaced without a real uniqueness constraint). An
                # email-only ticket still gets a real SupportTicket and,
                # if a matching lead already exists, still updates its
                # notes above — it just doesn't fabricate a new lead.
                db.add(CRMLead(
                    tenant_id=tenant_id,
                    full_name=sender_name,
                    email=sender_email or None,
                    phone=sender_phone,
                    source="Website Contact" if "contact" in (source or "").lower() else "Help Centre" if "help" in (source or "").lower() else "Support Ticket",
                    pipeline_stage="New",
                    status="open",
                    notes=f"[{datetime.datetime.utcnow().strftime('%Y-%m-%d %H:%M')}] Inbound inquiry ({ticket.ticket_number}):\nSubject: {subject_text}\n{message}",
                ))
    except Exception as lead_err:
        logger.warning("CRM lead capture notice: %s", lead_err)

    db.commit()
    db.refresh(ticket)

    from app.services.email_service import (
        dispatch_email_async,
        send_admin_contact_notification,
        send_support_ticket_created,
    )
    dispatch_email_async(
        send_admin_contact_notification,
        ticket_number=ticket.ticket_number,
        submitter_name=sender_name,
        submitter_email=sender_email or "No email provided",
        submitter_phone=sender_phone,
        subject_line=subject_text,
        message_content=message,
        source=source,
    )
    if sender_email and "@" in sender_email:
        dispatch_email_async(
            send_support_ticket_created,
            to_email=sender_email,
            customer_name=sender_name,
            ticket_number=ticket.ticket_number,
            subject_line=ticket.subject,
            priority=ticket.priority,
        )

    return ticket


def escalate_ticket(
    db: Session,
    *,
    ticket: SupportTicket,
    reason: str,
    user: Optional[User] = None,
    min_priority: TicketPriority = TicketPriority.HIGH,
) -> SupportTicket:
    """Escalate an existing ticket to human attention: bump priority, flip
    status to 'escalated' when that's a legal transition from its current
    status, and record the reason. Reuses the exact same TICKET_TRANSITIONS
    state machine the admin status-update endpoint enforces, so an
    AI-initiated escalation can never leave a ticket in a state a human
    operator couldn't also have reached — and never silently invents a
    "resolved" or other status a human never set.
    """
    current_status = (ticket.status or "open").lower()
    if current_status == "escalated":
        pass
    elif "escalated" in TICKET_TRANSITIONS.get(current_status, set()):
        ticket.status = TicketStatus.ESCALATED.value
    # else: an illegal transition (e.g. already closed) — leave status as-is;
    # the priority bump and reply/notification below still flag it for a human.

    priority_rank = {"low": 0, "normal": 1, "high": 2, "critical": 3}
    current_rank = priority_rank.get((ticket.priority or "normal").lower(), 1)
    target_rank = priority_rank.get(min_priority.value if hasattr(min_priority, "value") else str(min_priority), 2)
    if target_rank > current_rank:
        ticket.priority = min_priority.value if hasattr(min_priority, "value") else str(min_priority)

    ticket.updated_at = datetime.datetime.utcnow()

    if user:
        db.add(SupportTicketReply(
            ticket_id=ticket.id,
            user_id=user.id,
            message=reason,
            is_staff_reply=0,
        ))

    if ticket.user_id:
        db.add(Notification(
            user_id=ticket.user_id,
            title=f"Ticket {ticket.ticket_number} Escalated",
            message=f"Your ticket '{ticket.subject}' has been escalated to our senior support team.",
            type="support",
            reference_id=ticket.ticket_number,
        ))

    db.commit()
    db.refresh(ticket)

    from app.services.email_service import dispatch_email_async, send_admin_contact_notification
    dispatch_email_async(
        send_admin_contact_notification,
        ticket_number=ticket.ticket_number,
        submitter_name=(ticket.user.full_name if ticket.user else ticket.guest_name) or "Customer",
        submitter_email=(ticket.user.email if ticket.user else ticket.guest_email) or "No email provided",
        submitter_phone=(ticket.user.phone if ticket.user else ticket.guest_phone),
        subject_line=f"[ESCALATED] {ticket.subject}",
        message_content=reason,
        source="ai_support_agent_escalation",
    )

    return ticket
