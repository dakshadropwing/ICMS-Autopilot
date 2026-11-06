from pydantic import BaseModel, EmailStr
from typing import Optional


class RegisterRequest(BaseModel):
    email: EmailStr
    # Optional: customers sign up passwordless and prove the email with a one-time code.
    password: Optional[str] = None
    full_name: Optional[str] = None
    phone: Optional[str] = None


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: Optional[str] = None
    refresh_token: Optional[str] = None
    token_type: str = "bearer"
    user_id: int
    email: str
    phone: Optional[str] = None
    full_name: Optional[str] = None
    role: str
    mfa_required: bool = False
    mfa_token: Optional[str] = None
    mfa_method: Optional[str] = None
    dev_otp: Optional[str] = None
    # Cookie clients (X-UniEx-App) get their tokens as httpOnly cookies, not here; this is the CSRF token the app
    # must send back as X-CSRF-Token on state-changing requests.
    csrf_token: Optional[str] = None


class RefreshRequest(BaseModel):
    refresh_token: Optional[str] = None


class RefreshResponse(BaseModel):
    access_token: Optional[str] = None
    refresh_token: Optional[str] = None
    token_type: str = "bearer"
    csrf_token: Optional[str] = None


class OTPSendRequest(BaseModel):
    email: EmailStr


class OTPSendResponse(BaseModel):
    message: str
    dev_otp: Optional[str] = None


class OTPVerifyRequest(BaseModel):
    email: EmailStr
    otp: str


class OTPVerifyResponse(BaseModel):
    message: str
    is_verified: bool


class PhoneOTPSendRequest(BaseModel):
    phone: str


class PhoneOTPSendResponse(BaseModel):
    message: str
    expires_in_seconds: int = 300
    dev_otp: Optional[str] = None


class PhoneOTPLoginRequest(BaseModel):
    phone: str
    otp: str
