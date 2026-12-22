"""Authoritative Support Helpdesk Management Service (Administration Prompt 5).

Unifies ticket creation, configurable category/SLA policies, lifecycle tracking,
internal staff notes, file attachments, escalation, automation alerts,
support analytics, and audit logging.
"""
import datetime
import os
import random
import string
from typing import Any, Dict, List, Optional, Tuple

from fastapi import UploadFile
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.rbac import ensure_rbac_seeded, user_has_permission
from app.core.storage import get_storage
from app.models.audit_log import AuditLog
from app.models.invoice import Invoice
from app.models.notification import Notification
from app.models.payment import Payment
from app.models.shipment import Shipment
from app.models.support import SupportSLAPolicy, SupportTicket, SupportTicketReply
from app.models.user import User
from app.services import audit_service
from app.services.support_service import TICKET_TRANSITIONS, is_support_staff

CATEGORY_DEFAULT_DEPARTMENTS: Dict[str, str] = {
    "shipment": "Operations",
    "tracking": "Operations",
    "pickup": "Field Operations",
    "delivery": "Delivery Operations",
    "ndr": "Delivery Operations",
    "payment": "Finance & Billing",
    "invoice": "Finance & Billing",
    "billing": "Finance & Billing",
    "refund": "Finance & Billing",
    "pricing": "Commercial & Pricing",
    "rates": "Commercial & Pricing",
    "account": "Administration",
    "kyc": "Compliance & KYC",
    "technical": "Technical Support",
    "complaint": "Customer Relations",
    "general": "Customer Support",
    "inquiry": "Customer Support",
    "customs": "Customs & Trade",
}

DEFAULT_PRIORITY_SLA_HOURS: Dict[str, Tuple[float, float]] = {
    "critical": (1.0, 4.0),
    "high": (2.0, 12.0),
    "normal": (4.0, 24.0),
    "low": (8.0, 72.0),
}

ALLOWED_ATTACHMENT_MIMES = {
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/heic",
}
ALLOWED_ATTACHMENT_EXTENSIONS = {".pdf", ".jpg", ".jpeg", ".png", ".webp", ".heic"}
MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024


class HelpdeskServiceError(Exception):
    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


def _strip_tz(dt: Optional[datetime.datetime]) -> Optional[datetime.datetime]:
    if dt is None:
        return None
    return dt.replace(tzinfo=None) if dt.tzinfo is not None else dt


def _assert_staff_view(db: Session, actor: Optional[User], tenant_id: int) -> None:
    if not actor or not actor.is_active:
        raise HelpdeskServiceError(403, "Inactive or missing user cannot access Helpdesk.")
    if actor.role != "superadmin" and actor.tenant_id != tenant_id:
        raise HelpdeskServiceError(403, "Cross-tenant Helpdesk access is forbidden.")
    ensure_rbac_seeded(db)
    if actor.role == "customer" or not user_has_permission(db, actor, "support.view"):
        raise HelpdeskServiceError(403, "Caller lacks support helpdesk view permission.")


def _assert_staff_respond(db: Session, actor: Optional[User], tenant_id: int) -> None:
    _assert_staff_view(db, actor, tenant_id)
    if not is_support_staff(db, actor):
        raise HelpdeskServiceError(403, "Caller lacks support.respond permission.")


def _generate_unique_ticket_number(db: Session) -> str:
    for _ in range(25):
        cand = "TKT-" + "".join(random.choices(string.ascii_uppercase + string.digits, k=6))
        if not db.query(SupportTicket.id).filter(SupportTicket.ticket_number == cand).first():
            return cand
    return f"TKT-{int(datetime.datetime.utcnow().timestamp())}"


def ensure_default_sla_policies(db: Session, tenant_id: int) -> List[SupportSLAPolicy]:
    rows = (
        db.query(SupportSLAPolicy)
        .filter(SupportSLAPolicy.tenant_id == tenant_id, SupportSLAPolicy.is_active.is_(True))
        .all()
    )
    if rows:
        return rows

    defaults = [
        ("shipment", "high", 2.0, 12.0, "Operations"),
        ("delivery", "high", 2.0, 12.0, "Delivery Operations"),
        ("pickup", "normal", 4.0, 24.0, "Field Operations"),
        ("payment", "high", 2.0, 8.0, "Finance & Billing"),
        ("refund", "normal", 4.0, 24.0, "Finance & Billing"),
        ("kyc", "normal", 4.0, 16.0, "Compliance & KYC"),
        ("technical", "critical", 1.0, 4.0, "Technical Support"),
        ("general", "normal", 4.0, 24.0, "Customer Support"),
    ]
    created: List[SupportSLAPolicy] = []
    for cat, prio, frh, rsh, dept in defaults:
        pol = SupportSLAPolicy(
            tenant_id=tenant_id,
            category=cat,
            priority=prio,
            first_response_hours=frh,
            resolution_hours=rsh,
            default_department=dept,
            is_active=True,
        )
        db.add(pol)
        created.append(pol)
    db.commit()
    return created


def list_sla_policies(db: Session, *, tenant_id: int, actor: User) -> List[Dict[str, Any]]:
    _assert_staff_view(db, actor, tenant_id)
    policies = ensure_default_sla_policies(db, tenant_id)
    return [
        {
            "id": p.id,
            "category": p.category,
            "priority": p.priority,
            "first_response_hours": p.first_response_hours,
            "resolution_hours": p.resolution_hours,
            "default_department": p.default_department,
            "is_active": bool(p.is_active),
        }
        for p in policies
    ]


def upsert_sla_policy(
    db: Session, *, tenant_id: int, actor: User, payload: Dict[str, Any]
) -> Dict[str, Any]:
    _assert_staff_respond(db, actor, tenant_id)
    cat = (payload.get("category") or "general").strip().lower()
    prio = (payload.get("priority") or "normal").strip().lower()
    pol = (
        db.query(SupportSLAPolicy)
        .filter(
            SupportSLAPolicy.tenant_id == tenant_id,
            SupportSLAPolicy.category == cat,
            SupportSLAPolicy.priority == prio,
        )
        .first()
    )
    if pol:
        pol.first_response_hours = float(payload["first_response_hours"])
        pol.resolution_hours = float(payload["resolution_hours"])
        pol.default_department = payload["default_department"]
        pol.is_active = bool(payload.get("is_active", True))
    else:
        pol = SupportSLAPolicy(
            tenant_id=tenant_id,
            category=cat,
            priority=prio,
            first_response_hours=float(payload["first_response_hours"]),
            resolution_hours=float(payload["resolution_hours"]),
            default_department=payload["default_department"],
            is_active=bool(payload.get("is_active", True)),
        )
        db.add(pol)
    db.flush()
    audit_service.record(
        db,
        action="support.sla_policy_saved",
        actor=actor,
        entity_type="support_sla_policy",
        entity_id=pol.id,
        new_value={"category": cat, "priority": prio, "resolution_hours": pol.resolution_hours},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(pol)
    return {
        "id": pol.id,
        "category": pol.category,
        "priority": pol.priority,
        "first_response_hours": pol.first_response_hours,
        "resolution_hours": pol.resolution_hours,
        "default_department": pol.default_department,
        "is_active": bool(pol.is_active),
    }


def _resolve_sla_and_dept(
    db: Session, tenant_id: int, category: str, priority: str
) -> Tuple[float, str]:
    cat = (category or "general").strip().lower()
    prio = (priority or "normal").strip().lower()
    policies = ensure_default_sla_policies(db, tenant_id)
    exact = next((p for p in policies if p.category == cat and p.priority == prio), None)
    if exact:
        return float(exact.resolution_hours), exact.default_department
    by_cat = next((p for p in policies if p.category == cat), None)
    _, default_res = DEFAULT_PRIORITY_SLA_HOURS.get(prio, (4.0, 24.0))
    dept = by_cat.default_department if by_cat else CATEGORY_DEFAULT_DEPARTMENTS.get(cat, "Customer Support")
    return default_res, dept


def _compute_sla_risk(ticket: SupportTicket) -> str:
    if (ticket.status or "").lower() in ("resolved", "closed"):
        return "met" if not ticket.sla_deadline or not ticket.resolved_at or ticket.resolved_at <= ticket.sla_deadline else "breached"
    if not ticket.sla_deadline:
        return "ok"
    now = datetime.datetime.utcnow()
    if now > ticket.sla_deadline:
        return "breached"
    if (ticket.sla_deadline - now).total_seconds() <= 2 * 3600:
        return "at_risk"
    return "ok"


def _serialize_ticket_row(
    t: SupportTicket,
    *,
    user_map: Dict[int, User],
    last_reply_map: Optional[Dict[int, SupportTicketReply]] = None,
) -> Dict[str, Any]:
    cust = user_map.get(t.user_id) if t.user_id else None
    assignee = user_map.get(t.assigned_to_id) if t.assigned_to_id else None
    last_rep = (last_reply_map or {}).get(t.id)
    st = (t.status or "open").lower()
    is_closed_or_resolved = st in ("resolved", "closed")
    awaiting_staff = (
        not is_closed_or_resolved
        and (last_rep is None or (last_rep.is_staff_reply == 0 and not last_rep.is_internal_note))
    )
    sla_risk = _compute_sla_risk(t)
    return {
        "id": t.id,
        "tenant_id": t.tenant_id,
        "ticket_number": t.ticket_number,
        "user_id": t.user_id,
        "customer_name": (cust.full_name or cust.email) if cust else (t.guest_name or "Guest"),
        "customer_email": cust.email if cust else t.guest_email,
        "customer_phone": cust.phone if cust else t.guest_phone,
        "source": t.source,
        "subject": t.subject,
        "message": t.message,
        "category": t.category or "general",
        "subcategory": t.subcategory,
        "priority": t.priority or "normal",
        "status": st,
        "assigned_to_id": t.assigned_to_id,
        "assigned_to_name": (assignee.full_name or assignee.email) if assignee else None,
        "assigned_to_code": assignee.employee_code if assignee else None,
        "assigned_department": t.assigned_department or CATEGORY_DEFAULT_DEPARTMENTS.get((t.category or "general").lower(), "Customer Support"),
        "preferred_contact_method": t.preferred_contact_method or "email",
        "shipment_id": t.shipment_id,
        "invoice_id": t.invoice_id,
        "payment_id": t.payment_id,
        "sla_deadline": t.sla_deadline.isoformat() if t.sla_deadline else None,
        "is_sla_breached": sla_risk == "breached",
        "sla_risk": sla_risk,
        "is_escalated": bool(t.is_escalated or st == "escalated"),
        "escalation_level": int(t.escalation_level or 0),
        "escalation_reason": t.escalation_reason,
        "reopened_count": int(t.reopened_count or 0),
        "awaiting_staff_response": awaiting_staff,
        "first_response_at": t.first_response_at.isoformat() if t.first_response_at else None,
        "resolved_at": t.resolved_at.isoformat() if t.resolved_at else None,
        "closed_at": t.closed_at.isoformat() if t.closed_at else None,
        "resolution_summary": t.resolution_summary,
        "customer_rating": t.customer_rating,
        "created_at": t.created_at.isoformat() if t.created_at else None,
        "updated_at": t.updated_at.isoformat() if t.updated_at else None,
    }


def _load_ticket_maps(db: Session, tenant_id: int, tickets: List[SupportTicket]):
    uids = {t.user_id for t in tickets if t.user_id} | {t.assigned_to_id for t in tickets if t.assigned_to_id}
    user_map: Dict[int, User] = {}
    if uids:
        for u in db.query(User).filter(User.tenant_id == tenant_id, User.id.in_(uids)).all():
            user_map[u.id] = u
    tids = [t.id for t in tickets]
    last_reply_map: Dict[int, SupportTicketReply] = {}
    if tids:
        replies = (
            db.query(SupportTicketReply)
            .filter(
                SupportTicketReply.ticket_id.in_(tids),
                or_(SupportTicketReply.is_internal_note.is_(False), SupportTicketReply.is_internal_note.is_(None)),
            )
            .order_by(SupportTicketReply.created_at.asc())
            .all()
        )
        for r in replies:
            last_reply_map[r.ticket_id] = r
    return user_map, last_reply_map


def get_helpdesk_overview(db: Session, *, tenant_id: int, actor: User) -> Dict[str, Any]:
    _assert_staff_view(db, actor, tenant_id)
    tickets = db.query(SupportTicket).filter(SupportTicket.tenant_id == tenant_id).all()
    user_map, last_reply_map = _load_ticket_maps(db, tenant_id, tickets)
    items = [_serialize_ticket_row(t, user_map=user_map, last_reply_map=last_reply_map) for t in tickets]

    res_durations = []
    for t in tickets:
        if t.resolved_at and t.created_at:
            hrs = (t.resolved_at - t.created_at).total_seconds() / 3600.0
            if hrs >= 0:
                res_durations.append(hrs)

    return {
        "total_tickets": len(items),
        "new_tickets": sum(1 for i in items if i["status"] == "new"),
        "open_tickets": sum(1 for i in items if i["status"] in ("open", "assigned")),
        "in_progress_tickets": sum(1 for i in items if i["status"] == "in_progress"),
        "pending_customer_responses": sum(1 for i in items if i["status"] == "waiting_customer"),
        "awaiting_staff_responses": sum(1 for i in items if i["awaiting_staff_response"]),
        "resolved_tickets": sum(1 for i in items if i["status"] == "resolved"),
        "closed_tickets": sum(1 for i in items if i["status"] == "closed"),
        "escalated_tickets": sum(1 for i in items if i["is_escalated"]),
        "overdue_tickets": sum(1 for i in items if i["is_sla_breached"]),
        "avg_resolution_hours": round(sum(res_durations) / len(res_durations), 2) if res_durations else None,
    }


def list_helpdesk_tickets(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    q: Optional[str] = None,
    status: Optional[str] = None,
    priority: Optional[str] = None,
    category: Optional[str] = None,
    assigned_to_id: Optional[int] = None,
    escalated_only: bool = False,
    overdue_only: bool = False,
    awaiting_staff_only: bool = False,
    sort_by: str = "updated_at",
    sort_order: str = "desc",
    skip: int = 0,
    limit: int = 50,
) -> Dict[str, Any]:
    _assert_staff_view(db, actor, tenant_id)
    query = db.query(SupportTicket).filter(SupportTicket.tenant_id == tenant_id)
    if priority and priority != "all":
        query = query.filter(SupportTicket.priority == priority.lower())
    if category and category != "all":
        query = query.filter(SupportTicket.category == category.lower())
    if assigned_to_id:
        query = query.filter(SupportTicket.assigned_to_id == assigned_to_id)

    rows = query.all()
    user_map, last_reply_map = _load_ticket_maps(db, tenant_id, rows)
    items = [_serialize_ticket_row(t, user_map=user_map, last_reply_map=last_reply_map) for t in rows]

    if status and status != "all":
        target_st = status.strip().lower()
        items = [it for it in items if it["status"] == target_st]
    if escalated_only:
        items = [it for it in items if it["is_escalated"]]
    if overdue_only:
        items = [it for it in items if it["is_sla_breached"]]
    if awaiting_staff_only:
        items = [it for it in items if it["awaiting_staff_response"]]
    if q and q.strip():
        needle = q.strip().lower()
        items = [
            it
            for it in items
            if needle in (it["ticket_number"] or "").lower()
            or needle in (it["subject"] or "").lower()
            or needle in (it["customer_name"] or "").lower()
            or needle in (it["customer_email"] or "").lower()
            or needle in (it["category"] or "").lower()
        ]

    prio_rank = {"critical": 4, "high": 3, "normal": 2, "low": 1}
    reverse = (sort_order or "desc").lower() == "desc"
    sort_keys = {
        "updated_at": lambda x: x.get("updated_at") or "",
        "created_at": lambda x: x.get("created_at") or "",
        "priority": lambda x: prio_rank.get(x.get("priority") or "normal", 2),
        "sla_deadline": lambda x: x.get("sla_deadline") or "9999",
        "status": lambda x: x.get("status") or "",
        "ticket_number": lambda x: (x.get("ticket_number") or "").lower(),
    }
    items.sort(key=sort_keys.get(sort_by, sort_keys["updated_at"]), reverse=reverse)
    total = len(items)
    return {"items": items[skip : skip + limit], "total": total, "skip": skip, "limit": limit}


def create_helpdesk_ticket(
    db: Session, *, tenant_id: int, actor: User, payload: Dict[str, Any]
) -> Dict[str, Any]:
    _assert_staff_respond(db, actor, tenant_id)
    customer_id = payload.get("customer_id")
    guest_name = payload.get("guest_name")
    guest_email = payload.get("guest_email")
    guest_phone = payload.get("guest_phone")

    if customer_id:
        cust = db.query(User).filter(User.id == customer_id, User.tenant_id == tenant_id).first()
        if not cust:
            raise HelpdeskServiceError(404, "Selected customer not found in this tenant.")
        guest_name = cust.full_name or cust.email
        guest_email = cust.email
        guest_phone = cust.phone

    for fk_col, model_cls, label in (
        ("shipment_id", Shipment, "Shipment"),
        ("invoice_id", Invoice, "Invoice"),
        ("payment_id", Payment, "Payment"),
    ):
        fk_val = payload.get(fk_col)
        if fk_val:
            found = db.query(model_cls).filter(model_cls.id == fk_val, model_cls.tenant_id == tenant_id).first()
            if not found:
                raise HelpdeskServiceError(404, f"{label} #{fk_val} not found in this tenant.")

    category = (payload.get("category") or "general").strip().lower()
    priority = (payload.get("priority") or "normal").strip().lower()
    sla_hours, default_dept = _resolve_sla_and_dept(db, tenant_id, category, priority)
    now = datetime.datetime.utcnow()

    assigned_to_id = payload.get("assigned_to_id")
    initial_status = payload.get("initial_status") or "new"
    if assigned_to_id:
        agent = db.query(User).filter(User.id == assigned_to_id, User.tenant_id == tenant_id, User.is_active.is_(True)).first()
        if not agent or not is_support_staff(db, agent):
            raise HelpdeskServiceError(400, "Assigned employee must be active support staff.")
        initial_status = "assigned"

    ticket = SupportTicket(
        tenant_id=tenant_id,
        ticket_number=_generate_unique_ticket_number(db),
        user_id=customer_id,
        shipment_id=payload.get("shipment_id"),
        invoice_id=payload.get("invoice_id"),
        payment_id=payload.get("payment_id"),
        guest_name=guest_name,
        guest_email=guest_email,
        guest_phone=guest_phone,
        source=payload.get("source") or "admin_helpdesk",
        subject=payload["subject"].strip(),
        message=payload["message"].strip(),
        category=category,
        subcategory=payload.get("subcategory"),
        priority=priority,
        status=initial_status,
        preferred_contact_method=payload.get("preferred_contact_method") or "email",
        assigned_department=payload.get("assigned_department") or default_dept,
        assigned_to_id=assigned_to_id,
        assigned_at=now if assigned_to_id else None,
        sla_deadline=now + datetime.timedelta(hours=sla_hours),
    )
    db.add(ticket)
    db.flush()

    if assigned_to_id:
        db.add(
            Notification(
                user_id=assigned_to_id,
                title=f"Ticket {ticket.ticket_number} Assigned",
                message=f"You were assigned '{ticket.subject}' ({priority} priority).",
                type="support",
                reference_id=ticket.ticket_number,
                link="/support",
            )
        )
    if customer_id:
        db.add(
            Notification(
                user_id=customer_id,
                title=f"Support Ticket Created ({ticket.ticket_number})",
                message=f"Your ticket '{ticket.subject}' has been logged.",
                type="support",
                reference_id=ticket.ticket_number,
                link="/support",
            )
        )

    audit_service.record(
        db,
        action="support.ticket_created",
        actor=actor,
        entity_type="support_ticket",
        entity_id=ticket.id,
        new_value={"ticket_number": ticket.ticket_number, "category": category, "priority": priority, "assigned_to_id": assigned_to_id},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(ticket)
    return get_ticket_detail(db, tenant_id=tenant_id, actor=actor, ticket_id=ticket.id)


def get_ticket_detail(
    db: Session, *, tenant_id: int, actor: User, ticket_id: int
) -> Dict[str, Any]:
    _assert_staff_view(db, actor, tenant_id)
    ticket = (
        db.query(SupportTicket)
        .filter(SupportTicket.id == ticket_id, SupportTicket.tenant_id == tenant_id)
        .first()
    )
    if not ticket:
        raise HelpdeskServiceError(404, "Support ticket not found.")

    user_map, last_reply_map = _load_ticket_maps(db, tenant_id, [ticket])
    reply_users = {r.user_id for r in ticket.replies}
    if reply_users:
        for u in db.query(User).filter(User.tenant_id == tenant_id, User.id.in_(reply_users)).all():
            user_map[u.id] = u

    audits = (
        db.query(AuditLog)
        .filter(
            AuditLog.tenant_id == tenant_id,
            AuditLog.entity_type == "support_ticket",
            AuditLog.entity_id == str(ticket.id),
        )
        .order_by(AuditLog.created_at.desc())
        .limit(40)
        .all()
    )

    return {
        "ticket": _serialize_ticket_row(ticket, user_map=user_map, last_reply_map=last_reply_map),
        "replies": [
            {
                "id": r.id,
                "user_id": r.user_id,
                "author_name": (user_map[r.user_id].full_name or user_map[r.user_id].email) if r.user_id in user_map else f"User #{r.user_id}",
                "message": r.message,
                "is_staff_reply": bool(r.is_staff_reply),
                "is_internal_note": bool(r.is_internal_note),
                "attachment_url": r.attachment_url,
                "attachment_name": r.attachment_name,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in sorted(ticket.replies, key=lambda x: x.created_at or datetime.datetime.min)
        ],
        "audit_history": [
            {
                "id": a.id,
                "action": a.action,
                "actor_email": a.actor_email,
                "reason": a.reason,
                "old_value": a.old_value,
                "new_value": a.new_value,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in audits
        ],
    }


def add_reply_or_note(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    ticket_id: int,
    message: str,
    is_internal_note: bool = False,
    set_status: Optional[str] = None,
    attachment_file: Optional[UploadFile] = None,
) -> Dict[str, Any]:
    _assert_staff_respond(db, actor, tenant_id)
    ticket = (
        db.query(SupportTicket)
        .filter(SupportTicket.id == ticket_id, SupportTicket.tenant_id == tenant_id)
        .first()
    )
    if not ticket:
        raise HelpdeskServiceError(404, "Support ticket not found.")

    att_url = att_name = att_mime = None
    att_size = None
    if attachment_file is not None:
        ctype = (attachment_file.content_type or "").lower()
        if ctype not in ALLOWED_ATTACHMENT_MIMES:
            raise HelpdeskServiceError(422, f"Unsupported attachment MIME '{ctype}'.")
        ext = os.path.splitext((attachment_file.filename or "").strip())[1].lower()
        if ext not in ALLOWED_ATTACHMENT_EXTENSIONS:
            raise HelpdeskServiceError(422, f"Unsupported attachment extension '{ext or 'none'}'.")
        attachment_file.file.seek(0, os.SEEK_END)
        fsize = attachment_file.file.tell()
        attachment_file.file.seek(0)
        if fsize <= 0 or fsize > MAX_ATTACHMENT_BYTES:
            raise HelpdeskServiceError(422, "Attachment file size must be between 1 byte and 10 MB.")
        stored = get_storage().save(attachment_file, f"support/{tenant_id}/{ticket.id}")
        att_url, att_name, att_mime, att_size = stored.url, stored.file_name, stored.content_type, stored.size_bytes

    now = datetime.datetime.utcnow()
    reply = SupportTicketReply(
        ticket_id=ticket.id,
        user_id=actor.id,
        message=message.strip(),
        is_staff_reply=1,
        is_internal_note=bool(is_internal_note),
        attachment_url=att_url,
        attachment_name=att_name,
        attachment_mime=att_mime,
        attachment_size=att_size,
    )
    db.add(reply)
    ticket.updated_at = now
    if not is_internal_note and ticket.first_response_at is None:
        ticket.first_response_at = now

    if set_status:
        ticket.status = set_status
        if set_status == "resolved":
            ticket.resolved_at = ticket.resolved_at or now
        elif set_status == "closed":
            ticket.resolved_at = ticket.resolved_at or now
            ticket.closed_at = now
    elif not is_internal_note and (ticket.status or "") in ("new", "open", "assigned"):
        ticket.status = "in_progress"

    if not is_internal_note and ticket.user_id:
        db.add(
            Notification(
                user_id=ticket.user_id,
                title=f"Reply on Ticket {ticket.ticket_number}",
                message=f"Support team replied on '{ticket.subject}'.",
                type="support",
                reference_id=ticket.ticket_number,
                link="/support",
            )
        )

    audit_service.record(
        db,
        action="support.internal_note_added" if is_internal_note else "support.reply_sent",
        actor=actor,
        entity_type="support_ticket",
        entity_id=ticket.id,
        new_value={"is_internal_note": bool(is_internal_note), "has_attachment": bool(att_url), "status": ticket.status},
        tenant_id=tenant_id,
    )
    db.commit()
    return get_ticket_detail(db, tenant_id=tenant_id, actor=actor, ticket_id=ticket.id)


def assign_helpdesk_ticket(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    ticket_id: int,
    agent_id: int,
    department: Optional[str] = None,
    reason: Optional[str] = None,
) -> Dict[str, Any]:
    _assert_staff_respond(db, actor, tenant_id)
    ticket = (
        db.query(SupportTicket)
        .filter(SupportTicket.id == ticket_id, SupportTicket.tenant_id == tenant_id)
        .first()
    )
    if not ticket:
        raise HelpdeskServiceError(404, "Support ticket not found.")
    agent = (
        db.query(User)
        .filter(User.id == agent_id, User.tenant_id == tenant_id, User.is_active.is_(True))
        .first()
    )
    if not agent or not is_support_staff(db, agent):
        raise HelpdeskServiceError(400, "Target assignee must be active support staff.")

    now = datetime.datetime.utcnow()
    old_assignee = ticket.assigned_to_id
    ticket.assigned_to_id = agent.id
    ticket.assigned_at = now
    ticket.updated_at = now
    if department:
        ticket.assigned_department = department
    if (ticket.status or "").lower() in ("new", "open"):
        ticket.status = "assigned"

    db.add(
        Notification(
            user_id=agent.id,
            title=f"Ticket {ticket.ticket_number} Assigned to You",
            message=f"Support ticket '{ticket.subject}' assigned by {actor.full_name or actor.email}.",
            type="support",
            reference_id=ticket.ticket_number,
            link="/support",
        )
    )
    audit_service.record(
        db,
        action="support.ticket_assigned",
        actor=actor,
        entity_type="support_ticket",
        entity_id=ticket.id,
        old_value={"assigned_to_id": old_assignee},
        new_value={"assigned_to_id": agent.id, "department": ticket.assigned_department},
        reason=reason,
        tenant_id=tenant_id,
    )
    db.commit()
    return get_ticket_detail(db, tenant_id=tenant_id, actor=actor, ticket_id=ticket.id)


def update_ticket_metadata(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    ticket_id: int,
    payload: Dict[str, Any],
) -> Dict[str, Any]:
    _assert_staff_respond(db, actor, tenant_id)
    ticket = (
        db.query(SupportTicket)
        .filter(SupportTicket.id == ticket_id, SupportTicket.tenant_id == tenant_id)
        .first()
    )
    if not ticket:
        raise HelpdeskServiceError(404, "Support ticket not found.")

    before = {"priority": ticket.priority, "category": ticket.category, "assigned_department": ticket.assigned_department}
    if payload.get("priority") is not None:
        ticket.priority = payload["priority"]
    if payload.get("category") is not None:
        ticket.category = payload["category"].lower()
    if payload.get("subcategory") is not None:
        ticket.subcategory = payload["subcategory"]
    if payload.get("assigned_department") is not None:
        ticket.assigned_department = payload["assigned_department"]
    if payload.get("sla_deadline") is not None:
        ticket.sla_deadline = _strip_tz(payload["sla_deadline"])

    ticket.updated_at = datetime.datetime.utcnow()
    audit_service.record(
        db,
        action="support.ticket_updated",
        actor=actor,
        entity_type="support_ticket",
        entity_id=ticket.id,
        old_value=before,
        new_value={"priority": ticket.priority, "category": ticket.category, "assigned_department": ticket.assigned_department},
        reason=payload.get("reason"),
        tenant_id=tenant_id,
    )
    db.commit()
    return get_ticket_detail(db, tenant_id=tenant_id, actor=actor, ticket_id=ticket.id)


def transition_ticket_status(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    ticket_id: int,
    new_status: str,
    resolution_summary: Optional[str] = None,
    reason: Optional[str] = None,
) -> Dict[str, Any]:
    _assert_staff_respond(db, actor, tenant_id)
    ticket = (
        db.query(SupportTicket)
        .filter(SupportTicket.id == ticket_id, SupportTicket.tenant_id == tenant_id)
        .first()
    )
    if not ticket:
        raise HelpdeskServiceError(404, "Support ticket not found.")

    cur = (ticket.status or "open").lower()
    nxt = (new_status or "").strip().lower()
    if nxt != cur and nxt not in TICKET_TRANSITIONS.get(cur, set()):
        raise HelpdeskServiceError(400, f"Invalid transition from '{cur}' to '{nxt}'.")

    now = datetime.datetime.utcnow()
    ticket.status = nxt
    ticket.updated_at = now
    if resolution_summary:
        ticket.resolution_summary = resolution_summary

    if cur in ("resolved", "closed") and nxt in ("open", "in_progress"):
        ticket.reopened_count = int(ticket.reopened_count or 0) + 1
        ticket.resolved_at = None
        ticket.closed_at = None
    elif nxt == "resolved":
        ticket.resolved_at = ticket.resolved_at or now
    elif nxt == "closed":
        ticket.resolved_at = ticket.resolved_at or now
        ticket.closed_at = now

    if ticket.user_id:
        db.add(
            Notification(
                user_id=ticket.user_id,
                title=f"Ticket {ticket.ticket_number} {nxt.replace('_', ' ').title()}",
                message=f"Support ticket '{ticket.subject}' moved to {nxt.replace('_', ' ')}.",
                type="support",
                reference_id=ticket.ticket_number,
                link="/support",
            )
        )

    audit_service.record(
        db,
        action=f"support.status_{nxt}",
        actor=actor,
        entity_type="support_ticket",
        entity_id=ticket.id,
        old_value={"status": cur},
        new_value={"status": nxt, "reopened_count": ticket.reopened_count},
        reason=reason or resolution_summary,
        tenant_id=tenant_id,
    )
    db.commit()
    return get_ticket_detail(db, tenant_id=tenant_id, actor=actor, ticket_id=ticket.id)


def escalate_ticket(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    ticket_id: int,
    reason: str,
    target_level: Optional[int] = None,
    department: Optional[str] = None,
    assign_to_id: Optional[int] = None,
) -> Dict[str, Any]:
    _assert_staff_respond(db, actor, tenant_id)
    ticket = (
        db.query(SupportTicket)
        .filter(SupportTicket.id == ticket_id, SupportTicket.tenant_id == tenant_id)
        .first()
    )
    if not ticket:
        raise HelpdeskServiceError(404, "Support ticket not found.")

    now = datetime.datetime.utcnow()
    old_level = int(ticket.escalation_level or 0)
    new_level = target_level if target_level is not None else min(5, old_level + 1)
    ticket.is_escalated = True
    ticket.escalation_level = new_level
    ticket.escalated_at = now
    ticket.escalated_by_id = actor.id
    ticket.escalation_reason = reason.strip()
    ticket.status = "escalated"
    if (ticket.priority or "normal") in ("low", "normal"):
        ticket.priority = "high"
    if new_level >= 2:
        ticket.priority = "critical"
    if department:
        ticket.assigned_department = department
    if assign_to_id:
        agent = db.query(User).filter(User.id == assign_to_id, User.tenant_id == tenant_id, User.is_active.is_(True)).first()
        if agent and is_support_staff(db, agent):
            ticket.assigned_to_id = agent.id
            ticket.assigned_at = now
    ticket.updated_at = now

    supervisors = (
        db.query(User)
        .filter(User.tenant_id == tenant_id, User.is_active.is_(True), User.role.in_(("admin", "operations")))
        .limit(8)
        .all()
    )
    for sup in supervisors:
        db.add(
            Notification(
                user_id=sup.id,
                title=f"ESCALATED Ticket {ticket.ticket_number} (L{new_level})",
                message=f"{ticket.subject} escalated: {reason.strip()}",
                type="support",
                reference_id=ticket.ticket_number,
                link="/support",
            )
        )

    audit_service.record(
        db,
        action="support.ticket_escalated",
        actor=actor,
        entity_type="support_ticket",
        entity_id=ticket.id,
        old_value={"escalation_level": old_level},
        new_value={"escalation_level": new_level, "priority": ticket.priority},
        reason=reason.strip(),
        tenant_id=tenant_id,
    )
    db.commit()
    return get_ticket_detail(db, tenant_id=tenant_id, actor=actor, ticket_id=ticket.id)


def run_sla_monitoring_scan(db: Session, *, tenant_id: int, actor: User) -> Dict[str, Any]:
    _assert_staff_respond(db, actor, tenant_id)
    now = datetime.datetime.utcnow()
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    tickets = (
        db.query(SupportTicket)
        .filter(
            SupportTicket.tenant_id == tenant_id,
            SupportTicket.status.notin_(("resolved", "closed")),
        )
        .all()
    )

    breached = 0
    at_risk = 0
    alerts_sent = 0
    admins = (
        db.query(User.id)
        .filter(User.tenant_id == tenant_id, User.is_active.is_(True), User.role.in_(("admin", "operations")))
        .limit(5)
        .all()
    )
    fallback_recipient = admins[0][0] if admins else actor.id

    for t in tickets:
        risk = _compute_sla_risk(t)
        if risk == "breached":
            breached += 1
        elif risk == "at_risk":
            at_risk += 1
        else:
            continue

        recipient = t.assigned_to_id or fallback_recipient
        title = (
            f"Overdue SLA Alert: {t.ticket_number}"
            if risk == "breached"
            else f"SLA Deadline Reminder: {t.ticket_number}"
        )
        exists_today = (
            db.query(Notification.id)
            .filter(
                Notification.user_id == recipient,
                Notification.title == title,
                Notification.created_at >= today_start,
            )
            .first()
        )
        if not exists_today:
            db.add(
                Notification(
                    user_id=recipient,
                    title=title,
                    message=f"Ticket '{t.subject}' ({t.priority}) is {risk.replace('_', ' ')}.",
                    type="support",
                    reference_id=t.ticket_number,
                    link="/support",
                )
            )
            alerts_sent += 1

    audit_service.record(
        db,
        action="support.sla_scan",
        actor=actor,
        entity_type="support_ticket",
        entity_id="tenant",
        new_value={"breached": breached, "at_risk": at_risk, "alerts_sent": alerts_sent},
        tenant_id=tenant_id,
    )
    db.commit()
    return {
        "scanned_open": len(tickets),
        "breached": breached,
        "at_risk": at_risk,
        "alerts_sent": alerts_sent,
    }


def get_helpdesk_analytics(db: Session, *, tenant_id: int, actor: User) -> Dict[str, Any]:
    _assert_staff_view(db, actor, tenant_id)
    tickets = db.query(SupportTicket).filter(SupportTicket.tenant_id == tenant_id).all()
    user_map, _ = _load_ticket_maps(db, tenant_id, tickets)

    by_category: Dict[str, int] = {}
    by_priority: Dict[str, int] = {}
    by_status: Dict[str, int] = {}
    emp_workload: Dict[str, Dict[str, Any]] = {}
    fr_hours: List[float] = []
    res_hours: List[float] = []
    sla_total = 0
    sla_met = 0
    reopened = 0
    trends: Dict[str, int] = {}

    for t in tickets:
        cat = (t.category or "general").lower()
        prio = (t.priority or "normal").lower()
        st = (t.status or "open").lower()
        by_category[cat] = by_category.get(cat, 0) + 1
        by_priority[prio] = by_priority.get(prio, 0) + 1
        by_status[st] = by_status.get(st, 0) + 1

        if t.assigned_to_id and t.assigned_to_id in user_map:
            u = user_map[t.assigned_to_id]
            name = u.full_name or u.email
            bucket = emp_workload.setdefault(name, {"employee_name": name, "open": 0, "resolved": 0, "total": 0})
            bucket["total"] += 1
            if st in ("resolved", "closed"):
                bucket["resolved"] += 1
            else:
                bucket["open"] += 1

        if t.first_response_at and t.created_at:
            h = (t.first_response_at - t.created_at).total_seconds() / 3600.0
            if h >= 0:
                fr_hours.append(h)
        if t.resolved_at and t.created_at:
            h = (t.resolved_at - t.created_at).total_seconds() / 3600.0
            if h >= 0:
                res_hours.append(h)
        if t.sla_deadline:
            sla_total += 1
            if _compute_sla_risk(t) in ("met", "ok", "at_risk"):
                sla_met += 1
        if (t.reopened_count or 0) > 0:
            reopened += 1
        day = t.created_at.date().isoformat() if t.created_at else datetime.date.today().isoformat()
        trends[day] = trends.get(day, 0) + 1

    return {
        "total_tickets": len(tickets),
        "by_category": by_category,
        "by_priority": by_priority,
        "by_status": by_status,
        "employee_workload": sorted(emp_workload.values(), key=lambda x: -x["total"]),
        "avg_first_response_hours": round(sum(fr_hours) / len(fr_hours), 2) if fr_hours else None,
        "avg_resolution_hours": round(sum(res_hours) / len(res_hours), 2) if res_hours else None,
        "sla_compliance_pct": round((sla_met / sla_total) * 100.0, 1) if sla_total else 100.0,
        "reopened_pct": round((reopened / len(tickets)) * 100.0, 1) if tickets else 0.0,
        "issue_trends": [{"date": d, "count": cnt} for d, cnt in sorted(trends.items())[-30:]],
    }
