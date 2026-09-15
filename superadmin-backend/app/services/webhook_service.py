"""Outbound webhook delivery for tenant lifecycle events.

White-label resellers can register a webhook URL on their tenant and receive
signed POST payloads when platform events occur (tenant created, suspended,
plan changed, etc.).

Delivery is best-effort with up to 3 retries (synchronous for now; move to
an async queue / Celery task if volume warrants it).
"""
import datetime
import hashlib
import hmac
import json
import logging
import threading
import time
from typing import Optional

import httpx

from app.core.config import settings

_log = logging.getLogger(__name__)

WEBHOOK_EVENTS = {
    "tenant.created",
    "tenant.activated",
    "tenant.suspended",
    "tenant.cancelled",
    "tenant.plan_changed",
    "subscription.extended",
    "subscription.expired",
    "payment.captured",
    "domain.verified",
    "kyc.approved",
    "kyc.rejected",
}

_MAX_RETRIES = 3
_RETRY_DELAYS = [2, 5, 10]  # seconds between retries


def _sign_payload(body: bytes) -> str:
    """HMAC-SHA256 signature over the raw JSON body."""
    secret = settings.WEBHOOK_SIGNING_SECRET or settings.INTERNAL_SERVICE_SECRET
    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


def _build_envelope(event: str, tenant_id: int, data: dict) -> dict:
    return {
        "event": event,
        "tenant_id": tenant_id,
        "timestamp": datetime.datetime.utcnow().isoformat() + "Z",
        "data": data,
    }


def deliver_webhook(
    webhook_url: str,
    event: str,
    tenant_id: int,
    data: dict,
) -> bool:
    """Deliver a signed webhook POST to *webhook_url*. Returns True on success."""
    if not webhook_url:
        return False

    envelope = _build_envelope(event, tenant_id, data)
    body = json.dumps(envelope, default=str).encode()
    signature = _sign_payload(body)

    headers = {
        "Content-Type": "application/json",
        "X-Uniex-Signature": f"sha256={signature}",
        "X-Uniex-Event": event,
        "User-Agent": "UniEx-Webhook/1.0",
    }

    for attempt, delay in enumerate((_RETRY_DELAYS + [0])[:_MAX_RETRIES], start=1):
        try:
            resp = httpx.post(webhook_url, content=body, headers=headers, timeout=10.0)
            if resp.status_code < 300:
                _log.info("Webhook %s delivered to %s (attempt %d)", event, webhook_url, attempt)
                return True
            _log.warning("Webhook %s got %d from %s (attempt %d)", event, resp.status_code, webhook_url, attempt)
        except Exception:
            _log.exception("Webhook %s delivery failed to %s (attempt %d)", event, webhook_url, attempt)

        if attempt < _MAX_RETRIES:
            time.sleep(delay)

    _log.error("Webhook %s permanently failed for tenant %d", event, tenant_id)
    return False


def fire_tenant_event(
    event: str,
    tenant_id: int,
    data: dict,
    webhook_url: Optional[str] = None,
) -> None:
    """Fire a tenant lifecycle webhook if a URL is configured.

    Called from service layer after each significant state change, inline
    in the same request that made the change (e.g. a superadmin suspending a
    tenant) -- so this must never block. Delivery (with its retries/sleeps,
    up to ~37s worst case) runs on a daemon thread; the caller's HTTP
    response returns immediately regardless of whether the tenant's webhook
    endpoint is slow, down, or unreachable.
    """
    if event not in WEBHOOK_EVENTS:
        _log.warning("Unknown webhook event: %s", event)
        return

    if not webhook_url:
        return

    threading.Thread(
        target=deliver_webhook,
        kwargs={"webhook_url": webhook_url, "event": event, "tenant_id": tenant_id, "data": data},
        daemon=True,
        name=f"webhook-{event}-{tenant_id}",
    ).start()
