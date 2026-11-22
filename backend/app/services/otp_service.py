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


def _deliver_sms(phone: str, code: str, fallback_email: Optional[str] = None, tenant_id: Optional[int] = None) -> None:
    """Send OTP code via WhatsApp (Twilio) and SMS (2Factor), falling back to email if delivery fails."""
    from app.services.notification_service import send_sms, send_twilio_whatsapp

    message = f"Your UniEx verification code is {code}. Valid for 5 minutes. Do not share."

    # 1. Dispatch via WhatsApp if Twilio is configured
    try:
        wa_text = (
            f"🔐 *UniEx Security Verification*\n\n"
            f"Your one-time verification code is: *{code}*\n\n"
            f"⏱ Valid for 5 minutes.\n"
            f"⚠️ Do not share this code with anyone."
        )
        wa_result = send_twilio_whatsapp(phone, wa_text, tenant_id=tenant_id)
        if wa_result.get("success"):
            logger.info("WhatsApp OTP dispatched to %s via Twilio", phone)
    except Exception as exc:
        logger.warning("WhatsApp OTP attempt failed for %s: %s", phone, exc)

    # 2. Dispatch via SMS (2Factor with Twilio SMS fallback)
    result = send_sms(phone, message, otp_code=code, tenant_id=tenant_id)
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
        logger.info("SMS/WhatsApp OTP issued for %s (delivered=%s)", phone, delivered)


# ---------------------------------------------------------------------------
# Email OTP Handlers
# ---------------------------------------------------------------------------

def generate_and_store_otp(email: str, db: Session, tenant_id: Optional[int] = None) -> Optional[str]:
    """Issue an OTP for email verification and dispatch to user phone/WhatsApp if available."""
    key = _normalize_email(email)
    query = db.query(User).filter(User.email == key)
    if tenant_id is not None:
        query = query.filter(User.tenant_id == tenant_id)
    matches = query.all()
    user = matches[0] if len(matches) == 1 else None

    if not user:
        logger.info("OTP requested for unknown address (no-op)")
        return

    now = datetime.datetime.utcnow()
    db.query(EmailOTP).filter(
        EmailOTP.email == key,
        EmailOTP.user_id == user.id,
        EmailOTP.consumed_at.is_(None),
    ).update({EmailOTP.consumed_at: now}, synchronize_session=False)

    code = _generate_code()
    db.add(EmailOTP(
        email=key,
        user_id=user.id,
        code_hash=_hash_code(code),
        expires_at=now + datetime.timedelta(seconds=OTP_EXPIRY_SECONDS),
        attempts=0,
    ))
    db.commit()

    _deliver(key, code)
    if user.phone:
        _deliver_sms(user.phone, code, tenant_id=user.tenant_id)
    return code


def verify_otp_and_activate(email: str, otp: str, db: Session, tenant_id: Optional[int] = None) -> User:
    """Verify email OTP and activate user account."""
    key = _normalize_email(email)
    now = datetime.datetime.utcnow()

    generic_failure = HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Invalid or expired OTP. Please request a new one.",
    )

    user_query = db.query(User).filter(User.email == key)
    if tenant_id is not None:
        user_query = user_query.filter(User.tenant_id == tenant_id)
    matching_users = user_query.all()
    if len(matching_users) != 1:
        raise generic_failure
    target_user = matching_users[0]

    challenge = (
        db.query(EmailOTP)
        .filter(EmailOTP.email == key, EmailOTP.user_id == target_user.id, EmailOTP.consumed_at.is_(None))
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

    user = target_user if challenge.user_id == target_user.id else None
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


def _find_user_by_phone(db: Session, normalized: str) -> Optional[User]:
    """Find user by phone number across all common formats (bare, +91, spaced, etc.)."""
    candidates = [
        normalized,
        f"+91{normalized}",
        f"91{normalized}",
        f"+91 {normalized}",
    ]
    if len(normalized) == 10:
        candidates.extend([
            f"+91 {normalized[:5]} {normalized[5:]}",
            f"{normalized[:5]} {normalized[5:]}",
        ])
    for candidate in candidates:
        u = db.query(User).filter(User.phone == candidate).first()
        if u:
            return u
    clean_digits = re.sub(r"\D", "", normalized)
    bind = getattr(db, "bind", None)
    dialect_name = bind.dialect.name if bind else ""
    if dialect_name != "sqlite":
        try:
            from sqlalchemy import func
            match = db.query(User).filter(
                func.regexp_replace(User.phone, r"\D", "", "g").ilike(f"%{clean_digits}")
            ).first()
            if match:
                return match
        except Exception:
            pass

    for u in db.query(User).filter(User.phone.isnot(None)).all():
        if u.phone and re.sub(r"\D", "", u.phone).endswith(clean_digits):
            return u
    return None


def generate_and_store_phone_otp(phone: str, db: Session) -> tuple[str, str]:
    """Issue a 6-digit SMS OTP for customer phone-number LOGIN.

    Sign-in is for existing accounts only: if the phone number is not registered
    we return 404 (ACCOUNT_NOT_FOUND) and never send an OTP or create a user.
    """
    clean_p = _normalize_phone(phone)
    if len(clean_p) < 10:
        raise HTTPException(status_code=400, detail="Invalid mobile number format.")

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

    _deliver_sms(clean_p, code, fallback_email=user.email, tenant_id=user.tenant_id)
    return clean_p, code


# ---------------------------------------------------------------------------
# Login OTP (email 2FA for staff login)
# ---------------------------------------------------------------------------

def generate_login_otp(email: str, db: Session, user_id: Optional[int] = None) -> Optional[str]:
    """Issue a 6-digit email OTP as the second factor for staff login.

    Stored with key ``login:{email}`` to avoid colliding with account-
    verification OTPs issued at registration.  Returns the plaintext code in
    dev mode only so CI can complete the flow without a real inbox.
    """
    key = f"login:{_normalize_email(email)}"
    now = datetime.datetime.utcnow()

    # Invalidate any outstanding login OTPs for this address
    db.query(EmailOTP).filter(
        EmailOTP.email == key,
        EmailOTP.user_id == user_id,
        EmailOTP.consumed_at.is_(None),
    ).update({EmailOTP.consumed_at: now}, synchronize_session=False)

    code = _generate_code()
    db.add(EmailOTP(
        email=key,
        user_id=user_id,
        code_hash=_hash_code(code),
        expires_at=now + datetime.timedelta(seconds=OTP_EXPIRY_SECONDS),
        attempts=0,
    ))
    db.commit()

    _deliver(_normalize_email(email), code)
    user = db.query(User).filter(User.email == _normalize_email(email), User.id == user_id).first()
    if user and user.phone:
        _deliver_sms(user.phone, code, tenant_id=user.tenant_id)

    if not settings.is_production:
        logger.warning("LOGIN_OTP_DEV email=%s code=%s", email, code)
        return code
    return None


def verify_login_otp(email: str, otp: str, db: Session, user_id: Optional[int] = None) -> None:
    """Verify a login OTP.  Raises HTTPException on any failure."""
    key = f"login:{_normalize_email(email)}"
    now = datetime.datetime.utcnow()

    generic_failure = HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Invalid or expired OTP. Please request a new one.",
    )

    query = db.query(EmailOTP).filter(
        EmailOTP.email == key,
        EmailOTP.consumed_at.is_(None),
    )
    if user_id is not None:
        from sqlalchemy import or_
        query = query.filter(or_(EmailOTP.user_id == user_id, EmailOTP.user_id.is_(None)))

    challenge = query.order_by(EmailOTP.id.desc()).first()

    if challenge is None or challenge.expires_at < now:
        raise generic_failure

    if challenge.attempts >= MAX_VERIFY_ATTEMPTS:
        challenge.consumed_at = now
        db.commit()
        logger.warning("LOGIN_OTP_LOCKED email=%s (attempt cap reached)", email)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many incorrect attempts. Please request a new code.",
        )

    challenge.attempts += 1
    db.commit()

    if not hmac.compare_digest(challenge.code_hash, _hash_code(otp.strip())):
        logger.warning("LOGIN_OTP_FAIL email=%s attempt=%d", email, challenge.attempts)
        raise generic_failure

    challenge.consumed_at = now
    db.commit()
    logger.info("LOGIN_OTP_VERIFIED email=%s", email)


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
    user = _find_user_by_phone(db, clean_p)
    if not user:
        raise HTTPException(status_code=404, detail=ACCOUNT_NOT_FOUND_DETAIL)

    challenge.consumed_at = now
    user.is_verified = True
    db.commit()
    db.refresh(user)

    logger.info("PHONE_OTP_LOGIN_SUCCESS phone=%s user_id=%d", clean_p, user.id)
    return user
