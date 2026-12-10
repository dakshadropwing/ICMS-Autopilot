"""
Support ticket API endpoints.

POST /api/support/tickets           — create a support ticket
GET  /api/support/tickets           — list current user's tickets
GET  /api/support/tickets/{id}      — get ticket detail with replies
POST /api/support/tickets/{id}/reply — add a reply to a ticket
"""
import datetime
import random
import string

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from typing import List, Optional

from app.core.deps import get_db, get_current_user, get_current_user_optional, require_role, get_tenant_id
from app.core.config import settings
from app.middleware import limiter
from app.models.support import SupportTicket, SupportTicketReply
from app.models.notification import Notification
from app.models.crm import CRMLead
from app.models.user import User
from app.schemas.enums import (
    SLA_HOURS, TicketCategory, TicketPriority, TicketStatus,
)

router = APIRouter(prefix="/support", tags=["support"])


# --- Schemas ---

class TicketCreate(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    subject: Optional[str] = None
    message: str
    shipment_id: Optional[int] = None
    category: Optional[TicketCategory] = TicketCategory.GENERAL
    priority: Optional[TicketPriority] = TicketPriority.NORMAL
    source: Optional[str] = "contact_form"


class ReplyCreate(BaseModel):
    message: str


class StatusUpdate(BaseModel):
    # Constrained to the eight statuses in spec section 6; this
    # previously accepted any string at all.
    status: TicketStatus
    resolution_summary: Optional[str] = None


class ReplyOut(BaseModel):
    id: int
    message: str
    is_staff_reply: int
    created_at: datetime.datetime
    model_config = {"from_attributes": True}


class TicketOut(BaseModel):
    id: int
    ticket_number: str
    user_id: Optional[int] = None
    user_email: Optional[str] = None
    user_name: Optional[str] = None
    user_phone: Optional[str] = None
    source: Optional[str] = None
    subject: str
    message: str
    status: str
    priority: str
    category: str
    assigned_to_id: Optional[int] = None
    customer_rating: Optional[int] = None
    sla_deadline: Optional[datetime.datetime] = None
    resolved_at: Optional[datetime.datetime] = None
    is_sla_breached: bool = False
    shipment_id: Optional[int] = None
    created_at: datetime.datetime
    updated_at: datetime.datetime
    replies: List[ReplyOut] = []
    model_config = {"from_attributes": True}


# --- Helpers ---

def _generate_ticket_number() -> str:
    suffix = "".join(random.choices(string.ascii_uppercase + string.digits, k=6))
    return f"TKT-{suffix}"


# Roles treated as support staff for ticket access. Kept in one place so ticket
# and admin endpoints stay consistent (see also live_support._is_staff).
SUPPORT_STAFF_ROLES = (
    "superadmin", "admin", "operations", "crm", "support",
    "pickup_executive", "hub_manager", "manager",
)


def _is_support_staff(user: Optional[User]) -> bool:
    return bool(user and user.role in SUPPORT_STAFF_ROLES)


# Allowed ticket status transitions (spec 6 lifecycle). Same-status is a no-op;
# resolved/closed may be reopened. Anything else is rejected.
TICKET_TRANSITIONS = {
    "open": {"assigned", "in_progress", "waiting_customer", "waiting_vendor", "escalated", "resolved", "closed"},
    "assigned": {"open", "in_progress", "waiting_customer", "waiting_vendor", "escalated", "resolved", "closed"},
    "in_progress": {"assigned", "waiting_customer", "waiting_vendor", "escalated", "resolved", "closed"},
    "waiting_customer": {"in_progress", "escalated", "resolved", "closed"},
    "waiting_vendor": {"in_progress", "escalated", "resolved", "closed"},
    "escalated": {"assigned", "in_progress", "waiting_customer", "waiting_vendor", "resolved", "closed"},
    "resolved": {"closed", "in_progress", "open"},   # reopen
    "closed": {"open", "in_progress"},               # reopen
}


def _can_access_ticket(ticket: SupportTicket, user: User) -> bool:
    """Whether `user` may read/reply to `ticket`.

    superadmin: always; other staff: within their own tenant; everyone else:
    only their own ticket (by user_id, or matching guest_email).
    """
    if user.role == "superadmin":
        return True
    if _is_support_staff(user):
        return ticket.tenant_id == user.tenant_id
    if ticket.user_id is not None and ticket.user_id == user.id:
        return True
    if ticket.guest_email and user.email and ticket.guest_email.lower() == user.email.lower():
        return True
    return False


def _format_ticket(ticket: SupportTicket) -> TicketOut:
    out = TicketOut.model_validate(ticket)
    if ticket.user:
        out.user_email = ticket.user.email
        out.user_name = ticket.user.full_name
        out.user_phone = ticket.user.phone
    else:
        out.user_email = ticket.guest_email
        out.user_name = ticket.guest_name
        out.user_phone = ticket.guest_phone
    out.source = ticket.source or "contact_form"
    return out


# --- Endpoints ---

@router.post("/tickets", response_model=TicketOut, status_code=201)
@limiter.limit("10/minute")
def create_ticket(
    request: Request,
    req: TicketCreate,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Create a new support ticket / contact inquiry from web or customer portal.

    Rate-limited per IP: this endpoint is unauthenticated and sends a
    confirmation email to a caller-supplied address, so it must not be usable as
    an email-bomb / spam amplifier.
    """
    tenant_id = (current_user.tenant_id if current_user and current_user.tenant_id else getattr(settings, "DEFAULT_TENANT_ID", 1)) or 1

    ticket_number = _generate_ticket_number()
    while db.query(SupportTicket).filter(SupportTicket.ticket_number == ticket_number, SupportTicket.tenant_id == tenant_id).first():
        ticket_number = _generate_ticket_number()

    # Determine user identity
    user_id = current_user.id if current_user else None
    sender_name = req.name or (current_user.full_name if current_user else None) or "Website Visitor"
    sender_email = req.email or (current_user.email if current_user else None) or ""
    sender_phone = req.phone or (current_user.phone if current_user else None)

    # NOTE: We deliberately do NOT auto-link an anonymous ticket to a registered
    # account by matching an unverified email. Doing so let anyone file a ticket
    # "as" a victim (it would appear in the victim's portal and notify them).
    # Guest tickets stay guest tickets; a logged-in user's tickets carry their
    # real user_id above. If the guest email later matches a verified login,
    # list_tickets already surfaces it to that authenticated owner by email.

    subject_text = (req.subject or "").strip()
    if not subject_text:
        subject_text = f"Inquiry from {sender_name}"

    priority_val = req.priority or TicketPriority.NORMAL
    category_val = req.category or TicketCategory.GENERAL

    ticket = SupportTicket(
        ticket_number=ticket_number,
        user_id=user_id,
        tenant_id=tenant_id,
        guest_name=sender_name,
        guest_email=sender_email,
        guest_phone=sender_phone,
        source=req.source or "contact_form",
        shipment_id=req.shipment_id,
        subject=subject_text,
        message=req.message,
        category=category_val.value if hasattr(category_val, 'value') else str(category_val),
        priority=priority_val.value if hasattr(priority_val, 'value') else str(priority_val),
        sla_deadline=(datetime.datetime.utcnow()
                      + datetime.timedelta(hours=SLA_HOURS.get(priority_val, 24))),
    )
    db.add(ticket)

    # If linked to a user account, add user notification
    if user_id:
        notif = Notification(
            user_id=user_id,
            title="Support Ticket Raised",
            message=f"Ticket {ticket.ticket_number} ('{ticket.subject}') has been submitted. Our team will respond shortly.",
            type="support",
            reference_id=ticket.ticket_number,
        )
        db.add(notif)

    # Create/sync CRM Lead for inbound inquiries
    try:
        if sender_email or sender_phone:
            with db.begin_nested():
                lead_query = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id)
                if sender_email and sender_phone:
                    existing_lead = lead_query.filter((CRMLead.email == sender_email) | (CRMLead.phone == sender_phone)).first()
                elif sender_email:
                    existing_lead = lead_query.filter(CRMLead.email == sender_email).first()
                else:
                    existing_lead = lead_query.filter(CRMLead.phone == sender_phone).first()

                if existing_lead:
                    if req.message and req.message not in (existing_lead.notes or ""):
                        existing_lead.notes = f"{existing_lead.notes or ''}\n\n[{datetime.datetime.utcnow().strftime('%Y-%m-%d %H:%M')}] Inbound Message ({ticket.ticket_number}): {req.message}".strip()
                else:
                    new_lead = CRMLead(
                        tenant_id=tenant_id,
                        full_name=sender_name,
                        email=sender_email or None,
                        phone=sender_phone or "N/A",
                        country="India",
                        source="Website Contact" if "contact" in (req.source or "").lower() else "Help Centre" if "help" in (req.source or "").lower() else "Support Ticket",
                        pipeline_stage="New",
                        status="open",
                        notes=f"[{datetime.datetime.utcnow().strftime('%Y-%m-%d %H:%M')}] Inbound inquiry ({ticket.ticket_number}):\nSubject: {subject_text}\n{req.message}",
                    )
                    db.add(new_lead)
                    db.flush()
    except Exception as lead_err:
        print(f"CRM lead capture notice: {lead_err}")

    db.commit()
    db.refresh(ticket)

    # Send admin notification email to uniex@gmail.com
    from app.services.email_service import send_admin_contact_notification, send_support_ticket_created
    send_admin_contact_notification(
        ticket_number=ticket.ticket_number,
        submitter_name=sender_name,
        submitter_email=sender_email or "No email provided",
        submitter_phone=sender_phone,
        subject_line=subject_text,
        message_content=req.message,
        source=req.source or "contact_form",
    )

    # Email confirmation to customer if email is available
    if sender_email and "@" in sender_email:
        send_support_ticket_created(
            to_email=sender_email,
            customer_name=sender_name,
            ticket_number=ticket.ticket_number,
            subject_line=ticket.subject,
            priority=ticket.priority,
        )

    return _format_ticket(ticket)


@router.get("/tickets", response_model=List[TicketOut])
def list_tickets(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List all support tickets for the current user (by user_id or matching email)."""
    tickets = (
        db.query(SupportTicket)
        .filter(
            (SupportTicket.user_id == current_user.id) | (SupportTicket.guest_email == current_user.email),
            SupportTicket.tenant_id == current_user.tenant_id,
        )
        .order_by(SupportTicket.updated_at.desc())
        .all()
    )
    return [_format_ticket(t) for t in tickets]


@router.get("/track/{ticket_number}", response_model=TicketOut)
def track_ticket_by_number(
    ticket_number: str,
    db: Session = Depends(get_db),
):
    """Track ticket details, status, and replies by ticket number (e.g. TKT-M9EFZ7)."""
    cleaned = ticket_number.strip().upper()
    ticket = db.query(SupportTicket).filter(SupportTicket.ticket_number == cleaned).first()
    if not ticket:
        raise HTTPException(status_code=404, detail=f"Ticket '{cleaned}' not found. Please check your reference.")
    # Public endpoint keyed on a guessable TKT-XXXXXX reference: return only a
    # minimal status view. Do NOT leak the requester's email/phone/name or the
    # full reply thread to anyone holding the reference.
    out = _format_ticket(ticket)
    out.user_email = None
    out.user_name = None
    out.user_phone = None
    out.replies = []
    return out


@router.get("/tickets/{ticket_id}", response_model=TicketOut)
def get_ticket(
    ticket_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get a specific support ticket with replies (owner or same-tenant staff only)."""
    ticket = db.query(SupportTicket).filter(SupportTicket.id == ticket_id).first()
    if not ticket or not _can_access_ticket(ticket, current_user):
        # 404 (not 403) so ticket existence cannot be probed by id enumeration.
        raise HTTPException(status_code=404, detail="Ticket not found")

    return _format_ticket(ticket)


@router.post("/tickets/{ticket_id}/reply", response_model=ReplyOut, status_code=201)
def add_reply(
    ticket_id: int,
    req: ReplyCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Add a reply to a support ticket (owner or same-tenant staff only)."""
    ticket = db.query(SupportTicket).filter(SupportTicket.id == ticket_id).first()
    if not ticket or not _can_access_ticket(ticket, current_user):
        raise HTTPException(status_code=404, detail="Ticket not found")

    is_staff = _is_support_staff(current_user) and current_user.id != ticket.user_id

    if not is_staff and ticket.status in ("resolved", "closed"):
        raise HTTPException(
            status_code=400,
            detail="This support ticket has been closed. Please create a new ticket for further assistance.",
        )

    reply = SupportTicketReply(
        ticket_id=ticket_id,
        user_id=current_user.id,  # never fabricated — always the authenticated author
        message=req.message,
        is_staff_reply=1 if is_staff else 0,
    )
    ticket.updated_at = datetime.datetime.utcnow()
    if is_staff:
        if ticket.first_response_at is None:
            ticket.first_response_at = datetime.datetime.utcnow()
        if ticket.status == "open":
            ticket.status = TicketStatus.IN_PROGRESS.value

    # If staff replied, notify the customer in-app if registered
    if is_staff and ticket.user_id:
        notif = Notification(
            user_id=ticket.user_id,
            title=f"Support Update on {ticket.ticket_number}",
            message=f"Staff replied to your ticket '{ticket.subject}': {req.message[:80]}...",
            type="support",
            reference_id=ticket.ticket_number,
        )
        db.add(notif)

    db.add(reply)
    db.commit()
    db.refresh(reply)

    # Email notification to customer when staff replies
    if is_staff:
        customer_email = None
        customer_name = "Customer"
        if ticket.user:
            customer_email = ticket.user.email
            customer_name = ticket.user.full_name or ticket.user.email
        elif ticket.guest_email:
            customer_email = ticket.guest_email
            customer_name = ticket.guest_name or "Customer"

        if customer_email and "@" in customer_email:
            from app.services.email_service import send_support_reply_notification
            send_support_reply_notification(
                to_email=customer_email,
                customer_name=customer_name,
                ticket_number=ticket.ticket_number,
                reply_preview=req.message,
            )

    return reply


# --- Admin Endpoints ---

@router.get("/admin/all", response_model=List[TicketOut])
def list_all_tickets_admin(
    status: Optional[str] = None,
    category: Optional[str] = None,
    priority: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "pickup_executive", "operations", "crm", "marketing")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: list customer support tickets for the current tenant, with filters."""
    query = db.query(SupportTicket).filter(SupportTicket.tenant_id == tenant_id)
    if status and isinstance(status, str) and not hasattr(status, 'default') and status != "all":
        query = query.filter(SupportTicket.status == status)
    if category and isinstance(category, str) and not hasattr(category, 'default'):
        query = query.filter(SupportTicket.category == category)
    if priority and isinstance(priority, str) and not hasattr(priority, 'default'):
        query = query.filter(SupportTicket.priority == priority)

    tickets = query.order_by(SupportTicket.updated_at.desc()).all()
    return [_format_ticket(t) for t in tickets]


@router.patch("/admin/{ticket_id}/status", response_model=TicketOut)
def update_ticket_status_admin(
    ticket_id: int,
    body: StatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "pickup_executive", "operations", "crm", "marketing")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: update status of a support ticket within the current tenant."""
    ticket = db.query(SupportTicket).filter(
        SupportTicket.id == ticket_id,
        SupportTicket.tenant_id == tenant_id,
    ).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    cur = (ticket.status or "open").lower()
    new = body.status.value
    if new != cur and new not in TICKET_TRANSITIONS.get(cur, set()):
        raise HTTPException(
            status_code=400,
            detail=f"Invalid ticket status transition from '{cur}' to '{new}'.",
        )

    label = body.status.value.replace("_", " ")
    ticket.status = body.status.value
    ticket.updated_at = datetime.datetime.utcnow()
    if body.resolution_summary:
        ticket.resolution_summary = body.resolution_summary
    if body.status in (TicketStatus.RESOLVED, TicketStatus.CLOSED):
        if ticket.resolved_at is None:
            ticket.resolved_at = ticket.updated_at
    else:
        ticket.resolved_at = None
    if body.status == TicketStatus.ASSIGNED and ticket.assigned_to_id is None:
        ticket.assigned_to_id = current_user.id
        ticket.assigned_at = ticket.updated_at

    if ticket.user_id:
        notif = Notification(
            user_id=ticket.user_id,
            title=f"Ticket {ticket.ticket_number} {label.title()}",
            message=f"Your support ticket '{ticket.subject}' status was updated to {label}.",
            type="support",
            reference_id=ticket.ticket_number,
        )
        db.add(notif)

    db.commit()
    db.refresh(ticket)
    return _format_ticket(ticket)


class AssignTicketRequest(BaseModel):
    agent_id: int


@router.post("/admin/{ticket_id}/assign", response_model=TicketOut)
def assign_ticket_admin(
    ticket_id: int,
    body: AssignTicketRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "operations", "crm")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: assign a ticket to a specific support agent within the tenant."""
    ticket = db.query(SupportTicket).filter(
        SupportTicket.id == ticket_id,
        SupportTicket.tenant_id == tenant_id,
    ).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    agent = db.query(User).filter(User.id == body.agent_id).first()
    if agent is None or not _is_support_staff(agent):
        raise HTTPException(status_code=404, detail="Agent not found")
    if current_user.role != "superadmin" and agent.tenant_id != tenant_id:
        raise HTTPException(status_code=400, detail="Agent must belong to your organisation.")

    ticket.assigned_to_id = agent.id
    ticket.assigned_at = datetime.datetime.utcnow()
    ticket.updated_at = ticket.assigned_at
    if (ticket.status or "open").lower() == "open":
        ticket.status = TicketStatus.ASSIGNED.value

    notif = Notification(
        user_id=agent.id,
        title=f"Ticket {ticket.ticket_number} assigned to you",
        message=f"You have been assigned support ticket '{ticket.subject}'.",
        type="support",
        reference_id=ticket.ticket_number,
    )
    db.add(notif)
    db.commit()
    db.refresh(ticket)
    return _format_ticket(ticket)


class TicketRatingRequest(BaseModel):
    rating: int = Field(..., ge=1, le=5)


@router.post("/tickets/{ticket_id}/rating", response_model=TicketOut)
def rate_ticket(
    ticket_id: int,
    body: TicketRatingRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Customer: leave a 1–5 CSAT rating on their own resolved/closed ticket."""
    ticket = db.query(SupportTicket).filter(SupportTicket.id == ticket_id).first()
    if not ticket or not _can_access_ticket(ticket, current_user):
        raise HTTPException(status_code=404, detail="Ticket not found")
    # Only the ticket owner rates — not staff.
    if _is_support_staff(current_user):
        raise HTTPException(status_code=403, detail="Only the customer can rate a ticket.")
    if (ticket.status or "").lower() not in ("resolved", "closed"):
        raise HTTPException(status_code=400, detail="You can only rate a ticket once it has been resolved.")

    ticket.customer_rating = body.rating
    ticket.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(ticket)
    return _format_ticket(ticket)
