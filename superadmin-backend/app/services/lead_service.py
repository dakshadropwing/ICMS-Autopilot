"""Website enquiries: persistence and the new-enquiry email to the sales inbox.

Logging rule: enquiry contents (name, email, phone, notes) are never logged. Logs carry the
lead id only, so the sales inbox is the one place those details appear.
"""
import datetime
import html
import logging
import re
from typing import Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.lead import MarketingLead
from app.schemas.lead import PRIORITY_VOLUME, LeadEnvelope
from app.services.email_service import send_operational_email

logger = logging.getLogger("superadmin.leads")


def _as_naive_utc(value: datetime.datetime) -> datetime.datetime:
    """Store timestamps as naive UTC, the convention the rest of this service uses."""
    if value.tzinfo is None:
        return value
    return value.astimezone(datetime.timezone.utc).replace(tzinfo=None)


DEDUPE_WINDOW = datetime.timedelta(minutes=10)


def _one_line(value: str) -> str:
    """Strip CR/LF and control characters, for anything placed in an email subject."""
    return " ".join(re.sub(r"[\x00-\x1f\x7f]+", " ", value or "").split())


def find_recent_duplicate(db: Session, email: str, company: str) -> Optional[MarketingLead]:
    """An identical email + company submitted within the last 10 minutes (double-click, retry)."""
    since = datetime.datetime.utcnow() - DEDUPE_WINDOW
    return (
        db.query(MarketingLead)
        .filter(
            func.lower(MarketingLead.email) == email.strip().lower(),
            func.lower(MarketingLead.company) == company.strip().lower(),
            MarketingLead.created_at >= since,
        )
        .order_by(MarketingLead.created_at.desc())
        .first()
    )


def create_lead(db: Session, envelope: LeadEnvelope) -> tuple[MarketingLead, bool]:
    """(lead, created). created is False when an identical recent submission already exists."""
    lead = envelope.lead
    existing = find_recent_duplicate(db, lead.email, lead.company)
    if existing is not None:
        return existing, False
    row = MarketingLead(
        source=envelope.source,
        intent=lead.intent,
        full_name=lead.fullName,
        email=lead.email,
        company=lead.company,
        job_title=lead.jobTitle or None,
        website=lead.website or None,
        country=lead.country,
        volume_tier=lead.volume or None,
        improvement_notes=lead.improve,
        contact_method=lead.contactMethod or None,
        phone=lead.phone or None,
        consent_given=lead.consent,
        status="new",
        is_priority=lead.volume == PRIORITY_VOLUME,
        submitted_at=_as_naive_utc(envelope.submittedAt),
        created_at=datetime.datetime.utcnow(),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row, True


def notify_recipients() -> list[str]:
    return [addr.strip() for addr in settings.LEAD_NOTIFY_EMAILS.split(",") if addr.strip()]


def build_alert(lead: MarketingLead) -> tuple[str, str]:
    """(subject, HTML body). Every user-supplied value is escaped before it reaches the email."""
    tier = lead.volume_tier or "volume not given"
    if lead.intent == "waitlist":
        subject = f"New ShippySoft waitlist signup: {_one_line(lead.company)}"
    else:
        subject = f"New ShippySoft enquiry: {_one_line(lead.company)} ({_one_line(tier)})"
    priority = "<p><strong>Priority: highest volume band.</strong></p>" if lead.is_priority else ""
    rows = [
        ("Contact person", lead.full_name),
        ("Work email", lead.email),
        ("Country", lead.country),
        ("Intent", lead.intent),
        ("Improvement notes", lead.improvement_notes),
    ]
    # A waitlist sign-up may leave country and notes empty; skip rows with nothing to show.
    items = "".join(
        f"<tr><td><strong>{html.escape(k)}</strong></td><td>{html.escape(v)}</td></tr>" for k, v in rows if v
    )
    body = f"{priority}<table cellpadding='6' cellspacing='0'>{items}</table>"
    return subject, body


def alert_for(lead: MarketingLead) -> tuple[str, str, str]:
    """(lead id, subject, body) for the background task, built while the row is loaded."""
    subject, body = build_alert(lead)
    return lead.id, subject, body


def send_new_lead_email(lead_id: str, subject: str, body: str) -> None:
    """Background task: email the sales inbox(es). Never raises, so the intake cannot fail on it."""
    for to in notify_recipients():
        if not send_operational_email(to, subject, body):
            logger.error("[leads] Enquiry email for lead %s could not be sent.", lead_id)
