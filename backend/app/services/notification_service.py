"""
Notification service — WhatsApp, SMS, and Email triggers.

Supports:
  - WhatsApp via Twilio
  - SMS via 2Factor (2factor.in) or MSG91
  - STUB mode for local development/testing

To enable real WhatsApp via Twilio:
  Set env vars:  TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM
To enable real SMS via 2Factor:
  Set env vars:  TWOFACTOR_API_KEY, TWOFACTOR_SENDER_ID
To enable real SMS via MSG91:
  Set env vars:  MSG91_API_KEY, MSG91_SENDER_ID, MSG91_TEMPLATE_BOOKING
"""
import logging
import os
from typing import Optional

import httpx
from app.core.config import settings

logger = logging.getLogger("icms.notifications")

# --- Twilio / WhatsApp ---
TWILIO_SID = settings.TWILIO_ACCOUNT_SID or os.getenv("TWILIO_ACCOUNT_SID", "")
TWILIO_TOKEN = settings.TWILIO_AUTH_TOKEN or os.getenv("TWILIO_AUTH_TOKEN", "")
TWILIO_WA_FROM = settings.TWILIO_WHATSAPP_FROM or os.getenv("TWILIO_WHATSAPP_FROM", "whatsapp:+14155238886")

# --- 2Factor SMS ---
TWOFACTOR_KEY = settings.TWOFACTOR_API_KEY or os.getenv("TWOFACTOR_API_KEY", "")
TWOFACTOR_SENDER = settings.TWOFACTOR_SENDER_ID or os.getenv("TWOFACTOR_SENDER_ID", "UNIEX")

# --- MSG91 SMS ---
MSG91_KEY = os.getenv("MSG91_API_KEY", "")
MSG91_SENDER = os.getenv("MSG91_SENDER_ID", "UNIEX")
MSG91_TEMPLATE_BOOKING = os.getenv("MSG91_TEMPLATE_BOOKING", "")

WHATSAPP_ENABLED = bool(TWILIO_SID and TWILIO_TOKEN)
TWOFACTOR_ENABLED = bool(TWOFACTOR_KEY)
MSG91_ENABLED = bool(MSG91_KEY)
SMS_ENABLED = TWOFACTOR_ENABLED or MSG91_ENABLED

if not WHATSAPP_ENABLED:
    logger.warning("WhatsApp notifications disabled — TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN not set.")
else:
    logger.info("WhatsApp notifications active via Twilio.")
if not SMS_ENABLED:
    logger.warning("SMS notifications disabled — TWOFACTOR_API_KEY / MSG91_API_KEY not set.")
else:
    logger.info(f"SMS notifications active via {'2Factor' if TWOFACTOR_ENABLED else 'MSG91'}.")


# ---------------------------------------------------------------------------
# Core send functions
# ---------------------------------------------------------------------------

def _send_twilio_whatsapp(to_phone: str, message: str) -> bool:
    """Send a WhatsApp message via Twilio. Returns True on success."""
    to_wa = f"whatsapp:{to_phone}" if not to_phone.startswith("whatsapp:") else to_phone
    try:
        with httpx.Client(timeout=10) as client:
            resp = client.post(
                f"https://api.twilio.com/2010-04-01/Accounts/{TWILIO_SID}/Messages.json",
                auth=(TWILIO_SID, TWILIO_TOKEN),
                data={"From": TWILIO_WA_FROM, "To": to_wa, "Body": message},
            )
            resp.raise_for_status()
            logger.info(f"WhatsApp sent to {to_phone}: sid={resp.json().get('sid')}")
            return True
    except Exception as exc:
        logger.error(f"WhatsApp send failed to {to_phone}: {exc}")
        return False


def _send_twofactor_sms(to_phone: str, message: str) -> bool:
    """Send an SMS via 2Factor.in. Returns True on success."""
    phone = to_phone.strip().lstrip("+").replace(" ", "").replace("-", "")
    if len(phone) == 10:
        phone = "91" + phone

    # Extract 6-digit OTP code or format message snippet for 2Factor SMS route
    import re
    digits = re.findall(r'\b\d{4,6}\b', message)
    otp_code = digits[0] if digits else "123456"
    
    url = f"https://2factor.in/API/V1/{TWOFACTOR_KEY}/SMS/{phone}/{otp_code}/UniExNotification"
    try:
        with httpx.Client(timeout=10) as client:
            resp = client.get(url)
            resp.raise_for_status()
            res_data = resp.json()
            if res_data.get("Status") == "Success":
                logger.info(f"2Factor SMS sent to {phone}: sessionId={res_data.get('Details')}")
                return True
            else:
                logger.error(f"2Factor SMS response error for {phone}: {res_data.get('Details')}")
                return False
    except Exception as exc:
        logger.error(f"2Factor SMS send failed to {phone}: {exc}")
        return False


def _send_msg91_sms(to_phone: str, message: str) -> bool:
    """Send an SMS via MSG91. Returns True on success."""
    phone = to_phone.strip().lstrip("+").replace(" ", "")
    if not phone.startswith("91"):
        phone = "91" + phone
    try:
        with httpx.Client(timeout=10) as client:
            resp = client.post(
                "https://api.msg91.com/api/v5/flow/",
                headers={"authkey": MSG91_KEY, "Content-Type": "application/json"},
                json={
                    "template_id": MSG91_TEMPLATE_BOOKING,
                    "short_url": "0",
                    "recipients": [{"mobiles": phone}],
                },
            )
            resp.raise_for_status()
            logger.info(f"MSG91 SMS sent to {phone}")
            return True
    except Exception as exc:
        logger.error(f"MSG91 SMS send failed to {phone}: {exc}")
        return False


def send_sms(to_phone: str, message: str) -> bool:
    """Send SMS using 2Factor if configured, falling back to MSG91 if set, or stub log."""
    if TWOFACTOR_ENABLED:
        return _send_twofactor_sms(to_phone, message)
    elif MSG91_ENABLED:
        return _send_msg91_sms(to_phone, message)
    else:
        logger.info(f"[SMS STUB] Would send to {to_phone}: {message}")
        return False


# ---------------------------------------------------------------------------
# Notification templates
# ---------------------------------------------------------------------------

def send_booking_confirmation(
    phone: Optional[str],
    booking_number: str,
    courier_name: str,
    total_price: float,
    receiver_country: str,
) -> None:
    """
    Send booking confirmation via WhatsApp + SMS.
    Safe to call with phone=None — will just log and skip.
    """
    if not phone:
        logger.info(f"[NOTIFICATION SKIP] No phone for booking {booking_number}")
        return

    message = (
        f"✅ *UniEx Booking Confirmed!*\n\n"
        f"📦 Booking: *{booking_number}*\n"
        f"🚚 Courier: {courier_name}\n"
        f"🌍 Destination: {receiver_country}\n"
        f"💰 Total: ₹{total_price:,.2f}\n\n"
        f"Track your shipment at: https://uniex.in/track/{booking_number}\n"
        f"Questions? Reply to this message or call us."
    )

    if WHATSAPP_ENABLED:
        _send_twilio_whatsapp(phone, message)
    else:
        logger.info(f"[WHATSAPP STUB] Would send to {phone}:\n{message}")

    sms_message = (
        f"UniEx: Booking {booking_number} confirmed. "
        f"Courier: {courier_name}. Total: Rs.{total_price:.0f}. "
        f"Track: uniex.in/track/{booking_number}"
    )
    send_sms(phone, sms_message)


def send_payment_confirmation(
    phone: Optional[str],
    booking_number: str,
    payment_id: str,
    amount: float,
) -> None:
    """Send payment success notification."""
    if not phone:
        return

    message = (
        f"💳 *UniEx Payment Received!*\n\n"
        f"📦 Booking: *{booking_number}*\n"
        f"✅ Payment ID: {payment_id}\n"
        f"💰 Amount Paid: ₹{amount:,.2f}\n\n"
        f"Your shipment will be picked up shortly."
    )

    if WHATSAPP_ENABLED:
        _send_twilio_whatsapp(phone, message)
    else:
        logger.info(f"[WHATSAPP STUB] Payment confirmation to {phone}: Booking {booking_number}, Amount: Rs.{amount:,.2f}")

    sms_message = (
        f"UniEx: Payment of Rs.{amount:.0f} received for booking {booking_number}. "
        f"Payment ID: {payment_id}."
    )
    send_sms(phone, sms_message)


def send_status_update(
    phone: Optional[str],
    booking_number: str,
    new_status: str,
    location: Optional[str] = None,
) -> None:
    """Send shipment status update notification."""
    if not phone:
        return

    status_emoji = {
        "picked_up": "📦",
        "in_transit": "✈️",
        "out_for_delivery": "🚚",
        "delivered": "✅",
        "cancelled": "❌",
    }.get(new_status, "📋")

    loc_text = f" | Location: {location}" if location else ""
    message = (
        f"{status_emoji} *UniEx Shipment Update*\n\n"
        f"Booking: {booking_number}\n"
        f"Status: *{new_status.replace('_', ' ').title()}*{loc_text}\n\n"
        f"Track: uniex.in/track/{booking_number}"
    )

    if WHATSAPP_ENABLED:
        _send_twilio_whatsapp(phone, message)
    else:
        logger.info(f"[WHATSAPP STUB] Status update to {phone}: {new_status}")

    sms_message = (
        f"UniEx Update: Booking {booking_number} status is now {new_status.replace('_', ' ').title()}."
        f"{' Location: ' + location if location else ''} Track at uniex.in/track/{booking_number}"
    )
    send_sms(phone, sms_message)

