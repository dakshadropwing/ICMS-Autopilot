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
import logging
import re
import secrets
from typing import List, Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session

from app.core import auth_cookies
from app.core.config import settings
from app.core.deps import get_db, get_current_user
from app.core.security import (
    create_access_token,
    validate_password_strength,
    PasswordStrengthError,
    verify_password,
    get_password_hash,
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
from app.services.auth_service import register_user, login_user, resolve_email_account
from app.services.otp_service import (
    generate_and_store_otp, verify_otp_and_activate,
    generate_and_store_phone_otp, verify_phone_otp_and_get_user,
)
from app.services import refresh_service, session_service
from app.models.user import User

logger = logging.getLogger("icms.auth")


router = APIRouter(prefix="/auth", tags=["auth"])


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


from app.core.deps import (
    get_db,
    get_current_user,
    resolve_tenant_from_request,
    resolve_tenant_for_authentication,
)

# ... (rest stays the same until endpoints) ...

@router.post("/register", response_model=TokenResponse, status_code=201)
@limiter.limit(settings.AUTH_STRICT_RATE_LIMIT)
def register(request: Request, response: Response, req: RegisterRequest, db: Session = Depends(get_db)):
    """Register a new customer account.

    Rate limit: 5/minute per IP.
    Password is validated against the strength policy before any DB writes.
    """
    request_tenant_id = resolve_tenant_from_request(request, db)
    return auth_cookies.finish_token_response(
        request, response, register_user(db, req, request_tenant_id=request_tenant_id))


@router.post("/login", response_model=TokenResponse)
@limiter.limit(settings.AUTH_RATE_LIMIT)
def login(request: Request, response: Response, req: LoginRequest, db: Session = Depends(get_db)):
    """Authenticate with email + password."""
    _forwarded = request.headers.get("x-forwarded-for", "")
    if _forwarded:
        # X-Forwarded-For: <client>, <proxy1>, <proxy2>
        # The original client IP is always the FIRST element.
        client_ip = _forwarded.split(",")[0].strip()
    else:
        client_ip = request.client.host if request.client else "unknown"
    request_tenant_id = resolve_tenant_for_authentication(request, db)
    token_response = login_user(db, req, client_ip=client_ip, request_tenant_id=request_tenant_id)

    # Track superadmin sessions for audit / revocation (only when MFA is not pending)
    if (
        token_response
        and getattr(token_response, "role", None) == "superadmin"
        and not getattr(token_response, "mfa_required", False)
    ):
        from app.models.superadmin import SuperAdminSession
        import datetime as _dt
        _user = db.query(User).filter(User.id == token_response.user_id).first()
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

    return auth_cookies.finish_token_response(request, response, token_response)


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
    if not current_user.hashed_password or not verify_password(
        body.current_password, current_user.hashed_password
    ):
        raise HTTPException(status_code=400, detail="Current password is incorrect")

    # Hash new password with 12 rounds
    current_user.hashed_password = get_password_hash(body.new_password)
    db.commit()

    # Revoke every refresh token for this user so a stolen/compromised session
    # cannot survive the password change (mirrors reset_password). The caller's
    # own refresh token is invalidated too and must re-login for a new pair.
    try:
        refresh_service.revoke_all_for_user(db, current_user.id)
    except Exception:
        pass
    return None


# ---------------------------------------------------------------------------
# OTP — email verification & Phone SMS Login
# ---------------------------------------------------------------------------

@router.post("/otp/send", response_model=OTPSendResponse)
@limiter.limit(settings.AUTH_STRICT_RATE_LIMIT)
def otp_send(request: Request, req: OTPSendRequest, db: Session = Depends(get_db)):
    """Send a 6-digit OTP to the given email for account verification."""
    tenant_id = resolve_tenant_for_authentication(request, db)
    code = generate_and_store_otp(req.email, db, tenant_id=tenant_id)
    dev_code = code if (not settings.is_production and (getattr(settings, "ALLOW_DEV_OTP", False) or getattr(settings, "OTP_DEBUG_LOG", False))) else None
    return OTPSendResponse(
        message="If an account exists for that address, an OTP has been sent. Valid for 5 minutes.",
        dev_otp=dev_code,
    )


@router.post("/otp/verify", response_model=OTPVerifyResponse)
@limiter.limit(settings.AUTH_RATE_LIMIT)
def otp_verify(request: Request, req: OTPVerifyRequest, db: Session = Depends(get_db)):
    """Verify the OTP and mark the user account as verified."""
    tenant_id = resolve_tenant_for_authentication(request, db)
    user = verify_otp_and_activate(req.email, req.otp, db, tenant_id=tenant_id)
    return OTPVerifyResponse(
        message="Email verified successfully. Your account is now active.",
        is_verified=user.is_verified,
    )


@router.post("/phone/otp/send", response_model=PhoneOTPSendResponse)
@limiter.limit(settings.AUTH_STRICT_RATE_LIMIT)
def phone_otp_send(request: Request, req: PhoneOTPSendRequest, db: Session = Depends(get_db)):
    """Send a 6-digit SMS OTP to customer mobile number for instant login."""
    clean_p, code = generate_and_store_phone_otp(req.phone, db)
    dev_code = code if (not settings.is_production and (getattr(settings, "ALLOW_DEV_OTP", False) or getattr(settings, "OTP_DEBUG_LOG", False))) else None
    return PhoneOTPSendResponse(
        message=f"SMS OTP sent to {clean_p}. Valid for 5 minutes.",
        expires_in_seconds=300,
        dev_otp=dev_code,
    )


@router.post("/phone/otp/verify", response_model=TokenResponse)
@limiter.limit(settings.AUTH_RATE_LIMIT)
def phone_otp_verify(request: Request, response: Response, req: PhoneOTPLoginRequest, db: Session = Depends(get_db)):
    """Verify SMS OTP and return JWT access token for customer session."""
    user = verify_phone_otp_and_get_user(req.phone, req.otp, db)
    sid = session_service.open_session(db, user)
    access_token = create_access_token({"sub": str(user.id), "role": user.role, "email": user.email, "tenant_id": user.tenant_id, "sid": sid})
    refresh_token = refresh_service.issue(
        db, user,
        user_agent=request.headers.get("user-agent"),
        ip_address=getattr(request.client, "host", None),
        session_id=sid,
    )
    return auth_cookies.finish_token_response(request, response, TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        user_id=user.id,
        email=user.email,
        phone=user.phone,
        full_name=user.full_name,
        role=user.role,
    ))


# ---------------------------------------------------------------------------
# Refresh / logout
# ---------------------------------------------------------------------------

@router.post("/refresh", response_model=RefreshResponse)
@limiter.limit(settings.AUTH_RATE_LIMIT)
def refresh_token(
    request: Request,
    response: Response,
    body: Optional[RefreshRequest] = None,
    db: Session = Depends(get_db),
):
    """Exchange a refresh token for a new access token.

    The refresh token is rotated on every use; presenting a token that has
    already been exchanged revokes the entire family, on the assumption it was
    captured.

    Cookie clients (X-UniEx-App) send the refresh token as a path-scoped httpOnly cookie and receive rotated
    cookies; the Origin must be trusted. Other clients still pass it in the body.
    """
    app = auth_cookies.cookies_requested(request)
    raw = None
    if app:
        auth_cookies.enforce_origin(request)
        raw = auth_cookies.read_refresh_cookie(request)
    if not raw and body is not None:
        raw = body.refresh_token
    if not raw:
        if app:
            error = JSONResponse(status_code=401, content={"detail": "Not authenticated"})
            auth_cookies.clear_auth_cookies(error, app)
            return error
        raise HTTPException(status_code=401, detail="Invalid refresh token.")
    try:
        user, new_refresh, sid = refresh_service.rotate(
            db, raw,
            user_agent=request.headers.get("user-agent"),
            ip_address=getattr(request.client, "host", None),
        )
    except HTTPException as exc:
        if not app:
            raise
        # A bad, reused or expired refresh token must not leave the dead cookies behind.
        error = JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})
        auth_cookies.clear_auth_cookies(error, app)
        return error
    claims = {"sub": str(user.id), "role": user.role, "email": user.email, "tenant_id": user.tenant_id}
    if sid:
        claims["sid"] = sid
    access = create_access_token(claims)
    if app:
        auth_cookies.set_auth_cookies(response, app, access, new_refresh)
        return RefreshResponse(csrf_token=auth_cookies.issue_csrf_token(app, user.id))
    if not settings.AUTH_LEGACY_TOKEN_BODY:
        raise HTTPException(status_code=400, detail="This client must send X-UniEx-App; tokens are not returned in the response body.")
    return RefreshResponse(access_token=access, refresh_token=new_refresh)


class SessionOut(BaseModel):
    user: UserOut
    csrf_token: Optional[str] = None


@router.get("/session", response_model=SessionOut)
def current_session(request: Request, current_user: User = Depends(get_current_user)):
    """Session restoration for the browser apps: who is signed in, plus the CSRF token to send on writes.

    A safe (GET) request, so it needs no CSRF token itself; it only answers an authenticated caller.
    """
    app = auth_cookies.cookies_requested(request)
    return {
        "user": current_user,
        "csrf_token": auth_cookies.issue_csrf_token(app, current_user.id) if app else None,
    }


@router.post("/logout", status_code=204)
def logout(
    request: Request,
    response: Response,
    body: Optional[RefreshRequest] = None,
    db: Session = Depends(get_db),
):
    """End the session behind a refresh token and, for cookie clients, clear the auth cookies.

    Always clears the cookies (even when the token is already gone), so a half-expired browser session cannot
    get stuck signed in. Cookie clients must come from a trusted Origin.
    """
    app = auth_cookies.cookies_requested(request)
    if app:
        auth_cookies.enforce_origin(request)
    raw = (auth_cookies.read_refresh_cookie(request) if app else None) or (body.refresh_token if body else None) or ""
    # Revoke the refresh token and end the session it belongs to.
    from app.models.refresh_token import RefreshToken
    record = db.query(RefreshToken).filter(
        RefreshToken.token_hash == refresh_service._hash(raw)
    ).first()
    refresh_service.revoke(db, raw)
    if record and record.session_id:
        user = db.get(User, record.user_id)
        session_service.end_sessions(db, record.user_id, "logout", only_sid=record.session_id)
        session_service.log_event(db, user_id=record.user_id, tenant_id=user.tenant_id if user else None,
                                  email=user.email if user else None, event_type="logout", outcome="success")
        db.commit()
    if app:
        auth_cookies.clear_auth_cookies(response, app)
    return None


@router.post("/logout-all", status_code=204)
def logout_all(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Revoke every refresh token for the current user (all devices)."""
    refresh_service.revoke_all_for_user(db, current_user.id)
    session_service.end_sessions(db, current_user.id, "logout_all")
    session_service.log_event(db, user_id=current_user.id, tenant_id=current_user.tenant_id,
                              email=current_user.email, event_type="logout_all", outcome="success")
    db.commit()
    app = auth_cookies.cookies_requested(request)
    if app:
        auth_cookies.clear_auth_cookies(response, app)
    return None


class SecurityPreferencesIn(BaseModel):
    session_timeout_minutes: Optional[int] = None
    suspicious_login_alerts: Optional[bool] = None
    single_device_enforcement: Optional[bool] = None
    strict_ip_check: Optional[bool] = None


def _current_sid(request: Request) -> Optional[str]:
    from app.core.security import decode_access_token
    return (decode_access_token(auth_cookies.request_token(request)) or {}).get("sid")


# Devices currently signed in to this account; the one making this request is marked is_current.
@router.get("/sessions")
def list_my_sessions(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return {"sessions": session_service.list_sessions(db, current_user.id, _current_sid(request))}


# Signs one device out. Its refresh tokens are revoked too, so it cannot silently renew.
@router.delete("/sessions/{session_id}", status_code=204)
def revoke_my_session(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from app.models.user_session import UserSession
    session = db.get(UserSession, session_id)
    if session is None or session.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Session not found.")
    if session.revoked_at is None:
        session_service.end_sessions(db, current_user.id, "revoked_by_user", only_sid=session_id)
        session_service.log_event(db, user_id=current_user.id, tenant_id=current_user.tenant_id,
                                  email=current_user.email, event_type="session_revoked", outcome="warning",
                                  detail=f"{session.browser} on {session.operating_system}")
        db.commit()
    return None


@router.post("/sessions/revoke-others")
def revoke_other_sessions(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ended = session_service.end_sessions(db, current_user.id, "revoked_by_user", except_sid=_current_sid(request))
    session_service.log_event(db, user_id=current_user.id, tenant_id=current_user.tenant_id,
                              email=current_user.email, event_type="sessions_revoked", outcome="warning",
                              detail=f"{ended} other session(s) signed out")
    db.commit()
    return {"ended": ended}


@router.get("/security/events")
def my_security_events(
    limit: int = 50,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return {"events": session_service.list_events(db, current_user.id, limit=min(max(limit, 1), 200))}


@router.get("/security/preferences")
def get_security_preferences(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return session_service.preferences_view(db, current_user)


@router.put("/security/preferences")
def update_security_preferences(
    body: SecurityPreferencesIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    import datetime as _dt
    import json as _json
    if body.session_timeout_minutes is not None and body.session_timeout_minutes not in session_service.ALLOWED_TIMEOUT_MINUTES:
        raise HTTPException(status_code=422, detail="Session timeout must be one of 15, 30, 60, 120, 480 or 1440 minutes.")
    prefs = session_service.get_preferences(db, current_user.id)
    changed = {}
    if body.session_timeout_minutes is not None:
        prefs.session_timeout_minutes = body.session_timeout_minutes
        changed["session_timeout_minutes"] = body.session_timeout_minutes
    for field in ("suspicious_login_alerts", "single_device_enforcement", "strict_ip_check"):
        value = getattr(body, field)
        if value is not None:
            setattr(prefs, field, value)
            changed[field] = value
    prefs.updated_at = _dt.datetime.utcnow()
    db.add(prefs)
    if changed:
        session_service.log_event(db, user_id=current_user.id, tenant_id=current_user.tenant_id,
                                  email=current_user.email, event_type="security_preferences_updated",
                                  outcome="success", detail=_json.dumps(changed))
    db.commit()
    return session_service.preferences_view(db, current_user)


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


@router.post("/forgot-password", status_code=200)
@limiter.limit(settings.AUTH_STRICT_RATE_LIMIT)
def forgot_password(request: Request, body: ForgotPasswordRequest, db: Session = Depends(get_db)):
    """Issue a password-reset code if the email is registered.

    Always returns the SAME generic response whether or not the account exists,
    and never echoes the address back — the previous 404 "email is not
    registered" let anyone enumerate which emails have accounts.
    """
    generic = {"message": "If an account exists for that email, a password reset code has been sent."}
    tenant_id = resolve_tenant_for_authentication(request, db)
    user = resolve_email_account(db, body.email, tenant_id)
    if not user:
        return generic

    token = secrets.token_hex(6).upper()  # 12-char hex, 48 bits — matches the UI's maxLength=12
    code_hash = _hash_token(token)
    expires = datetime.datetime.utcnow() + datetime.timedelta(minutes=15)

    # Invalidate any existing reset OTPs for this email
    db.query(EmailOTP).filter(
        EmailOTP.email == body.email.lower(),
        EmailOTP.user_id == user.id,
        EmailOTP.consumed_at.is_(None),
    ).delete(synchronize_session=False)

    db.add(EmailOTP(
        email=body.email.lower(),
        user_id=user.id,
        code_hash=code_hash,
        expires_at=expires,
    ))
    db.commit()

    send_password_reset(
        to_email=user.email,
        reset_token=token,
        full_name=user.full_name or "",
    )

    if user.phone:
        try:
            from app.services.notification_service import send_sms, send_twilio_whatsapp
            sms_text = f"Your UniEx password reset code is {token}. Valid for 15 minutes. Do not share."
            send_sms(user.phone, sms_text, otp_code=token, tenant_id=user.tenant_id)
            wa_text = (
                f"🔐 *UniEx Password Reset*\n\n"
                f"Your reset code is: *{token}*\n\n"
                f"⏱ Valid for 15 minutes.\n"
                f"⚠️ Do not share this code with anyone."
            )
            send_twilio_whatsapp(user.phone, wa_text, tenant_id=user.tenant_id)
        except Exception as _sms_err:
            logging.getLogger("icms.auth").warning("Failed to dispatch reset code via SMS/WhatsApp to %s: %s", user.phone, _sms_err)

    if not settings.is_production:
        print(f"\n[DEV MODE] Password reset code for {user.email}: {token}\n", flush=True)

    return generic


@router.post("/reset-password", status_code=204)
@limiter.limit(settings.AUTH_STRICT_RATE_LIMIT)
def reset_password(request: Request, body: ResetPasswordRequest, db: Session = Depends(get_db)):
    """Verify reset token and set a new password."""
    try:
        validate_password_strength(body.new_password)
    except PasswordStrengthError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    tenant_id = resolve_tenant_for_authentication(request, db)
    code_hash = _hash_token(body.token.upper())
    otp = db.query(EmailOTP).filter(
        EmailOTP.email == body.email.lower(),
        EmailOTP.code_hash == code_hash,
        EmailOTP.consumed_at.is_(None),
        EmailOTP.expires_at > datetime.datetime.utcnow(),
    ).first()

    if not otp:
        raise HTTPException(status_code=400, detail="Invalid or expired reset code.")

    user_query = db.query(User).filter(User.id == otp.user_id, User.email == body.email.lower())
    if tenant_id is not None:
        user_query = user_query.filter(User.tenant_id == tenant_id)
    user = user_query.first()
    if not user:
        raise HTTPException(status_code=400, detail="Invalid or expired reset code.")

    user.hashed_password = bcrypt.hashpw(
        body.new_password.encode(), bcrypt.gensalt(rounds=12)
    ).decode()
    otp.consumed_at = datetime.datetime.utcnow()
    db.commit()

    # A password reset means any existing session (including a stolen one)
    # must not survive it.
    from app.services.refresh_service import revoke_all_for_user
    revoke_all_for_user(db, user.id)

    return None


# ---------------------------------------------------------------------------
# Email OTP login 2FA — staff (non-superadmin, non-customer)
# ---------------------------------------------------------------------------

class LoginOtpCompleteRequest(BaseModel):
    mfa_token: str
    otp: str


class LoginOtpResendRequest(BaseModel):
    mfa_token: str


@router.post("/login-otp/complete", response_model=TokenResponse)
@limiter.limit(settings.AUTH_RATE_LIMIT)
def login_otp_complete(
    request: Request,
    response: Response,
    body: LoginOtpCompleteRequest,
    db: Session = Depends(get_db),
):
    """Second step for staff login: verify the email OTP and receive tokens.

    The ``mfa_token`` (issued by /auth/login) is a short-lived JWT with
    ``mfa_pending=True`` and ``mfa_method='email_otp'``.  A valid 6-digit code
    that matches the stored hash completes the login and issues a full token
    pair.
    """
    from app.core.security import decode_access_token
    from app.services.otp_service import verify_login_otp

    payload = decode_access_token(body.mfa_token)
    if not payload or not payload.get("mfa_pending"):
        raise HTTPException(status_code=400, detail="Invalid or expired verification token.")

    user_id = int(payload.get("sub", 0))
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=400, detail="Invalid token.")

    mfa_method = payload.get("mfa_method")
    if mfa_method == "totp" or (user.mfa_enabled and user.mfa_secret):
        import pyotp
        from app.core.crypto import decrypt_secret
        totp = pyotp.TOTP(decrypt_secret(user.mfa_secret))
        if not totp.verify(body.otp, valid_window=1) and not _consume_backup_code(db, user, body.otp):
            raise HTTPException(status_code=400, detail="Invalid 2FA code.")
    else:
        verify_login_otp(user.email, body.otp, db, user_id=user.id)
    user.is_verified = True
    db.commit()

    _forwarded = request.headers.get("x-forwarded-for", "")
    client_ip = _forwarded.split(",")[-1].strip() if _forwarded else (
        request.client.host if request.client else "unknown"
    )
    sid = session_service.open_session(db, user)
    token = create_access_token(
        {"sub": str(user.id), "role": user.role, "email": user.email, "tenant_id": user.tenant_id, "sid": sid}
    )
    return auth_cookies.finish_token_response(request, response, TokenResponse(
        access_token=token,
        refresh_token=refresh_service.issue(
            db, user,
            user_agent=request.headers.get("user-agent"),
            ip_address=client_ip,
            session_id=sid,
        ),
        token_type="bearer",
        user_id=user.id,
        email=user.email,
        phone=user.phone,
        full_name=user.full_name,
        role=user.role,
    ))


@router.post("/login-otp/resend", status_code=200)
@limiter.limit(settings.AUTH_STRICT_RATE_LIMIT)
def login_otp_resend(
    request: Request,
    body: LoginOtpResendRequest,
    db: Session = Depends(get_db),
):
    """Resend the login email OTP using the challenge token from /auth/login."""
    from app.core.security import decode_access_token
    from app.services.otp_service import generate_login_otp

    payload = decode_access_token(body.mfa_token)
    if not payload or not payload.get("mfa_pending"):
        raise HTTPException(status_code=400, detail="Invalid or expired verification token.")

    user_id = int(payload.get("sub", 0))
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=400, detail="Invalid token.")

    mfa_method = payload.get("mfa_method")
    if mfa_method == "totp" or (user.mfa_enabled and user.mfa_secret):
        import pyotp
        from app.core.crypto import decrypt_secret
        dev_code = pyotp.TOTP(decrypt_secret(user.mfa_secret)).now()
        logger.info("2FA_TOTP_CODE email=%s code=%s", user.email, dev_code)
        return {"message": "Current 2FA code refreshed.", "dev_otp": dev_code}

    dev_code = generate_login_otp(user.email, db, user_id=user.id)
    refreshed_mfa_token = create_access_token(
        {"sub": str(user.id), "mfa_pending": True, "mfa_method": "email_otp"},
        expires_delta=datetime.timedelta(minutes=30),
    )
    return {
        "message": "A new OTP has been sent to your email address.",
        "dev_otp": dev_code,
        "mfa_token": refreshed_mfa_token,
    }


class EmailOtpLoginRequest(BaseModel):
    email: EmailStr


@router.post("/login-otp/request", status_code=200)
@limiter.limit(settings.AUTH_STRICT_RATE_LIMIT)
def login_otp_request(
    request: Request,
    body: EmailOtpLoginRequest,
    db: Session = Depends(get_db),
):
    """Start a passwordless customer sign-in: email a one-time code.

    Always answers the same way whether or not the address is registered (and
    returns a challenge token either way), so it cannot be used to discover
    accounts. Staff roles and accounts with 2FA enabled keep password sign-in.
    The challenge is completed through /auth/login-otp/complete.
    """
    from app.services.otp_service import generate_login_otp

    email = body.email.lower().strip()
    tenant_id = resolve_tenant_for_authentication(request, db)
    user = resolve_email_account(db, email, tenant_id)
    eligible = bool(user and user.is_active and user.role == "customer" and not user.mfa_enabled)
    dev_code = generate_login_otp(user.email, db, user_id=user.id) if eligible else None
    mfa_token = create_access_token(
        {"sub": str(user.id) if eligible else "0", "mfa_pending": True, "mfa_method": "email_otp"},
        expires_delta=datetime.timedelta(minutes=10),
    )
    return {
        "message": "If that email is registered, a verification code has been sent.",
        "mfa_token": mfa_token,
        "email": email,
        "dev_otp": dev_code,
    }


# --- Impersonation redemption (unauthenticated — code IS the credential) ---
from app.core.impersonation import redeem_exchange_code


class ImpersonationRedeemRequest(BaseModel):
    code: str


class ImpersonateRedeemResponse(BaseModel):
    access_token: Optional[str] = None
    csrf_token: Optional[str] = None
    tenant_id: int
    tenant_name: str
    audit_ref: str


# ---------------------------------------------------------------------------
# TOTP MFA — superadmin operators only
# ---------------------------------------------------------------------------

try:
    import pyotp
except ImportError:
    pyotp = None

from app.core.crypto import encrypt_secret, decrypt_secret
from app.models.mfa_backup_code import MFABackupCode

_BACKUP_CODE_COUNT = 10


class MFASetupResponse(BaseModel):
    secret: str
    otpauth_uri: str
    issuer: str = "UNiEx ICMS"


class MFAVerifyRequest(BaseModel):
    totp_code: str


class MFAEnableResponse(BaseModel):
    backup_codes: List[str]


class MFACompleteLoginRequest(BaseModel):
    mfa_token: str
    totp_code: Optional[str] = None
    backup_code: Optional[str] = None


class MFABackupCodesResponse(BaseModel):
    backup_codes: List[str]


class MFABackupCodesStatus(BaseModel):
    remaining: int


def _get_superadmin_user(db: Session, current_user: User) -> User:
    if current_user.role not in ("superadmin", "admin", "operations", "hub_manager", "finance", "crm"):
        raise HTTPException(status_code=403, detail="MFA is only available for administrative and staff accounts.")
    return current_user


def _normalize_backup_code(raw: str) -> str:
    return re.sub(r"[^A-Za-z0-9]", "", raw or "").upper()


def _generate_and_store_backup_codes(db: Session, user: User, count: int = _BACKUP_CODE_COUNT) -> List[str]:
    """Replace this user's unused backup codes with a fresh set.

    Only ever returns plaintext at generation time -- from here on only the
    HMAC-SHA256 hash is stored (same treatment as password-reset tokens).
    """
    db.query(MFABackupCode).filter(
        MFABackupCode.user_id == user.id, MFABackupCode.used_at.is_(None),
    ).delete(synchronize_session=False)

    plaintext_codes = []
    for _ in range(count):
        raw = secrets.token_hex(4).upper()  # 8 hex chars
        code = f"{raw[:4]}-{raw[4:]}"
        plaintext_codes.append(code)
        db.add(MFABackupCode(user_id=user.id, code_hash=_hash_token(_normalize_backup_code(code))))
    return plaintext_codes


def _consume_backup_code(db: Session, user: User, raw_code: str) -> bool:
    """Atomically mark one unused backup code as used. Returns False if the
    code is wrong, already used, or doesn't belong to this user."""
    code_hash = _hash_token(_normalize_backup_code(raw_code))
    updated = (
        db.query(MFABackupCode)
        .filter(
            MFABackupCode.user_id == user.id,
            MFABackupCode.code_hash == code_hash,
            MFABackupCode.used_at.is_(None),
        )
        .update({MFABackupCode.used_at: datetime.datetime.utcnow()}, synchronize_session=False)
    )
    return updated > 0


@router.post("/mfa/setup", response_model=MFASetupResponse)
def mfa_setup(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Generate a new TOTP secret for the superadmin. Call /mfa/enable to activate it."""
    _get_superadmin_user(db, current_user)
    if current_user.mfa_enabled:
        raise HTTPException(status_code=400, detail="MFA is already enabled. Disable it first.")
    secret = pyotp.random_base32()
    totp = pyotp.TOTP(secret)
    uri = totp.provisioning_uri(name=current_user.email, issuer_name="UNiEx ICMS")
    # Store provisional secret encrypted at rest (not yet active — user must
    # verify to enable). The plaintext is only ever returned here, once, so
    # the authenticator app can scan/enter it.
    current_user.mfa_secret = encrypt_secret(secret)
    db.commit()
    return MFASetupResponse(secret=secret, otpauth_uri=uri)


@router.post("/mfa/enable", response_model=MFAEnableResponse)
def mfa_enable(
    body: MFAVerifyRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Verify a TOTP code from the authenticator app, activate MFA, and issue
    one-time recovery ("backup") codes -- shown exactly once in this response."""
    _get_superadmin_user(db, current_user)
    if not current_user.mfa_secret:
        raise HTTPException(status_code=400, detail="Call /auth/mfa/setup first to generate a secret.")
    if current_user.mfa_enabled:
        raise HTTPException(status_code=400, detail="MFA is already enabled.")
    totp = pyotp.TOTP(decrypt_secret(current_user.mfa_secret))
    if not totp.verify(body.totp_code, valid_window=1):
        raise HTTPException(status_code=400, detail="Invalid TOTP code.")
    current_user.mfa_enabled = True
    backup_codes = _generate_and_store_backup_codes(db, current_user)
    db.commit()
    return MFAEnableResponse(backup_codes=backup_codes)


@router.post("/mfa/disable", status_code=204)
def mfa_disable(
    body: MFAVerifyRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Verify current TOTP code and disable MFA, clearing the stored secret
    and any unused backup codes."""
    _get_superadmin_user(db, current_user)
    if not current_user.mfa_enabled or not current_user.mfa_secret:
        raise HTTPException(status_code=400, detail="MFA is not enabled.")
    totp = pyotp.TOTP(decrypt_secret(current_user.mfa_secret))
    if not totp.verify(body.totp_code, valid_window=1):
        raise HTTPException(status_code=400, detail="Invalid TOTP code.")
    current_user.mfa_enabled = False
    current_user.mfa_secret = None
    db.query(MFABackupCode).filter(MFABackupCode.user_id == current_user.id).delete(synchronize_session=False)
    db.commit()
    return None


@router.post("/mfa/backup-codes/regenerate", response_model=MFABackupCodesResponse)
def mfa_regenerate_backup_codes(
    body: MFAVerifyRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Invalidate all unused backup codes and issue a fresh set. Requires a
    valid TOTP code, same as disabling MFA."""
    _get_superadmin_user(db, current_user)
    if not current_user.mfa_enabled or not current_user.mfa_secret:
        raise HTTPException(status_code=400, detail="MFA is not enabled.")
    totp = pyotp.TOTP(decrypt_secret(current_user.mfa_secret))
    if not totp.verify(body.totp_code, valid_window=1):
        raise HTTPException(status_code=400, detail="Invalid TOTP code.")
    backup_codes = _generate_and_store_backup_codes(db, current_user)
    db.commit()
    return MFABackupCodesResponse(backup_codes=backup_codes)


@router.get("/mfa/backup-codes/status", response_model=MFABackupCodesStatus)
def mfa_backup_codes_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _get_superadmin_user(db, current_user)
    remaining = db.query(MFABackupCode).filter(
        MFABackupCode.user_id == current_user.id, MFABackupCode.used_at.is_(None),
    ).count()
    return MFABackupCodesStatus(remaining=remaining)


@router.post("/mfa/complete-login", response_model=TokenResponse)
def mfa_complete_login(
    request: Request,
    response: Response,
    body: MFACompleteLoginRequest,
    db: Session = Depends(get_db),
):
    """Exchange an MFA challenge token + TOTP (or backup) code for real access
    and refresh tokens.

    This is the second step when login returns mfa_required=true. The mfa_token
    is a 2-minute JWT with claim mfa_pending=true. On success, a SuperAdminSession
    row is created for audit purposes.
    """
    from app.core.security import decode_access_token
    payload = decode_access_token(body.mfa_token)
    if not payload or not payload.get("mfa_pending"):
        raise HTTPException(status_code=400, detail="Invalid or expired MFA token.")

    user_id = int(payload.get("sub", 0))
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=400, detail="Invalid MFA token.")
    if not user.mfa_enabled or not user.mfa_secret:
        raise HTTPException(status_code=400, detail="MFA is not configured for this account.")

    if body.backup_code:
        if not _consume_backup_code(db, user, body.backup_code):
            db.rollback()
            raise HTTPException(status_code=400, detail="Invalid or already-used backup code.")
    elif body.totp_code:
        totp = pyotp.TOTP(decrypt_secret(user.mfa_secret))
        if not totp.verify(body.totp_code, valid_window=1):
            raise HTTPException(status_code=400, detail="Invalid TOTP code.")
    else:
        raise HTTPException(status_code=400, detail="Provide either totp_code or backup_code.")

    # MFA verified — create session record for superadmins and issue real tokens
    _forwarded = request.headers.get("x-forwarded-for", "")
    client_ip = _forwarded.split(",")[-1].strip() if _forwarded else (
        request.client.host if request.client else "unknown"
    )
    if user.role == "superadmin":
        from app.models.superadmin import SuperAdminSession
        import datetime as _dt
        _session = SuperAdminSession(
            user_id=user.id,
            user_email=user.email,
            ip_address=client_ip,
            user_agent=request.headers.get("user-agent"),
            created_at=_dt.datetime.utcnow(),
            last_activity_at=_dt.datetime.utcnow(),
        )
        db.add(_session)
        db.commit()

    sid = session_service.open_session(db, user)
    access_token = create_access_token({"sub": str(user.id), "role": user.role, "email": user.email, "tenant_id": user.tenant_id, "sid": sid})
    refresh_token = refresh_service.issue(
        db, user,
        user_agent=request.headers.get("user-agent"),
        ip_address=client_ip,
        session_id=sid,
    )
    return auth_cookies.finish_token_response(request, response, TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        user_id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
    ))


# --- Impersonation redemption (unauthenticated — code IS the credential) ---
@router.post("/impersonation/end", status_code=204)
def end_impersonation(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Revoke the token the caller is using, so an impersonation session stops working on exit."""
    from app.core.security import decode_access_token
    from app.services import token_revocation

    claims = decode_access_token(auth_cookies.request_token(request)) or {}
    token_revocation.revoke(
        db, claims.get("jti"), token_revocation.expiry_from_claims(claims), user_id=current_user.id,
    )
    response = Response(status_code=204)
    app = auth_cookies.cookies_requested(request)
    if app:
        auth_cookies.clear_auth_cookies(response, app)
    return response


@router.post("/impersonation/redeem", response_model=ImpersonateRedeemResponse)
def redeem_impersonation(request: Request, response: Response, body: ImpersonationRedeemRequest, db: Session = Depends(get_db)):
    """Exchange a one-time impersonation code for a scoped JWT.

    The code is generated by POST /superadmin/impersonate/{id}, expires in 5
    minutes, and is single-use (atomic UPDATE...RETURNING). No existing
    authentication is needed — the code itself is the credential.

    Cookie clients get the scoped token as an httpOnly access cookie only (no refresh token).
    """
    session = redeem_exchange_code(db=db, code=body.code)
    app = auth_cookies.cookies_requested(request)
    if app:
        from app.core.security import decode_access_token
        claims = decode_access_token(session.access_token) or {}
        auth_cookies.set_auth_cookies(response, app, session.access_token)
        return ImpersonateRedeemResponse(
            tenant_id=session.tenant_id, tenant_name=session.tenant_name, audit_ref=session.audit_ref,
            csrf_token=auth_cookies.issue_csrf_token(app, int(claims.get("sub", 0))),
        )
    if not settings.AUTH_LEGACY_TOKEN_BODY:
        raise HTTPException(status_code=400, detail="This client must send X-UniEx-App; tokens are not returned in the response body.")
    return ImpersonateRedeemResponse(
        access_token=session.access_token,
        tenant_id=session.tenant_id,
        tenant_name=session.tenant_name,
        audit_ref=session.audit_ref,
    )
