import datetime
import hashlib
import hmac
import json
import logging
import time
import uuid
from typing import Any, Dict, List, Optional
import httpx
from sqlalchemy.orm import Session
from app.models.webhook import WebhookSubscription, WebhookDeliveryLog

logger = logging.getLogger("icms.webhooks")

SUPPORTED_EVENTS = [
    "shipment.created",
    "shipment.status_updated",
    "shipment.out_for_delivery",
    "shipment.delivered",
    "carrier.event_received",
    "carrier.status_synced",
    "carrier.exception_raised",
    "customs.held",
    "customs.cleared",
    "ndr.raised",
    "ndr.resolved",
    "claim.filed",
    "claim.adjudicated",
    "test.ping",
]


def sign_payload(secret: str, payload_bytes: bytes, timestamp: int) -> str:
    """Generate HMAC-SHA256 signature in format t=<timestamp>,v1=<sig>."""
    to_sign = f"t={timestamp}.".encode("utf-8") + payload_bytes
    sig = hmac.new(secret.encode("utf-8"), to_sign, hashlib.sha256).hexdigest()
    return f"t={timestamp},v1={sig}"


def dispatch_webhook_event(
    tenant_id: int,
    event_type: str,
    data: Dict[str, Any],
    db: Session,
) -> List[int]:
    """Find all active subscriptions for tenant and dispatch event synchronously or via worker."""
    subscriptions = db.query(WebhookSubscription).filter(
        WebhookSubscription.tenant_id == tenant_id,
        WebhookSubscription.is_active.is_(True),
    ).all()

    target_subs = [
        s for s in subscriptions
        if "*" in (s.events or []) or event_type in (s.events or [])
    ]

    log_ids = []
    timestamp = int(datetime.datetime.utcnow().timestamp())

    for sub in target_subs:
        event_id = f"evt_{uuid.uuid4().hex}"
        payload_dict = {
            "id": event_id,
            "event": event_type,
            "tenant_id": tenant_id,
            "created_at": datetime.datetime.utcnow().isoformat() + "Z",
            "data": data,
        }
        payload_bytes = json.dumps(payload_dict, separators=(",", ":")).encode("utf-8")
        signature = sign_payload(sub.secret, payload_bytes, timestamp)

        headers = {
            "Content-Type": "application/json",
            "User-Agent": "UniEx-Webhook/2.0",
            "X-UniEx-Signature": signature,
            "X-UniEx-Event": event_type,
            "X-UniEx-Delivery": event_id,
        }

        start_time = time.perf_counter()
        status_code = None
        response_body = None
        delivery_status = "FAILED"
        err_msg = None

        try:
            with httpx.Client(timeout=6.0, follow_redirects=True) as client:
                res = client.post(sub.url, content=payload_bytes, headers=headers)
                duration_ms = int((time.perf_counter() - start_time) * 1000)
                status_code = res.status_code
                response_body = res.text[:2000] if res.text else ""

                if 200 <= res.status_code < 300:
                    delivery_status = "SUCCESS"
                    sub.failure_count = 0
                    sub.last_delivery_at = datetime.datetime.utcnow()
                else:
                    delivery_status = "FAILED"
                    err_msg = f"HTTP {res.status_code}"
                    sub.failure_count += 1
        except Exception as exc:
            duration_ms = int((time.perf_counter() - start_time) * 1000)
            delivery_status = "FAILED"
            err_msg = str(exc)[:500]
            sub.failure_count += 1
            logger.warning("Webhook delivery failed for %s (%s): %s", sub.url, event_type, exc)

        # Deactivate subscription if failure threshold exceeded (prevents flooding dead servers)
        if sub.failure_count >= 15:
            sub.is_active = False
            logger.error("Deactivating webhook subscription %s due to repeated delivery failures", sub.id)

        delivery_log = WebhookDeliveryLog(
            tenant_id=tenant_id,
            subscription_id=sub.id,
            event_type=event_type,
            payload=payload_dict,
            response_status_code=status_code,
            response_body=response_body,
            execution_duration_ms=duration_ms,
            status=delivery_status,
            attempt_number=1,
            error_message=err_msg,
        )
        db.add(delivery_log)
        db.commit()
        db.refresh(delivery_log)
        log_ids.append(delivery_log.id)

    return log_ids
