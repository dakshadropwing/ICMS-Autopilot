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

from app.core.deps import get_db, get_current_user, require_role, get_tenant_id
from app.models.support import SupportTicket, SupportTicketReply
from app.models.notification import Notification
from app.models.user import User
from app.schemas.enums import (
    SLA_HOURS, TicketCategory, TicketPriority, TicketStatus,
)

router = APIRouter(prefix="/support", tags=["support"])


# --- Schemas ---

class TicketCreate(BaseModel):
    subject: str
    message: str
    shipment_id: Optional[int] = None
    category: TicketCategory = TicketCategory.GENERAL
    priority: TicketPriority = TicketPriority.NORMAL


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
    user_id: int
    user_email: Optional[str] = None
    user_name: Optional[str] = None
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
    return out


# --- Endpoints ---

@router.post("/tickets", response_model=TicketOut, status_code=201)
def create_ticket(
    req: TicketCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_tenant_id),
):
    """Create a new support ticket."""
    ticket_number = _generate_ticket_number()
    while db.query(SupportTicket).filter(SupportTicket.ticket_number == ticket_number, SupportTicket.tenant_id == current_user.tenant_id).first():
        ticket_number = _generate_ticket_number()

    ticket = SupportTicket(
        ticket_number=ticket_number,
        user_id=current_user.id,
        tenant_id=tenant_id,
        shipment_id=req.shipment_id,
        subject=req.subject,
        message=req.message,
        category=req.category.value,
        priority=req.priority.value,
        sla_deadline=(datetime.datetime.utcnow()
                      + datetime.timedelta(hours=SLA_HOURS[req.priority])),
    )
    db.add(ticket)

    notif = Notification(
        user_id=current_user.id,
        title="Support Ticket Raised",
        message=f"Ticket {ticket.ticket_number} ('{ticket.subject}') has been submitted. Our team will respond shortly.",
        type="support",
        reference_id=ticket.ticket_number,
    )
    db.add(notif)

    db.commit()
    db.refresh(ticket)

    # Email confirmation to customer
    from app.services.email_service import send_support_ticket_created
    send_support_ticket_created(
        to_email=current_user.email,
        customer_name=current_user.full_name or current_user.email,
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
    """List all support tickets for the current user."""
    tickets = (
        db.query(SupportTicket)
        .filter(
            SupportTicket.user_id == current_user.id,
            SupportTicket.tenant_id == current_user.tenant_id,
        )
        .order_by(SupportTicket.created_at.desc())
        .all()
    )
    return [_format_ticket(t) for t in tickets]


@router.get("/tickets/{ticket_id}", response_model=TicketOut)
def get_ticket(
    ticket_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_tenant_id),
):
    """Get a specific support ticket with replies."""
    ticket = db.query(SupportTicket).filter(SupportTicket.id == ticket_id, SupportTicket.tenant_id == current_user.tenant_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")

    is_staff = current_user.role in ("superadmin", "admin", "pickup_executive")
    # Customers may only see their own tickets
    if ticket.user_id != current_user.id and not is_staff:
        raise HTTPException(status_code=403, detail="Not authorised")
    # Staff may only see tickets from their tenant
    if is_staff and ticket.tenant_id and ticket.tenant_id != tenant_id:
        raise HTTPException(status_code=403, detail="Not authorised")

    return _format_ticket(ticket)


@router.post("/tickets/{ticket_id}/reply", response_model=ReplyOut, status_code=201)
def add_reply(
    ticket_id: int,
    req: ReplyCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Add a reply to a support ticket."""
    ticket = db.query(SupportTicket).filter(SupportTicket.id == ticket_id, SupportTicket.tenant_id == current_user.tenant_id).first()
    if not ticket:
        raise HTTPException(status_code=404, detail="Ticket not found")
    # Only ticket owner or staff can reply
    is_staff = (current_user.role in ("superadmin", "admin", "pickup_executive", "hub_manager", "operations") and current_user.id != ticket.user_id)
    if ticket.user_id != current_user.id and not is_staff:
        raise HTTPException(status_code=403, detail="Not authorised")

    reply = SupportTicketReply(
        ticket_id=ticket_id,
        user_id=current_user.id,
        message=req.message,
        is_staff_reply=1 if is_staff else 0,
    )
    ticket.updated_at = datetime.datetime.utcnow()
    if is_staff:
        if ticket.first_response_at is None:
            ticket.first_response_at = datetime.datetime.utcnow()
        if ticket.status == "open":
            ticket.status = TicketStatus.IN_PROGRESS.value

    # If staff replied, notify the customer
    if is_staff and ticket.user_id != current_user.id:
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
    if is_staff and ticket.user_id != current_user.id:
        ticket_owner = db.query(User).filter(User.id == ticket.user_id).first()
        if ticket_owner and ticket_owner.email:
            from app.services.email_service import send_support_reply_notification
            send_support_reply_notification(
                to_email=ticket_owner.email,
                customer_name=ticket_owner.full_name or ticket_owner.email,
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
    current_user: User = Depends(require_role("superadmin", "admin", "pickup_executive")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: list customer support tickets for the current tenant, with filters."""
    query = db.query(SupportTicket).filter(SupportTicket.tenant_id == tenant_id)
    if status and isinstance(status, str) and not hasattr(status, 'default'):
        query = query.filter(SupportTicket.status == status)
    if category and isinstance(category, str) and not hasattr(category, 'default'):
        query = query.filter(SupportTicket.category == category)
    if priority and isinstance(priority, str) and not hasattr(priority, 'default'):
        query = query.filter(SupportTicket.priority == priority)
        query = query.filter(SupportTicket.priority == priority)

    tickets = query.order_by(SupportTicket.updated_at.desc()).all()
    return [_format_ticket(t) for t in tickets]


@router.patch("/admin/{ticket_id}/status", response_model=TicketOut)
def update_ticket_status_admin(
    ticket_id: int,
    body: StatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "pickup_executive")),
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
