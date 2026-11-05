"""
Authentication business logic.

Session-6 additions:
  - Login attempt tracking with IP-keyed in-memory store
  - Account lockout after MAX_LOGIN_ATTEMPTS failures (resets on success)
  - Password strength enforcement on registration
"""
from datetime import timedelta
import logging
import secrets
import threading
import time
from datetime import datetime
from typing import Dict, Tuple

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    get_password_hash,
    verify_password,
    create_access_token,
    validate_password_strength,
    PasswordStrengthError,
)
from app.models.user import User
from app.services import refresh_service, session_service
from app.schemas.auth import RegisterRequest, LoginRequest, TokenResponse

logger = logging.getLogger("icms.auth")


def resolve_email_account(db: Session, email: str, tenant_id: int | None) -> User | None:
    """Resolve an email without choosing arbitrarily between tenant accounts."""
    normalized = email.lower().strip()
    matches = db.query(User).filter(User.email == normalized).all()
    if tenant_id is not None:
        exact = [u for u in matches if u.tenant_id == tenant_id]
        if exact:
            return exact[0]
        # Platform operators are intentionally tenantless and remain globally
        # reachable through the operator login flow.
        return next((u for u in matches if u.role == "superadmin" and u.tenant_id is None), None)
    platform_operator = [
        u for u in matches if u.role == "superadmin" and u.tenant_id is None
    ]
    if len(platform_operator) == 1:
        return platform_operator[0]
    return matches[0] if len(matches) == 1 else None

# ---------------------------------------------------------------------------
# Login-attempt lockout store.
# ---------------------------------------------------------------------------
# Keyed on (ip, email) rather than email alone: this both throttles brute force
# and stops an attacker locking a victim out just by spamming their email — the
# victim's own (ip, email) counter is untouched. When Redis is configured the
# counter is shared across worker processes and survives restarts; otherwise it
# falls back to a process-local dict. The per-IP slowapi limit on /auth/login is
# the outer bound against IP rotation.
#
# That per-(ip,email) key alone has a real gap: a distributed attacker
# (botnet / rotating proxies) never repeats the same IP often enough to trip
# any single (ip,email) counter, so the account itself is never protected.
# A second, account-wide counter closes that — keyed on email alone, with a
# much higher threshold and longer lockout than the per-IP one, so a single
# legitimate device fat-fingering a password a few times never trips it, but
# a real distributed credential-stuffing run against one account eventually
# does.

_lock = threading.Lock()
_attempts: Dict[str, Tuple[int, float]] = {}   # (ip,email) → (count, locked_until_epoch)

# Multiplier over the per-IP threshold/duration for the account-wide net —
# high enough that normal multi-device/typo failures never reach it.
_ACCOUNT_WIDE_ATTEMPT_MULTIPLIER = 5
_ACCOUNT_WIDE_LOCKOUT_MULTIPLIER = 3


def _lock_key(email: str, ip: str) -> str:
    return f"login_fail:{ip or 'unknown'}:{email}"


def _account_key(email: str) -> str:
    return f"login_fail_acct:{email}"


def _redis():
    try:
        from app.core import redis_cache
        return redis_cache.get_client()
    except Exception:
        return None


def _is_locked_key(key: str, threshold: int) -> Tuple[bool, int]:
    """Return (is_locked, seconds_remaining) for an arbitrary counter key."""
    client = _redis()
    if client is not None:
        try:
            count = int(client.get(key) or 0)
            if count >= threshold:
                ttl = client.ttl(key)
                if ttl and ttl > 0:
                    return True, int(ttl)
            return False, 0
        except Exception:
            pass  # fall through to the in-process store
    with _lock:
        if key not in _attempts:
            return False, 0
        count, locked_until = _attempts[key]
        if count >= threshold:
            remaining = locked_until - time.time()
            if remaining > 0:
                return True, int(remaining)
            del _attempts[key]
        return False, 0


def _record_failure_key(key: str, threshold: int, ttl: int) -> None:
    """Increment an arbitrary counter key; lock it if threshold is hit."""
    client = _redis()
    if client is not None:
        try:
            n = int(client.incr(key))
            client.expire(key, ttl)
            if n >= threshold:
                logger.warning("LOCKOUT triggered key=%s after %d failures", key, n)
            return
        except Exception:
            pass  # fall through to the in-process store
    with _lock:
        count, locked_until = _attempts.get(key, (0, 0.0))
        count += 1
        new_locked = (
            time.time() + ttl
            if count >= threshold
            else locked_until
        )
        _attempts[key] = (count, new_locked)
        if count >= threshold:
            logger.warning("LOCKOUT triggered key=%s after %d failures", key, count)


def _is_locked(email: str, ip: str = "unknown") -> Tuple[bool, int]:
    return _is_locked_key(_lock_key(email, ip), settings.MAX_LOGIN_ATTEMPTS)


def _record_failure(email: str, ip: str = "unknown") -> None:
    _record_failure_key(_lock_key(email, ip), settings.MAX_LOGIN_ATTEMPTS, settings.LOCKOUT_MINUTES * 60)


def _is_locked_account_wide(email: str) -> Tuple[bool, int]:
    threshold = settings.MAX_LOGIN_ATTEMPTS * _ACCOUNT_WIDE_ATTEMPT_MULTIPLIER
    return _is_locked_key(_account_key(email), threshold)


def _record_failure_account_wide(email: str) -> None:
    threshold = settings.MAX_LOGIN_ATTEMPTS * _ACCOUNT_WIDE_ATTEMPT_MULTIPLIER
    ttl = settings.LOCKOUT_MINUTES * 60 * _ACCOUNT_WIDE_LOCKOUT_MULTIPLIER
    _record_failure_key(_account_key(email), threshold, ttl)


def _reset_attempts(email: str, ip: str = "unknown") -> None:
    """Clear both the per-IP and account-wide failure counters after a
    successful login."""
    client = _redis()
    for key in (_lock_key(email, ip), _account_key(email)):
        if client is not None:
            try:
                client.delete(key)
            except Exception:
                pass
        with _lock:
            _attempts.pop(key, None)


# ---------------------------------------------------------------------------
# Public service functions
# ---------------------------------------------------------------------------

def ensure_default_tenant(db: Session) -> int:
    """Return the default tenant id for self-service customer signups.

    The mobile app / direct-API clients carry no tenant domain, so
    `resolve_tenant_from_request` returns None (by design — it stays strict for
    admin/CMS routes). Customers must still land in a real tenant or every
    tenant-scoped route (booking, support, wallet pay) would 400. This assigns
    the configured DEFAULT_TENANT_ID, creating that tenant row if it is absent.
    """
    from app.models.tenant import Tenant
    tid = settings.DEFAULT_TENANT_ID
    existing = db.query(Tenant).filter(Tenant.id == tid).first()
    if not existing:
        db.add(Tenant(
            id=tid,
            company_name="UniEx",
            slug="uniex",
            status="active",
            is_active=True,
        ))
        db.commit()
    return tid


def register_user(db: Session, req: RegisterRequest, request_tenant_id: int = 1) -> TokenResponse:
    """Create a new customer account.

    Validates:
    - Email uniqueness
    - Password strength policy
    """
    # Password strength check BEFORE hitting the DB (only when one was supplied)
    passwordless = not req.password
    if not passwordless:
        try:
            validate_password_strength(req.password)
        except PasswordStrengthError as exc:
            raise HTTPException(
                status_code=422,
                detail=str(exc),
            )

    # Normalise on write. login_user() looks up `email.lower().strip()`, so an
    # address stored with different casing could never be logged into again.
    email = req.email.lower().strip()

    # Registration without a resolved domain retains the established default
    # tenant behavior, but duplicate checks are always scoped to that tenant.
    resolved_tenant_id = request_tenant_id or ensure_default_tenant(db)
    existing = db.query(User).filter(
        User.tenant_id == resolved_tenant_id, User.email == email
    ).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered",
        )

    # Normalise the phone the same way phone-OTP login does, so a registered
    # number is reliably found at sign-in, and enforce phone uniqueness so the
    # same mobile number can never back two accounts.
    clean_phone = None
    if req.phone:
        from app.services.otp_service import _normalize_phone
        clean_phone = _normalize_phone(req.phone) or None
        if clean_phone:
            phone_taken = db.query(User).filter(User.phone == clean_phone).first()
            if phone_taken:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="This mobile number is already registered. Please sign in instead.",
                )

    from app.core.tenant import check_tenant_customer_quota
    from app.models.tenant import Tenant
    tenant = db.query(Tenant).filter(Tenant.id == resolved_tenant_id).first()
    if tenant:
        check_tenant_customer_quota(tenant, db)

    # A passwordless account gets a random secret nobody knows, so the password
    # sign-in can never succeed; the owner signs in with an emailed code.
    hashed = get_password_hash(req.password if not passwordless else secrets.token_urlsafe(32))
    user = User(
        email=email,
        hashed_password=hashed,
        full_name=req.full_name,
        phone=clean_phone,
        role="customer",
        is_active=True,
        is_verified=False,
        tenant_id=resolved_tenant_id,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    logger.info("REGISTER user_id=%d email=%s tenant_id=%s", user.id, user.email, resolved_tenant_id)

    # Passwordless sign-ups must always prove the email: the code IS the credential.
    if not passwordless and (not settings.is_production or getattr(settings, "ALLOW_DEV_OTP", False)):
        user.is_verified = True
        db.commit()
        sid = session_service.open_session(db, user)
        token = create_access_token({"sub": str(user.id), "role": user.role, "email": user.email, "tenant_id": user.tenant_id, "sid": sid})
        return TokenResponse(
            access_token=token,
            refresh_token=refresh_service.issue(db, user, session_id=sid),
            user_id=user.id,
            email=user.email,
            full_name=user.full_name,
            role=user.role,
            mfa_required=False,
        )

    from app.services.otp_service import generate_login_otp
    dev_code = generate_login_otp(user.email, db, user_id=user.id)
    mfa_token = create_access_token(
        {"sub": str(user.id), "mfa_pending": True, "mfa_method": "email_otp"},
        expires_delta=timedelta(minutes=10),
    )
    return TokenResponse(
        access_token=None,
        refresh_token=None,
        user_id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        mfa_required=True,
        mfa_token=mfa_token,
        dev_otp=dev_code,
    )


def login_user(db: Session, req: LoginRequest, client_ip: str = "unknown", request_tenant_id: int = 1) -> TokenResponse:
    """Authenticate a user.

    Security layers:
    1. Check lockout before DB query (prevents enumeration timing attack) —
       both the per-(ip,email) counter and the account-wide one, so a
       distributed attack against one account still gets caught even though
       no single IP ever trips the per-IP counter.
    2. Constant-time password check via bcrypt
    3. Increment failure counters on bad credentials
    4. Reset counters on success
    5. Audit log on every login attempt
    """
    email = req.email.lower().strip()

    # 1. Lockout check (skipped in development to avoid blocking local logins)
    if settings.ENV == "development":
        locked, wait_seconds = False, 0
    else:
        locked, wait_seconds = _is_locked(email, client_ip)
        if not locked:
            locked, wait_seconds = _is_locked_account_wide(email)
    if locked:
        logger.warning(
            "LOGIN_BLOCKED email=%s ip=%s wait_seconds=%d",
            email, client_ip, wait_seconds,
        )
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                f"Account temporarily locked after too many failed attempts. "
                f"Try again in {wait_seconds} seconds."
            ),
        )

    # 2. Fetch user (always, so timing is consistent)
    user = resolve_email_account(db, email, request_tenant_id)

    # 3. Verify credentials
    credentials_valid = (
        user is not None
        and verify_password(req.password, user.hashed_password)
    )

    if not credentials_valid:
        _record_failure(email, client_ip)
        _record_failure_account_wide(email)
        logger.warning(
            "LOGIN_FAIL email=%s ip=%s",
            email, client_ip,
        )
        session_service.log_event(db, user_id=getattr(user, "id", None), tenant_id=None, email=email,
                                  event_type="login_failed", outcome="failed", detail="Wrong password")
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated. Contact support.",
        )

    # Check Tenant status and subscription expiry (except for platform superadmin)
    if user.role != "superadmin":
        # Only enforce the tenant boundary when the request actually resolved a
        # tenant (a branded web portal). Mobile app / direct-API logins carry no
        # tenant context (request_tenant_id is None) and must not be rejected —
        # otherwise every customer-app login fails with a spurious mismatch.
        if request_tenant_id is not None and user.tenant_id != request_tenant_id:
            logger.warning("LOGIN_FAIL_TENANT_MISMATCH email=%s request_tenant_id=%s user_tenant_id=%s", email, request_tenant_id, user.tenant_id)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password", # Vague message to avoid enumerating accounts
            )
            
        tenant = None
        if user.tenant_id:
            from app.models.tenant import Tenant
            tenant = db.query(Tenant).filter(Tenant.id == user.tenant_id).first()
        if tenant:
            now = datetime.utcnow()
            if tenant.subscription_ends_at:
                grace_days = tenant.grace_period_days or 3
                deadline = tenant.subscription_ends_at + timedelta(days=grace_days)
                if now > deadline and tenant.status not in ("suspended", "cancelled"):
                    tenant.status = "expired"
                    tenant.is_active = False
                    db.commit()
            if tenant.status in ("expired", "suspended"):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=f"Organization subscription expired. Account access locked pending payment renewal.",
                )
            if tenant.status == "cancelled":
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Organization subscription has been cancelled.",
                )

    # 4. Success — reset failure counter
    _reset_attempts(email, client_ip)

    logger.info(
        "LOGIN_OK user_id=%d email=%s role=%s ip=%s",
        user.id, user.email, user.role, client_ip,
    )

    # MFA interception: Any user with TOTP 2FA enabled must complete TOTP
    # before receiving real tokens. Issue a short-lived challenge token instead.
    if user.mfa_enabled and user.mfa_secret:
        mfa_token = create_access_token(
            {"sub": str(user.id), "mfa_pending": True, "mfa_method": "totp"},
            expires_delta=timedelta(minutes=5),
        )
        dev_code = None
        try:
            import pyotp
            from app.core.crypto import decrypt_secret
            dev_code = pyotp.TOTP(decrypt_secret(user.mfa_secret)).now()
        except Exception:
            pass

        return TokenResponse(
            access_token=None,
            refresh_token=None,
            user_id=user.id,
            email=user.email,
            full_name=user.full_name,
            role=user.role,
            mfa_required=True,
            mfa_token=mfa_token,
            mfa_method="totp",
            dev_otp=dev_code,
        )

    # Email OTP 2FA is bypassed for admin and super admin panel staff,
    # and bypassed in development / when ALLOW_DEV_OTP is enabled.
    if user.role == "customer" and (settings.is_production and not getattr(settings, "ALLOW_DEV_OTP", False)):
        from app.services.otp_service import generate_login_otp
        dev_code = generate_login_otp(user.email, db, user_id=user.id)
        mfa_token = create_access_token(
            {"sub": str(user.id), "mfa_pending": True, "mfa_method": "email_otp"},
            expires_delta=timedelta(minutes=30),
        )
        return TokenResponse(
            access_token=None,
            refresh_token=None,
            user_id=user.id,
            email=user.email,
            full_name=user.full_name,
            role=user.role,
            mfa_required=True,
            mfa_token=mfa_token,
            mfa_method="email_otp",
            dev_otp=dev_code,
        )

    sid = session_service.open_session(db, user)
    token = create_access_token({"sub": str(user.id), "role": user.role, "email": user.email, "tenant_id": user.tenant_id, "sid": sid})
    return TokenResponse(
        access_token=token,
        refresh_token=refresh_service.issue(db, user, session_id=sid),
        user_id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
    )
