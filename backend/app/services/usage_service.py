"""Tenant-scoped usage event recording for request and delivery metrics."""
import datetime
import logging
from typing import Optional

from sqlalchemy.exc import IntegrityError

from app.database import SessionLocal
from app.models.usage_event import TenantUsageEvent

logger = logging.getLogger("icms.usage")

USAGE_METRICS = {
    "api_requests",
    "tracking_queries",
    "sms_notifications",
    "whatsapp_notifications",
}


def record_usage_event(
    tenant_id: Optional[int],
    metric: str,
    event_key: Optional[str],
    *,
    created_at: Optional[datetime.datetime] = None,
) -> bool:
    """Persist an idempotent event; return False for invalid/duplicate events.

    Notification events are recorded only when the provider returns a stable
    message ID. Request and tracking events use the server request ID.
    """
    if not tenant_id or metric not in USAGE_METRICS or not event_key:
        return False

    db = SessionLocal()
    try:
        db.add(TenantUsageEvent(
            tenant_id=tenant_id,
            metric=metric,
            event_key=str(event_key)[:160],
            created_at=created_at or datetime.datetime.utcnow(),
        ))
        db.commit()
        return True
    except IntegrityError:
        db.rollback()
        return False
    except Exception:
        db.rollback()
        logger.exception("Unable to record tenant usage event metric=%s tenant_id=%s", metric, tenant_id)
        return False
    finally:
        db.close()


def monthly_usage_counts(db, tenant_ids: list[int], start: datetime.datetime, end: datetime.datetime) -> dict[int, dict[str, int]]:
    """Return a compact tenant -> metric -> count map for an interval."""
    from sqlalchemy import func

    rows = (
        db.query(TenantUsageEvent.tenant_id, TenantUsageEvent.metric, func.count(TenantUsageEvent.id))
        .filter(
            TenantUsageEvent.tenant_id.in_(tenant_ids),
            TenantUsageEvent.created_at >= start,
            TenantUsageEvent.created_at < end,
        )
        .group_by(TenantUsageEvent.tenant_id, TenantUsageEvent.metric)
        .all()
    )
    result = {tenant_id: {metric: 0 for metric in USAGE_METRICS} for tenant_id in tenant_ids}
    for tenant_id, metric, count in rows:
        result.setdefault(tenant_id, {})[metric] = int(count)
    return result
