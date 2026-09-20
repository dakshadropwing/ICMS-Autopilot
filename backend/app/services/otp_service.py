"""OTP service — database-backed email and phone verification codes.

Security properties:
  * Codes are generated with `secrets`, not `random`.
  * Only a keyed hash of the code is stored.
  * Verification attempts are capped (max 5), so a 6-digit code cannot be brute-forced.
  * Codes expire in 300 seconds (5 minutes).
  * Out-of-band delivery via real SMS / Email provider hooks with dev mode separation.
"""
import datetime
import hashlib
import hmac
import logging
import os
import re
import secrets
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.email_otp import EmailOTP
from app.models.user import User

logger = logging.getLogger("icms.otp")

OTP_EXPIRY_SECONDS = 300   # 5 minutes
OTP_LENGTH = 6
MAX_VERIFY_ATTEMPTS = 5


def _normalize_email(email: str) -> str:
    return email.lower().strip()


def _normalize_phone(phone: str) -> str:
    clean = re.sub(r"[^\d+]", "", phone.strip())
    if clean.startswith("+91"):
        clean = clean[3:]
    elif clean.startswith("91") and len(clean) == 12:
        clean = clean[2:]
    return clean


def _generate_code() -> str:
    """Cryptographically secure zero-padded numeric code."""
    upper = 10 ** OTP_LENGTH
    return str(secrets.randbelow(upper)).zfill(OTP_LENGTH)


def _hash_code(code: str) -> str:
    """Keyed hash so a database read does not yield usable codes."""
    return hmac.new(
        settings.JWT_SECRET.encode("utf-8"),
        code.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def _deliver_email(email: str, code: str) -> None:
    """Send OTP code to email."""
    if settings.EMAIL_ENABLED:
        try:
            from app.services import email_service
            sender = getattr(email_service, "send_otp", None)
            if sender is not None:
                sender(email, code)
                return
        except Exception:
            logger.exception("OTP email delivery failed for %s", email)

    if settings.OTP_DEBUG_LOG and not settings.is_production:
        logger.warning("OTP_DEV email=%s code=%s (OTP_DEBUG_LOG is on)", email, code)
    else:
        logger.info("OTP issued for %s (delivery channel not configured)", email)


_deliver = _deliver_email


def _deliver_sms(phone: str, code: str, fallback_email: Optional[str] = None) -> None:
    """Send OTP code via SMS provider, falling back to email if SMS fails.

    Delegates to notification_service.send_sms (Twilio -> 2Factor -> MSG91)
    instead of the raw urllib calls this used to make directly. That was a
    second, independent implementation of the same Twilio/2Factor logic
    already in notification_service.py, and it read a TWILIO_SMS_FROM value
    that was never declared on Settings — `getattr(settings, "TWILIO_SMS_FROM",
    "UniEx")` always silently fell through to the literal "UniEx" (not a
    valid Twilio From value), so Twilio SMS delivery here never actually
    worked. One shared, tested implementation now backs both login OTP and
    the pickup/cash/delivery OTP flows.

    If every SMS provider fails (or none are configured) and a
    `fallback_email` is available, the same code is emailed instead so the
    user isn't locked out just because SMS delivery is down.
    """
    from app.services.notification_service import send_sms

    message = f"Your UniEx verification code is {code}. Valid for 5 minutes. Do not share."
    result = send_sms(phone, message, otp_code=code)
    delivered = bool(result.get("success"))
    if delivered:
        logger.info("SMS OTP dispatched to %s via %s", phone, result.get("channel", "sms"))
    else:
        logger.warning("SMS OTP delivery failed for %s: %s", phone, result.get("error"))
        if fallback_email:
            logger.info("Falling back to email OTP delivery for %s (SMS unavailable)", phone)
            _deliver_email(fallback_email, code)

    # Dev fallback logging
    if settings.OTP_DEBUG_LOG or not settings.is_production:
        logger.warning("OTP_DEV phone=%s code=%s (DEV SIMULATION)", phone, code)
    else:
        logger.info("SMS OTP issued for %s (delivered=%s)", phone, delivered)


# ---------------------------------------------------------------------------
# Email OTP Handlers
# ---------------------------------------------------------------------------

def generate_and_store_otp(email: str, db: Session) -> None:
    """Issue an OTP for email verification."""
    key = _normalize_email(email)
    user = db.query(User).filter(User.email == key).first()

    if not user:
        logger.info("OTP requested for unknown address (no-op)")
        return

    now = datetime.datetime.utcnow()
    db.query(EmailOTP).filter(
        EmailOTP.email == key,
        EmailOTP.consumed_at.is_(None),
    ).update({EmailOTP.consumed_at: now}, synchronize_session=False)

    code = _generate_code()
    db.add(EmailOTP(
        email=key,
        code_hash=_hash_code(code),
        expires_at=now + datetime.timedelta(seconds=OTP_EXPIRY_SECONDS),
        attempts=0,
    ))
    db.commit()
    _deliver(key, code)


def verify_otp_and_activate(email: str, otp: str, db: Session) -> User:
    """Verify email OTP and activate user account."""
    key = _normalize_email(email)
    now = datetime.datetime.utcnow()

    generic_failure = HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Invalid or expired OTP. Please request a new one.",
    )

    challenge = (
        db.query(EmailOTP)
        .filter(EmailOTP.email == key, EmailOTP.consumed_at.is_(None))
        .order_by(EmailOTP.id.desc())
        .first()
    )

    if challenge is None or challenge.expires_at < now:
        raise generic_failure

    if challenge.attempts >= MAX_VERIFY_ATTEMPTS:
        challenge.consumed_at = now
        db.commit()
        logger.warning("OTP_LOCKED email=%s (attempt cap reached)", key)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many incorrect attempts. Please request a new code.",
        )

    challenge.attempts += 1
    db.commit()

    if not hmac.compare_digest(challenge.code_hash, _hash_code(otp.strip())):
        logger.warning("OTP_FAIL email=%s attempt=%d", key, challenge.attempts)
        raise generic_failure

    user = db.query(User).filter(User.email == key).first()
    if not user:
        raise generic_failure

    challenge.consumed_at = now
    user.is_verified = True
    db.commit()
    db.refresh(user)

    logger.info("OTP_VERIFIED email=%s user_id=%d", key, user.id)
    return user


# ---------------------------------------------------------------------------
# Phone SMS OTP Handlers (Customer Login)
# ---------------------------------------------------------------------------

ACCOUNT_NOT_FOUND_DETAIL = (
    "No account found for this mobile number. Please create an account first."
)


def generate_and_store_phone_otp(phone: str, db: Session) -> tuple[str, str]:
    """Issue a 6-digit SMS OTP for customer phone-number LOGIN.

    Sign-in is for existing accounts only: if the phone number is not registered
    we return 404 (ACCOUNT_NOT_FOUND) and never send an OTP or create a user.
    """
    clean_p = _normalize_phone(phone)
    if len(clean_p) < 10:
        raise HTTPException(status_code=400, detail="Invalid mobile number format.")

    # Sign-in must not create accounts. Reject unknown numbers up front so no OTP
    # is wasted on a number that could never complete login.
    # P1-K fix: staff accounts may have been created with various phone formats
    # (+91XXXXXXXXXX, 91XXXXXXXXXX, or bare XXXXXXXXXX). Try all three so an
    # existing staff user is never accidentally treated as "not found".
    def _find_user_by_phone(db, normalized: str):
        for candidate in (normalized, f"+91{normalized}", f"91{normalized}"):
            u = db.query(User).filter(User.phone == candidate).first()
            if u:
                return u
        return None

    user = _find_user_by_phone(db, clean_p)
    if user is None:
        raise HTTPException(status_code=404, detail=ACCOUNT_NOT_FOUND_DETAIL)

    key = f"phone:{clean_p}"
    now = datetime.datetime.utcnow()

    # Invalidate outstanding codes for this phone key
    db.query(EmailOTP).filter(
        EmailOTP.email == key,
        EmailOTP.consumed_at.is_(None),
    ).update({EmailOTP.consumed_at: now}, synchronize_session=False)

    code = _generate_code()
    db.add(EmailOTP(
        email=key,
        code_hash=_hash_code(code),
        expires_at=now + datetime.timedelta(seconds=OTP_EXPIRY_SECONDS),
        attempts=0,
    ))
    db.commit()

    _deliver_sms(clean_p, code, fallback_email=user.email)
    return clean_p, code


def verify_phone_otp_and_get_user(phone: str, otp: str, db: Session) -> User:
    """Verify phone SMS OTP and return/auto-provision customer user."""
    clean_p = _normalize_phone(phone)
    key = f"phone:{clean_p}"
    now = datetime.datetime.utcnow()

    generic_failure = HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Invalid or expired SMS OTP code.",
    )

    challenge = (
        db.query(EmailOTP)
        .filter(EmailOTP.email == key, EmailOTP.consumed_at.is_(None))
        .order_by(EmailOTP.id.desc())
        .first()
    )

    if challenge is None or challenge.expires_at < now:
        raise generic_failure

    if challenge.attempts >= MAX_VERIFY_ATTEMPTS:
        challenge.consumed_at = now
        db.commit()
        logger.warning("PHONE_OTP_LOCKED phone=%s (attempt cap reached)", clean_p)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many incorrect OTP attempts. Please request a new code.",
        )

    challenge.attempts += 1
    db.commit()

    if not hmac.compare_digest(challenge.code_hash, _hash_code(otp.strip())):
        logger.warning("PHONE_OTP_FAIL phone=%s attempt=%d", clean_p, challenge.attempts)
        raise generic_failure

    # Sign-in only: the account must already exist. We never auto-provision a
    # user here — an unknown phone is rejected so the client can route to the
    # registration flow. (In practice `send` already blocks unknown numbers, so
    # no OTP challenge exists for them; this is defence in depth.)
    # P1-K fix: try all normalisation variants so staff accounts stored with
    # a +91/91 prefix are matched correctly against a bare 10-digit input.
    user = None
    for candidate in (clean_p, f"+91{clean_p}", f"91{clean_p}"):
        user = db.query(User).filter(User.phone == candidate).first()
        if user:
            break
    if not user:
        raise HTTPException(status_code=404, detail=ACCOUNT_NOT_FOUND_DETAIL)

    challenge.consumed_at = now
    user.is_verified = True
    db.commit()
    db.refresh(user)

    logger.info("PHONE_OTP_LOGIN_SUCCESS phone=%s user_id=%d", clean_p, user.id)
    return user


# ---------------------------------------------------------------------------
# Booking-Confirmation OTP (Self-Service Checkout)
# ---------------------------------------------------------------------------
# A separate purpose from the login OTP above — keyed by user id (not phone)
# so it can't be requested/consumed by anyone but the already-authenticated
# account holder, and can't be reused to satisfy a login OTP challenge or
# vice versa (distinct `booking:{id}` key namespace in the same EmailOTP
# table). Sent to the account's own registered phone, confirming the person
# submitting the booking really holds that phone, independent of whether the
# sender/receiver details on the shipment itself are complete or still
# pending ops follow-up.

def generate_and_store_booking_otp(user: User, db: Session) -> str:
    """Issue a 6-digit SMS OTP to confirm a self-service booking submission.

    Returns the plaintext code so the caller can echo it back as `dev_otp`
    when `settings.ALLOW_DEV_OTP` is set (non-production only) — same
    convention as `generate_and_store_phone_otp`.
    """
    if not user.phone:
        raise HTTPException(
            status_code=400,
            detail="No phone number on your account. Add a phone number in your profile before booking.",
        )
    clean_p = _normalize_phone(user.phone)
    key = f"booking:{user.id}"
    now = datetime.datetime.utcnow()

    db.query(EmailOTP).filter(
        EmailOTP.email == key,
        EmailOTP.consumed_at.is_(None),
    ).update({EmailOTP.consumed_at: now}, synchronize_session=False)

    code = _generate_code()
    db.add(EmailOTP(
        email=key,
        code_hash=_hash_code(code),
        expires_at=now + datetime.timedelta(seconds=OTP_EXPIRY_SECONDS),
        attempts=0,
    ))
    db.commit()

    _deliver_sms(clean_p, code, fallback_email=user.email)
    return code


def verify_booking_otp(user: User, otp: str, db: Session) -> None:
    """Verify the booking-confirmation OTP for `user`, consuming it on success.

    Raises HTTPException on missing/expired/incorrect/locked-out code. Does
    not return a value — callers already have `user` and only need to know
    verification succeeded before proceeding to create the shipment.
    """
    key = f"booking:{user.id}"
    now = datetime.datetime.utcnow()

    generic_failure = HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Invalid or expired booking OTP. Please request a new code.",
    )

    challenge = (
        db.query(EmailOTP)
        .filter(EmailOTP.email == key, EmailOTP.consumed_at.is_(None))
        .order_by(EmailOTP.id.desc())
        .first()
    )

    if challenge is None or challenge.expires_at < now:
        raise generic_failure

    if challenge.attempts >= MAX_VERIFY_ATTEMPTS:
        challenge.consumed_at = now
        db.commit()
        logger.warning("BOOKING_OTP_LOCKED user_id=%d (attempt cap reached)", user.id)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many incorrect OTP attempts. Please request a new code.",
        )

    challenge.attempts += 1
    db.commit()

    if not hmac.compare_digest(challenge.code_hash, _hash_code(otp.strip())):
        logger.warning("BOOKING_OTP_FAIL user_id=%d attempt=%d", user.id, challenge.attempts)
        raise generic_failure

    challenge.consumed_at = now
    db.commit()

    logger.info("BOOKING_OTP_VERIFIED user_id=%d", user.id)
