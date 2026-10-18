"""Website enquiries: persistence and the new-enquiry alert.

Logging rule: enquiry contents (name, email, phone, notes) are never logged. Logs carry the
lead id and status only, so the sales inbox is the one place those details appear.
"""
import datetime
import logging

import httpx
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.lead import MarketingLead
from app.schemas.lead import PRIORITY_VOLUME, LeadEnvelope

logger = logging.getLogger("superadmin.leads")

ALERT_TIMEOUT_SECONDS = 5.0


def _as_naive_utc(value: datetime.datetime) -> datetime.datetime:
    """Store timestamps as naive UTC, the convention the rest of this service uses."""
    if value.tzinfo is None:
        return value
    return value.astimezone(datetime.timezone.utc).replace(tzinfo=None)


def create_lead(db: Session, envelope: LeadEnvelope) -> MarketingLead:
    lead = envelope.lead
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
    return row


def _alert_text(lead: MarketingLead) -> str:
    tier = lead.volume_tier or "volume not given"
    priority = "  :star: Priority" if lead.is_priority else ""
    return (
        f":rocket: New ShippySoft Lead: {lead.company} ({tier}){priority}\n"
        f"*Contact person:* {lead.full_name}\n"
        f"*Work email:* {lead.email}\n"
        f"*Country:* {lead.country}\n"
        f"*Intent:* {lead.intent}\n"
        f"*Improvement notes:* {lead.improvement_notes}"
    )


def send_new_lead_alert(lead_id: str, text: str) -> None:
    """Background task: post the alert to Slack if a webhook is configured. Never raises."""
    url = settings.LEADS_SLACK_WEBHOOK_URL
    if not url:
        return
    try:
        res = httpx.post(url, json={"text": text}, timeout=ALERT_TIMEOUT_SECONDS)
        if res.status_code >= 300:
            logger.error("[leads] Slack alert for lead %s returned HTTP %s.", lead_id, res.status_code)
    except httpx.HTTPError:
        logger.error("[leads] Slack alert for lead %s could not be sent.", lead_id)


def alert_for(lead: MarketingLead) -> tuple[str, str]:
    """(lead_id, alert text) for the background task. Built once, while the row is loaded."""
    return lead.id, _alert_text(lead)
