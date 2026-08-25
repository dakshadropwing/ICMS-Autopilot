"""
OTP service — in-memory store (replace with Redis for production).

Generates a 6-digit OTP, stores it with expiry, and verifies it.
On successful verify: marks user.is_verified = True.
"""
import logging
import random
import threading
import time
from typing import Dict, Tuple

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.user import User

logger = logging.getLogger("icms.otp")

# ---------------------------------------------------------------------------
# In-memory OTP store  {email: (otp_code, expires_at_epoch)}
# ---------------------------------------------------------------------------
_lock = threading.Lock()
_otp_store: Dict[str, Tuple[str, float]] = {}

OTP_EXPIRY_SECONDS = 300   # 5 minutes
OTP_LENGTH = 6


def _generate_otp() -> str:
    return str(random.randint(10 ** (OTP_LENGTH - 1), 10**OTP_LENGTH - 1))


def generate_and_store_otp(email: str, db: Session) -> str:
    """Generate OTP for the given email. Raises 404 if user not found."""
    user = db.query(User).filter(User.email == email.lower().strip()).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No account found with this email address.",
        )

    otp = _generate_otp()
    expires_at = time.time() + OTP_EXPIRY_SECONDS

    with _lock:
        _otp_store[email.lower().strip()] = (otp, expires_at)

    logger.info("OTP_GENERATED email=%s otp=%s (dev-only log)", email, otp)

    # TODO: Replace the return value with an SMS/Email send call in production.
    # For now the OTP is returned in the response body for development.
    return otp


def verify_otp_and_activate(email: str, otp: str, db: Session) -> User:
    """Verify OTP and mark user as verified. Raises on failure."""
    key = email.lower().strip()

    with _lock:
        entry = _otp_store.get(key)

    if not entry:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No OTP found for this email. Please request a new one.",
        )

    stored_otp, expires_at = entry

    if time.time() > expires_at:
        with _lock:
            _otp_store.pop(key, None)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="OTP has expired. Please request a new one.",
        )

    if otp.strip() != stored_otp:
        logger.warning("OTP_FAIL email=%s", email)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid OTP. Please check and try again.",
        )

    # Valid — consume OTP and activate user
    with _lock:
        _otp_store.pop(key, None)

    user = db.query(User).filter(User.email == key).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    user.is_verified = True
    db.commit()
    db.refresh(user)

    logger.info("OTP_VERIFIED email=%s user_id=%d", email, user.id)
    return user
