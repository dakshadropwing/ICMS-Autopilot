from pydantic import BaseModel, EmailStr
from typing import Optional


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str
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
    # The tenant the account belongs to — so the client knows its home
    # organisation after login/registration (and can persist the slug).
    tenant_id: Optional[int] = None
    tenant_slug: Optional[str] = None
    mfa_required: bool = False
    mfa_token: Optional[str] = None


class RefreshRequest(BaseModel):
    refresh_token: str


class RefreshResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class OTPSendRequest(BaseModel):
    email: EmailStr


class OTPSendResponse(BaseModel):
    message: str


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
