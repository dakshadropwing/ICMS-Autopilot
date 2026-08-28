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
    access_token: str
    # Present on login and registration; exchange it at /auth/refresh when the
    # access token expires instead of asking the user to sign in again.
    refresh_token: Optional[str] = None
    token_type: str = "bearer"
    user_id: int
    email: str
    full_name: Optional[str] = None
    role: str


class RefreshRequest(BaseModel):
    refresh_token: str


class RefreshResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class OTPSendRequest(BaseModel):
    email: EmailStr


class OTPSendResponse(BaseModel):
    # Deliberately carries no `otp` field. The code is delivered out of
    # band; returning it here let anyone obtain any account's OTP.
    message: str


class OTPVerifyRequest(BaseModel):
    email: EmailStr
    otp: str


class OTPVerifyResponse(BaseModel):
    message: str
    is_verified: bool
