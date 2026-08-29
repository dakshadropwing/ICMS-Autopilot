"""OTP service — database-backed email verification codes.

Security properties this module is responsible for:
  * The code is NEVER returned to the caller or written to a normal log.
    It previously came back in the HTTP response body, which meant anyone
    who knew an email address could obtain that account's OTP.
  * Requesting a code does not reveal whether an account exists. The previous
    404 ("No account found with this email address") was an enumeration oracle.
  * Codes are generated with `secrets`, not `random`.
  * Only a keyed hash of the code is stored.
  * Verification attempts are capped, so a 6-digit code cannot be brute-forced
    within its 5-minute lifetime.
"""
import datetime
import hashlib
import hmac
import logging
import secrets

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.email_otp import EmailOTP
from app.models.user import User

logger = logging.getLogger("icms.otp")

OTP_EXPIRY_SECONDS = 300   # 5 minutes
OTP_LENGTH = 6
MAX_VERIFY_ATTEMPTS = 5


def _normalize(email: str) -> str:
    return email.lower().strip()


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


def _deliver(email: str, code: str) -> None:
    """Send the code to the user.

    Email delivery is a no-op while EMAIL_ENABLED is false. To keep local
    development workable the code is logged, but ONLY when explicitly enabled
    and never in production.
    """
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


def generate_and_store_otp(email: str, db: Session) -> None:
    """Issue an OTP for `email`.

    Returns nothing — the code reaches the user out of band. Unknown addresses
    are a silent no-op so this endpoint cannot be used to enumerate accounts.
    """
    key = _normalize(email)
    user = db.query(User).filter(User.email == key).first()

    if not user:
        logger.info("OTP requested for unknown address (no-op)")
        return

    # Invalidate any outstanding codes for this address.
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
    """Verify `otp` for `email`, consume it, and mark the user verified."""
    key = _normalize(email)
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

    # Count the attempt before comparing, so a crash cannot grant a free retry.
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
