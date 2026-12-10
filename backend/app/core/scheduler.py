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


def _run_with_leader_lock(job_id: str, ttl_seconds: int, fn):
    """Ensure only one worker executes a periodic job when Redis is configured."""
    from app.core.config import settings
    if (getattr(settings, "REDIS_URL", "") or "").strip():
        from app.core import redis_state
        if not redis_state.acquire_lock(f"icms:scheduler:leader:{job_id}", ttl_seconds=ttl_seconds):
            logger.debug("Skipping scheduled job %s: another worker holds leader lock.", job_id)
            return None
    return fn()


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


def _run_marketing_campaign_dispatch():
    import datetime
    from app.database import SessionLocal
    from app.core.tenant import has_tenant_feature
    from app.models.marketing_campaign import MarketingCampaign
    from app.services.marketing_campaign_service import send_campaign_batch
    db = SessionLocal()
    try:
        now = datetime.datetime.utcnow()
        due = (
            db.query(MarketingCampaign)
            .filter(MarketingCampaign.status.in_(("approved", "sending")))
            .all()
        )
        for campaign in due:
            if campaign.scheduled_at and campaign.scheduled_at > now:
                continue
            if not has_tenant_feature(db, campaign.tenant_id, "ai_growth_crm"):
                logger.debug("Skipping marketing campaign dispatch for tenant=%s: ai_growth_crm disabled.", campaign.tenant_id)
                continue
            try:
                send_campaign_batch(db, tenant_id=campaign.tenant_id, campaign_id=campaign.id, batch_size=20)
            except Exception as exc:
                logger.error("Marketing campaign dispatch failed (campaign=%s): %s", campaign.id, exc)
    except Exception as exc:
        logger.error("Marketing campaign dispatch poll failed: %s", exc)
    finally:
        db.close()


def _run_stale_conversation_reclaim():
    from app.database import SessionLocal
    from app.core.tenant import has_tenant_feature
    from app.services.ai_conversation_takeover_service import reclaim_stale_assignments
    db = SessionLocal()
    try:
        result = reclaim_stale_assignments(
            db,
            tenant_enabled_fn=lambda tid: has_tenant_feature(db, tid, "ai_customer_concierge"),
        )
        if result.get("reclaimed_count", 0) > 0:
            logger.info("Stale conversation reclaim: %s", result)
    except Exception as exc:
        logger.error("Stale conversation reclaim failed: %s", exc)
    finally:
        db.close()


def _run_retention_assessment():
    from app.database import SessionLocal
    from app.core.tenant import has_tenant_feature
    from app.models.shipment import Shipment
    from app.services.retention_service import run_daily_retention_scan
    db = SessionLocal()
    try:
        tenant_ids = [row[0] for row in db.query(Shipment.tenant_id).distinct().all()]
        for tenant_id in tenant_ids:
            if not has_tenant_feature(db, tenant_id, "ai_growth_crm"):
                logger.debug("Skipping retention scan for tenant=%s: ai_growth_crm disabled.", tenant_id)
                continue
            try:
                result = run_daily_retention_scan(db, tenant_id=tenant_id)
                if result.get("assessed", 0) > 0:
                    logger.info("Retention scan tenant=%s: %s", tenant_id, result)
            except Exception as exc:
                logger.error("Retention scan failed for tenant=%s: %s", tenant_id, exc)
    except Exception as exc:
        logger.error("Retention scan poll failed: %s", exc)
    finally:
        db.close()


def _run_quotation_followup_scan():
    from app.database import SessionLocal
    from app.core.tenant import has_tenant_feature
    from app.models.crm import CRMQuotation
    from app.services.quotation_followup_service import run_scheduled_quotation_followups
    db = SessionLocal()
    try:
        tenant_ids = [
            row[0]
            for row in (
                db.query(CRMQuotation.tenant_id)
                .filter(CRMQuotation.status.in_(["sent", "requested"]))
                .distinct()
                .all()
            )
        ]
        for tenant_id in tenant_ids:
            if not has_tenant_feature(db, tenant_id, "ai_growth_crm"):
                logger.debug("Skipping quotation follow-up scan for tenant=%s: ai_growth_crm disabled.", tenant_id)
                continue
            try:
                result = run_scheduled_quotation_followups(db, tenant_id=tenant_id, user_id=None)
                if result.get("followups_created", 0) or result.get("quotes_expired", 0):
                    logger.info(
                        "Quotation follow-up scan tenant=%s: %s",
                        tenant_id,
                        {k: v for k, v in result.items() if k != "send_outcomes"},
                    )
            except Exception as exc:
                logger.error("Quotation follow-up scan failed for tenant=%s: %s", tenant_id, exc)
    except Exception as exc:
        logger.error("Quotation follow-up scan poll failed: %s", exc)
    finally:
        db.close()


def start_scheduler():
    global _scheduler
    if _scheduler is not None:
        return
    from app.core.config import settings as _settings
    if not getattr(_settings, "ENABLE_IN_PROCESS_SCHEDULER", True):
        logger.info("In-process APScheduler disabled via ENABLE_IN_PROCESS_SCHEDULER=false (Celery Beat owns schedules).")
        return
    _scheduler = BackgroundScheduler(daemon=True)
    # Purge expired impersonation codes every 30 minutes
    _scheduler.add_job(
        lambda: _run_with_leader_lock("impersonation_purge", 1500, _run_impersonation_purge),
        IntervalTrigger(minutes=30),
        id="impersonation_purge",
        replace_existing=True,
    )
    # Poll carrier APIs for active shipment tracking updates every 15 minutes
    _scheduler.add_job(
        lambda: _run_with_leader_lock("carrier_tracking_poll", 780, _run_carrier_tracking_poll),
        IntervalTrigger(minutes=15),
        id="carrier_tracking_poll",
        replace_existing=True,
    )
    # Alert admins about shipments with no hub and no pickup executive every 15 minutes
    _scheduler.add_job(
        lambda: _run_with_leader_lock("unassigned_shipment_scan", 780, _run_unassigned_shipment_scan),
        IntervalTrigger(minutes=15),
        id="unassigned_shipment_scan",
        replace_existing=True,
    )
    _scheduler.add_job(
        lambda: _run_with_leader_lock("marketing_campaign_dispatch", 90, _run_marketing_campaign_dispatch),
        IntervalTrigger(minutes=2),
        id="marketing_campaign_dispatch",
        replace_existing=True,
    )
    _scheduler.add_job(
        lambda: _run_with_leader_lock("retention_assessment_scan", 43200, _run_retention_assessment),
        IntervalTrigger(hours=24),
        id="retention_assessment_scan",
        replace_existing=True,
    )
    _scheduler.add_job(
        lambda: _run_with_leader_lock(
            "quotation_followup_scan",
            max(60, int(_settings.QUOTATION_FOLLOWUP_SCAN_INTERVAL_MINUTES) * 50),
            _run_quotation_followup_scan,
        ),
        IntervalTrigger(minutes=_settings.QUOTATION_FOLLOWUP_SCAN_INTERVAL_MINUTES),
        id="quotation_followup_scan",
        replace_existing=True,
    )
    _scheduler.add_job(
        lambda: _run_with_leader_lock("stale_conversation_reclaim", 480, _run_stale_conversation_reclaim),
        IntervalTrigger(minutes=10),
        id="stale_conversation_reclaim",
        replace_existing=True,
    )
    _scheduler.start()
    logger.info(
        "Background scheduler started (impersonation_purge every 30m, "
        "carrier_tracking_poll every 15m, unassigned_shipment_scan every 15m, "
        "marketing_campaign_dispatch every 2m, retention_assessment_scan every 24h, "
        "quotation_followup_scan every %sm, stale_conversation_reclaim every 10m)",
        _settings.QUOTATION_FOLLOWUP_SCAN_INTERVAL_MINUTES,
    )


def stop_scheduler():
    global _scheduler
    if _scheduler:
        _scheduler.shutdown(wait=False)
        _scheduler = None
