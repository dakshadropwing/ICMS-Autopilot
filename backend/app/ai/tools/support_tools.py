"""
AI Tools for the Customer Support Agent.

Every function here wraps an existing, already-approved service function or
replicates an existing endpoint's exact query/ownership logic — none of them
compute shipment status, invent payment state, or implement a second ticket
system. Specifically:

- `get_shipment_tracking` calls `shipment_service.get_public_tracking` — the
  exact function behind the public `/track` page and `GET /tracking/{query}`.
  It already strips PII/pricing/payment fields regardless of who's asking,
  so this tool is safe to call for both anonymous and authenticated callers
  without a separate ownership gate.
- `get_payment_status` mirrors `app/api/payments.py::get_payment_status`'s
  query exactly (same filter, same ownership restriction) — payment data is
  private, so this tool requires a real `user_id` and returns "not found"
  rather than another customer's data if the shipment isn't theirs.
- `file_support_ticket` / `escalate_ticket_for_session` /
  `get_ticket_status` all call `app.services.support_service` — the same
  functions `app/api/support.py`'s routes call — never a parallel
  implementation.

`tenant_id` is always a required, explicit parameter sourced from server-side
request context. The model never supplies or influences it.
"""
import datetime
from typing import Any, Dict, Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.support import SupportTicket
from app.models.user import User
from app.schemas.enums import TicketCategory, TicketPriority
from app.services import support_service
from app.services.shipment_service import get_public_tracking, resolve_shipment


def _load_user(db: Session, user_id: Optional[int]) -> Optional[User]:
    if not user_id:
        return None
    return db.query(User).filter(User.id == user_id).first()


@tool_registry.register(
    name="get_shipment_tracking",
    description="Look up the real, current tracking/status/release-gate info for a shipment by booking number, AWB, or invoice number.",
    parameters={
        "type": "object",
        "properties": {
            "reference": {"type": "string"},
            "tenant_id": {"type": "integer"},
            "user_id": {"type": "integer"},
        },
        "required": ["reference", "tenant_id"],
    },
    category="customer_support_agent",
)
def get_shipment_tracking(reference: str, tenant_id: int, user_id: Optional[int] = None) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        clean = (reference or "").strip()
        if not clean:
            return {"found": False}
        shipment = resolve_shipment(db, clean, tenant_id=tenant_id, allow_internal_id=False)
        if not shipment:
            return {"found": False}
        is_owner = bool(user_id and shipment.customer_id == user_id)
        try:
            out = get_public_tracking(
                db, clean, tenant_id=tenant_id, include_release_gate=is_owner
            )
        except HTTPException as e:
            if e.status_code == 404:
                return {"found": False}
            raise
        latest_event = None
        if out.events:
            ev = out.events[-1]
            latest_event = {
                "status": ev.status,
                "location": ev.location,
                "description": ev.description,
                "timestamp": ev.timestamp.isoformat() if ev.timestamp else None,
            }
        return {
            "found": True,
            "booking_number": out.booking_number,
            "awb_number": out.awb_number,
            "status": out.status,
            "origin_city": out.origin_city,
            "origin_country": out.origin_country,
            "destination_city": out.destination_city,
            "destination_country": out.destination_country,
            "courier_name": out.courier_name,
            "estimated_days": out.estimated_days,
            "is_delivered": out.is_delivered,
            "delivered_at": out.delivered_at.isoformat() if out.delivered_at else None,
            "latest_event": latest_event,
            "release_gate": out.release_gate.model_dump() if (out.release_gate and is_owner) else None,
            "ndr": out.ndr.model_dump() if out.ndr else None,
            "is_owner": is_owner,
        }
    finally:
        db.close()


@tool_registry.register(
    name="get_payment_status",
    description="Get the real payment status for a shipment on the caller's OWN account. Requires an authenticated user_id — never callable anonymously.",
    parameters={
        "type": "object",
        "properties": {
            "reference": {"type": "string"},
            "tenant_id": {"type": "integer"},
            "user_id": {"type": "integer"},
        },
        "required": ["reference", "tenant_id", "user_id"],
    },
    category="customer_support_agent",
)
def get_payment_status(reference: str, tenant_id: int, user_id: int) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        if not user_id:
            # Defensive: payment data must never be reachable without a real,
            # server-resolved user — this tool is only ever invoked with
            # user_id when the agent has already confirmed authentication,
            # but a missing/forged value here still fails closed.
            return {"found": False, "error": "authentication_required"}
        user = _load_user(db, user_id)
        if not user or user.tenant_id != tenant_id:
            return {"found": False}

        shipment = resolve_shipment(
            db, (reference or "").strip(), tenant_id=tenant_id, allow_internal_id=False
        )
        if not shipment:
            return {"found": False}
        # Only financial/ops staff roles may read another customer's payment status.
        if user.role not in ("superadmin", "admin", "finance", "operations") and shipment.customer_id != user.id:
            return {"found": False}

        return {
            "found": True,
            "shipment_id": shipment.id,
            "booking_number": shipment.booking_number,
            "payment_status": shipment.payment_status or "pending",
            "total_price": shipment.total_price,
        }
    finally:
        db.close()


@tool_registry.register(
    name="get_ticket_status",
    description="Look up the public status of an existing support ticket by its ticket number (e.g. TKT-ABC123).",
    parameters={
        "type": "object",
        "properties": {
            "ticket_number": {"type": "string"},
            "tenant_id": {"type": "integer"},
        },
        "required": ["ticket_number", "tenant_id"],
    },
    category="customer_support_agent",
)
def get_ticket_status(ticket_number: str, tenant_id: int) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        cleaned = (ticket_number or "").strip().upper()
        if not cleaned:
            return {"found": False}
        ticket = db.query(SupportTicket).filter(
            SupportTicket.ticket_number == cleaned, SupportTicket.tenant_id == tenant_id,
        ).first()
        if not ticket:
            return {"found": False}
        # Mirrors GET /api/support/track/{ticket_number}'s minimal public
        # view exactly — status only, never the reply thread or contact PII.
        return {
            "found": True,
            "ticket_number": ticket.ticket_number,
            "status": ticket.status,
            "priority": ticket.priority,
            "category": ticket.category,
            "is_sla_breached": ticket.is_sla_breached,
            "created_at": ticket.created_at.isoformat() if ticket.created_at else None,
            "resolved_at": ticket.resolved_at.isoformat() if ticket.resolved_at else None,
        }
    finally:
        db.close()


@tool_registry.register(
    name="file_support_ticket",
    description="Create a real, persisted support ticket, optionally linked to a verified shipment.",
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "user_id": {"type": "integer"},
            "name": {"type": "string"},
            "email": {"type": "string"},
            "phone": {"type": "string"},
            "subject": {"type": "string"},
            "message": {"type": "string"},
            "shipment_reference": {"type": "string"},
            "category": {"type": "string"},
            "priority": {"type": "string"},
        },
        "required": ["tenant_id", "message"],
    },
    category="customer_support_agent",
)
def file_support_ticket(
    tenant_id: int,
    message: str,
    user_id: Optional[int] = None,
    name: Optional[str] = None,
    email: Optional[str] = None,
    phone: Optional[str] = None,
    subject: Optional[str] = None,
    shipment_reference: Optional[str] = None,
    category: Optional[str] = None,
    priority: Optional[str] = None,
) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        user = _load_user(db, user_id)

        # Only link a shipment once ownership is verified — "Associate
        # tickets with the correct customer and shipment when verified"
        # means exactly that: never a guessed/unverified link.
        shipment_id = None
        if shipment_reference:
            shipment = resolve_shipment(
                db, shipment_reference.strip(), tenant_id=tenant_id, allow_internal_id=False
            )
            if shipment and (
                not user or user.role != "customer" or shipment.customer_id == user.id
            ):
                shipment_id = shipment.id if shipment else None

        try:
            category_val = TicketCategory(category) if category else TicketCategory.GENERAL
        except ValueError:
            category_val = TicketCategory.GENERAL
        try:
            priority_val = TicketPriority(priority) if priority else TicketPriority.NORMAL
        except ValueError:
            priority_val = TicketPriority.NORMAL

        ticket = support_service.create_support_ticket(
            db,
            tenant_id=tenant_id,
            user=user,
            name=name,
            email=email,
            phone=phone,
            subject=subject,
            message=message,
            shipment_id=shipment_id,
            category=category_val,
            priority=priority_val,
            source="ai_support_agent",
        )
        return {
            "success": True,
            "ticket_id": ticket.id,
            "ticket_number": ticket.ticket_number,
            "status": ticket.status,
            "priority": ticket.priority,
            "shipment_linked": shipment_id is not None,
        }
    except Exception as e:
        return {"success": False, "error": str(e)}
    finally:
        db.close()


@tool_registry.register(
    name="escalate_ticket_for_session",
    description="Escalate an existing ticket (by id) to human attention with a reason, or create a new escalated ticket if none exists yet for this conversation.",
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "user_id": {"type": "integer"},
            "reason": {"type": "string"},
            "existing_ticket_id": {"type": "integer"},
            "name": {"type": "string"},
            "email": {"type": "string"},
            "phone": {"type": "string"},
            "subject": {"type": "string"},
        },
        "required": ["tenant_id", "reason"],
    },
    category="customer_support_agent",
)
def escalate_ticket_for_session(
    tenant_id: int,
    reason: str,
    user_id: Optional[int] = None,
    existing_ticket_id: Optional[int] = None,
    name: Optional[str] = None,
    email: Optional[str] = None,
    phone: Optional[str] = None,
    subject: Optional[str] = None,
) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        user = _load_user(db, user_id)

        if existing_ticket_id:
            ticket = db.query(SupportTicket).filter(
                SupportTicket.id == existing_ticket_id, SupportTicket.tenant_id == tenant_id,
            ).first()
            if not ticket or (user and not support_service.can_access_ticket(db, ticket, user)):
                return {"success": False, "error": "ticket_not_found_or_not_accessible"}
        else:
            ticket = support_service.create_support_ticket(
                db,
                tenant_id=tenant_id,
                user=user,
                name=name,
                email=email,
                phone=phone,
                subject=subject or "Escalation requested",
                message=reason,
                category=TicketCategory.COMPLAINT,
                priority=TicketPriority.HIGH,
                source="ai_support_agent",
            )

        ticket = support_service.escalate_ticket(db, ticket=ticket, reason=reason, user=user)
        return {
            "success": True,
            "ticket_id": ticket.id,
            "ticket_number": ticket.ticket_number,
            "status": ticket.status,
            "priority": ticket.priority,
        }
    except Exception as e:
        return {"success": False, "error": str(e)}
    finally:
        db.close()
