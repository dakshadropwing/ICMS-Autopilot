"""Outbound webhooks for tenant lifecycle events.

A tenant registers an HTTPS endpoint and (optionally) the events it wants. Every delivery is signed
with the tenant's own secret and recorded in `webhook_deliveries`, so what was sent, what came back
and why a delivery failed are all visible in the Super Admin console.

Delivery runs off the request thread (daemon thread); the caller's HTTP response never waits on a
tenant's server.
"""
import datetime
import hashlib
import hmac
import ipaddress
import json
import logging
import secrets
import socket
import threading
import time
from typing import List, Optional
from urllib.parse import urlparse

import httpx

from app.core.config import settings

_log = logging.getLogger(__name__)

# event -> description (also the list shown in the console)
EVENT_CATALOG = {
    "tenant.created": "A tenant was created",
    "tenant.activated": "The tenant was activated",
    "tenant.trial_started": "The tenant was moved to a trial",
    "tenant.suspended": "The tenant was suspended — access is blocked",
    "tenant.cancelled": "The tenant's subscription was cancelled",
    "tenant.plan_changed": "The tenant's plan changed",
    "subscription.extended": "The subscription end date was extended",
    "subscription.expired": "The subscription expired — access is blocked",
    "payment.captured": "A subscription payment was captured",
    "domain.verified": "A custom domain was verified",
    "kyc.approved": "A KYC document was approved",
    "kyc.rejected": "A KYC document was rejected",
    "webhook.test": "A test event sent from the Super Admin console",
}
WEBHOOK_EVENTS = set(EVENT_CATALOG)

STATUS_EVENT = {
    "active": "tenant.activated", "trial": "tenant.trial_started", "suspended": "tenant.suspended",
    "cancelled": "tenant.cancelled", "expired": "subscription.expired",
}

_MAX_ATTEMPTS = 3
_RETRY_DELAYS = [2, 5]  # seconds before attempt 2 and 3
_TIMEOUT = 10.0


class WebhookConfigError(ValueError):
    """The configured URL is not acceptable."""


def generate_secret() -> str:
    return "whsec_" + secrets.token_urlsafe(32)


def mask_secret(secret: Optional[str]) -> Optional[str]:
    if not secret:
        return None
    return f"{secret[:10]}…{secret[-4:]}" if len(secret) > 16 else "••••••••"


def validate_url(url: str) -> str:
    """Return the normalised URL or raise WebhookConfigError (https only, no internal addresses)."""
    url = (url or "").strip()
    if not url:
        raise WebhookConfigError("Enter the URL that should receive the events.")
    parsed = urlparse(url)
    if parsed.scheme not in ("https", "http"):
        raise WebhookConfigError("The URL must start with https://")
    if parsed.scheme == "http" and not getattr(settings, "WEBHOOK_ALLOW_INSECURE", False):
        raise WebhookConfigError("Only https:// URLs are accepted, so signed payloads are never sent in the clear.")
    host = parsed.hostname
    if not host:
        raise WebhookConfigError("The URL is missing a host name.")
    if parsed.username or parsed.password:
        raise WebhookConfigError("Do not put credentials in the URL — use the signing secret instead.")
    if len(url) > 500:
        raise WebhookConfigError("The URL is too long (500 characters at most).")
    if not getattr(settings, "WEBHOOK_ALLOW_PRIVATE", False):
        _reject_internal(host, parsed.port or (443 if parsed.scheme == "https" else 80))
    return url


def _reject_internal(host: str, port: int) -> None:
    """Block loopback, link-local and private ranges so a webhook cannot probe the platform's own network."""
    try:
        infos = socket.getaddrinfo(host, port, proto=socket.IPPROTO_TCP)
    except socket.gaierror:
        raise WebhookConfigError(f"'{host}' could not be resolved. Check the host name.")
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast or ip.is_unspecified:
            raise WebhookConfigError("That address is on a private or internal network. Use a public https:// endpoint.")


def sign(secret: str, timestamp: str, body: bytes) -> str:
    """HMAC-SHA256 over '<timestamp>.<body>' — the timestamp lets receivers reject replays."""
    return hmac.new(secret.encode(), timestamp.encode() + b"." + body, hashlib.sha256).hexdigest()


def _fallback_secret() -> str:
    return settings.WEBHOOK_SIGNING_SECRET or settings.INTERNAL_SERVICE_SECRET


def _envelope(event: str, tenant_id: int, data: dict) -> dict:
    return {"event": event, "tenant_id": tenant_id, "timestamp": datetime.datetime.utcnow().isoformat() + "Z", "data": data}


def deliver(webhook_url: str, secret: Optional[str], event: str, tenant_id: int, data: dict,
            attempts: int = _MAX_ATTEMPTS, record: bool = True) -> dict:
    """Send one signed event, retrying on failure, and record the outcome. Returns the delivery summary."""
    envelope = _envelope(event, tenant_id, data)
    body = json.dumps(envelope, default=str).encode()
    key = secret or _fallback_secret()
    result = {"status": "failed", "http_status": None, "attempts": 0, "duration_ms": None, "error": None, "response_snippet": None}
    started = time.time()

    for attempt in range(1, attempts + 1):
        ts = str(int(time.time()))
        headers = {
            "Content-Type": "application/json",
            "X-Webhook-Event": event,
            "X-Webhook-Timestamp": ts,
            "X-Webhook-Signature": f"sha256={sign(key, ts, body)}",
            "X-Uniex-Event": event,  # kept for receivers built against the earlier format
            "User-Agent": "ICMS-Webhooks/2.0",
        }
        result["attempts"] = attempt
        try:
            resp = httpx.post(webhook_url, content=body, headers=headers, timeout=_TIMEOUT, follow_redirects=False)
            result["http_status"] = resp.status_code
            result["response_snippet"] = (resp.text or "")[:500]
            if 200 <= resp.status_code < 300:
                result["status"], result["error"] = "success", None
                break
            result["error"] = f"The endpoint answered HTTP {resp.status_code}."
        except httpx.TimeoutException:
            result["error"] = f"No response within {int(_TIMEOUT)} seconds."
        except httpx.ConnectError:
            result["error"] = "Could not connect to the endpoint."
        except Exception as exc:  # noqa: BLE001
            result["error"] = f"Delivery failed: {exc.__class__.__name__}"
        if attempt < attempts:
            time.sleep(_RETRY_DELAYS[min(attempt - 1, len(_RETRY_DELAYS) - 1)])

    result["duration_ms"] = int((time.time() - started) * 1000)
    if record:
        _record(tenant_id, event, webhook_url, result, body.decode(errors="replace")[:4000])
    return result


def _record(tenant_id: int, event: str, url: str, result: dict, body: str) -> None:
    from app.database import SessionLocal
    from app.models.webhook import WebhookDelivery
    db = SessionLocal()
    try:
        db.add(WebhookDelivery(
            tenant_id=tenant_id, event=event, url=url, status=result["status"], http_status=result["http_status"],
            attempts=result["attempts"], duration_ms=result["duration_ms"], error=result["error"],
            request_body=body, response_snippet=result["response_snippet"], created_at=datetime.datetime.utcnow(),
        ))
        db.commit()
    except Exception:
        _log.exception("Could not record webhook delivery for tenant %s", tenant_id)
        db.rollback()
    finally:
        db.close()


def subscribed(events_json: Optional[str], event: str) -> bool:
    if not events_json:
        return True
    try:
        selected = json.loads(events_json)
    except ValueError:
        return True
    return not isinstance(selected, list) or event in selected


def fire_tenant_event(event: str, tenant_id: int, data: dict, webhook_url: Optional[str] = None) -> None:
    """Queue a delivery for the tenant's webhook (if one is set up and subscribed to this event)."""
    if event not in WEBHOOK_EVENTS:
        _log.warning("Unknown webhook event: %s", event)
        return

    def run():
        from app.database import SessionLocal
        from app.models.tenant import Tenant
        db = SessionLocal()
        try:
            t = db.query(Tenant).filter(Tenant.id == tenant_id).first()
            url = (t.webhook_url if t else None) or webhook_url
            if not url or (t and not subscribed(t.webhook_events, event)):
                return
            secret = t.webhook_secret if t else None
        finally:
            db.close()
        deliver(url, secret, event, tenant_id, data)

    threading.Thread(target=run, daemon=True, name=f"webhook-{event}-{tenant_id}").start()


def list_events() -> List[dict]:
    return [{"event": e, "description": d} for e, d in EVENT_CATALOG.items() if e != "webhook.test"]
