import logging
from app.core.celery_app import celery_app
from app.services.notification_service import (
    send_twilio_whatsapp_sync,
    send_sms_sync,
    send_email_sync,
)

logger = logging.getLogger(__name__)

@celery_app.task(name="notifications.send_whatsapp")
def task_send_whatsapp(to: str, message: str):
    logger.info(f"Celery executing send_whatsapp to {to}")
    send_twilio_whatsapp_sync(to, message)

@celery_app.task(name="notifications.send_sms")
def task_send_sms(to: str, message: str, template_id: str = None):
    logger.info(f"Celery executing send_sms to {to}")
    send_sms_sync(to, message, template_id)

@celery_app.task(name="notifications.send_email")
def task_send_email(to: str, subject: str, body: str, is_html: bool = False, attachments: list = None):
    logger.info(f"Celery executing send_email to {to}")
    send_email_sync(to, subject, body, is_html, attachments)

