"""
Agent-facing tool interface for sending and processing customer communications.
Implements WhatsApp, Email, Voice triggers with consent, opt-out, and DND safety guards.

Promotional consent (`is_promotional=True`) is checked against the real,
persistent, tenant-scoped `app.services.marketing_consent_service` — see
that module for why. It requires both `tenant_id` and `db`; a caller that
omits either gets a fail-closed refusal rather than a silent fallback to the
old in-memory behaviour, since this codebase no longer has an in-memory
consent store to fall back to. Non-promotional (transactional) checks are
unaffected — marketing opt-out never blocks a transactional notification.
"""
import re
import uuid
import datetime
from typing import Optional, Dict, Any, List
from sqlalchemy.orm import Session

from app.schemas.ai import ToolCallResult
from app.core.config import settings
from app.models.user import User
from app.services import marketing_consent_service

# Frequency/DND capping below is a real-time, time-of-day rule plus a
# per-process dispatch-recency cache — not a consent determination, so it is
# not part of the persistent consent store. Losing this cache on restart
# only means the 7-day frequency cap resets early (fails safe, not open);
# it never causes a message to bypass the real opted_in check above.
LAST_PROMOTIONAL_DISPATCH: Dict[str, datetime.datetime] = {}


def is_dnd_active_ist() -> bool:
    """
    Returns True if current Indian Standard Time (UTC+5:30) is within DND window (20:00 to 09:00).
    Promotional messages cannot be dispatched during this window.
    """
    utc_now = datetime.datetime.now(datetime.timezone.utc)
    ist_now = utc_now + datetime.timedelta(hours=5, minutes=30)
    hour = ist_now.hour
    return hour >= 20 or hour < 9


def verify_communication_consent(
    identifier: str,
    is_promotional: bool = False,
    db: Optional[Session] = None,
    tenant_id: Optional[int] = None,
    channel: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Verify customer consent, opt-out status, and DND restrictions.

    For a promotional check, real consent is only ever verified through
    `app.services.marketing_consent_service.check_consent`, which requires
    both `db` and `tenant_id`. Without both, eligibility cannot be verified
    at all — this fails CLOSED (not allowed) rather than falling back to any
    assumption of consent.
    """
    clean_id = identifier.strip().lower()

    # 1. Check user DB record if session available
    if db:
        user = db.query(User).filter(
            (User.email == clean_id) | (User.phone == identifier.strip())
        ).first()
        if user and not user.is_active:
            return {"allowed": False, "reason": "Customer account is inactive or disabled."}

    # 2. Promotional sends require a real, persisted, tenant-scoped opt-in.
    if is_promotional:
        resolved_channel = channel or ("email" if "@" in identifier else "whatsapp")
        if db is None or tenant_id is None:
            return {
                "allowed": False,
                "reason": "Marketing consent cannot be verified without tenant context — refusing rather than assuming consent.",
            }

        if not marketing_consent_service.check_consent(
            db, tenant_id=tenant_id, channel=resolved_channel, identifier=identifier,
        ):
            return {"allowed": False, "reason": "No valid, current marketing consent on file for this channel."}

        if is_dnd_active_ist():
            return {
                "allowed": False,
                "reason": "DND active: Promotional messages restricted between 20:00 and 09:00 IST.",
            }

        # Check frequency capping: max 1 promo per 7 days. Real-time,
        # per-process cache — not a consent determination (see module
        # docstring); losing it on restart only lets one extra promo
        # through early, it never lets one through without real consent.
        last_sent = LAST_PROMOTIONAL_DISPATCH.get(clean_id)
        if last_sent:
            days_passed = (datetime.datetime.now(datetime.timezone.utc) - last_sent).total_seconds() / 86400.0
            if days_passed < 7.0:
                return {
                    "allowed": False,
                    "reason": f"Frequency cap reached: Last promo sent {days_passed:.1f} days ago (< 7 days).",
                }

    return {"allowed": True, "reason": "Consent verified."}


def opt_out_customer(
    db: Session, *, tenant_id: int, channel: str, identifier: str,
    source: str = "customer_request", actor: Any = None, reason: Optional[str] = None,
) -> None:
    """Record a real, persisted opt-out. See
    `app.services.marketing_consent_service.record_opt_out`."""
    marketing_consent_service.record_opt_out(
        db, tenant_id=tenant_id, channel=channel, identifier=identifier,
        source=source, actor=actor, reason=reason,
    )


def opt_in_customer(
    db: Session, *, tenant_id: int, channel: str, identifier: str,
    source: str, actor: Any = None, reason: Optional[str] = None,
) -> None:
    """Record a real, persisted opt-in. See
    `app.services.marketing_consent_service.record_opt_in`."""
    marketing_consent_service.record_opt_in(
        db, tenant_id=tenant_id, channel=channel, identifier=identifier,
        source=source, actor=actor, reason=reason,
    )


def send_whatsapp_message(
    recipient_phone: str,
    message: str,
    template_name: Optional[str] = None,
    template_params: Optional[Dict[str, Any]] = None,
    is_promotional: bool = False,
    db: Optional[Session] = None,
    tenant_id: Optional[int] = None,
) -> ToolCallResult:
    """
    Dispatches a WhatsApp message (template or session text).
    Validates phone format, consent, and DND windows.
    """
    phone_clean = re.sub(r"[\s\-\(\)]", "", recipient_phone.strip())
    if not phone_clean.startswith("+"):
        if len(phone_clean) == 10:
            phone_clean = "+91" + phone_clean
        else:
            phone_clean = "+" + phone_clean

    if not re.match(r"^\+[1-9]\d{7,14}$", phone_clean):
        return ToolCallResult(
            tool_name="send_whatsapp_message",
            success=False,
            error=f"Invalid E.164 phone number format: {recipient_phone}",
        )

    consent = verify_communication_consent(
        phone_clean, is_promotional=is_promotional, db=db, tenant_id=tenant_id, channel="whatsapp",
    )
    if not consent["allowed"]:
        return ToolCallResult(
            tool_name="send_whatsapp_message",
            success=False,
            error=consent["reason"],
            data={"recipient": phone_clean, "blocked": True},
        )

    if tenant_id is not None:
        from app.core.tenant import has_tenant_feature
        if db is not None:
            wa_allowed = has_tenant_feature(db, tenant_id, "whatsapp_api")
        else:
            from app.database import SessionLocal
            local_db = SessionLocal()
            try:
                wa_allowed = has_tenant_feature(local_db, tenant_id, "whatsapp_api")
            finally:
                local_db.close()
        if not wa_allowed:
            return ToolCallResult(
                tool_name="send_whatsapp_message",
                success=False,
                error="FEATURE_DISABLED: MOD-NOTIF (whatsapp_api) is disabled for this organization.",
                data={
                    "recipient": phone_clean,
                    "channel": "whatsapp",
                    "status": "feature_disabled",
                    "simulated": False,
                    "blocked": True,
                },
            )

    from app.services.notification_service import send_twilio_whatsapp

    provider_res = send_twilio_whatsapp(phone_clean, message, tenant_id=tenant_id)
    now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
    provider_id = provider_res.get("message_id")
    if provider_res.get("success") and provider_id:
        if is_promotional:
            LAST_PROMOTIONAL_DISPATCH[phone_clean.lower()] = datetime.datetime.now(datetime.timezone.utc)
        return ToolCallResult(
            tool_name="send_whatsapp_message",
            success=True,
            data={
                "message_id": provider_id,
                "provider_message_id": provider_id,
                "recipient": phone_clean,
                "channel": "whatsapp",
                "template_name": template_name,
                "body": message,
                "status": "sent",
                "simulated": False,
                "timestamp": now_iso,
            },
            audit_id=f"audit_{provider_id}",
        )

    is_simulated = provider_res.get("status") == "NOT_CONFIGURED"
    return ToolCallResult(
        tool_name="send_whatsapp_message",
        success=False,
        error=provider_res.get("error") or "WhatsApp provider did not confirm delivery.",
        data={
            "message_id": None,
            "provider_message_id": None,
            "recipient": phone_clean,
            "channel": "whatsapp",
            "template_name": template_name,
            "body": message,
            "status": "simulated" if is_simulated else "failed",
            "simulated": is_simulated,
            "timestamp": now_iso,
        },
    )


def send_email_notification(
    recipient_email: str,
    subject: str,
    body_html: str,
    template_name: Optional[str] = None,
    template_context: Optional[Dict[str, Any]] = None,
    attachments: Optional[List[Dict[str, Any]]] = None,
    is_promotional: bool = False,
    db: Optional[Session] = None,
    tenant_id: Optional[int] = None,
) -> ToolCallResult:
    """
    Dispatches an HTML/plain text email notification.
    """
    email_clean = recipient_email.strip().lower()
    if not re.match(r"^[^@]+@[^@]+\.[^@]+$", email_clean):
        return ToolCallResult(
            tool_name="send_email_notification",
            success=False,
            error=f"Invalid email address format: {recipient_email}",
        )

    consent = verify_communication_consent(
        email_clean, is_promotional=is_promotional, db=db, tenant_id=tenant_id, channel="email",
    )
    if not consent["allowed"]:
        return ToolCallResult(
            tool_name="send_email_notification",
            success=False,
            error=consent["reason"],
            data={"recipient": email_clean, "blocked": True},
        )

    from app.services.communication_dispatch_service import dispatch_real_message

    now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
    dispatch_res = dispatch_real_message("email", email_clean, subject=subject, body=body_html)
    provider_id = dispatch_res.get("provider_message_id")
    if dispatch_res.get("ok") and provider_id:
        if is_promotional:
            LAST_PROMOTIONAL_DISPATCH[email_clean] = datetime.datetime.now(datetime.timezone.utc)
        return ToolCallResult(
            tool_name="send_email_notification",
            success=True,
            data={
                "message_id": provider_id,
                "provider_message_id": provider_id,
                "recipient": email_clean,
                "subject": subject,
                "channel": "email",
                "has_attachments": bool(attachments),
                "status": "sent",
                "simulated": False,
                "timestamp": now_iso,
            },
            audit_id=f"audit_{provider_id}",
        )

    is_simulated = not getattr(settings, "EMAIL_ENABLED", False)
    return ToolCallResult(
        tool_name="send_email_notification",
        success=False,
        error=dispatch_res.get("reason") or "Email delivery failed.",
        data={
            "message_id": None,
            "provider_message_id": None,
            "recipient": email_clean,
            "subject": subject,
            "channel": "email",
            "has_attachments": bool(attachments),
            "status": "simulated" if is_simulated else "failed",
            "simulated": is_simulated,
            "timestamp": now_iso,
        },
    )


def trigger_voice_call(
    recipient_phone: str,
    script_context: Dict[str, Any],
    intent: str,
    max_duration_sec: int = 300,
) -> ToolCallResult:
    """
    Triggers an automated outbound Voice AI call turn loop.
    """
    phone_clean = re.sub(r"[\s\-\(\)]", "", recipient_phone.strip())
    if not phone_clean.startswith("+"):
        if len(phone_clean) == 10:
            phone_clean = "+91" + phone_clean
        else:
            phone_clean = "+" + phone_clean

    if not re.match(r"^\+[1-9]\d{7,14}$", phone_clean):
        return ToolCallResult(
            tool_name="trigger_voice_call",
            success=False,
            error=f"Invalid E.164 phone number format: {recipient_phone}",
        )

    consent = verify_communication_consent(phone_clean, is_promotional=False)
    if not consent["allowed"]:
        return ToolCallResult(
            tool_name="trigger_voice_call",
            success=False,
            error=consent["reason"],
            data={"recipient": phone_clean, "blocked": True},
        )

    now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
    sid = (getattr(settings, "TWILIO_ACCOUNT_SID", "") or "").strip()
    token = (getattr(settings, "TWILIO_AUTH_TOKEN", "") or "").strip()
    if not (sid and token):
        return ToolCallResult(
            tool_name="trigger_voice_call",
            success=False,
            error="Voice gateway credentials not configured; simulated call only.",
            data={
                "call_id": None,
                "provider_call_id": None,
                "recipient": phone_clean,
                "intent": intent,
                "max_duration_sec": max_duration_sec,
                "status": "simulated",
                "simulated": True,
                "timestamp": now_iso,
            },
        )
    return ToolCallResult(
        tool_name="trigger_voice_call",
        success=False,
        error="Direct outbound Twilio voice initiation requires webhook TwiML dispatch.",
        data={
            "call_id": None,
            "provider_call_id": None,
            "recipient": phone_clean,
            "intent": intent,
            "max_duration_sec": max_duration_sec,
            "status": "failed",
            "simulated": False,
            "timestamp": now_iso,
        },
    )
