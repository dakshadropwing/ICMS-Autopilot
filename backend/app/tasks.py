import logging
import datetime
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


@celery_app.task(name="billing.send_quota_warning", bind=True, max_retries=3, default_retry_delay=10)
def task_send_quota_warning(self, tenant_id: int, threshold_pct: int, current_count: int, max_count: int):
    """Notify tenant admins asynchronously when shipment quota crosses 80%, 95%, or 100%."""
    logger.info("Celery executing task_send_quota_warning for tenant %s (threshold %s%%)", tenant_id, threshold_pct)
    try:
        from app.database import SessionLocal
        from app.models.user import User
        from app.models.tenant import Tenant
        from app.services.email_service import send_email

        db = SessionLocal()
        try:
            tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
            if not tenant:
                return
            admins = db.query(User).filter(
                User.tenant_id == tenant_id,
                User.role.in_(["admin", "superadmin"]),
                User.is_active == True,
            ).all()

            subject = f"⚠️ [Action Required] Monthly Shipment Quota Alert: {threshold_pct}% Reached"
            body = (
                f"Hello {tenant.company_name} Admin,\n\n"
                f"Your organization has utilized {current_count} of your {max_count} allocated monthly shipments "
                f"({threshold_pct}% of your quota).\n\n"
            )
            if threshold_pct >= 100:
                body += "Your plan quota is fully exhausted. New shipment bookings will be blocked until your plan is upgraded or next month's billing cycle begins.\n\n"
            else:
                body += "To ensure uninterrupted bookings and tracking for your customers, consider upgrading your SaaS subscription tier.\n\n"
            body += "Best regards,\nUniEx SaaS Operations Team"

            for adm in admins:
                if adm.email:
                    send_email(
                        to=adm.email,
                        subject=subject,
                        text=body,
                        tenant_id=tenant_id,
                    )
        finally:
            db.close()
    except Exception as exc:
        logger.error("Error executing task_send_quota_warning for tenant %s: %s", tenant_id, exc)
        raise self.retry(exc=exc)


@celery_app.task(name="domains.check_pending_ssl", bind=True, max_retries=2, default_retry_delay=30)
def task_check_all_pending_ssl(self):
    """Periodic task: probes TLS status for verified custom domains in provisioning/pending status."""
    logger.info("Celery executing task_check_all_pending_ssl")
    from app.database import SessionLocal
    from app.models.tenant import TenantDomain
    from app.services.custom_domain_service import probe_tls_certificate

    db = SessionLocal()
    try:
        pending_domains = db.query(TenantDomain).filter(
            TenantDomain.is_verified == True,
            TenantDomain.ssl_status.in_(["pending", "provisioning"]),
        ).all()

        for d in pending_domains:
            res = probe_tls_certificate(d.domain)
            if res.get("valid"):
                logger.info("Custom domain %s SSL certificate active!", d.domain)
                d.ssl_status = "active"
                db.commit()
    except Exception as exc:
        logger.error("Error in task_check_all_pending_ssl: %s", exc)
    finally:
        db.close()


@celery_app.task(name="monitoring.send_ops_alert", bind=True, max_retries=2, default_retry_delay=10)
def task_send_ops_alert(self, endpoint: str, error_message: str):
    """Dispatches real-time P0 crash alert to Slack / Discord / Ops webhook."""
    import requests
    from app.core.config import settings
    webhook_url = getattr(settings, "ALERT_WEBHOOK_URL", None)
    if not webhook_url:
        return

    payload = {
        "text": f"🚨 *[P0 CRITICAL ALERT] UniEx Production Failure*\n*Endpoint:* `{endpoint}`\n*Error:* ```{error_message}```\n*Time:* {datetime.datetime.utcnow().isoformat()}Z"
    }
    try:
        requests.post(webhook_url, json=payload, timeout=5)
    except Exception as exc:
        logger.error("Failed to post ops alert webhook: %s", exc)
