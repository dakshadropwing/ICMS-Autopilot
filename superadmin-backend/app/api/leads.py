"""Marketing enquiries from the ShippySoft website.

POST /superadmin/leads/inbound   website -> UniEx (shared secret, no user session)
GET  /superadmin/leads           sales triage list (leads.view)
PATCH /superadmin/leads/{id}/status  triage (leads.manage), audited
"""
import datetime
import logging
from typing import List, Literal, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from fastapi import status as http
from sqlalchemy.orm import Session

from app.core.deps import get_db, verify_lead_webhook_secret
from app.core.rbac import require_permission
from app.models.audit_log import AuditLog
from app.models.lead import MarketingLead
from app.schemas.lead import LeadEnvelope, LeadReceivedOut, LeadStatus, LeadStatusPatch, MarketingLeadOut
from app.services.lead_service import alert_for, create_lead, send_new_lead_email

logger = logging.getLogger("superadmin.leads")

router = APIRouter(prefix="/superadmin/leads", tags=["Marketing leads"])


def _actor(claims: dict) -> tuple[Optional[int], Optional[str]]:
    raw = claims.get("user_id") or claims.get("sub")
    return (int(raw) if raw and str(raw).isdigit() else None, claims.get("email"))


@router.post("/inbound", response_model=LeadReceivedOut, status_code=http.HTTP_201_CREATED)
def receive_lead(
    envelope: LeadEnvelope,
    background: BackgroundTasks,
    _auth: None = Depends(verify_lead_webhook_secret),
    db: Session = Depends(get_db),
):
    """Store a website enquiry and, if configured, email the sales inbox. Replies 201 once stored."""
    lead = create_lead(db, envelope)
    lead_id, subject, body = alert_for(lead)
    background.add_task(send_new_lead_email, lead_id, subject, body)
    logger.info("[leads] Stored enquiry %s (intent=%s).", lead.id, lead.intent)
    return LeadReceivedOut(lead_id=lead.id, received_at=lead.created_at)


@router.get("", response_model=List[MarketingLeadOut])
def list_leads(
    intent: Optional[Literal["demo", "quote", "contact", "waitlist"]] = Query(None),
    status_filter: Optional[LeadStatus] = Query(None, alias="status"),
    priority_only: bool = Query(False),
    date_from: Optional[datetime.date] = Query(None),
    date_to: Optional[datetime.date] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    claims: dict = Depends(require_permission("leads.view")),
    db: Session = Depends(get_db),
):
    """Newest first, priority enquiries on top. Filter by intent, status, priority and date range."""
    if date_from and date_to and date_from > date_to:
        raise HTTPException(status_code=http.HTTP_400_BAD_REQUEST, detail="date_from is after date_to")
    q = db.query(MarketingLead)
    if intent:
        q = q.filter(MarketingLead.intent == intent)
    if status_filter:
        q = q.filter(MarketingLead.status == status_filter)
    if priority_only:
        q = q.filter(MarketingLead.is_priority.is_(True))
    if date_from:
        q = q.filter(MarketingLead.created_at >= datetime.datetime.combine(date_from, datetime.time.min))
    if date_to:
        q = q.filter(
            MarketingLead.created_at
            < datetime.datetime.combine(date_to + datetime.timedelta(days=1), datetime.time.min)
        )
    return (
        q.order_by(MarketingLead.is_priority.desc(), MarketingLead.created_at.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )


@router.patch("/{lead_id}/status", response_model=MarketingLeadOut)
def triage_lead(
    lead_id: str,
    data: LeadStatusPatch,
    claims: dict = Depends(require_permission("leads.manage")),
    db: Session = Depends(get_db),
):
    lead = db.query(MarketingLead).filter(MarketingLead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=http.HTTP_404_NOT_FOUND, detail="Enquiry not found")
    old_status = lead.status
    lead.status = data.status
    actor_id, actor_email = _actor(claims)
    db.add(AuditLog(
        actor_id=actor_id,
        actor_email=actor_email,
        actor_role="superadmin",
        action="lead_status_changed",
        entity_type="marketing_lead",
        entity_id=lead.id,
        old_value=old_status,
        new_value=data.status,
        created_at=datetime.datetime.utcnow(),
    ))
    db.commit()
    db.refresh(lead)
    return lead
