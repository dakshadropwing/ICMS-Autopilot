"""Transactional email delivery — MSG91 primary, SMTP fallback.

All functions are fire-and-forget; callers should catch exceptions.
"""
import datetime
import json
import logging
import re
import smtplib
from email.message import EmailMessage
from typing import Optional

import httpx

from app.core.config import settings

_log = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# MSG91 delivery
# ---------------------------------------------------------------------------

def _send_via_msg91(template_id: str, to_email: str, variables: dict) -> bool:
    if not settings.MSG91_AUTH_KEY or not template_id:
        return False
    payload = {
        "template_id": template_id,
        "recipients": [{"to": [{"email": to_email}], "variables": variables}],
    }
    try:
        resp = httpx.post(
            "https://control.msg91.com/api/v5/email/send",
            headers={
                "authkey": settings.MSG91_AUTH_KEY,
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            json=payload,
            timeout=10.0,
        )
        resp.raise_for_status()
        return True
    except Exception:
        _log.exception("MSG91 send failed for %s", to_email)
        return False


# ---------------------------------------------------------------------------
# SMTP fallback
# ---------------------------------------------------------------------------

def _header_safe(value: str) -> str:
    """Collapse CR/LF (and other control chars) so a value cannot break out of its header."""
    return " ".join(re.sub(r"[\x00-\x1f\x7f]+", " ", str(value)).split())


def _send_via_smtp(to_email: str, subject: str, html_body: str) -> bool:
    if not settings.SMTP_HOST or not settings.SMTP_USER:
        return False
    try:
        # EmailMessage (modern policy) refuses header values containing CR/LF, and every value is
        # also stripped of them first, so subject/recipient text can never inject extra headers.
        msg = EmailMessage()
        msg["Subject"] = _header_safe(subject)
        msg["From"] = _header_safe(settings.SMTP_FROM)
        msg["To"] = _header_safe(to_email)
        msg.set_content(html_body, subtype="html")
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10.0) as server:
            server.ehlo()
            server.starttls()
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.send_message(msg)
        return True
    except Exception:
        _log.exception("SMTP send failed for %s", to_email)
        return False


# ---------------------------------------------------------------------------
# Public send helpers
# ---------------------------------------------------------------------------

def send_welcome_email(
    to_email: str,
    to_name: str,
    company_name: str,
    trial_end: datetime.datetime,
) -> None:
    variables = {
        "name": to_name,
        "company": company_name,
        "trial_end": trial_end.strftime("%d %B %Y"),
    }
    if not _send_via_msg91(settings.MSG91_TEMPLATE_ID_INVITE, to_email, variables):
        html = f"""
        <h2>Welcome to UniEx, {to_name}!</h2>
        <p>Your <strong>{company_name}</strong> trial account is ready.</p>
        <p>Your trial runs until <strong>{variables['trial_end']}</strong>.</p>
        <p>Log in at your portal to get started.</p>
        """
        _send_via_smtp(to_email, f"Welcome to UniEx — {company_name} trial started", html)


def send_renewal_reminder(
    to_email: str,
    to_name: str,
    company_name: str,
    days_left: int,
    renewal_url: str,
) -> None:
    variables = {
        "name": to_name,
        "company": company_name,
        "days_left": str(days_left),
        "renewal_url": renewal_url,
    }
    if not _send_via_msg91(settings.MSG91_TEMPLATE_ID_REMINDER, to_email, variables):
        html = f"""
        <h2>Subscription expiring in {days_left} days</h2>
        <p>Hi {to_name}, your <strong>{company_name}</strong> subscription expires in
        <strong>{days_left} days</strong>.</p>
        <p><a href="{renewal_url}">Renew now</a> to avoid interruption.</p>
        """
        _send_via_smtp(to_email, f"Action required: {company_name} subscription expiring soon", html)


def send_kyc_status_email(
    to_email: str,
    to_name: str,
    status: str,
    reason: Optional[str] = None,
) -> None:
    label = "approved" if status == "approved" else "rejected"
    variables = {"name": to_name, "status": label, "reason": reason or ""}
    if not _send_via_msg91(settings.MSG91_TEMPLATE_ID_KYC, to_email, variables):
        html = f"""
        <h2>KYC document {label}</h2>
        <p>Hi {to_name}, your KYC document has been <strong>{label}</strong>.</p>
        {f'<p>Reason: {reason}</p>' if reason else ''}
        """
        _send_via_smtp(to_email, f"KYC document {label}", html)


def send_tenant_suspended_email(to_email: str, to_name: str, company_name: str, reason: str) -> None:
    html = f"""
    <h2>Account suspended</h2>
    <p>Hi {to_name}, your <strong>{company_name}</strong> account has been suspended.</p>
    <p>Reason: {reason}</p>
    <p>Please contact support to reactivate.</p>
    """
    _send_via_smtp(to_email, f"{company_name} account suspended", html)


def send_operational_email(to_email: str, subject: str, html_body: str) -> bool:
    """Internal operational alert (not a provider template). Uses SMTP; False when unconfigured."""
    return _send_via_smtp(to_email, subject, html_body)
