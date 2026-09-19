"""
Security utilities: password hashing, JWT creation/validation,
and password-strength enforcement.

IMPORTANT: we use `bcrypt` directly (NOT passlib) because
passlib is incompatible with bcrypt >= 4.0.
"""
import re
import uuid
from datetime import datetime, timedelta
from typing import Optional

import bcrypt
from jose import JWTError, jwt

from app.core.config import settings


# ---------------------------------------------------------------------------
# Password hashing
# ---------------------------------------------------------------------------

def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Return True if `plain_password` matches the stored bcrypt hash.

    There is deliberately NO development backdoor here: a previous version let
    three hard-coded passwords authenticate any account whose hash matched one
    of them whenever ENV was not "production" (the default is "development"),
    which is exploitable on any staging / misconfigured environment. Seed dev
    accounts with known passwords via fixtures instead.
    """
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
    except (ValueError, TypeError):
        # Malformed/blank stored hash — treat as non-match rather than 500.
        return False


def get_password_hash(password: str) -> str:
    """Return a bcrypt hash of `password` using 12 rounds."""
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


# ---------------------------------------------------------------------------
# Password strength validation
# ---------------------------------------------------------------------------

class PasswordStrengthError(ValueError):
    """Raised when a proposed password does not meet the policy."""
    pass


def validate_password_strength(password: str) -> None:
    """
    Enforce password policy defined in settings.
    Raises PasswordStrengthError with a human-readable message on failure.

    Policy (all configurable via .env):
      - Minimum length: MIN_PASSWORD_LENGTH (default 8)
      - At least one uppercase letter  (REQUIRE_UPPERCASE=true)
      - At least one digit             (REQUIRE_DIGIT=true)
    """
    errors = []

    if len(password) < settings.MIN_PASSWORD_LENGTH:
        errors.append(
            f"at least {settings.MIN_PASSWORD_LENGTH} characters"
        )

    if settings.REQUIRE_UPPERCASE and not re.search(r"[A-Z]", password):
        errors.append("at least one uppercase letter")

    if settings.REQUIRE_DIGIT and not re.search(r"\d", password):
        errors.append("at least one number")

    if errors:
        raise PasswordStrengthError(
            "Password must contain " + ", ".join(errors) + "."
        )


# ---------------------------------------------------------------------------
# JWT
# ---------------------------------------------------------------------------

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    """
    Create a signed JWT.

    Claims added beyond caller-supplied `data`:
      - exp  : expiry timestamp
      - iat  : issued-at timestamp (aids token inspection / audit)
      - jti  : unique token ID (enables future server-side revocation)
    """
    to_encode = data.copy()
    now = datetime.utcnow()
    expire = now + (
        expires_delta or timedelta(minutes=settings.JWT_EXPIRE_MINUTES)
    )
    to_encode.update({
        "exp": expire,
        "iat": now,
        "jti": uuid.uuid4().hex,   # unique token ID for future blacklisting
    })
    return jwt.encode(to_encode, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> Optional[dict]:
    """
    Decode and verify a JWT. Returns the payload dict or None on any error
    (expired, bad signature, malformed).
    """
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALGORITHM],
        )
        return payload
    except JWTError:
        return None
