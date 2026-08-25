"""
Authentication endpoints.

Session-6 additions:
  - Rate limiting on /login and /register (slowapi)
  - Password strength enforcement on /register and /change-password
  - Client IP forwarded to login_user for audit logs
  - Stronger minimum password length on change-password (8 chars, not 6)
"""
import bcrypt
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_current_user
from app.core.security import validate_password_strength, PasswordStrengthError
from app.middleware.rate_limiter import limiter
from app.schemas.auth import (
    RegisterRequest, LoginRequest, TokenResponse,
    OTPSendRequest, OTPSendResponse,
    OTPVerifyRequest, OTPVerifyResponse,
)
from app.schemas.user import UserOut
from app.services.auth_service import register_user, login_user
from app.services.otp_service import generate_and_store_otp, verify_otp_and_activate
from app.models.user import User

router = APIRouter(prefix="/auth", tags=["auth"])


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


@router.post("/register", response_model=TokenResponse, status_code=201)
@limiter.limit("5/minute")          # max 5 registrations per IP per minute
def register(request: Request, req: RegisterRequest, db: Session = Depends(get_db)):
    """Register a new customer account.

    Rate limit: 5/minute per IP.
    Password is validated against the strength policy before any DB writes.
    """
    return register_user(db, req)


@router.post("/login", response_model=TokenResponse)
@limiter.limit("10/minute")         # max 10 login attempts per IP per minute
def login(request: Request, req: LoginRequest, db: Session = Depends(get_db)):
    """Authenticate with email + password.

    Rate limit: 10/minute per IP (independent of account lockout).
    Failed attempts are also counted per-email; after MAX_LOGIN_ATTEMPTS
    (default 5) the account is locked for LOCKOUT_MINUTES (default 15 min).
    """
    client_ip = (
        request.headers.get("x-forwarded-for")
        or (request.client.host if request.client else "unknown")
    )
    return login_user(db, req, client_ip=client_ip)


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)):
    """Return the currently authenticated user's profile."""
    return current_user


@router.post("/change-password", status_code=204)
@limiter.limit("5/minute")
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
# OTP — email verification
# ---------------------------------------------------------------------------

@router.post("/otp/send", response_model=OTPSendResponse)
@limiter.limit("5/minute")
def otp_send(request: Request, req: OTPSendRequest, db: Session = Depends(get_db)):
    """Send a 6-digit OTP to the given email for account verification.

    Rate limit: 5/minute per IP.
    In development the OTP is returned in the response body.
    In production, wire generate_and_store_otp() to your SMS/email provider
    and remove the 'otp' field from the response.
    """
    otp = generate_and_store_otp(req.email, db)
    return OTPSendResponse(
        message="OTP sent successfully. Valid for 5 minutes.",
        otp=otp,   # TODO: remove in production — deliver via SMS/email instead
    )


@router.post("/otp/verify", response_model=OTPVerifyResponse)
@limiter.limit("10/minute")
def otp_verify(request: Request, req: OTPVerifyRequest, db: Session = Depends(get_db)):
    """Verify the OTP and mark the user account as verified.

    Rate limit: 10/minute per IP.
    Consumes the OTP on success (one-time use).
    Returns 400 if the OTP is invalid or expired.
    """
    user = verify_otp_and_activate(req.email, req.otp, db)
    return OTPVerifyResponse(
        message="Email verified successfully. Your account is now active.",
        is_verified=user.is_verified,
    )
