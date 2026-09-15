"""Background scheduler for superadmin-backend's own maintenance tasks.

Runs inside this FastAPI process -- no separate worker needed at the current
deployment scale. Replace with Celery + Redis (or a dedicated worker process)
when horizontal scaling requires a single, coordinated job runner.

`Tenant` (and its subscription/expiry fields) is owned by this service's
database, so the subscription-expiration scan belongs here, not in the
monolith -- see `backend/app/core/scheduler.py`'s docstring for the other
half of that split.
"""
import logging

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.interval import IntervalTrigger

logger = logging.getLogger(__name__)
_scheduler: BackgroundScheduler | None = None


def _run_expiration_scan():
    from app.database import SessionLocal
    from app.services.superadmin_service import check_and_lock_expired_tenants

    db = SessionLocal()
    try:
        result = check_and_lock_expired_tenants(db)
        if result.get("locked_count"):
            logger.info(
                "Tenant expiration scan locked %s tenant(s)", result["locked_count"]
            )
    except Exception as exc:
        logger.error("Tenant expiration scan failed: %s", exc, exc_info=True)
    finally:
        db.close()


def _run_renewal_reminders():
    from app.database import SessionLocal
    from app.services.superadmin_service import send_scheduled_renewal_reminders

    db = SessionLocal()
    try:
        result = send_scheduled_renewal_reminders(db)
        if result.get("sent_count"):
            logger.info("Renewal reminders sent to %s tenant(s)", result["sent_count"])
    except Exception as exc:
        logger.error("Renewal reminder scan failed: %s", exc, exc_info=True)
    finally:
        db.close()


def start_scheduler():
    global _scheduler
    if _scheduler is not None:
        return
    _scheduler = BackgroundScheduler(daemon=True)
    # Scan for expired tenant subscriptions every 15 minutes. Idempotent --
    # each run only locks tenants still past their grace deadline that
    # haven't already been marked "expired".
    _scheduler.add_job(
        _run_expiration_scan,
        IntervalTrigger(minutes=15),
        id="tenant_expiration_scan",
        replace_existing=True,
        max_instances=1,
    )
    # Proactive T-7/T-1 renewal reminder emails, once a day -- day-granularity
    # decision, no need to check more often than that.
    _scheduler.add_job(
        _run_renewal_reminders,
        IntervalTrigger(hours=24),
        id="subscription_renewal_reminders",
        replace_existing=True,
        max_instances=1,
    )
    _scheduler.start()
    logger.info(
        "Background scheduler started (tenant_expiration_scan every 15m, "
        "subscription_renewal_reminders every 24h)"
    )


def stop_scheduler():
    global _scheduler
    if _scheduler:
        _scheduler.shutdown(wait=False)
        _scheduler = None
