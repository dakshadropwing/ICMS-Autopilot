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

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session
from typing import List, Optional

from app.core.deps import get_db, get_current_user, get_current_user_optional, require_role, get_tenant_id
from app.core.config import settings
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
def create_ticket(
    req: TicketCreate,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Create a new support ticket / contact inquiry from web or customer portal."""
    tenant_id = (current_user.tenant_id if current_user and current_user.tenant_id else getattr(settings, "DEFAULT_TENANT_ID", 1)) or 1

    ticket_number = _generate_ticket_number()
    while db.query(SupportTicket).filter(SupportTicket.ticket_number == ticket_number, SupportTicket.tenant_id == tenant_id).first():
        ticket_number = _generate_ticket_number()

    # Determine user identity
    user_id = current_user.id if current_user else None
    sender_name = req.name or (current_user.full_name if current_user else None) or "Website Visitor"
    sender_email = req.email or (current_user.email if current_user else None) or ""
    sender_phone = req.phone or (current_user.phone if current_user else None)

    # If guest provided an email, see if user exists in DB
    if not user_id and sender_email:
        # B6: match the guest to a user within this tenant only.
        matched_user = db.query(User).filter(
            User.email == sender_email, User.tenant_id == tenant_id
        ).first()
        if matched_user:
            user_id = matched_user.id
            if not sender_name or sender_name == "Website Visitor":
                sender_name = matched_user.full_name or matched_user.email
            if not sender_phone:
                sender_phone = matched_user.phone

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
                    source="Website Contact" if "contact" in (req.source or "").lower() else "Help Centre" if "help" in (req.source or "").lower() else "Support Ticket",
                    pipeline_stage="New",
                    status="open",
                    notes=f"[{datetime.datetime.utcnow().strftime('%Y-%m-%d %H:%M')}] Inbound inquiry ({ticket.ticket_number}):\nSubject: {subject_text}\n{req.message}",
                )
                db.add(new_lead)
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
    return _format_ticket(ticket)


@router.get("/tickets/{ticket_id}", response_model=TicketOut)
def get_ticket(
    ticket_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Get a specific support ticket with replies."""
    ticket = db.query(SupportTicket).filter(SupportTicket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    return _format_ticket(ticket)


@router.post("/tickets/{ticket_id}/reply", response_model=ReplyOut, status_code=201)
def add_reply(
    ticket_id: int,
    req: ReplyCreate,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Add a reply to a support ticket (from customer or admin desk)."""
    ticket = db.query(SupportTicket).filter(SupportTicket.id == ticket_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    is_staff = False
    if current_user:
        is_staff = (current_user.role in ("superadmin", "admin", "pickup_executive", "hub_manager", "operations", "crm") and current_user.id != ticket.user_id)

    reply = SupportTicketReply(
        ticket_id=ticket_id,
        user_id=current_user.id if current_user else (ticket.user_id or 1),
        message=req.message,
        is_staff_reply=1 if is_staff else 0,
    )
    ticket.updated_at = datetime.datetime.utcnow()
    if is_staff:
        if ticket.first_response_at is None:
            ticket.first_response_at = datetime.datetime.utcnow()
        if ticket.status == "open":
            ticket.status = TicketStatus.IN_PROGRESS.value
    else:
        # Customer replied — reopen if resolved/closed so admin desk sees it
        if ticket.status in ("resolved", "closed", "waiting_customer"):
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
    current_user: User = Depends(require_role("superadmin", "admin", "pickup_executive", "operations", "crm")),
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
    current_user: User = Depends(require_role("superadmin", "admin", "pickup_executive", "operations", "crm")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: update status of a support ticket within the current tenant."""
    ticket = db.query(SupportTicket).filter(
        SupportTicket.id == ticket_id,
        SupportTicket.tenant_id == tenant_id,
    ).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    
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
