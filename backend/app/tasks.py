import logging
from app.core.celery_app import celery_app

logger = logging.getLogger("icms.tasks")


@celery_app.task(name="notifications.send_whatsapp", bind=True, max_retries=3, default_retry_delay=10)
def task_send_whatsapp(self, to: str, message: str):
    """Asynchronous WhatsApp / SMS branded notification dispatch."""
    logger.info("Celery executing send_whatsapp to %s", to)
    try:
        from app.services.notification_service import _send_branded_notification
        _send_branded_notification(to, message)
    except Exception as exc:
        logger.error("Error executing task_send_whatsapp to %s: %s", to, exc)
        raise self.retry(exc=exc)


@celery_app.task(name="notifications.send_sms", bind=True, max_retries=3, default_retry_delay=10)
def task_send_sms(self, to: str, message: str, otp_code: str = None):
    """Asynchronous SMS dispatch."""
    logger.info("Celery executing send_sms to %s", to)
    try:
        from app.services.notification_service import send_sms
        send_sms(to, message, otp_code=otp_code)
    except Exception as exc:
        logger.error("Error executing task_send_sms to %s: %s", to, exc)
        raise self.retry(exc=exc)


@celery_app.task(name="notifications.send_email", bind=True, max_retries=3, default_retry_delay=15)
def task_send_email(self, to: str, subject: str, html: str = "", text: str = "", tenant_id: int = None):
    """Asynchronous SMTP email dispatch."""
    logger.info("Celery executing send_email to %s (%s)", to, subject)
    try:
        from app.services.email_service import _send_sync
        _send_sync(to, subject, html, text, tenant_id=tenant_id)
    except Exception as exc:
        logger.error("Error executing task_send_email to %s: %s", to, exc)
        raise self.retry(exc=exc)
