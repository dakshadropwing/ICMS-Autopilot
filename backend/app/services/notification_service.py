"""
Notification service — WhatsApp, SMS, and Email triggers.

Supports:
  - WhatsApp via Twilio (non-OTP notifications: booking/status/pickup-confirmed)
  - SMS via 2Factor (2factor.in) — the only channel `send_sms()` uses
  - STUB mode for local development/testing

OTP delivery (login, pickup, cash) is SMS (2Factor) + email fallback only —
see `send_sms()`, `send_pickup_otp_notification`, `send_cash_otp_notification`.
WhatsApp is not part of the OTP path; its implementation (`send_twilio_sms`/
`send_twilio_whatsapp`) remains here only for non-OTP notification templates
(booking/status/pickup-confirmed). MSG91 support was removed entirely — it
was only ever an OTP-SMS fallback.

To enable real WhatsApp via Twilio:
  Set env vars: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM
To enable real SMS OTP via 2Factor:
  Set env vars: TWOFACTOR_API_KEY, TWOFACTOR_SENDER_ID
"""
import datetime
import logging
import os
import re
from typing import Any, Dict, Optional
from concurrent.futures import ThreadPoolExecutor

import httpx
from app.core.config import settings
from app.core.celery_app import celery_app

logger = logging.getLogger("icms.notifications")


def _record_delivery_usage(tenant_id: Optional[int], channel: str, message_id: Optional[str]) -> None:
    # Provider IDs make delivery usage idempotent across request/provider
    # retries. Do not record when a successful response lacks a stable ID.
    if not tenant_id or not message_id:
        return
    from app.services.usage_service import record_usage_event
    metric = "whatsapp_notifications" if channel == "whatsapp" else "sms_notifications"
    record_usage_event(tenant_id, metric, f"{channel}:{message_id}")

def _run_in_background(fn, *args, **kwargs):
    """
    Execute notification call in background worker via Celery.
    Fallback to synchronous if Celery is not running.
    """
    try:
        from app.tasks import task_send_whatsapp, task_send_sms, task_send_email
        if fn.__name__ == "_send_branded_notification":
            task_send_whatsapp.delay(*args)
        elif fn.__name__ == "send_sms":
            task_send_sms.delay(*args, **kwargs)
        elif fn.__name__ == "send_email":
            task_send_email.delay(*args, **kwargs)
        else:
            # Fallback for complex functions
            fn(*args, **kwargs)
    except ImportError:
        fn(*args, **kwargs)
    except Exception as exc:  # Celery/Redis broker unavailable — fall back to synchronous
        logger.warning("Celery broker unavailable, running notification synchronously: %s", exc)
        fn(*args, **kwargs)


def normalize_phone_e164(phone: Optional[str], default_country: str = "IN") -> str:
    """Normalizes phone numbers to standard E.164 format (+<country_code><number>).

    Supports India (+91), UK (+44), UAE (+971), US/Canada (+1), etc.
    """
    if not phone:
        return ""
    cleaned = str(phone).strip()
    if cleaned.startswith("whatsapp:"):
        cleaned = cleaned.replace("whatsapp:", "").strip()

    # Retain only digits and leading plus
    has_plus = cleaned.startswith("+")
    digits = re.sub(r"\D", "", cleaned)
    if not digits:
        return ""

    if has_plus:
        return "+" + digits

    # Handle 00 prefix (international dialing format)
    if cleaned.startswith("00") and len(digits) > 4:
        return "+" + digits[2:]

    # National heuristics
    if len(digits) == 10 and default_country == "IN":
        return "+91" + digits
    if len(digits) == 11 and digits.startswith("0") and default_country == "IN":
        return "+91" + digits[1:]
    if len(digits) == 12 and digits.startswith("91"):
        return "+" + digits
    if len(digits) == 10 and default_country == "US":
        return "+1" + digits
    if len(digits) == 11 and digits.startswith("1"):
        return "+" + digits
    if len(digits) == 11 and digits.startswith("07") and default_country == "GB":
        return "+44" + digits[1:]
    if len(digits) == 12 and digits.startswith("44"):
        return "+" + digits
    if len(digits) == 10 and digits.startswith("05") and default_country == "AE":
        return "+971" + digits[1:]
    if len(digits) == 12 and digits.startswith("971"):
        return "+" + digits

    if len(digits) == 10:
        return "+91" + digits

    return "+" + digits


def get_twilio_credentials():
    sid = (getattr(settings, "TWILIO_ACCOUNT_SID", "") or os.getenv("TWILIO_ACCOUNT_SID", "")).strip()
    token = (getattr(settings, "TWILIO_AUTH_TOKEN", "") or os.getenv("TWILIO_AUTH_TOKEN", "")).strip()
    from_wa = (getattr(settings, "TWILIO_WHATSAPP_FROM", "") or os.getenv("TWILIO_WHATSAPP_FROM", "whatsapp:+14155238886")).strip()
    main_acc_sid = os.getenv("TWILIO_MAIN_ACCOUNT_SID", "").strip() or (sid if sid.startswith("AC") else "")
    return sid, token, from_wa, main_acc_sid


def is_whatsapp_configured() -> bool:
    sid, token, _, _ = get_twilio_credentials()
    return bool(sid and token)


def is_sms_configured() -> bool:
    """Whether ANY SMS provider is configured — used by the non-OTP branded
    notification fallback, which still tries Twilio SMS directly (see
    `_send_branded_notification`). Not the same gate as OTP delivery, which
    uses only 2Factor (see `send_sms`)."""
    sid, token, _, _ = get_twilio_credentials()
    from_sms = (getattr(settings, "TWILIO_SMS_FROM", "") or os.getenv("TWILIO_SMS_FROM", "")).strip()
    key_2fa = (getattr(settings, "TWOFACTOR_API_KEY", "") or os.getenv("TWOFACTOR_API_KEY", "")).strip()
    return bool((sid and token and from_sms) or key_2fa)


def send_twilio_sms(to_phone: str, message: str, tenant_id: Optional[int] = None) -> Dict[str, Any]:
    """Send a plain SMS via Twilio (distinct from send_twilio_whatsapp — SMS
    and WhatsApp are sent from different Twilio sender identities).

    Returns the same structured delivery dict shape as the other SMS senders:
      {"success": bool, "status": "SENT" | "FAILED" | "NOT_CONFIGURED", "channel": "sms", "message_id": str | None, "error": str | None}
    """
    sid, token, _, main_acc_sid = get_twilio_credentials()
    from_sms = (getattr(settings, "TWILIO_SMS_FROM", "") or os.getenv("TWILIO_SMS_FROM", "")).strip()
    if not (sid and token and from_sms):
        logger.info(f"[TWILIO SMS NOT CONFIGURED] Would send to {to_phone}:\n{message}")
        return {
            "success": False,
            "status": "NOT_CONFIGURED",
            "channel": "sms",
            "message_id": None,
            "error": "Twilio SMS not configured (missing TWILIO_SMS_FROM)",
        }

    norm_phone = normalize_phone_e164(to_phone)
    if not norm_phone:
        return {
            "success": False,
            "status": "FAILED",
            "channel": "sms",
            "message_id": None,
            "error": f"Invalid recipient phone: {to_phone}",
        }

    masked_phone = _mask_phone(to_phone)
    url_acc = main_acc_sid if main_acc_sid else sid
    try:
        with httpx.Client(timeout=4.0) as client:
            resp = client.post(
                f"https://api.twilio.com/2010-04-01/Accounts/{url_acc}/Messages.json",
                auth=(sid, token),
                data={"From": from_sms, "To": norm_phone, "Body": message},
            )
            if resp.is_success:
                data = resp.json()
                msg_sid = data.get("sid")
                if not msg_sid:
                    return {
                        "success": False,
                        "status": "FAILED",
                        "channel": "sms",
                        "message_id": None,
                        "error": "Twilio returned 2xx without a delivery sid",
                    }
                _record_delivery_usage(tenant_id, "sms", msg_sid)
                logger.info("TWILIO_SMS_SENT to=%s message_id=%s", masked_phone, msg_sid)
                return {
                    "success": True,
                    "status": "SENT",
                    "channel": "sms",
                    "message_id": msg_sid,
                    "error": None,
                }
            err_text = f"Twilio HTTP {resp.status_code}: {resp.text}"
            logger.warning("TWILIO_SMS_FAILED to=%s error=%s", masked_phone, err_text)
            return {
                "success": False,
                "status": "FAILED",
                "channel": "sms",
                "message_id": None,
                "error": err_text,
            }
    except Exception as exc:
        logger.error("TWILIO_SMS_EXCEPTION to=%s error=%s", masked_phone, exc)
        return {
            "success": False,
            "status": "FAILED",
            "channel": "sms",
            "message_id": None,
            "error": str(exc),
        }


def _is_whatsapp_module_enabled(tenant_id: Optional[int]) -> bool:
    """When tenant_id is known, require MOD-NOTIF (whatsapp_api) to be enabled."""
    if tenant_id is None:
        return True
    from app.core.tenant import has_tenant_feature
    from app.database import SessionLocal
    db = SessionLocal()
    try:
        return has_tenant_feature(db, tenant_id, "whatsapp_api")
    finally:
        db.close()


def send_twilio_whatsapp(to_phone: str, message: str, tenant_id: Optional[int] = None) -> Dict[str, Any]:
    """Send a WhatsApp message via Twilio.

    Returns structured delivery dict:
      {"success": bool, "status": "SENT" | "FAILED" | "NOT_CONFIGURED" | "FEATURE_DISABLED", "channel": "whatsapp", "message_id": str | None, "error": str | None}
    """
    if tenant_id is not None and not _is_whatsapp_module_enabled(tenant_id):
        logger.info("WhatsApp blocked for tenant %s: MOD-NOTIF (whatsapp_api) disabled.", tenant_id)
        return {
            "success": False,
            "status": "FEATURE_DISABLED",
            "channel": "whatsapp",
            "message_id": None,
            "error": "MOD-NOTIF (whatsapp_api) is disabled for this organization.",
        }

    sid, token, from_wa, main_acc_sid = get_twilio_credentials()
    if not (sid and token):
        logger.info(f"[WHATSAPP NOT CONFIGURED] Would send to {to_phone}:\n{message}")
        return {
            "success": False,
            "status": "NOT_CONFIGURED",
            "channel": "whatsapp",
            "message_id": None,
            "error": "Twilio credentials not configured",
        }

    norm_phone = normalize_phone_e164(to_phone)
    if not norm_phone:
        return {
            "success": False,
            "status": "FAILED",
            "channel": "whatsapp",
            "message_id": None,
            "error": f"Invalid recipient phone: {to_phone}",
        }

    to_wa = f"whatsapp:{norm_phone}"
    url_acc = main_acc_sid if main_acc_sid else sid
    try:
        with httpx.Client(timeout=4.0) as client:
            resp = client.post(
                f"https://api.twilio.com/2010-04-01/Accounts/{url_acc}/Messages.json",
                auth=(sid, token),
                data={"From": from_wa, "To": to_wa, "Body": message},
            )
            if resp.is_success:
                data = resp.json()
                msg_sid = data.get("sid")
                if not msg_sid:
                    return {
                        "success": False,
                        "status": "FAILED",
                        "channel": "whatsapp",
                        "message_id": None,
                        "error": "Twilio returned 2xx without a delivery sid",
                    }
                _record_delivery_usage(tenant_id, "whatsapp", msg_sid)
                logger.info(f"WhatsApp successfully sent to {norm_phone}: sid={msg_sid}")
                return {
                    "success": True,
                    "status": "SENT",
                    "channel": "whatsapp",
                    "message_id": msg_sid,
                    "error": None,
                }
            else:
                err_text = f"Twilio HTTP {resp.status_code}: {resp.text}"
                logger.error(f"WhatsApp send failed to {norm_phone}: {err_text}")
                return {
                    "success": False,
                    "status": "FAILED",
                    "channel": "whatsapp",
                    "message_id": None,
                    "error": err_text,
                }
    except Exception as exc:
        logger.exception(f"WhatsApp exception sending to {norm_phone}: {exc}")
        return {
            "success": False,
            "status": "FAILED",
            "channel": "whatsapp",
            "message_id": None,
            "error": str(exc),
        }


def _mask_phone(phone: str) -> str:
    """Mask phone for safe logging (e.g. +91*****4251)."""
    norm = normalize_phone_e164(phone)
    if norm and len(norm) > 6:
        return f"{norm[:3]}*****{norm[-4:]}"
    digits = re.sub(r"\D", "", phone)
    if len(digits) > 6:
        return f"+{digits[:2]}*****{digits[-4:]}"
    return "****"


def send_twofactor_sms(
    to_phone: str,
    message: str,
    otp_code: Optional[str] = None,
    tenant_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Send an OTP SMS through the 2Factor SMS OTP API — SMS endpoint only.

    An OTP code must be explicitly supplied; this function will not guess one
    from the message body or fall back to a transactional send. `message` is
    retained for compatibility with the rest of the notification interface,
    but the actual SMS body/template is controlled by the 2Factor OTP
    template, not by this string.
    """
    key = (getattr(settings, "TWOFACTOR_API_KEY", "") or os.getenv("TWOFACTOR_API_KEY", "")).strip()
    if not key:
        return {
            "success": False,
            "status": "NOT_CONFIGURED",
            "channel": "sms",
            "message_id": None,
            "error": "2Factor API key not configured",
        }

    # OTP is mandatory for the OTP endpoint.
    if not otp_code:
        return {
            "success": False,
            "status": "INVALID_REQUEST",
            "channel": "sms",
            "message_id": None,
            "error": "OTP code is required",
        }
    otp_code = str(otp_code).strip()
    if not otp_code:
        return {
            "success": False,
            "status": "INVALID_REQUEST",
            "channel": "sms",
            "message_id": None,
            "error": "OTP code cannot be empty",
        }

    norm = normalize_phone_e164(to_phone).lstrip("+")
    if not norm:
        return {
            "success": False,
            "status": "INVALID_PHONE",
            "channel": "sms",
            "message_id": None,
            "error": "Invalid phone number",
        }

    # Use your approved 2Factor template if configured.
    template = os.getenv("TWOFACTOR_TEMPLATE_NAME", "").strip()
    if template:
        url = f"https://2factor.in/API/V1/{key}/SMS/{norm}/{otp_code}/{template}"
    else:
        url = f"https://2factor.in/API/V1/{key}/SMS/{norm}/{otp_code}"

    masked_phone = _mask_phone(to_phone)

    try:
        with httpx.Client(timeout=10.0) as client:
            response = client.get(url)

        # HTTP-level failure
        if not response.is_success:
            logger.warning(
                "2FACTOR_FAILED provider=2Factor channel=SMS to=%s http_status=%s",
                masked_phone,
                response.status_code,
            )
            return {
                "success": False,
                "status": "FAILED",
                "channel": "sms",
                "message_id": None,
                "error": f"2Factor HTTP {response.status_code}",
            }

        # Parse provider response
        try:
            data = response.json()
        except ValueError:
            logger.warning(
                "2FACTOR_FAILED provider=2Factor channel=SMS to=%s invalid_json",
                masked_phone,
            )
            return {
                "success": False,
                "status": "FAILED",
                "channel": "sms",
                "message_id": None,
                "error": "Invalid JSON response from 2Factor",
            }

        provider_status = str(data.get("Status", "")).strip().lower()

        if provider_status == "success":
            session_id = data.get("Details")
            if not session_id:
                return {
                    "success": False,
                    "status": "FAILED",
                    "channel": "sms",
                    "message_id": None,
                    "error": "2Factor returned success without delivery Details id",
                }
            _record_delivery_usage(tenant_id, "sms", session_id)
            logger.info(
                "2FACTOR_NOTIFICATION provider=2Factor channel=SMS to=%s message_id=%s",
                masked_phone,
                session_id,
            )
            return {
                "success": True,
                "status": "SENT",
                "channel": "sms",
                "message_id": session_id,
                "error": None,
            }

        # Provider rejected the request
        error_message = data.get("Details", "Unknown 2Factor error")
        logger.warning(
            "2FACTOR_FAILED provider=2Factor channel=SMS to=%s error=%s",
            masked_phone,
            error_message,
        )
        return {
            "success": False,
            "status": "FAILED",
            "channel": "sms",
            "message_id": None,
            "error": str(error_message),
        }

    except httpx.TimeoutException:
        logger.error("2FACTOR_TIMEOUT provider=2Factor channel=SMS to=%s", masked_phone)
        return {
            "success": False,
            "status": "TIMEOUT",
            "channel": "sms",
            "message_id": None,
            "error": "2Factor request timed out",
        }
    except httpx.HTTPError as exc:
        logger.error("2FACTOR_HTTP_EXCEPTION provider=2Factor channel=SMS to=%s error=%s", masked_phone, exc)
        return {
            "success": False,
            "status": "FAILED",
            "channel": "sms",
            "message_id": None,
            "error": str(exc),
        }
    except Exception as exc:
        logger.exception("2FACTOR_EXCEPTION provider=2Factor channel=SMS to=%s", masked_phone)
        return {
            "success": False,
            "status": "FAILED",
            "channel": "sms",
            "message_id": None,
            "error": str(exc),
        }


def send_sms(
    to_phone: str,
    message: str,
    otp_code: Optional[str] = None,
    tenant_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Send an OTP SMS via 2Factor with Twilio SMS fallback (login, pickup, cash)."""
    res_2fa = send_twofactor_sms(to_phone, message, otp_code=otp_code, tenant_id=tenant_id)
    if res_2fa.get("success"):
        return res_2fa

    # Twilio SMS fallback if 2Factor fails or is not configured
    res_twilio = send_twilio_sms(to_phone, message, tenant_id=tenant_id)
    if res_twilio.get("success"):
        logger.info("SMS delivered via Twilio fallback to %s", _mask_phone(to_phone))
        return res_twilio

    if res_2fa.get("status") != "NOT_CONFIGURED":
        return res_2fa
    if res_twilio.get("status") != "NOT_CONFIGURED":
        return res_twilio

    logger.info(f"[SMS NOT CONFIGURED] Would send to {to_phone}:\n{message}")
    return {
        "success": False,
        "status": "NOT_CONFIGURED",
        "channel": "sms",
        "message_id": None,
        "error": "No SMS gateway configured",
    }


# Backward-compatible aliases for legacy test fixtures
_send_twilio_whatsapp = send_twilio_whatsapp
_send_twofactor_sms = send_twofactor_sms


def send_multichannel_notification(
    to_phone: str,
    message: str,
    sms_fallback_text: Optional[str] = None,
    otp_code: Optional[str] = None,
    tenant_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Attempts WhatsApp first; if WhatsApp is unconfigured or fails, falls back to SMS.

    `otp_code` is forwarded to the SMS provider explicitly (not extracted from body).
    """
    wa_result = send_twilio_whatsapp(to_phone, message, tenant_id=tenant_id)
    if isinstance(wa_result, bool):
        if wa_result:
            return {"success": False, "status": "SIMULATED", "simulated": True, "channel": "whatsapp", "message_id": None, "error": "No provider delivery ID"}
        wa_result = {"success": False, "status": "FAILED", "channel": "whatsapp", "message_id": None, "error": "WhatsApp failed"}
    elif isinstance(wa_result, dict) and wa_result.get("success") and wa_result.get("message_id"):
        return wa_result

    if is_sms_configured():
        sms_text = sms_fallback_text or message
        sms_result = send_sms(to_phone, sms_text, otp_code=otp_code, tenant_id=tenant_id)
        if isinstance(sms_result, bool):
            if sms_result:
                return {"success": False, "status": "SIMULATED", "simulated": True, "channel": "sms", "message_id": None, "error": "No provider delivery ID"}
        elif isinstance(sms_result, dict) and sms_result.get("success") and sms_result.get("message_id"):
            return sms_result

    return wa_result if isinstance(wa_result, dict) else {"success": False, "status": "FAILED", "channel": "whatsapp", "message_id": None, "error": "Notification failed"}


# ---------------------------------------------------------------------------
# Specific Business Flow Notification Templates
# ---------------------------------------------------------------------------

def _send_otp_email_fallback(email: Optional[str], otp_code: str) -> Dict[str, Any]:
    """Last-resort OTP delivery when WhatsApp and every SMS provider failed.

    Reuses the generic OTP email template rather than a bespoke one per OTP
    type — this path is meant to be rare (all other channels already
    failed), so a plain "here is your code" email is an acceptable fallback.
    """
    if not email:
        return {"success": False, "status": "FAILED", "channel": "email", "message_id": None, "error": "No email address available for fallback"}
    if not getattr(settings, "EMAIL_ENABLED", False):
        return {
            "success": False,
            "status": "SIMULATED",
            "simulated": True,
            "channel": "email",
            "message_id": None,
            "error": "Email provider disabled (EMAIL_ENABLED=false); simulated only.",
        }
    try:
        from app.services import email_service
        from email.utils import make_msgid
        email_service.send_otp(email, otp_code)
        logger.info(f"OTP emailed to {email} as WhatsApp/SMS fallback")
        return {"success": True, "status": "SENT", "simulated": False, "channel": "email", "message_id": make_msgid(), "error": None}
    except Exception as exc:
        logger.warning(f"OTP email fallback failed for {email}: {exc}")
        return {"success": False, "status": "FAILED", "channel": "email", "message_id": None, "error": str(exc)}


def send_pickup_otp_notification(phone: Optional[str], otp_code: str, booking_number: str, fallback_email: Optional[str] = None, tenant_id: Optional[int] = None) -> Dict[str, Any]:
    """Sends the Pickup Authorization OTP to the customer via SMS (2Factor), falling back to email."""
    if not phone:
        if fallback_email:
            return _send_otp_email_fallback(fallback_email, otp_code)
        logger.info(f"[NOTIFICATION SKIP] No phone for pickup OTP on booking {booking_number}")
        return {"success": False, "status": "FAILED", "channel": "none", "message_id": None, "error": "No customer phone provided"}

    sms_text = f"UniEx Pickup OTP: {otp_code}. Share this code with your pickup executive for booking {booking_number}."
    result = send_sms(phone, sms_text, otp_code=otp_code, tenant_id=tenant_id)
    if not result.get("success") and fallback_email:
        return _send_otp_email_fallback(fallback_email, otp_code)
    return result


def send_cash_otp_notification(phone: Optional[str], otp_code: str, booking_number: str, amount: float, fallback_email: Optional[str] = None, tenant_id: Optional[int] = None) -> Dict[str, Any]:
    """Sends the Cash Collection Confirmation OTP to the customer via SMS (2Factor), falling back to email."""
    if not phone:
        if fallback_email:
            return _send_otp_email_fallback(fallback_email, otp_code)
        logger.info(f"[NOTIFICATION SKIP] No phone for cash OTP on booking {booking_number}")
        return {"success": False, "status": "FAILED", "channel": "none", "message_id": None, "error": "No customer phone provided"}

    sms_text = f"UniEx Cash OTP: {otp_code}. Share only to confirm cash payment of Rs.{amount:.0f} for booking {booking_number}."
    result = send_sms(phone, sms_text, otp_code=otp_code, tenant_id=tenant_id)
    if not result.get("success") and fallback_email:
        return _send_otp_email_fallback(fallback_email, otp_code)
    return result


def send_pickup_confirmed_notification(phone: Optional[str], booking_number: str, pickup_time_str: Optional[str] = None, tenant_id: Optional[int] = None) -> Dict[str, Any]:
    """Sends post-transaction Pickup Confirmation to customer via WhatsApp."""
    if not phone:
        return {"success": False, "status": "FAILED", "channel": "none", "message_id": None, "error": "No customer phone provided"}

    t_str = pickup_time_str or datetime.datetime.utcnow().strftime("%d %b %Y, %I:%M %p UTC")
    message = (
        f"✅ *UniEx Pickup Confirmed.*\n\n"
        f"Shipment *{booking_number}* has been successfully collected.\n"
        f"Pickup time: {t_str}.\n\n"
        f"Track live: https://uniex.in/track/{booking_number}"
    )
    sms_text = f"UniEx: Pickup Confirmed for booking {booking_number} at {t_str}. Track: uniex.in/track/{booking_number}"
    return send_multichannel_notification(phone, message, sms_text, tenant_id=tenant_id)


def send_booking_confirmation(
    phone: Optional[str],
    booking_number: str,
    courier_name: str,
    total_price: float,
    receiver_country: str,
    tenant_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Send booking confirmation via WhatsApp + SMS."""
    if not phone:
        logger.info(f"[NOTIFICATION SKIP] No phone for booking {booking_number}")
        return {"success": False, "status": "FAILED", "channel": "none", "message_id": None, "error": "No phone"}

    message = (
        f"✅ *UniEx Booking Confirmed!*\n\n"
        f"📦 Booking: *{booking_number}*\n"
        f"🚚 Courier: {courier_name}\n"
        f"🌍 Destination: {receiver_country}\n"
        f"💰 Total: ₹{total_price:,.2f}\n\n"
        f"Track your shipment at: https://uniex.in/track/{booking_number}\n"
        f"Questions? Reply to this message or call us."
    )
    sms_message = (
        f"UniEx: Booking {booking_number} confirmed. "
        f"Courier: {courier_name}. Total: Rs.{total_price:.0f}. "
        f"Track: uniex.in/track/{booking_number}"
    )
    return send_multichannel_notification(phone, message, sms_message, tenant_id=tenant_id)


def send_payment_confirmation(
    phone: Optional[str],
    booking_number: str,
    payment_id: str,
    amount: float,
    tenant_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Send payment success notification."""
    if not phone:
        return {"success": False, "status": "FAILED", "channel": "none", "message_id": None, "error": "No phone"}

    message = (
        f"💳 *UniEx Payment Received!*\n\n"
        f"📦 Booking: *{booking_number}*\n"
        f"✅ Payment ID: {payment_id}\n"
        f"💰 Amount Paid: ₹{amount:,.2f}\n\n"
        f"Your shipment will be picked up shortly."
    )
    sms_message = (
        f"UniEx: Payment of Rs.{amount:.0f} received for booking {booking_number}. "
        f"Payment ID: {payment_id}."
    )
    return send_multichannel_notification(phone, message, sms_message, tenant_id=tenant_id)


def send_status_update(
    phone: Optional[str],
    booking_number: str,
    new_status: str,
    location: Optional[str] = None,
    tenant_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Send shipment status update notification."""
    if not phone:
        return {"success": False, "status": "FAILED", "channel": "none", "message_id": None, "error": "No phone"}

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
        f"Track: https://uniex.in/track/{booking_number}"
    )
    sms_message = (
        f"UniEx Update: Booking {booking_number} status is now {new_status.replace('_', ' ').title()}."
        f"{' Location: ' + location if location else ''} Track at uniex.in/track/{booking_number}"
    )
    return send_multichannel_notification(phone, message, sms_message, tenant_id=tenant_id)


# ── Tenant-branded notification wrapper ───────────────────────────────────────

def _get_tenant_branding(tenant_id: int) -> dict:
    """Fetch tenant branding fields for use in notification templates.

    Returns dict with keys: company_name, logo_url, primary_color, portal_name.
    Falls back to sensible defaults so notifications still send even if branding
    is unconfigured.
    """
    try:
        from app.database import SessionLocal
        from app.models.tenant import Tenant, TenantBranding
        db = SessionLocal()
        try:
            tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
            branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == tenant_id).first()
            return {
                "company_name": tenant.company_name if tenant else "UniEx",
                "logo_url": branding.logo_url if branding else None,
                "primary_color": branding.primary_color if branding else "#1a56db",
                "portal_name": branding.white_label_portal_name if branding else "UniEx Portal",
            }
        finally:
            db.close()
    except Exception:
        return {"company_name": "UniEx", "logo_url": None, "primary_color": "#1a56db", "portal_name": "UniEx Portal"}


def _render_branded_sms(template: str, tenant_id: int, **kwargs) -> str:
    """Substitute {company_name} and other branding tokens in an SMS template."""
    branding = _get_tenant_branding(tenant_id)
    return template.format(company_name=branding["company_name"], **kwargs)


def send_branded_shipment_notification(
    tenant_id: int,
    to_phone: str,
    awb: str,
    event: str,
    extra: Optional[Dict[str, Any]] = None,
) -> None:
    """Send a tenant-branded shipment status SMS/WhatsApp notification.

    Templates reference {company_name} so recipients see "SkyShip" or "ABC Express"
    rather than a generic "UniEx" sender.

    Args:
        tenant_id: determines which branding to apply.
        to_phone: customer phone (E.164 or local format).
        awb: shipment AWB number.
        event: one of 'booked', 'picked_up', 'in_transit', 'out_for_delivery',
               'delivered', 'delivery_failed', 'returned'.
        extra: optional extra context (rider_name, estimated_date, etc.)
    """
    TEMPLATES = {
        "booked": "Your shipment {awb} has been booked with {company_name}. Track it at {portal_name}.",
        "picked_up": "{company_name}: Shipment {awb} has been picked up and is on its way.",
        "in_transit": "{company_name}: Shipment {awb} is in transit. Expected delivery: {estimated_date}.",
        "out_for_delivery": "{company_name}: Your shipment {awb} is out for delivery today. Rider: {rider_name}.",
        "delivered": "{company_name}: Shipment {awb} has been delivered. Thank you for using {portal_name}!",
        "delivery_failed": "{company_name}: Delivery attempt for {awb} was unsuccessful. Reason: {reason}. We'll retry tomorrow.",
        "returned": "{company_name}: Shipment {awb} is being returned to sender. Contact support for details.",
    }

    template = TEMPLATES.get(event, "{company_name}: Update for shipment {awb}.")
    branding = _get_tenant_branding(tenant_id)
    ctx = {
        "company_name": branding["company_name"],
        "portal_name": branding["portal_name"],
        "awb": awb,
        "estimated_date": "TBD",
        "rider_name": "our rider",
        "reason": "recipient not available",
        **(extra or {}),
    }

    try:
        message = template.format(**ctx)
    except KeyError:
        message = f"{branding['company_name']}: Update for shipment {awb}."

    phone = normalize_phone_e164(to_phone)
    if not phone:
        logger.warning("send_branded_shipment_notification: invalid phone %s", to_phone)
        return

    _run_in_background(_send_branded_notification, phone, message, tenant_id)


def _send_branded_notification(phone: str, message: str, tenant_id: Optional[int] = None) -> None:
    """Send via WhatsApp if enabled & configured, else SMS, else log."""
    if is_whatsapp_configured() and _is_whatsapp_module_enabled(tenant_id):
        try:
            from app.services.notification_service import send_twilio_whatsapp
            res = send_twilio_whatsapp(phone, message, tenant_id=tenant_id)
            if res.get("status") != "FEATURE_DISABLED":
                return
        except Exception as exc:
            logger.warning("WhatsApp delivery failed, falling back to SMS: %s", exc)

    if is_sms_configured():
        try:
            send_twilio_sms(phone, message, tenant_id=tenant_id)
            return
        except Exception as exc:
            logger.warning("SMS delivery failed: %s", exc)

    logger.info("STUB branded notification to %s: %s", phone, message)

def send_rider_assigned_notification(
    phone: Optional[str],
    booking_number: str,
    rider_name: str,
    rider_phone: Optional[str] = None,
    tenant_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Send pickup executive assignment alert via SMS and WhatsApp."""
    if not phone:
        return {"success": False, "status": "FAILED", "channel": "none", "message_id": None, "error": "No phone"}

    contact_str = f" ({rider_phone})" if rider_phone else ""
    sms_text = f"UniEx: Pickup Executive {rider_name}{contact_str} has been assigned to booking {booking_number}."
    message = (
        f"🚚 *Pickup Executive Assigned*\n\n"
        f"Booking: *{booking_number}*\n"
        f"Rider: *{rider_name}*{contact_str}\n\n"
        f"Your pickup executive will arrive shortly. Track: https://uniex.in/track/{booking_number}"
    )
    return send_multichannel_notification(phone, message, sms_text, tenant_id=tenant_id)

