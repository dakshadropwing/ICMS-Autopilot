"""Background scheduler for monolith maintenance tasks.

Runs inside the FastAPI process — no separate worker needed for the current
deployment scale. Replace with Celery + Redis when horizontal scaling is needed.

The tenant-subscription-expiration scan used to run here, but `Tenant` is now
owned by the separate superadmin-backend service and its own database — that
scan belongs there now (it's the one that can actually write the
authoritative row; this process only holds a synced mirror). This monolith
still enforces expiration lazily per-request in `app/core/tenant.py`'s
`get_current_tenant`, so a request against an expired tenant is still
rejected even between superadmin-backend's scan runs.
"""
import logging
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.interval import IntervalTrigger

logger = logging.getLogger(__name__)
_scheduler: BackgroundScheduler | None = None


def _run_impersonation_purge():
    from app.database import SessionLocal
    from app.core.impersonation import purge_expired_codes
    db = SessionLocal()
    try:
        purge_expired_codes(db)
    except Exception as exc:
        logger.error("Impersonation purge failed: %s", exc)
    finally:
        db.close()


def _run_carrier_tracking_poll():
    """Poll carrier APIs for active shipments and ingest new tracking events.

    The engine itself (poll_active_shipments_batch) was already fully built —
    it just wasn't wired to run on its own, so tracking updates only flowed
    when an admin manually hit POST /carriers/tracking/poll-active. Each
    CarrierShipment carries its own `next_sync_at` (15min on success, up to
    240min exponential backoff on failure), so calling this every 15 minutes
    matches the engine's own designed cadence — most ticks will find few or
    no due candidates rather than re-polling everything.
    """
    from app.database import SessionLocal
    from app.services.carrier_tracking_worker import poll_active_shipments_batch
    db = SessionLocal()
    try:
        result = poll_active_shipments_batch(db, limit=100)
        if result.get("total_polled", 0) > 0:
            logger.info("Carrier tracking poll: %s", result)
    except Exception as exc:
        logger.error("Carrier tracking poll failed: %s", exc)
    finally:
        db.close()


def _run_unassigned_shipment_scan():
    """UX-118: alert admins about shipments with no hub and no pickup
    executive that the post-routing check didn't catch (e.g. unassigned later
    by another code path), resolve alerts whose shipment is now assigned, and
    retry deliveries that failed."""
    from app.database import SessionLocal
    from app.services.assignment_alert_service import scan_unassigned_shipments
    db = SessionLocal()
    try:
        result = scan_unassigned_shipments(db)
        if result:
            logger.info("Unassigned shipment scan: %s", result)
    except Exception as exc:
        logger.error("Unassigned shipment scan failed: %s", exc)
    finally:
        db.close()


def start_scheduler():
    global _scheduler
    if _scheduler is not None:
        return
    _scheduler = BackgroundScheduler(daemon=True)
    # Purge expired impersonation codes every 30 minutes
    _scheduler.add_job(
        _run_impersonation_purge,
        IntervalTrigger(minutes=30),
        id="impersonation_purge",
        replace_existing=True,
    )
    # Poll carrier APIs for active shipment tracking updates every 15 minutes
    _scheduler.add_job(
        _run_carrier_tracking_poll,
        IntervalTrigger(minutes=15),
        id="carrier_tracking_poll",
        replace_existing=True,
    )
    # Alert admins about shipments with no hub and no pickup executive every 15 minutes
    _scheduler.add_job(
        _run_unassigned_shipment_scan,
        IntervalTrigger(minutes=15),
        id="unassigned_shipment_scan",
        replace_existing=True,
    )
    _scheduler.start()
    logger.info(
        "Background scheduler started (impersonation_purge every 30m, "
        "carrier_tracking_poll every 15m, unassigned_shipment_scan every 15m)"
    )


def stop_scheduler():
    global _scheduler
    if _scheduler:
        _scheduler.shutdown(wait=False)
        _scheduler = None
