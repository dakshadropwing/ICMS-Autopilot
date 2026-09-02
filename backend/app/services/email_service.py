"""
Email notification service for UniEx.

All functions are no-ops when EMAIL_ENABLED=false (the default in dev).
Configure via .env:
    EMAIL_ENABLED=true
    EMAIL_HOST=smtp.gmail.com
    EMAIL_PORT=587
    EMAIL_USER=you@gmail.com
    EMAIL_PASS=your-app-password
    EMAIL_FROM=UniEx <noreply@uniex.in>
"""

import smtplib
import traceback
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from app.core.config import settings


def _send(to: str, subject: str, html: str, text: str) -> None:
    """Low-level SMTP send. Raises on failure — callers should catch."""
    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = settings.EMAIL_FROM
    msg["To"] = to
    msg.attach(MIMEText(text, "plain"))
    msg.attach(MIMEText(html, "html"))

    with smtplib.SMTP(settings.EMAIL_HOST, settings.EMAIL_PORT) as smtp:
        smtp.ehlo()
        smtp.starttls()
        smtp.login(settings.EMAIL_USER, settings.EMAIL_PASS)
        smtp.sendmail(settings.EMAIL_FROM, to, msg.as_string())


STATUS_HUMAN = {
    "pending": "Pending",
    "booked": "Booking Confirmed",
    "confirmed": "Confirmed — Pickup Scheduled",
    "assigned": "Courier Assigned",
    "picked_up": "Picked Up",
    "dispatched": "Dispatched",
    "in_transit": "In Transit",
    "out_for_delivery": "Out for Delivery",
    "delivered": "Delivered ✓",
    "cancelled": "Cancelled",
}

_BASE_STYLE = """
<style>
  body { font-family: Arial, sans-serif; background: #f4f4f4; margin: 0; padding: 0; }
  .wrap { max-width: 600px; margin: 32px auto; background: #fff; border-radius: 8px;
          overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,.1); }
  .header { background: #2C6E35; color: #fff; padding: 28px 32px; }
  .header h1 { margin: 0; font-size: 22px; }
  .body { padding: 28px 32px; color: #333; line-height: 1.6; }
  .info-row { display: flex; justify-content: space-between; padding: 10px 0;
              border-bottom: 1px solid #eee; font-size: 14px; }
  .info-row:last-child { border-bottom: none; }
  .label { color: #777; }
  .value { font-weight: 600; color: #111; }
  .badge { display: inline-block; background: #EAF5EB; color: #2C6E35;
           padding: 4px 12px; border-radius: 20px; font-size: 13px; font-weight: 600; }
  .footer { background: #f9f9f9; padding: 16px 32px; font-size: 12px; color: #999;
            text-align: center; }
  a.btn { display: inline-block; margin-top: 20px; padding: 12px 28px; background: #2C6E35;
          color: #fff; border-radius: 6px; text-decoration: none; font-weight: 600; }
</style>
"""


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
) -> None:
    """Send booking confirmation email to the customer."""
    if not settings.EMAIL_ENABLED:
        return

    price_str = f"₹{total_price:,.2f}" if total_price else "TBD"
    courier_str = courier_name or "To be assigned"
    eta_str = estimated_days or "3–7 business days"
    pickup_str = pickup_date or "To be scheduled"

    subject = f"Booking Confirmed — {booking_number} | UniEx"

    html = f"""<!DOCTYPE html>
<html>{_BASE_STYLE}
<body><div class="wrap">
  <div class="header">
    <h1>UniEx — Booking Confirmed 🎉</h1>
  </div>
  <div class="body">
    <p>Hi <strong>{customer_name}</strong>,</p>
    <p>Your shipment has been booked successfully. Here's a summary:</p>
    <div class="info-row"><span class="label">Booking Number</span><span class="value">{booking_number}</span></div>
    <div class="info-row"><span class="label">Delivering to</span><span class="value">{receiver_name}, {receiver_country}</span></div>
    <div class="info-row"><span class="label">Courier</span><span class="value">{courier_str}</span></div>
    <div class="info-row"><span class="label">Estimated Delivery</span><span class="value">{eta_str}</span></div>
    <div class="info-row"><span class="label">Pickup Date</span><span class="value">{pickup_str}</span></div>
    <div class="info-row"><span class="label">Total Amount</span><span class="value">{price_str}</span></div>
    <p>We'll notify you as your shipment progresses.</p>
    <a class="btn" href="https://uniex.santhoshv.xyz/dashboard">Track Shipment</a>
  </div>
  <div class="footer">UniEx International Shipping · support@uniex.in</div>
</div></body></html>"""

    text = (
        f"Booking Confirmed — {booking_number}\n\n"
        f"Hi {customer_name},\n\n"
        f"Your shipment to {receiver_name}, {receiver_country} has been booked.\n"
        f"Booking: {booking_number}\n"
        f"Courier: {courier_str}\n"
        f"ETA: {eta_str}\n"
        f"Pickup: {pickup_str}\n"
        f"Total: {price_str}\n\n"
        f"Track at: https://uniex.santhoshv.xyz/dashboard\n"
    )

    try:
        _send(to_email, subject, html, text)
    except Exception:
        # Never let email failure break the booking flow
        traceback.print_exc()


def send_status_update(
    to_email: str,
    customer_name: str,
    booking_number: str,
    new_status: str,
    receiver_name: str,
    receiver_country: str,
) -> None:
    """Send status-change notification to the customer."""
    if not settings.EMAIL_ENABLED:
        return

    human_status = STATUS_HUMAN.get(new_status, new_status.replace("_", " ").title())
    subject = f"Shipment Update: {human_status} — {booking_number} | UniEx"

    html = f"""<!DOCTYPE html>
<html>{_BASE_STYLE}
<body><div class="wrap">
  <div class="header">
    <h1>UniEx — Shipment Update</h1>
  </div>
  <div class="body">
    <p>Hi <strong>{customer_name}</strong>,</p>
    <p>There's a new update for your shipment to <strong>{receiver_name}, {receiver_country}</strong>.</p>
    <div class="info-row"><span class="label">Booking Number</span><span class="value">{booking_number}</span></div>
    <div class="info-row"><span class="label">Current Status</span>
      <span class="value"><span class="badge">{human_status}</span></span></div>
    <a class="btn" href="https://uniex.santhoshv.xyz/dashboard">View Details</a>
  </div>
  <div class="footer">UniEx International Shipping · support@uniex.in</div>
</div></body></html>"""

    text = (
        f"Shipment Update — {booking_number}\n\n"
        f"Hi {customer_name},\n\n"
        f"Status update for your shipment to {receiver_name}, {receiver_country}:\n"
        f"New Status: {human_status}\n\n"
        f"Track at: https://uniex.santhoshv.xyz/dashboard\n"
    )

    try:
        _send(to_email, subject, html, text)
    except Exception:
        traceback.print_exc()


def send_otp(to_email: str, code: str) -> None:
    """Send an email OTP verification code to the user."""
    if not settings.EMAIL_ENABLED:
        return

    subject = f"Your UniEx verification code: {code}"

    html = f"""<!DOCTYPE html>
<html>{_BASE_STYLE}
<body><div class="wrap">
  <div class="header">
    <h1>UniEx — Email Verification</h1>
  </div>
  <div class="body">
    <p>Use the code below to verify your email address.</p>
    <div style="text-align:center;margin:32px 0;">
      <span style="font-size:36px;font-weight:700;letter-spacing:8px;color:#2C6E35;">{code}</span>
    </div>
    <p style="color:#777;font-size:13px;">This code expires in <strong>5 minutes</strong>. Do not share it with anyone.</p>
  </div>
  <div class="footer">UniEx International Shipping · support@uniex.in</div>
</div></body></html>"""

    text = (
        f"Your UniEx verification code is: {code}\n\n"
        f"This code expires in 5 minutes. Do not share it with anyone.\n"
    )

    try:
        _send(to_email, subject, html, text)
    except Exception:
        traceback.print_exc()


def send_payment_confirmation(
    to_email: str,
    customer_name: str,
    booking_number: str,
    payment_id: str,
    amount: float,
) -> None:
    """Send payment receipt email to the customer."""
    if not settings.EMAIL_ENABLED:
        return

    amount_str = f"₹{amount:,.2f}"
    subject = f"Payment Confirmed — {booking_number} | UniEx"

    html = f"""<!DOCTYPE html>
<html>{_BASE_STYLE}
<body><div class="wrap">
  <div class="header">
    <h1>UniEx — Payment Received 💳</h1>
  </div>
  <div class="body">
    <p>Hi <strong>{customer_name}</strong>,</p>
    <p>We've received your payment. Here are the details:</p>
    <div class="info-row"><span class="label">Booking Number</span><span class="value">{booking_number}</span></div>
    <div class="info-row"><span class="label">Payment ID</span><span class="value">{payment_id}</span></div>
    <div class="info-row"><span class="label">Amount Paid</span><span class="value">{amount_str}</span></div>
    <div class="info-row"><span class="label">Status</span><span class="value"><span class="badge">Paid ✓</span></span></div>
    <p>Your shipment will be picked up shortly.</p>
    <a class="btn" href="https://uniex.santhoshv.xyz/dashboard">Track Shipment</a>
  </div>
  <div class="footer">UniEx International Shipping · support@uniex.in</div>
</div></body></html>"""

    text = (
        f"Payment Confirmed — {booking_number}\n\n"
        f"Hi {customer_name},\n\n"
        f"Payment of {amount_str} received.\n"
        f"Payment ID: {payment_id}\n"
        f"Booking: {booking_number}\n\n"
        f"Track at: https://uniex.santhoshv.xyz/dashboard\n"
    )

    try:
        _send(to_email, subject, html, text)
    except Exception:
        traceback.print_exc()
