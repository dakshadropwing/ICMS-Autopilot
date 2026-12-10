import os
from celery import Celery
from app.core.config import settings

celery_app = Celery(
    "uniex_worker",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
    include=["app.tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_time_limit=3600,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    broker_connection_retry_on_startup=True,
    beat_schedule={
        "domains-check-pending-ssl": {
            "task": "domains.check_pending_ssl",
            "schedule": 900.0,
        },
        "carrier-poll-active-shipments": {
            "task": "tracking.poll_active_shipments",
            "schedule": 900.0,
        },
        "impersonation-purge-expired": {
            "task": "maintenance.purge_expired_impersonation",
            "schedule": 1800.0,
        },
        "quotation-followup-scan": {
            "task": "quotations.run_followup_scan",
            "schedule": 900.0,
        },
        "scheduler-heartbeat": {
            "task": "health.beat_heartbeat",
            "schedule": 60.0,
        },
        "unassigned-shipment-scan": {
            "task": "operations.unassigned_shipment_scan",
            "schedule": 900.0,
        },
        "marketing-campaign-dispatch": {
            "task": "marketing.campaign_dispatch",
            "schedule": 120.0,
        },
        "retention-daily-assessment": {
            "task": "retention.daily_assessment",
            "schedule": 86400.0,
        },
        "ai-stale-conversation-reclaim": {
            "task": "ai.stale_conversation_reclaim",
            "schedule": 600.0,
        },
    },
)
