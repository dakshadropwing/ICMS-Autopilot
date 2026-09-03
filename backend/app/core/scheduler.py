"""Background scheduler for Super Admin maintenance tasks.

Runs inside the FastAPI process — no separate worker needed for the current
deployment scale. Replace with Celery + Redis when horizontal scaling is needed.
"""
import logging
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.interval import IntervalTrigger

logger = logging.getLogger(__name__)
_scheduler: BackgroundScheduler | None = None


def _run_expiration_check():
    from app.database import SessionLocal
    from app.services import superadmin_service
    db = SessionLocal()
    try:
        result = superadmin_service.check_and_lock_expired_tenants(db)
        if result["locked_count"] > 0:
            logger.info("Expiration scan: locked %d tenants", result["locked_count"])
    except Exception as exc:
        logger.error("Expiration scan failed: %s", exc)
    finally:
        db.close()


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


def start_scheduler():
    global _scheduler
    if _scheduler is not None:
        return
    _scheduler = BackgroundScheduler(daemon=True)
    # Check for expired tenants every 4 hours
    _scheduler.add_job(
        _run_expiration_check,
        IntervalTrigger(hours=4),
        id="expiration_scan",
        replace_existing=True,
    )
    # Purge expired impersonation codes every 30 minutes
    _scheduler.add_job(
        _run_impersonation_purge,
        IntervalTrigger(minutes=30),
        id="impersonation_purge",
        replace_existing=True,
    )
    _scheduler.start()
    logger.info(
        "Background scheduler started (expiration_scan every 4h, impersonation_purge every 30m)"
    )


def stop_scheduler():
    global _scheduler
    if _scheduler:
        _scheduler.shutdown(wait=False)
        _scheduler = None
