"""
Email notification service — UniEx.

Uses Python stdlib smtplib + Hostinger SMTP.
All functions are no-ops when EMAIL_ENABLED=false.

Configure via .env:
    EMAIL_ENABLED=true
    EMAIL_HOST=smtp.hostinger.com
    EMAIL_PORT=587
    EMAIL_USER=test.fenixa@dropwinggroups.com
    EMAIL_PASS=<password>
    EMAIL_FROM=UniEx Shipping <test.fenixa@dropwinggroups.com>
"""

import html as _html
import smtplib
import traceback
from urllib.parse import quote as _urlquote
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from concurrent.futures import ThreadPoolExecutor
from typing import Optional, Dict, Any, Tuple
import logging
from app.core.config import settings

logger = logging.getLogger("icms.email")
_executor = ThreadPoolExecutor(max_workers=5, thread_name_prefix="uniex_email_worker")


def _run_in_background(fn, *args, **kwargs):
    """Dispatch email task asynchronously so API requests return instantly."""
    _executor.submit(fn, *args, **kwargs)


# ── Low-level SMTP send ──────────────────────────────────────────────────────

def _send_sync(to: str, subject: str, html: str, text: str, tenant_id: Optional[int] = None) -> None:
    """Low-level synchronous SMTP sender with dynamic per-tenant override support."""
    if not getattr(settings, "EMAIL_ENABLED", False):
        logger.info(f"[EMAIL DISABLED] Would send email to {to}: {subject}")
        return

    smtp_host = settings.EMAIL_HOST
    smtp_port = settings.EMAIL_PORT
    smtp_user = settings.EMAIL_USER
    smtp_pass = settings.EMAIL_PASS
    smtp_from = settings.EMAIL_FROM

    # Check for tenant-specific SMTP override
    if tenant_id:
        try:
            from app.core.deps import get_db
            from app.models.tenant import TenantIntegrationOverride
            import json as _json

            db_gen = get_db()
            db_session = next(db_gen)
            override = db_session.query(TenantIntegrationOverride).filter(
                TenantIntegrationOverride.tenant_id == tenant_id,
                TenantIntegrationOverride.provider_code == "smtp",
                TenantIntegrationOverride.is_enabled == True,
            ).first()

            if override and override.credentials_json:
                creds = _json.loads(override.credentials_json)
                if creds.get("host") and creds.get("user") and creds.get("pass"):
                    smtp_host = creds["host"]
                    smtp_port = int(creds.get("port", 587))
                    smtp_user = creds["user"]
                    smtp_pass = creds["pass"]
                    from_name = creds.get("from_name") or "Shipping Notifications"
                    from_email = creds.get("from_email") or creds["user"]
                    smtp_from = f"{from_name} <{from_email}>"
        except Exception as exc:
            logger.warning("Could not load tenant SMTP override for tenant %s: %s", tenant_id, exc)

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"]    = smtp_from
    msg["To"]      = to
    msg.attach(MIMEText(text, "plain"))
    msg.attach(MIMEText(html, "html"))

    try:
        with smtplib.SMTP(smtp_host, smtp_port, timeout=10) as smtp:
            smtp.ehlo()
            smtp.starttls()
            smtp.ehlo()
            smtp.login(smtp_user, smtp_pass)
            smtp.sendmail(smtp_from, [to], msg.as_string())
            logger.info(f"Email sent successfully to {to}: {subject} (via {smtp_host})")
    except Exception as e:
        logger.warning(f"Failed to send email to {to}: {e}")


def _send(to: str, subject: str, html: str, text: str, tenant_id: Optional[int] = None) -> None:
    """Dispatches SMTP send asynchronously in background threadpool."""
    _run_in_background(_send_sync, to, subject, html, text, tenant_id)


def test_smtp_connection(host: str, port: int, user: str, password: str, from_email: str, test_to: str) -> tuple[bool, str]:
    """Test custom SMTP credentials by connecting, authenticating, and sending a probe email."""
    probe_msg = MIMEText(
        "This is an automated test message from your UniEx Logistics SaaS console.\n\n"
        "If you received this email, your custom SMTP gateway configuration is working correctly.",
        "plain",
    )
    probe_msg["Subject"] = "UniEx Custom SMTP Verification Test"
    probe_msg["From"] = from_email
    probe_msg["To"] = test_to

    try:
        with smtplib.SMTP(host, port, timeout=12) as smtp:
            smtp.ehlo()
            smtp.starttls()
            smtp.ehlo()
            smtp.login(user, password)
            smtp.sendmail(from_email, [test_to], probe_msg.as_string())
        return True, "SMTP connection established and test email delivered successfully."
    except Exception as exc:
        logger.warning("SMTP test connection failed: %s", exc)
        return False, str(exc)


# ── Shared design system ─────────────────────────────────────────────────────

_CSS = """
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<style>
:root { color-scheme: light only; supported-color-schemes: light only; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { background: #f4f6f9; font-family: 'Helvetica Neue', Arial, sans-serif; color: #1a202c; }
.wrap { max-width: 580px; margin: 40px auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 4px; overflow: hidden; }
.top-bar { background: #1d4ed8; height: 4px; }
.header { padding: 28px 36px 20px; border-bottom: 1px solid #e2e8f0; }
.logo { font-size: 18px; font-weight: 700; color: #1d4ed8; letter-spacing: -0.5px; }
.logo span { color: #64748b; font-weight: 400; font-size: 13px; margin-left: 8px; }
.body { padding: 28px 36px; }
.greeting { font-size: 15px; color: #1a202c; margin-bottom: 16px; }
.info-table { width: 100%; border-collapse: collapse; margin: 20px 0; }
.info-table tr { border-bottom: 1px solid #f1f5f9; }
.info-table tr:last-child { border-bottom: none; }
.info-table td { padding: 10px 0; font-size: 13px; vertical-align: top; }
.info-table .lbl { color: #64748b; width: 40%; font-weight: 500; }
.info-table .val { color: #0f172a; font-weight: 600; }
.badge { display: inline-block; background: #eff6ff; color: #1d4ed8; padding: 3px 10px; border-radius: 2px; font-size: 12px; font-weight: 700; letter-spacing: 0.03em; text-transform: uppercase; }
.badge.green { background: #f0fdf4; color: #15803d; }
.badge.amber { background: #fffbeb; color: #92400e; }
.badge.red   { background: #fef2f2; color: #b91c1c; }
.cta { display: inline-block; margin-top: 20px; padding: 11px 24px; background: #1d4ed8; color: #ffffff; border-radius: 3px; text-decoration: none; font-size: 13px; font-weight: 600; }
.note { margin-top: 16px; font-size: 12px; color: #94a3b8; line-height: 1.6; }
.footer { padding: 16px 36px; background: #f8fafc; border-top: 1px solid #e2e8f0; font-size: 11px; color: #94a3b8; text-align: center; line-height: 1.6; }
.otp-box { text-align: center; margin: 28px 0; padding: 20px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 3px; }
.otp-code { font-size: 40px; font-weight: 800; letter-spacing: 12px; color: #1d4ed8; font-family: 'Courier New', monospace; }
</style>
"""

_FOOTER = """
<div class="footer">
  UniEx International Shipping &nbsp;·&nbsp; support@uniex.in<br>
  This is an automated message. Please do not reply to this email.
</div>
"""

STATUS_HUMAN = {
    "pending":           "Pending",
    "booked":            "Booking Confirmed",
    "confirmed":         "Pickup Scheduled",
    "assigned":          "Courier Assigned",
    "picked_up":         "Picked Up",
    "dispatched":        "Dispatched",
    "in_transit":        "In Transit",
    "out_for_delivery":  "Out for Delivery",
    "delivered":         "Delivered",
    "cancelled":         "Cancelled",
}

PORTAL_URL = (settings.FRONTEND_URL or "http://localhost:3000").rstrip("/")


# ── Readable, client-proof layout (all styles inline, light only) ────────────
# Mail apps drop <style> blocks or auto-invert colours in dark mode, which turned the
# older class-based template black. Inline styles + bgcolor attributes survive both.

def _esc(v) -> str:
    return _html.escape(str(v if v is not None else ""), quote=True)


def tracking_url(booking_number: str) -> str:
    """Public tracking page for a shipment: opens the result directly, no sign-in."""
    return f"{PORTAL_URL}/track?q={_urlquote(str(booking_number), safe='')}"


_FONT = "-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif"


def _email_shell(*, preheader: str, badge_text: str, badge_bg: str, badge_fg: str, heading: str,
                 intro_html: str, highlight_label: str, highlight_value: str,
                 rows: "list[tuple[str, str]]", cta_label: str, cta_url: str, extra_html: str = "",
                 note: str = "") -> str:
    row_html = "".join(
        f'<tr><td style="padding:12px 0;border-top:1px solid #e5e7eb;font-size:14px;color:#4b5563;width:42%;'
        f'vertical-align:top;font-family:{_FONT};">{_esc(k)}</td>'
        f'<td style="padding:12px 0;border-top:1px solid #e5e7eb;font-size:15px;color:#111827;font-weight:600;'
        f'vertical-align:top;font-family:{_FONT};">{v}</td></tr>'
        for k, v in rows
    )
    note_html = (f'<p style="margin:20px 0 0;font-size:13px;line-height:1.6;color:#6b7280;font-family:{_FONT};">{note}</p>'
                 if note else "")
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only">
<title>{_esc(heading)}</title></head>
<body style="margin:0;padding:0;background-color:#f3f4f6;" bgcolor="#f3f4f6">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#f3f4f6;">{_esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f3f4f6" style="background-color:#f3f4f6;">
<tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff"
         style="width:100%;max-width:600px;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:12px;">
    <tr><td style="padding:24px 32px 0;font-family:{_FONT};">
      <span style="font-size:20px;font-weight:800;color:#1d4ed8;letter-spacing:-0.3px;">UniEx</span>
      <span style="font-size:13px;color:#6b7280;margin-left:8px;">International Shipping</span>
    </td></tr>
    <tr><td style="padding:24px 32px 8px;font-family:{_FONT};">
      <span style="display:inline-block;padding:5px 12px;border-radius:999px;background-color:{badge_bg};color:{badge_fg};font-size:12px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;">{_esc(badge_text)}</span>
      <h1 style="margin:14px 0 8px;font-size:26px;line-height:1.25;color:#111827;font-weight:800;">{_esc(heading)}</h1>
      <p style="margin:0;font-size:15px;line-height:1.6;color:#374151;">{intro_html}</p>
    </td></tr>
    <tr><td style="padding:16px 32px 0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eff6ff"
             style="background-color:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;">
        <tr><td style="padding:16px 20px;font-family:{_FONT};">
          <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#1e40af;">{_esc(highlight_label)}</div>
          <div style="margin-top:4px;font-size:24px;font-weight:800;color:#111827;letter-spacing:0.5px;word-break:break-all;">{_esc(highlight_value)}</div>
        </td></tr>
      </table>
    </td></tr>
    <tr><td style="padding:8px 32px 0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;">{row_html}</table>
    </td></tr>
    <tr><td align="left" style="padding:24px 32px 0;font-family:{_FONT};">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td bgcolor="#1d4ed8" style="background-color:#1d4ed8;border-radius:8px;">
          <a href="{_esc(cta_url)}" target="_blank"
             style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;font-family:{_FONT};">{_esc(cta_label)}</a>
        </td></tr></table>
      <p style="margin:14px 0 0;font-size:12px;line-height:1.6;color:#6b7280;">Button not working? Copy this link into your browser:<br>
        <a href="{_esc(cta_url)}" style="color:#1d4ed8;word-break:break-all;">{_esc(cta_url)}</a></p>
      {extra_html}{note_html}
    </td></tr>
    <tr><td style="padding:28px 32px 24px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="border-top:1px solid #e5e7eb;padding-top:16px;font-size:12px;line-height:1.6;color:#6b7280;font-family:{_FONT};">
          UniEx International Shipping &nbsp;·&nbsp; support@uniex.in<br>This is an automated message, please do not reply to it.
        </td></tr></table>
    </td></tr>
  </table>
</td></tr></table>
</body></html>"""


# ── 1. Booking confirmation ──────────────────────────────────────────────────

def send_booking_confirmation(
    to_email: str,
    customer_name: str,
    booking_number: str,
    receiver_name: str,
    receiver_country: str,
    courier_name: str | None,
    estimated_days: str | None,
    total_price: float | None,
    pickup_date: str | None,
    tenant_id: int | None = None,
) -> None:
    if not settings.EMAIL_ENABLED:
        return

    price_str   = f"₹{total_price:,.2f}" if total_price else "TBD"
    courier_str = courier_name or "To be assigned"
    eta_str     = estimated_days or "3–7 business days"
    pickup_str  = pickup_date or "To be scheduled"

    subject = f"Booking Confirmed — {booking_number}"
    track_url = tracking_url(booking_number)
    html = _email_shell(
        preheader=f"Booking {booking_number} is confirmed. Track it any time, no sign-in needed.",
        badge_text="Confirmed", badge_bg="#dcfce7", badge_fg="#166534",
        heading="Your booking is confirmed",
        intro_html=f"Hi <strong>{_esc(customer_name)}</strong>, your shipment has been booked successfully. We will keep you posted at every stage.",
        highlight_label="Booking number", highlight_value=booking_number,
        rows=[
            ("Delivering to", f"{_esc(receiver_name)}, {_esc(receiver_country)}"),
            ("Courier", _esc(courier_str)),
            ("Estimated delivery", _esc(eta_str)),
            ("Pickup date", _esc(pickup_str)),
            ("Amount", _esc(price_str)),
        ],
        cta_label="Track shipment", cta_url=track_url,
        note="Questions? Write to support@uniex.in and quote your booking number.",
    )

    text = (
        f"Booking Confirmed — {booking_number}\n\n"
        f"Hi {customer_name},\n\n"
        f"Your shipment has been booked.\n"
        f"Booking: {booking_number}\n"
        f"To: {receiver_name}, {receiver_country}\n"
        f"Courier: {courier_str} | ETA: {eta_str}\n"
        f"Pickup: {pickup_str} | Amount: {price_str}\n\n"
        f"Track at: {track_url}\n"
    )
    try:
        _send(to_email, subject, html, text)
    except Exception:
        traceback.print_exc()


# ── 2. Status update ────────────────────────────────────────────────────────

def send_status_update(
    to_email: str,
    customer_name: str,
    booking_number: str,
    new_status: str,
    receiver_name: str,
    receiver_country: str,
) -> None:
    if not settings.EMAIL_ENABLED:
        return

    human = STATUS_HUMAN.get(new_status, new_status.replace("_", " ").title())
    badge_cls = "green" if new_status == "delivered" else "amber" if new_status in ("picked_up", "in_transit", "out_for_delivery") else ""
    subject = f"Shipment Update: {human} — {booking_number}"

    support_section = ""
    if new_status == "cancelled":
        support_url = f"{PORTAL_URL}/dashboard/support"
        support_section = f"""
    <div style="margin-top:20px;padding:16px;background:#fef9ec;border:1px solid #fcd34d;border-radius:8px;">
      <p style="font-size:13px;color:#92400e;margin:0 0 8px 0;font-weight:700;">Need help with your shipment?</p>
      <p style="font-size:12px;color:#78350f;margin:0 0 12px 0;">Our support team is ready to assist you. Start a live chat and we'll get back to you right away.</p>
      <a href="{support_url}" style="display:inline-block;padding:10px 20px;background:#1e40af;color:#fff;border-radius:6px;font-size:12px;font-weight:700;text-decoration:none;">💬 Get Support</a>
    </div>"""

    track_url = tracking_url(booking_number)
    colours = {"delivered": ("#dcfce7", "#166534"), "cancelled": ("#fee2e2", "#991b1b")}
    bg, fg = colours.get(new_status, ("#fef3c7", "#92400e") if badge_cls == "amber" else ("#dbeafe", "#1e40af"))
    html = _email_shell(
        preheader=f"{human}: booking {booking_number}",
        badge_text=human, badge_bg=bg, badge_fg=fg,
        heading="Your shipment status changed",
        intro_html=f"Hi <strong>{_esc(customer_name)}</strong>, here is the latest on your shipment.",
        highlight_label="Booking number", highlight_value=booking_number,
        rows=[("Current status", _esc(human)), ("Destination", f"{_esc(receiver_name)}, {_esc(receiver_country)}")],
        cta_label="Track shipment", cta_url=track_url, extra_html=support_section,
    )

    text = (
        f"Shipment Update — {booking_number}\n\n"
        f"Hi {customer_name},\n"
        f"Status: {human}\n"
        f"Destination: {receiver_name}, {receiver_country}\n\n"
        f"Track at: {tracking_url(booking_number)}\n"
    )
    try:
        _send(to_email, subject, html, text)
    except Exception:
        traceback.print_exc()


# ── 3. Email OTP ────────────────────────────────────────────────────────────

def send_suspicious_login_alert(to_email: str, full_name: str, device: str, ip: str, when) -> bool:
    """Email a new-device sign-in alert. Returns True only when the email was handed to SMTP."""
    if not settings.EMAIL_ENABLED or not to_email:
        return False
    when_text = when.strftime("%d %b %Y, %H:%M UTC")
    subject = "New sign-in to your UniEx account"
    html = f"""<!DOCTYPE html><html><head>{_CSS}</head><body>
<div class="wrap">
  <div class="top-bar"></div>
  <div class="header"><div class="logo">UniEx <span>International Shipping</span></div></div>
  <div class="body">
    <p class="greeting">New sign-in detected</p>
    <p style="font-size:13px;color:#475569;">Hello {full_name or 'there'}, your account was signed in from a device we have not seen before.</p>
    <p style="font-size:13px;color:#475569;">Device: <strong>{device}</strong><br>Address: <strong>{ip}</strong><br>Time: <strong>{when_text}</strong></p>
    <p class="note">If this was not you, sign out of all devices in Settings and change your password.</p>
  </div>
  {_FOOTER}
</div></body></html>"""
    text = (
        f"New sign-in detected. Device: {device}. Address: {ip}. Time: {when_text}.\n"
        "If this was not you, sign out of all devices in Settings and change your password.\n"
    )
    try:
        _send(to_email, subject, html, text)
        return True
    except Exception:
        traceback.print_exc()
        return False


def send_otp(to_email: str, code: str) -> None:
    if not settings.EMAIL_ENABLED:
        return

    subject = f"Your UniEx verification code: {code}"
    html = f"""<!DOCTYPE html><html><head>{_CSS}</head><body>
<div class="wrap">
  <div class="top-bar"></div>
  <div class="header"><div class="logo">UniEx <span>International Shipping</span></div></div>
  <div class="body">
    <p class="greeting">Email Verification</p>
    <p style="font-size:13px;color:#475569;margin-bottom:4px;">Use the code below to verify your email address.</p>
    <div class="otp-box">
      <div class="otp-code">{code}</div>
    </div>
    <p class="note">This code expires in <strong>5 minutes</strong>. Do not share it with anyone.<br>
    If you did not request this, you can safely ignore this email.</p>
  </div>
  {_FOOTER}
</div></body></html>"""

    text = (
        f"Your UniEx verification code: {code}\n\n"
        f"This code expires in 5 minutes.\n"
        f"Do not share it with anyone.\n"
    )
    try:
        _send(to_email, subject, html, text)
    except Exception:
        traceback.print_exc()


# ── 4. Payment confirmation ──────────────────────────────────────────────────

def send_payment_confirmation(
    to_email: str,
    customer_name: str,
    booking_number: str,
    payment_id: str,
    amount: float,
) -> None:
    if not settings.EMAIL_ENABLED:
        return

    amount_str = f"₹{amount:,.2f}"
    subject = f"Payment Confirmed — {booking_number}"
    html = _email_shell(
        preheader=f"We received {amount_str} for booking {booking_number}.",
        badge_text="Paid", badge_bg="#dcfce7", badge_fg="#166534",
        heading="Payment received",
        intro_html=f"Hi <strong>{_esc(customer_name)}</strong>, thank you. Your payment went through and your shipment will be picked up shortly.",
        highlight_label="Booking number", highlight_value=booking_number,
        rows=[("Payment ID", _esc(payment_id)), ("Amount paid", _esc(amount_str))],
        cta_label="Track shipment", cta_url=tracking_url(booking_number),
    )

    text = (
        f"Payment Confirmed — {booking_number}\n\n"
        f"Hi {customer_name},\n"
        f"Amount: {amount_str} | Payment ID: {payment_id}\n\n"
        f"Track at: {tracking_url(booking_number)}\n"
    )
    try:
        _send(to_email, subject, html, text)
    except Exception:
        traceback.print_exc()


# ── 5. Password reset ────────────────────────────────────────────────────────

def send_password_reset(to_email: str, reset_token: str, full_name: str = "") -> None:
    """Send a password reset link. Token is a 6-char alphanumeric code."""
    if not settings.EMAIL_ENABLED:
        return

    name_str  = full_name or "there"
    reset_url = f"{PORTAL_URL}/login?view=reset&email={to_email}&token={reset_token}"
    subject   = "Reset your UniEx password"

    html = f"""<!DOCTYPE html><html><head>{_CSS}</head><body>
<div class="wrap">
  <div class="top-bar"></div>
  <div class="header"><div class="logo">UniEx <span>International Shipping</span></div></div>
  <div class="body">
    <p class="greeting">Hi {name_str},</p>
    <p style="font-size:13px;color:#475569;margin-bottom:16px;">
      We received a request to reset your password. Use the code below, or click the button.
    </p>
    <div class="otp-box">
      <div style="font-size:11px;color:#64748b;font-weight:600;letter-spacing:0.05em;text-transform:uppercase;margin-bottom:8px;">Reset Code</div>
      <div class="otp-code" style="font-size:32px;letter-spacing:10px;">{reset_token}</div>
    </div>
    <a class="cta" href="{reset_url}">Reset Password</a>
    <p class="note">
      This link and code expire in <strong>15 minutes</strong>.<br>
      If you did not request a password reset, ignore this email — your account is safe.
    </p>
  </div>
  {_FOOTER}
</div></body></html>"""

    text = (
        f"Reset your UniEx password\n\n"
        f"Hi {name_str},\n\n"
        f"Your password reset code: {reset_token}\n"
        f"Or visit: {reset_url}\n\n"
        f"Expires in 15 minutes. If you did not request this, ignore this email.\n"
    )
    try:
        _send(to_email, subject, html, text)
    except Exception:
        traceback.print_exc()


# ── 6. Support ticket confirmation ──────────────────────────────────────────

def send_support_ticket_created(
    to_email: str,
    customer_name: str,
    ticket_number: str,
    subject_line: str,
    priority: str,
) -> None:
    if not settings.EMAIL_ENABLED:
        return

    priority_cls = "red" if priority == "critical" else "amber" if priority == "high" else ""
    subject = f"Support Ticket Created — {ticket_number}"
    html = f"""<!DOCTYPE html><html><head>{_CSS}</head><body>
<div class="wrap">
  <div class="top-bar"></div>
  <div class="header"><div class="logo">UniEx <span>International Shipping</span></div></div>
  <div class="body">
    <p class="greeting">Hi <strong>{customer_name}</strong>,</p>
    <p style="font-size:13px;color:#475569;margin-bottom:4px;">Your support request has been received.</p>
    <table class="info-table">
      <tr><td class="lbl">Ticket Number</td><td class="val">{ticket_number}</td></tr>
      <tr><td class="lbl">Subject</td><td class="val">{subject_line}</td></tr>
      <tr><td class="lbl">Priority</td><td class="val"><span class="badge {priority_cls}">{priority.title()}</span></td></tr>
      <tr><td class="lbl">Status</td><td class="val"><span class="badge">Open</span></td></tr>
    </table>
    <p style="font-size:13px;color:#475569;">
      Our team will respond within 24 hours for standard tickets, 4 hours for high/critical.
    </p>
    <a class="cta" href="{PORTAL_URL}/dashboard/support?ticket={ticket_number}">View Ticket</a>
  </div>
  {_FOOTER}
</div></body></html>"""

    text = (
        f"Support Ticket — {ticket_number}\n\n"
        f"Hi {customer_name},\n"
        f"Ticket: {ticket_number} | Subject: {subject_line} | Priority: {priority}\n\n"
        f"View at: {PORTAL_URL}/dashboard/support?ticket={ticket_number}\n"
    )
    try:
        _send(to_email, subject, html, text)
    except Exception:
        traceback.print_exc()


# ── 7. Staff reply on support ticket ────────────────────────────────────────

def send_support_reply_notification(
    to_email: str,
    customer_name: str,
    ticket_number: str,
    reply_preview: str,
) -> None:
    if not settings.EMAIL_ENABLED:
        return

    preview = reply_preview[:300] + ("…" if len(reply_preview) > 300 else "")
    ticket_url = f"{PORTAL_URL}/dashboard/support?ticket={ticket_number}"
    subject = f"We've replied to your support request — {ticket_number}"
    html = f"""<!DOCTYPE html><html><head>{_CSS}</head><body>
<div class="wrap">
  <div class="top-bar"></div>
  <div class="header"><div class="logo">UniEx <span>International Shipping</span></div></div>
  <div class="body">
    <p class="greeting">Hi <strong>{customer_name}</strong>,</p>
    <p style="font-size:13px;color:#475569;margin-bottom:20px;line-height:1.6;">
      Good news — our support team has responded to your request. Here's what they said:
    </p>

    <div style="border:1px solid #e2e8f0;border-radius:3px;overflow:hidden;margin-bottom:24px;">
      <div style="background:#f8fafc;border-bottom:1px solid #e2e8f0;padding:10px 16px;display:flex;align-items:center;gap:10px;">
        <span style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.06em;">Support Reply</span>
        <span style="margin-left:auto;" class="badge">{ticket_number}</span>
      </div>
      <div style="padding:16px;font-size:13px;color:#374151;line-height:1.7;white-space:pre-wrap;">{preview}</div>
    </div>

    <a class="cta" href="{ticket_url}">View Full Conversation</a>

    <p class="note">
      You can reply directly in the support portal. Our team is here to help.<br>
      If you believe this was resolved, no action is needed.
    </p>
  </div>
  {_FOOTER}
</div></body></html>"""

    text = (
        f"Support reply on ticket {ticket_number}\n"
        f"{'=' * 48}\n\n"
        f"Hi {customer_name},\n\n"
        f"Our support team has responded to your request:\n\n"
        f"{preview}\n\n"
        f"{'─' * 48}\n"
        f"View the full conversation: {ticket_url}\n"
    )
    try:
        _send(to_email, subject, html, text)
    except Exception:
        traceback.print_exc()


# ── 8. Admin alert for new contact inquiry / support ticket ─────────────────

def send_admin_contact_notification(
    ticket_number: str,
    submitter_name: str,
    submitter_email: str,
    submitter_phone: str | None,
    subject_line: str,
    message_content: str,
    source: str = "contact_form",
) -> None:
    """Send an immediate email notification to uniex@gmail.com when a message or ticket is submitted."""
    if not settings.EMAIL_ENABLED:
        logger.info(f"[EMAIL DISABLED] Would send admin contact notification for ticket {ticket_number}")
        return

    admin_to = getattr(settings, "ADMIN_NOTIFICATION_EMAIL", "uniex@gmail.com")
    source_label = "Contact Us Page" if "contact" in (source or "").lower() else "Help Centre Desk" if "help" in (source or "").lower() else "Support Helpdesk"
    phone_display = submitter_phone or "Not provided"

    email_subject = f"🔔 [UniEx Inquiry] {subject_line} — {ticket_number}"

    html = f"""<!DOCTYPE html><html><head>{_CSS}</head><body>
<div class="wrap">
  <div class="top-bar" style="background:#15803d;height:5px;"></div>
  <div class="header" style="background:#f8fafc;">
    <div class="logo" style="color:#15803d;font-weight:800;">UniEx <span>Admin Desk Alert</span></div>
    <div style="font-size:12px;color:#64748b;margin-top:4px;">New message submitted via <strong>{source_label}</strong></div>
  </div>
  <div class="body">
    <p class="greeting" style="font-size:15px;font-weight:700;color:#0f172a;margin-bottom:12px;">
      You have received a new inquiry from the website.
    </p>
    <table class="info-table">
      <tr><td class="lbl">Ticket #</td><td class="val" style="color:#15803d;font-family:monospace;font-size:13px;">{ticket_number}</td></tr>
      <tr><td class="lbl">Source Page</td><td class="val"><span class="badge green">{source_label}</span></td></tr>
      <tr><td class="lbl">Customer Name</td><td class="val">{submitter_name}</td></tr>
      <tr><td class="lbl">Email Address</td><td class="val"><a href="mailto:{submitter_email}" style="color:#1d4ed8;text-decoration:none;font-weight:600;">{submitter_email}</a></td></tr>
      <tr><td class="lbl">Phone Number</td><td class="val">{phone_display}</td></tr>
      <tr><td class="lbl">Subject / AWB</td><td class="val">{subject_line}</td></tr>
    </table>

    <div style="margin:20px 0;padding:16px;background:#f8fafc;border-left:4px solid #15803d;border-radius:4px;">
      <div style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:6px;">Message:</div>
      <p style="font-size:13px;color:#1e293b;line-height:1.6;white-space:pre-wrap;">{message_content}</p>
    </div>

    <a class="cta" style="background:#15803d;" href="http://localhost:3001/support">Open in Admin Support Desk</a>
    <p class="note" style="margin-top:16px;">
      You can also reply directly to the customer at <a href="mailto:{submitter_email}">{submitter_email}</a>{f' or call/WhatsApp at {submitter_phone}' if submitter_phone else ''}.
    </p>
  </div>
  {_FOOTER}
</div></body></html>"""

    text = (
        f"NEW INQUIRY RECEIVED — {ticket_number}\n"
        f"Source: {source_label}\n"
        f"Customer: {submitter_name}\n"
        f"Email: {submitter_email}\n"
        f"Phone: {phone_display}\n"
        f"Subject: {subject_line}\n\n"
        f"Message:\n{message_content}\n\n"
        f"Manage at: http://localhost:3001/support\n"
    )

    try:
        # Send to configured admin recipient
        _send(admin_to, email_subject, html, text)
        # Ensure uniex@gmail.com explicitly gets it as requested
        if admin_to.lower() != "uniex@gmail.com":
            _send("uniex@gmail.com", email_subject, html, text)
    except Exception:
        traceback.print_exc()


# ── 9. Payment reminder ──────────────────────────────────────────────────────

def send_payment_reminder(
    to_email: str,
    customer_name: str,
    booking_number: str,
    amount: float,
    payment_url: str = "",
) -> None:
    if not settings.EMAIL_ENABLED:
        return

    amount_str = f"₹{amount:,.2f}"
    pay_link = payment_url or f"{PORTAL_URL}/dashboard"
    subject = f"Action Required: Payment Pending — {booking_number}"
    html = f"""<!DOCTYPE html><html><head>{_CSS}</head><body>
<div class="wrap">
  <div class="top-bar" style="background:#d97706;"></div>
  <div class="header"><div class="logo">UniEx <span>International Shipping</span></div></div>
  <div class="body">
    <p class="greeting">Hi <strong>{customer_name}</strong>,</p>
    <p style="font-size:13px;color:#475569;margin-bottom:4px;">Your shipment booking is awaiting payment. Please complete the payment to confirm your shipment and schedule pickup.</p>
    <table class="info-table">
      <tr><td class="lbl">Booking Number</td><td class="val">{booking_number}</td></tr>
      <tr><td class="lbl">Amount Due</td><td class="val"><strong style="color:#92400e;">{amount_str}</strong></td></tr>
      <tr><td class="lbl">Payment Status</td><td class="val"><span class="badge amber">Payment Pending</span></td></tr>
    </table>
    <a class="cta" href="{pay_link}" style="background:#d97706;">Complete Payment Now</a>
    <p class="note">If you have already completed the payment, please ignore this reminder. For assistance, contact our support team.</p>
  </div>
  {_FOOTER}
</div></body></html>"""

    text = (
        f"Payment Reminder — {booking_number}\n\n"
        f"Hi {customer_name},\n"
        f"Your payment of {amount_str} is pending for booking {booking_number}.\n\n"
        f"Complete payment at: {pay_link}\n"
    )
    try:
        _send(to_email, subject, html, text)
    except Exception:
        traceback.print_exc()

