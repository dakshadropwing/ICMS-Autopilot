"""Persistent, tenant-scoped marketing consent and opt-out — the real
replacement for the in-memory `OPTED_OUT_IDENTIFIERS` set previously used by
`app.ai.tools.communication_tools`, which was lost on every process restart
and never shared across worker processes.

`check_consent` is deliberately fail-closed: it returns True only when a row
exists with status == "opted_in". No row on file, an explicit opt-out, an
unparseable identifier, or any unexpected error all resolve to False —
eligibility for a promotional send is never assumed, only ever proven.

Every opt-in/opt-out is also recorded via the existing
`app.services.audit_service` — this module does not invent a second,
parallel audit mechanism.
"""
import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.marketing_consent import MarketingConsent
from app.services import audit_service
from app.services.notification_service import normalize_phone_e164

VALID_CHANNELS = ("email", "whatsapp")


def normalize_identifier(channel: str, raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    raw = raw.strip()
    if channel == "email":
        clean = raw.lower()
        import re
        if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", clean):
            return None
        return clean
    if channel == "whatsapp":
        norm = normalize_phone_e164(raw)
        return norm or None
    return None


def get_consent(db: Session, *, tenant_id: int, channel: str, identifier: str) -> Optional[MarketingConsent]:
    return (
        db.query(MarketingConsent)
        .filter(
            MarketingConsent.tenant_id == tenant_id,
            MarketingConsent.channel == channel,
            MarketingConsent.identifier == identifier,
        )
        .first()
    )


def check_consent(db: Session, *, tenant_id: int, channel: str, identifier: str) -> bool:
    """The one function every real send must call immediately before
    dispatch. Never raises — any failure here must block a send, not crash
    it, so the caller always gets a definite True/False."""
    try:
        if channel not in VALID_CHANNELS:
            return False
        clean = normalize_identifier(channel, identifier)
        if not clean:
            return False
        row = get_consent(db, tenant_id=tenant_id, channel=channel, identifier=clean)
        return bool(row and row.status == "opted_in")
    except Exception:
        return False


def record_opt_in(
    db: Session,
    *,
    tenant_id: int,
    channel: str,
    identifier: str,
    source: str,
    user_id: Optional[int] = None,
    lead_id: Optional[int] = None,
    actor: Any = None,
    reason: Optional[str] = None,
) -> MarketingConsent:
    if channel not in VALID_CHANNELS:
        raise ValueError(f"Unsupported channel '{channel}'. Must be one of {VALID_CHANNELS}.")
    clean = normalize_identifier(channel, identifier)
    if not clean:
        raise ValueError(f"Invalid {channel} identifier: '{identifier}'.")

    row = get_consent(db, tenant_id=tenant_id, channel=channel, identifier=clean)
    old_value = {"status": row.status} if row else None
    now = datetime.datetime.utcnow()
    if row is None:
        row = MarketingConsent(tenant_id=tenant_id, channel=channel, identifier=clean)
        db.add(row)

    row.status = "opted_in"
    row.source = source
    row.consented_at = now
    row.withdrawn_at = None
    row.withdrawal_reason = None
    if user_id is not None:
        row.user_id = user_id
    if lead_id is not None:
        row.lead_id = lead_id

    audit_service.record(
        db, action="marketing_consent.opted_in", actor=actor,
        entity_type="marketing_consent", entity_id=None,
        old_value=old_value,
        new_value={"status": "opted_in", "channel": channel, "identifier": clean, "source": source},
        reason=reason, tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(row)
    return row


def record_opt_out(
    db: Session,
    *,
    tenant_id: int,
    channel: str,
    identifier: str,
    source: str = "customer_request",
    user_id: Optional[int] = None,
    lead_id: Optional[int] = None,
    actor: Any = None,
    reason: Optional[str] = None,
) -> MarketingConsent:
    if channel not in VALID_CHANNELS:
        raise ValueError(f"Unsupported channel '{channel}'. Must be one of {VALID_CHANNELS}.")
    clean = normalize_identifier(channel, identifier)
    if not clean:
        raise ValueError(f"Invalid {channel} identifier: '{identifier}'.")

    row = get_consent(db, tenant_id=tenant_id, channel=channel, identifier=clean)
    old_value = {"status": row.status} if row else None
    now = datetime.datetime.utcnow()
    if row is None:
        row = MarketingConsent(tenant_id=tenant_id, channel=channel, identifier=clean)
        db.add(row)

    row.status = "opted_out"
    row.source = source
    row.withdrawn_at = now
    row.withdrawal_reason = reason
    if user_id is not None:
        row.user_id = user_id
    if lead_id is not None:
        row.lead_id = lead_id

    audit_service.record(
        db, action="marketing_consent.opted_out", actor=actor,
        entity_type="marketing_consent", entity_id=None,
        old_value=old_value,
        new_value={"status": "opted_out", "channel": channel, "identifier": clean, "reason": reason},
        reason=reason, tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(row)
    return row


def list_consents(
    db: Session, *, tenant_id: int, channel: Optional[str] = None, status: Optional[str] = None,
    limit: int = 50, offset: int = 0,
) -> List[MarketingConsent]:
    q = db.query(MarketingConsent).filter(MarketingConsent.tenant_id == tenant_id)
    if channel:
        q = q.filter(MarketingConsent.channel == channel)
    if status:
        q = q.filter(MarketingConsent.status == status)
    return q.order_by(MarketingConsent.updated_at.desc()).offset(offset).limit(limit).all()
