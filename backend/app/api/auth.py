"""
Authentication endpoints.

Session-6 additions:
  - Rate limiting on /login and /register (slowapi)
  - Password strength enforcement on /register and /change-password
  - Client IP forwarded to login_user for audit logs
  - Stronger minimum password length on change-password (8 chars, not 6)

Later additions:
  - POST /auth/forgot-password  — sends reset code via email
  - POST /auth/reset-password   — verifies code, sets new password
"""
import bcrypt
import datetime
import hashlib
import hmac
import secrets
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_current_user
from app.core.security import (
    create_access_token,
    validate_password_strength,
    PasswordStrengthError,
)
from app.middleware.rate_limiter import limiter
from app.schemas.auth import (
    RegisterRequest, LoginRequest, TokenResponse,
    OTPSendRequest, OTPSendResponse,
    OTPVerifyRequest, OTPVerifyResponse,
    PhoneOTPSendRequest, PhoneOTPSendResponse,
    PhoneOTPLoginRequest,
    RefreshRequest,
    RefreshResponse,
)
from app.schemas.user import UserOut
from app.services.auth_service import register_user, login_user
from app.services.otp_service import (
    generate_and_store_otp, verify_otp_and_activate,
    generate_and_store_phone_otp, verify_phone_otp_and_get_user,
)
from app.services import refresh_service
from app.models.user import User

router = APIRouter(prefix="/auth", tags=["auth"])


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


from app.core.deps import get_db, get_current_user, resolve_tenant_from_request

# ... (rest stays the same until endpoints) ...

@router.post("/register", response_model=TokenResponse, status_code=201)
@limiter.limit(settings.AUTH_STRICT_RATE_LIMIT)
def register(request: Request, req: RegisterRequest, db: Session = Depends(get_db)):
    """Register a new customer account.

    Rate limit: 5/minute per IP.
    Password is validated against the strength policy before any DB writes.
    """
    request_tenant_id = resolve_tenant_from_request(request, db)
    return register_user(db, req, request_tenant_id=request_tenant_id)


@router.post("/login", response_model=TokenResponse)
@limiter.limit(settings.AUTH_RATE_LIMIT)
def login(request: Request, req: LoginRequest, db: Session = Depends(get_db)):
    """Authenticate with email + password.

    Rate limit: 10/minute per IP (independent of account lockout).
    Failed attempts are also counted per-email; after MAX_LOGIN_ATTEMPTS
    (default 5) the account is locked for LOCKOUT_MINUTES (default 15 min).
    """
    # Use the rightmost trusted IP from X-Forwarded-For to resist header
    # spoofing. Our reverse proxy (Nginx/ALB) appends the real client IP as
    # the last entry, so we take that. If no proxy header exists, fall back
    # to the direct connection address.
    _forwarded = request.headers.get("x-forwarded-for", "")
    if _forwarded:
        # Last entry is appended by our trusted proxy — cannot be forged by client.
        client_ip = _forwarded.split(",")[-1].strip()
    else:
        client_ip = request.client.host if request.client else "unknown"
    request_tenant_id = resolve_tenant_from_request(request, db)
    token_response = login_user(db, req, client_ip=client_ip, request_tenant_id=request_tenant_id)

    # Track superadmin sessions for audit / revocation
    if token_response and getattr(token_response, "role", None) == "superadmin":
        from app.models.superadmin import SuperAdminSession
        import datetime as _dt
        _user = db.query(User).filter(User.email == req.email).first()
        if _user:
            _session = SuperAdminSession(
                user_id=_user.id,
                user_email=_user.email,
                ip_address=client_ip,
                user_agent=request.headers.get("user-agent"),
                created_at=_dt.datetime.utcnow(),
                last_activity_at=_dt.datetime.utcnow(),
            )
            db.add(_session)
            db.commit()

    return token_response


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)):
    """Return the currently authenticated user's profile."""
    return current_user


@router.post("/change-password", status_code=204)
@limiter.limit(settings.AUTH_STRICT_RATE_LIMIT)
def change_password(
    request: Request,
    body: ChangePasswordRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Change the authenticated user's password.

    Enforces the same strength policy as registration.
    """
    # Enforce password strength policy on the NEW password
    try:
        validate_password_strength(body.new_password)
    except PasswordStrengthError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    # Verify current password
    if not bcrypt.checkpw(
        body.current_password.encode(), current_user.hashed_password.encode()
    ):
        raise HTTPException(status_code=400, detail="Current password is incorrect")

    # Hash new password with 12 rounds
    current_user.hashed_password = bcrypt.hashpw(
        body.new_password.encode(), bcrypt.gensalt(rounds=12)
    ).decode()
    db.commit()
    return None


# ---------------------------------------------------------------------------
# OTP — email verification & Phone SMS Login
# ---------------------------------------------------------------------------

@router.post("/otp/send", response_model=OTPSendResponse)
@limiter.limit(settings.AUTH_STRICT_RATE_LIMIT)
def otp_send(request: Request, req: OTPSendRequest, db: Session = Depends(get_db)):
    """Send a 6-digit OTP to the given email for account verification."""
    generate_and_store_otp(req.email, db)
    return OTPSendResponse(
        message="If an account exists for that address, an OTP has been sent. Valid for 5 minutes.",
    )


@router.post("/otp/verify", response_model=OTPVerifyResponse)
@limiter.limit(settings.AUTH_RATE_LIMIT)
def otp_verify(request: Request, req: OTPVerifyRequest, db: Session = Depends(get_db)):
    """Verify the OTP and mark the user account as verified."""
    user = verify_otp_and_activate(req.email, req.otp, db)
    return OTPVerifyResponse(
        message="Email verified successfully. Your account is now active.",
        is_verified=user.is_verified,
    )


@router.post("/phone/otp/send", response_model=PhoneOTPSendResponse)
@limiter.limit(settings.AUTH_STRICT_RATE_LIMIT)
def phone_otp_send(request: Request, req: PhoneOTPSendRequest, db: Session = Depends(get_db)):
    """Send a 6-digit SMS OTP to customer mobile number for instant login."""
    clean_p, code = generate_and_store_phone_otp(req.phone, db)
    dev_code = code if (getattr(settings, "ALLOW_DEV_OTP", False) and not settings.is_production) else None
    return PhoneOTPSendResponse(
        message=f"SMS OTP sent to {clean_p}. Valid for 5 minutes.",
        expires_in_seconds=300,
        dev_otp=dev_code,
    )


@router.post("/phone/otp/verify", response_model=TokenResponse)
@limiter.limit(settings.AUTH_RATE_LIMIT)
def phone_otp_verify(request: Request, req: PhoneOTPLoginRequest, db: Session = Depends(get_db)):
    """Verify SMS OTP and return JWT access token for customer session."""
    user = verify_phone_otp_and_get_user(req.phone, req.otp, db)
    access_token = create_access_token({"sub": str(user.id), "role": user.role})
    refresh_token = refresh_service.issue(
        db, user,
        user_agent=request.headers.get("user-agent"),
        ip_address=getattr(request.client, "host", None),
    )
    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        user_id=user.id,
        email=user.email,
        phone=user.phone,
        full_name=user.full_name,
        role=user.role,
    )


# ---------------------------------------------------------------------------
# Refresh / logout
# ---------------------------------------------------------------------------

@router.post("/refresh", response_model=RefreshResponse)
@limiter.limit(settings.AUTH_RATE_LIMIT)
def refresh_token(
    request: Request,
    body: RefreshRequest,
    db: Session = Depends(get_db),
):
    """Exchange a refresh token for a new access token.

    The refresh token is rotated on every use; presenting a token that has
    already been exchanged revokes the entire family, on the assumption it was
    captured.
    """
    user, new_refresh = refresh_service.rotate(
        db, body.refresh_token,
        user_agent=request.headers.get("user-agent"),
        ip_address=getattr(request.client, "host", None),
    )
    return RefreshResponse(
        access_token=create_access_token({"sub": str(user.id), "role": user.role}),
        refresh_token=new_refresh,
    )


@router.post("/logout", status_code=204)
def logout(
    body: RefreshRequest,
    db: Session = Depends(get_db),
):
    """Revoke a refresh token. The access token remains valid until it expires."""
    refresh_service.revoke(db, body.refresh_token)
    return None


@router.post("/logout-all", status_code=204)
def logout_all(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Revoke every refresh token for the current user (all devices)."""
    refresh_service.revoke_all_for_user(db, current_user.id)
    return None


# ---------------------------------------------------------------------------
# Forgot-password / reset-password
# ---------------------------------------------------------------------------
# We reuse the existing email_otps table with a scoped code so no new
# migration is needed. The code is a 6-char uppercase alphanumeric token.

from app.models.email_otp import EmailOTP
from app.services.email_service import send_password_reset


def _hash_token(token: str) -> str:
    """HMAC-SHA256 of token, keyed with JWT_SECRET. Never store in plaintext."""
    return hmac.new(
        settings.JWT_SECRET.encode(),
        token.encode(),
        hashlib.sha256,
    ).hexdigest()


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    email: EmailStr
    token: str
    new_password: str


@router.post("/forgot-password", status_code=202)
@limiter.limit(settings.AUTH_STRICT_RATE_LIMIT)
def forgot_password(request: Request, body: ForgotPasswordRequest, db: Session = Depends(get_db)):
    """Generate a reset token and email it.

    Always returns 202 — even if the email is not in the system — to prevent
    user enumeration. The token expires in 15 minutes.
    """
    user = db.query(User).filter(User.email == body.email.lower()).first()
    if user:
        token = secrets.token_hex(3).upper()  # 6-char hex uppercase e.g. "A3F9C1"
        code_hash = _hash_token(token)
        expires = datetime.datetime.utcnow() + datetime.timedelta(minutes=15)

        # Invalidate any existing reset OTPs for this email
        db.query(EmailOTP).filter(
            EmailOTP.email == body.email.lower(),
            EmailOTP.consumed_at.is_(None),
        ).delete(synchronize_session=False)

        db.add(EmailOTP(
            email=body.email.lower(),
            code_hash=code_hash,
            expires_at=expires,
        ))
        db.commit()

        send_password_reset(
            to_email=user.email,
            reset_token=token,
            full_name=user.full_name or "",
        )

    return {"message": "If that email is registered, a reset code has been sent."}


@router.post("/reset-password", status_code=204)
@limiter.limit(settings.AUTH_STRICT_RATE_LIMIT)
def reset_password(request: Request, body: ResetPasswordRequest, db: Session = Depends(get_db)):
    """Verify reset token and set a new password."""
    try:
        validate_password_strength(body.new_password)
    except PasswordStrengthError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    code_hash = _hash_token(body.token.upper())
    otp = db.query(EmailOTP).filter(
        EmailOTP.email == body.email.lower(),
        EmailOTP.code_hash == code_hash,
        EmailOTP.consumed_at.is_(None),
        EmailOTP.expires_at > datetime.datetime.utcnow(),
    ).first()

    if not otp:
        raise HTTPException(status_code=400, detail="Invalid or expired reset code.")

    user = db.query(User).filter(User.email == body.email.lower()).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    user.hashed_password = bcrypt.hashpw(
        body.new_password.encode(), bcrypt.gensalt(rounds=12)
    ).decode()
    otp.consumed_at = datetime.datetime.utcnow()
    db.commit()
    return None


# --- Impersonation redemption (unauthenticated — code IS the credential) ---
from app.core.impersonation import redeem_exchange_code


class ImpersonationRedeemRequest(BaseModel):
    code: str


class ImpersonateRedeemResponse(BaseModel):
    access_token: str
    tenant_id: int
    tenant_name: str
    audit_ref: str


@router.post("/impersonation/redeem", response_model=ImpersonateRedeemResponse)
def redeem_impersonation(body: ImpersonationRedeemRequest, db: Session = Depends(get_db)):
    """Exchange a one-time impersonation code for a scoped JWT.

    The code is generated by POST /superadmin/impersonate/{id}, expires in 5
    minutes, and is single-use (atomic UPDATE...RETURNING). No existing
    authentication is needed — the code itself is the credential.
    """
    session = redeem_exchange_code(db=db, code=body.code)
    return ImpersonateRedeemResponse(
        access_token=session.access_token,
        tenant_id=session.tenant_id,
        tenant_name=session.tenant_name,
        audit_ref=session.audit_ref,
    )
