"""
Authentication business logic.

Session-6 additions:
  - Login attempt tracking with IP-keyed in-memory store
  - Account lockout after MAX_LOGIN_ATTEMPTS failures (resets on success)
  - Password strength enforcement on registration
"""
from datetime import timedelta
import logging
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
from app.services import refresh_service
from app.services.user_lookup import find_user_by_email
from app.schemas.auth import RegisterRequest, LoginRequest, TokenResponse

logger = logging.getLogger("icms.auth")

# ---------------------------------------------------------------------------
# In-memory login-attempt store  (key: email, value: (count, locked_until))
# ---------------------------------------------------------------------------
# For production at scale, replace this with a Redis-backed store.
# This is intentionally simple and process-local.

_lock = threading.Lock()
_attempts: Dict[str, Tuple[int, float]] = {}   # email → (count, locked_until_epoch)


def _is_locked(email: str) -> Tuple[bool, int]:
    """Return (is_locked, seconds_remaining)."""
    with _lock:
        if email not in _attempts:
            return False, 0
        count, locked_until = _attempts[email]
        if count >= settings.MAX_LOGIN_ATTEMPTS:
            remaining = locked_until - time.time()
            if remaining > 0:
                return True, int(remaining)
            # Lockout expired — reset
            del _attempts[email]
        return False, 0


def _record_failure(email: str) -> None:
    """Increment failure counter; lock the account if threshold is hit."""
    with _lock:
        count, locked_until = _attempts.get(email, (0, 0.0))
        count += 1
        new_locked = (
            time.time() + settings.LOCKOUT_MINUTES * 60
            if count >= settings.MAX_LOGIN_ATTEMPTS
            else locked_until
        )
        _attempts[email] = (count, new_locked)
        if count >= settings.MAX_LOGIN_ATTEMPTS:
            logger.warning(
                "LOCKOUT triggered email=%s after %d failures",
                email,
                count,
            )


def _reset_attempts(email: str) -> None:
    """Clear failure counter after a successful login."""
    with _lock:
        _attempts.pop(email, None)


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
    # Password strength check BEFORE hitting the DB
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

    # B2: strict multi-tenant deployments reject a signup with no resolved
    # tenant instead of silently placing the customer in the default tenant.
    if not request_tenant_id and settings.REQUIRE_TENANT_FOR_SIGNUP:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Select your courier organisation before creating an account.",
        )
    # No tenant context (mobile app / direct API) → fall back to the default
    # tenant so the customer is not locked out of tenant-scoped routes.
    resolved_tenant_id = request_tenant_id or ensure_default_tenant(db)

    # B6: email uniqueness is per-tenant, so the duplicate check must be scoped
    # to the resolved tenant — the same address may already exist under another
    # courier without blocking this signup.
    existing = find_user_by_email(db, email, resolved_tenant_id)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered",
        )

    hashed = get_password_hash(req.password)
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

    token = create_access_token({"sub": str(user.id), "role": user.role, "email": user.email, "tenant_id": user.tenant_id})
    return TokenResponse(
        access_token=token,
        refresh_token=refresh_service.issue(db, user),
        user_id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        tenant_id=user.tenant_id,
        tenant_slug=(user.tenant.slug if user.tenant else None),
    )


def login_user(db: Session, req: LoginRequest, client_ip: str = "unknown", request_tenant_id: int = 1) -> TokenResponse:
    """Authenticate a user.

    Security layers:
    1. Check lockout before DB query (prevents enumeration timing attack)
    2. Constant-time password check via bcrypt
    3. Increment failure counter on bad credentials
    4. Reset counter on success
    5. Audit log on every login attempt
    """
    email = req.email.lower().strip()

    # 1. Lockout check (skipped in development to avoid blocking local logins)
    locked, wait_seconds = (False, 0) if settings.ENV == "development" else _is_locked(email)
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

    # 2. Fetch user (always, so timing is consistent).
    # B6: scope to the resolved tenant when the request carried one (branded web
    # portal / tenant-connected app) so a duplicate email in another tenant is
    # never returned. Header-less clients (request_tenant_id None) fall back to a
    # global lookup — the pre-B6 behaviour — and the tenant-mismatch guard below
    # still applies.
    user = find_user_by_email(db, email, request_tenant_id)

    # 3. Verify credentials
    credentials_valid = (
        user is not None
        and verify_password(req.password, user.hashed_password)
    )

    if not credentials_valid:
        _record_failure(email)
        logger.warning(
            "LOGIN_FAIL email=%s ip=%s",
            email, client_ip,
        )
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
    _reset_attempts(email)

    logger.info(
        "LOGIN_OK user_id=%d email=%s role=%s ip=%s",
        user.id, user.email, user.role, client_ip,
    )

    # MFA interception: superadmin operators with MFA enabled must complete TOTP
    # before receiving real tokens. Issue a short-lived challenge token instead.
    if user.role == "superadmin" and user.mfa_enabled and user.mfa_secret:
        mfa_token = create_access_token(
            {"sub": str(user.id), "mfa_pending": True},
            expires_delta=timedelta(minutes=2),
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
        )

    token = create_access_token({"sub": str(user.id), "role": user.role, "email": user.email, "tenant_id": user.tenant_id})
    return TokenResponse(
        access_token=token,
        refresh_token=refresh_service.issue(db, user),
        user_id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        tenant_id=user.tenant_id,
        tenant_slug=(user.tenant.slug if user.tenant else None),
    )
