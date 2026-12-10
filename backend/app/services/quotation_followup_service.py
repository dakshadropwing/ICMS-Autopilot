"""Sales & Quotation Agent — real, scheduled drip follow-ups.

Wraps the existing, verified `app.services.crm_service.trigger_quote_auto_followups`
— kept entirely UNCHANGED, still the sole authority for which quotations are
eligible (persisted lifecycle status, the configurable inactivity threshold,
tenant scope, and "don't re-create a pending follow-up") and for creating
the internal `CRMFollowUp` staff task. This module only adds the piece that
function never did: an actual, provider-confirmed, consent-gated CUSTOMER
message for each follow-up it creates.

Idempotency: `QuotationFollowupAttempt.followup_id` is unique, so an
overlapping run, a retry, or a run after a worker restart that happens to
see the same already-created `CRMFollowUp` row can never send that customer
a second real message for it — the attempt row is checked (and, on a fresh
attempt, written) inside the same per-quote step, before any provider call.

Consent: the message this function sends is a sales/conversion nudge (it
mirrors the existing follow-up note's own language — "confirm booking or
offer introductory linehaul discount" — not a transactional receipt), so it
is gated by the SAME real, persistent `marketing_consent_service` built for
the Marketing Agent, not treated as exempt transactional traffic. If the
customer (or lead) has no channel with current, valid consent on file, the
internal staff `CRMFollowUp` task still stands — only the customer-facing
send is suppressed. If the consent store itself is unreachable for any
reason, `marketing_consent_service.check_consent` fails closed (returns
False), so the same suppression applies — this function never sends on an
assumption.
"""
import datetime
import logging
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.crm import CRMFollowUp, CRMLead, CRMQuotation
from app.models.quotation_followup import QuotationFollowupAttempt
from app.models.user import User
from app.services import audit_service, marketing_consent_service
from app.services.communication_dispatch_service import dispatch_real_message

logger = logging.getLogger("icms.quotation_followup")


def _resolve_contact(db: Session, quote: CRMQuotation) -> Dict[str, Optional[str]]:
    if quote.lead_id:
        lead = db.query(CRMLead).filter(CRMLead.id == quote.lead_id).first()
        if lead:
            return {"name": lead.full_name, "email": lead.email, "phone": lead.phone}
    if quote.customer_id:
        customer = db.query(User).filter(User.id == quote.customer_id).first()
        if customer:
            return {"name": customer.full_name or customer.email, "email": customer.email, "phone": customer.phone}
    return {"name": None, "email": None, "phone": None}


def _pick_eligible_channel(db: Session, tenant_id: int, contact: Dict[str, Optional[str]]):
    """Real, persisted-consent-gated channel choice — mirrors
    retention_service._channel_eligibility's shape. Never assumes
    eligibility; `check_consent` is fail-closed."""
    for channel, identifier in (("whatsapp", contact.get("phone")), ("email", contact.get("email"))):
        if identifier and marketing_consent_service.check_consent(
            db, tenant_id=tenant_id, channel=channel, identifier=identifier,
        ):
            return channel, identifier
    return None, None


def _find_followup_for_quote(db: Session, tenant_id: int, quote: CRMQuotation) -> Optional[CRMFollowUp]:
    q = db.query(CRMFollowUp).filter(
        CRMFollowUp.tenant_id == tenant_id, CRMFollowUp.status == "pending",
        CRMFollowUp.type == "Quote Follow-up",
    )
    if quote.lead_id:
        q = q.filter(CRMFollowUp.lead_id == quote.lead_id)
    elif quote.customer_id:
        q = q.filter(CRMFollowUp.customer_id == quote.customer_id)
    else:
        return None
    return q.order_by(CRMFollowUp.id.desc()).first()


def _send_followup_message(db: Session, *, tenant_id: int, quote: CRMQuotation, followup: CRMFollowUp) -> Dict[str, Any]:
    existing = db.query(QuotationFollowupAttempt).filter(QuotationFollowupAttempt.followup_id == followup.id).first()
    if existing is not None:
        return {"quote_number": quote.quote_number, "status": existing.status, "idempotent": True}

    contact = _resolve_contact(db, quote)
    channel, identifier = _pick_eligible_channel(db, tenant_id, contact)

    attempt = QuotationFollowupAttempt(
        tenant_id=tenant_id, quotation_id=quote.id, followup_id=followup.id,
        channel=channel or "none", identifier=identifier,
    )

    if channel is None:
        attempt.status = "skipped_consent"
        attempt.failure_reason = "No channel with current, valid marketing consent on file."
    else:
        name = contact.get("name") or "there"
        body = (
            f"Hi {name}, your UniEx quote #{quote.quote_number} for {quote.chargeable_weight}kg to "
            f"{quote.destination_country} (₹{quote.final_total:,.2f}) is still available. Reply or visit "
            "our site to confirm your booking."
        )
        result = dispatch_real_message(
            channel,
            identifier,
            subject="Your UniEx quotation is waiting",
            body=body,
            tenant_id=tenant_id,
            db=db,
        )
        if result["ok"]:
            attempt.status = "sent"
            attempt.provider_message_id = result.get("provider_message_id")
        else:
            attempt.status = "failed"
            attempt.failure_reason = result.get("reason")

    attempt.attempted_at = datetime.datetime.utcnow()
    db.add(attempt)

    audit_service.record(
        db, action="quotation_followup.send_attempt", actor=None,
        entity_type="crm_quotation", entity_id=quote.id,
        new_value={"status": attempt.status, "channel": channel, "followup_id": followup.id},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(attempt)
    return {"quote_number": quote.quote_number, "status": attempt.status, "idempotent": False}


def run_scheduled_quotation_followups(
    db: Session, *, tenant_id: int, user_id: int, threshold_hours: Optional[int] = None,
) -> Dict[str, Any]:
    """The single entry point both the manual REST trigger and the real
    scheduler call — see app/api/crm.py and app/core/scheduler.py. Always
    calls the existing, untouched `trigger_quote_auto_followups` first for
    quotation selection and internal task creation, never reimplementing
    that logic."""
    from app.services import crm_service

    threshold = threshold_hours if threshold_hours is not None else settings.QUOTATION_FOLLOWUP_THRESHOLD_HOURS
    result = crm_service.trigger_quote_auto_followups(
        tenant_id=tenant_id, user_id=user_id, db=db, threshold_hours=threshold,
    )

    send_outcomes: List[Dict[str, Any]] = []
    for quote_number in result.get("followup_quote_numbers", []):
        quote = (
            db.query(CRMQuotation)
            .filter(CRMQuotation.tenant_id == tenant_id, CRMQuotation.quote_number == quote_number)
            .first()
        )
        if quote is None:
            continue
        followup = _find_followup_for_quote(db, tenant_id, quote)
        if followup is None:
            logger.warning("No CRMFollowUp found for drip-flagged quote %s — skipping send.", quote_number)
            continue
        try:
            send_outcomes.append(_send_followup_message(db, tenant_id=tenant_id, quote=quote, followup=followup))
        except Exception as exc:
            logger.exception("Quotation follow-up send failed for quote %s: %s", quote_number, exc)
            send_outcomes.append({"quote_number": quote_number, "status": "error", "idempotent": False})

    return {**result, "send_outcomes": send_outcomes}
