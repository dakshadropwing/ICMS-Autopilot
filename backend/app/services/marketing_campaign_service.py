"""Marketing campaign lifecycle: draft -> approve -> send -> complete.

The real engine behind the Marketing Agent. A human always supplies the
audience filter and reviews/approves copy before anything sends — this
service never auto-contacts anyone because an AI model flagged them as a
promising audience (the conversational agent, see
`app.ai.agents.marketing_conversation_agent`, has no tool that can approve or
send a campaign at all; only this service, called from the authenticated
admin REST API, can).

Sending is bounded (a small batch per call — see `send_campaign_batch`),
deduplicated (a unique `(campaign_id, identifier)` constraint on
`MarketingCampaignRecipient`), and re-verifies real, persisted consent via
`app.services.marketing_consent_service.check_consent` immediately before
every individual send — never trusting the audience snapshot taken at
approval time. A send is dispatched through the real, already-configured
providers used elsewhere in this codebase:
  - email: `app.ai.channels.email.EmailChannel` (same SMTP settings as
    `app.services.email_service`).
  - whatsapp: `app.services.notification_service.send_twilio_whatsapp` — the
    REAL, Twilio-configured sender already used for production
    notifications. Deliberately NOT `app.ai.channels.whatsapp.WhatsAppChannel`
    (Meta Cloud API): that adapter reads `settings.WHATSAPP_API_TOKEN` /
    `settings.WHATSAPP_PHONE_NUMBER_ID` via `getattr(..., "")`, but neither
    field is ever declared on `Settings` — so it can never actually be
    configured in this codebase and would always silently mock-send.
If a provider reports it is unconfigured (or, for email, reports a mock
send), the recipient is recorded "failed" with an honest reason — never
"sent". See `app.models.marketing_campaign` for why "delivered"/"bounced"
are never set either (no delivery-receipt webhook exists for either
provider).
"""
import datetime
import json
import logging
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.marketing_campaign import MarketingCampaign, MarketingCampaignRecipient
from app.services import audit_service, marketing_consent_service, marketing_segment_service

logger = logging.getLogger("icms.marketing.campaign")

VALID_CHANNELS = ("email", "whatsapp")

# Who may create/view campaign drafts and segments.
MARKETING_STAFF_ROLES = ("superadmin", "admin", "marketing", "crm")
# Who may approve, send, or cancel a campaign — a narrower set than drafting,
# since approval is the "authorized staff review" gate before real outbound
# communication goes out (task Phase B item 4).
MARKETING_APPROVE_ROLES = ("superadmin", "admin", "marketing")

_NON_TERMINAL_STATUSES = ("draft", "approved", "sending")


class MarketingCampaignError(Exception):
    def __init__(self, message: str, code: str = "error"):
        super().__init__(message)
        self.message = message
        self.code = code


def _base_query(db: Session, tenant_id: int):
    return db.query(MarketingCampaign).filter(MarketingCampaign.tenant_id == tenant_id)


def get_campaign(db: Session, *, tenant_id: int, campaign_id: int) -> Optional[MarketingCampaign]:
    return _base_query(db, tenant_id).filter(MarketingCampaign.id == campaign_id).first()


def list_campaigns(
    db: Session, *, tenant_id: int, status: Optional[str] = None, channel: Optional[str] = None,
    limit: int = 50, offset: int = 0,
) -> List[MarketingCampaign]:
    q = _base_query(db, tenant_id)
    if status:
        q = q.filter(MarketingCampaign.status == status)
    if channel:
        q = q.filter(MarketingCampaign.channel == channel)
    return q.order_by(MarketingCampaign.created_at.desc()).offset(offset).limit(limit).all()


def list_recipients(
    db: Session, *, tenant_id: int, campaign_id: int, status: Optional[str] = None,
    limit: int = 200, offset: int = 0,
) -> List[MarketingCampaignRecipient]:
    q = db.query(MarketingCampaignRecipient).filter(
        MarketingCampaignRecipient.tenant_id == tenant_id,
        MarketingCampaignRecipient.campaign_id == campaign_id,
    )
    if status:
        q = q.filter(MarketingCampaignRecipient.status == status)
    return q.order_by(MarketingCampaignRecipient.id.asc()).offset(offset).limit(limit).all()


def _segment_filter_dict(
    audience_type: str, rfm_segments: Optional[List[str]], pipeline_stages: Optional[List[str]],
    min_lead_score: Optional[int], customer_ids: Optional[List[int]] = None,
) -> Dict[str, Any]:
    return {
        "audience_type": audience_type,
        "rfm_segments": rfm_segments or [],
        "pipeline_stages": pipeline_stages or [],
        "min_lead_score": min_lead_score,
        "customer_ids": customer_ids or [],
    }


def create_draft(
    db: Session,
    *,
    tenant_id: int,
    actor: Any,
    name: str,
    channel: str,
    body_template: str,
    audience_type: str = "customers",
    rfm_segments: Optional[List[str]] = None,
    pipeline_stages: Optional[List[str]] = None,
    min_lead_score: Optional[int] = None,
    subject: Optional[str] = None,
    discount_code: Optional[str] = None,
    scheduled_at: Optional[datetime.datetime] = None,
    customer_ids: Optional[List[int]] = None,
) -> MarketingCampaign:
    if actor.role not in MARKETING_STAFF_ROLES:
        raise MarketingCampaignError("Not authorized to create marketing campaigns.", code="forbidden")
    if channel not in VALID_CHANNELS:
        raise MarketingCampaignError(f"Unsupported channel '{channel}'.", code="invalid_input")
    if channel == "email" and not (subject or "").strip():
        raise MarketingCampaignError("An email campaign requires a subject.", code="invalid_input")
    if not (name or "").strip():
        raise MarketingCampaignError("A campaign name is required.", code="invalid_input")
    if not (body_template or "").strip():
        raise MarketingCampaignError("Campaign copy is required.", code="invalid_input")

    existing = (
        _base_query(db, tenant_id)
        .filter(
            MarketingCampaign.name == name, MarketingCampaign.channel == channel,
            MarketingCampaign.status.in_(_NON_TERMINAL_STATUSES),
        )
        .first()
    )
    if existing is not None:
        raise MarketingCampaignError(
            f"A campaign named '{name}' on channel '{channel}' already exists (status: {existing.status}).",
            code="duplicate_campaign",
        )

    campaign = MarketingCampaign(
        tenant_id=tenant_id, name=name, channel=channel,
        segment_filter=json.dumps(_segment_filter_dict(audience_type, rfm_segments, pipeline_stages, min_lead_score, customer_ids)),
        subject=subject, body_template=body_template, discount_code=discount_code,
        status="draft", scheduled_at=scheduled_at, created_by_id=getattr(actor, "id", None),
    )
    db.add(campaign)
    db.commit()
    db.refresh(campaign)

    audit_service.record(
        db, action="marketing_campaign.created", actor=actor,
        entity_type="marketing_campaign", entity_id=campaign.id,
        new_value={"name": name, "channel": channel}, tenant_id=tenant_id,
    )
    db.commit()
    return campaign


def _build_audience_for_campaign(db: Session, campaign: MarketingCampaign) -> List[Dict[str, Any]]:
    criteria = json.loads(campaign.segment_filter)
    return marketing_segment_service.build_audience(
        db, tenant_id=campaign.tenant_id, channel=campaign.channel,
        audience_type=criteria.get("audience_type", "customers"),
        rfm_segments=criteria.get("rfm_segments") or None,
        pipeline_stages=criteria.get("pipeline_stages") or None,
        min_lead_score=criteria.get("min_lead_score"),
        customer_ids=criteria.get("customer_ids") or None,
    )


def preview_audience(db: Session, *, tenant_id: int, campaign_id: int) -> Dict[str, Any]:
    """Real-time preview: rebuilds the audience from the campaign's stored
    filter and checks CURRENT consent for each candidate — an honest count
    of who is both targeted and currently eligible, not just targeted."""
    campaign = get_campaign(db, tenant_id=tenant_id, campaign_id=campaign_id)
    if campaign is None:
        raise MarketingCampaignError(f"Campaign {campaign_id} not found.", code="not_found")

    candidates = _build_audience_for_campaign(db, campaign)
    eligible = 0
    sample = []
    seen = set()
    for c in candidates:
        if c["identifier"] in seen:
            continue
        seen.add(c["identifier"])
        allowed = marketing_consent_service.check_consent(
            db, tenant_id=tenant_id, channel=campaign.channel, identifier=c["identifier"],
        )
        if allowed:
            eligible += 1
        if len(sample) < 10:
            sample.append({**c, "consent_verified": allowed})

    return {
        "campaign_id": campaign.id,
        "total_candidates": len(seen),
        "eligible_count": eligible,
        "sample": sample,
    }


def approve_campaign(db: Session, *, tenant_id: int, campaign_id: int, actor: Any) -> MarketingCampaign:
    if actor.role not in MARKETING_APPROVE_ROLES:
        raise MarketingCampaignError("Not authorized to approve marketing campaigns.", code="forbidden")

    campaign = get_campaign(db, tenant_id=tenant_id, campaign_id=campaign_id)
    if campaign is None:
        raise MarketingCampaignError(f"Campaign {campaign_id} not found.", code="not_found")
    if campaign.status != "draft":
        raise MarketingCampaignError(
            f"Campaign {campaign_id} is '{campaign.status}', not 'draft' — cannot approve.", code="stale_state",
        )

    candidates = _build_audience_for_campaign(db, campaign)
    seen = set()
    count = 0
    for c in candidates:
        if c["identifier"] in seen:
            continue
        seen.add(c["identifier"])
        db.add(MarketingCampaignRecipient(
            campaign_id=campaign.id, tenant_id=tenant_id,
            user_id=c.get("user_id"), lead_id=c.get("lead_id"),
            identifier=c["identifier"], display_name=c.get("display_name"), status="queued",
        ))
        count += 1

    campaign.status = "approved"
    campaign.approved_by_id = getattr(actor, "id", None)
    campaign.approved_at = datetime.datetime.utcnow()
    campaign.total_recipients = count

    audit_service.record(
        db, action="marketing_campaign.approved", actor=actor,
        entity_type="marketing_campaign", entity_id=campaign.id,
        new_value={"total_recipients": count}, tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(campaign)
    return campaign


def cancel_campaign(db: Session, *, tenant_id: int, campaign_id: int, actor: Any) -> MarketingCampaign:
    if actor.role not in MARKETING_APPROVE_ROLES:
        raise MarketingCampaignError("Not authorized to cancel marketing campaigns.", code="forbidden")

    campaign = get_campaign(db, tenant_id=tenant_id, campaign_id=campaign_id)
    if campaign is None:
        raise MarketingCampaignError(f"Campaign {campaign_id} not found.", code="not_found")
    if campaign.status not in ("draft", "approved"):
        raise MarketingCampaignError(
            f"Campaign {campaign_id} is '{campaign.status}' — can only cancel a draft or approved campaign.",
            code="stale_state",
        )

    campaign.status = "cancelled"
    campaign.cancelled_at = datetime.datetime.utcnow()
    audit_service.record(
        db, action="marketing_campaign.cancelled", actor=actor,
        entity_type="marketing_campaign", entity_id=campaign.id, tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(campaign)
    return campaign


def _render(template: str, display_name: Optional[str], discount_code: Optional[str]) -> str:
    rendered = template.replace("{{name}}", display_name or "there")
    if discount_code:
        rendered = rendered.replace("{{discount_code}}", discount_code)
    return rendered


def _dispatch(
    channel: str,
    identifier: str,
    *,
    subject: Optional[str],
    body: str,
    tenant_id: Optional[int] = None,
    db: Optional[Session] = None,
) -> Dict[str, Any]:
    """Thin alias — the real logic now lives in
    `app.services.communication_dispatch_service.dispatch_real_message`,
    shared with the Quotation Agent's scheduled follow-up sends (see that
    module's docstring). Kept as a local name so this file's own callers
    (and this file's tests) don't need to change."""
    from app.services.communication_dispatch_service import dispatch_real_message
    return dispatch_real_message(channel, identifier, subject=subject, body=body, tenant_id=tenant_id, db=db)


def send_campaign_batch(db: Session, *, tenant_id: int, campaign_id: int, batch_size: int = 20) -> Dict[str, Any]:
    """Processes up to `batch_size` queued recipients — the real bound on
    outbound volume per call. Re-verifies consent for each recipient
    immediately before dispatch; never trusts the approval-time snapshot."""
    campaign = get_campaign(db, tenant_id=tenant_id, campaign_id=campaign_id)
    if campaign is None:
        raise MarketingCampaignError(f"Campaign {campaign_id} not found.", code="not_found")
    if campaign.status not in ("approved", "sending"):
        raise MarketingCampaignError(
            f"Campaign {campaign_id} is '{campaign.status}' — must be 'approved' or 'sending'.", code="stale_state",
        )

    if campaign.status == "approved":
        campaign.status = "sending"
        campaign.sent_at = datetime.datetime.utcnow()
        db.commit()

    recipients = (
        db.query(MarketingCampaignRecipient)
        .filter(MarketingCampaignRecipient.campaign_id == campaign.id, MarketingCampaignRecipient.status == "queued")
        .order_by(MarketingCampaignRecipient.id.asc())
        .limit(batch_size)
        .all()
    )

    counts = {"sent": 0, "failed": 0, "skipped_consent": 0}
    now = datetime.datetime.utcnow()
    for r in recipients:
        if not marketing_consent_service.check_consent(
            db, tenant_id=tenant_id, channel=campaign.channel, identifier=r.identifier,
        ):
            r.status = "skipped_consent"
            r.failure_reason = "Consent not verified at send time."
            r.attempted_at = now
            counts["skipped_consent"] += 1
            continue

        body = _render(campaign.body_template, r.display_name, campaign.discount_code)
        try:
            result = _dispatch(
                campaign.channel,
                r.identifier,
                subject=campaign.subject,
                body=body,
                tenant_id=tenant_id,
                db=db,
            )
        except Exception as exc:
            logger.exception("Marketing send exception campaign=%s recipient=%s: %s", campaign.id, r.id, exc)
            result = {"ok": False, "reason": str(exc)}

        r.attempted_at = now
        if result["ok"]:
            r.status = "sent"
            r.provider_message_id = result.get("provider_message_id")
            counts["sent"] += 1
        else:
            r.status = "failed"
            r.failure_reason = result.get("reason")
            counts["failed"] += 1

    # This codebase's SessionLocal is autoflush=False — the recount below
    # would otherwise see the stale "queued" status for every recipient just
    # updated above, since no query auto-flushes pending in-memory changes.
    db.flush()
    remaining = (
        db.query(MarketingCampaignRecipient)
        .filter(MarketingCampaignRecipient.campaign_id == campaign.id, MarketingCampaignRecipient.status == "queued")
        .count()
    )
    if remaining == 0:
        campaign.status = "completed"
        campaign.completed_at = datetime.datetime.utcnow()

    audit_service.record(
        db, action="marketing_campaign.batch_sent", actor=None,
        entity_type="marketing_campaign", entity_id=campaign.id,
        new_value={"processed": len(recipients), **counts, "remaining": remaining},
        tenant_id=tenant_id,
    )
    db.commit()

    return {"processed": len(recipients), **counts, "remaining": remaining, "campaign_status": campaign.status}
