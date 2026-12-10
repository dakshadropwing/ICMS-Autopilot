"""The one real, provider-backed dispatch function shared by every real
outbound-communication path in this codebase that needs to know whether a
send genuinely succeeded (not just fire-and-forget).

Extracted from `app.services.marketing_campaign_service` (Agent 11) so the
Quotation Agent's scheduled follow-up sends (Sales Agent automation) reuse
the exact same real-provider logic rather than a second copy of it — same
honesty guarantee in both places: a mock/unconfigured provider is always
reported "failed", never "sent".

  - email: `app.ai.channels.email.EmailChannel` (same SMTP settings as
    `app.services.email_service`).
  - whatsapp: `app.services.notification_service.send_twilio_whatsapp` — the
    real, Twilio-configured sender already used for production
    notifications. Deliberately NOT `app.ai.channels.whatsapp.WhatsAppChannel`
    (Meta Cloud API): that adapter's settings are never actually declared on
    `Settings`, so it can never be configured and would always silently
    mock-send — see marketing_campaign_service's own module docstring for
    the original finding.
"""
import asyncio
from typing import Any, Dict, Optional


def dispatch_real_message(
    channel: str,
    identifier: str,
    *,
    subject: Optional[str] = None,
    body: str,
    tenant_id: Optional[int] = None,
    db: Optional[Any] = None,
) -> Dict[str, Any]:
    """Returns {"ok": True, "provider_message_id": ...} on a genuine,
    provider-confirmed send, or {"ok": False, "reason": ...} otherwise —
    including when the provider is unconfigured, disabled by module flag, or only mock-sent."""
    if channel == "email":
        from app.ai.channels.email import EmailChannel
        result = asyncio.run(EmailChannel().send_email_async(to_email=identifier, subject=subject or "", html_body=body))
        if result.get("is_mock"):
            return {"ok": False, "reason": "Email provider not configured (EMAIL_ENABLED=false) — refusing to report a simulated send as delivered."}
        if result.get("success"):
            return {"ok": True, "provider_message_id": result.get("message_id")}
        return {"ok": False, "reason": result.get("error") or "Unknown email send failure."}

    if channel == "whatsapp":
        if tenant_id is not None:
            from app.core.tenant import has_tenant_feature
            if db is not None:
                enabled = has_tenant_feature(db, tenant_id, "whatsapp_api")
            else:
                from app.database import SessionLocal
                local_db = SessionLocal()
                try:
                    enabled = has_tenant_feature(local_db, tenant_id, "whatsapp_api")
                finally:
                    local_db.close()
            if not enabled:
                return {"ok": False, "reason": "FEATURE_DISABLED: MOD-NOTIF (whatsapp_api) is disabled for this organization."}

        from app.services.notification_service import send_twilio_whatsapp
        result = send_twilio_whatsapp(identifier, body, tenant_id=tenant_id)
        if result.get("status") == "FEATURE_DISABLED":
            return {"ok": False, "reason": result.get("error") or "MOD-NOTIF (whatsapp_api) is disabled."}
        if result.get("status") == "NOT_CONFIGURED":
            return {"ok": False, "reason": "WhatsApp provider not configured (Twilio credentials missing) — refusing to report a simulated send as delivered."}
        if result.get("success"):
            return {"ok": True, "provider_message_id": result.get("message_id")}
        return {"ok": False, "reason": result.get("error") or "Unknown WhatsApp send failure."}

    return {"ok": False, "reason": f"Unsupported channel '{channel}'."}
