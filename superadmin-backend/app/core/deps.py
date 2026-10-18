"""FastAPI dependencies: DB session + superadmin JWT-claims auth.

This service has NO User table and makes NO database/network call to verify
identity on ordinary requests -- it decodes the monolith-issued JWT
(signature only) and trusts the `role`/`sub` claims embedded in it.
"""
import hmac
from typing import Optional

from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core import request_context
from app.core import auth_cookies, tenant_rate_limit
from app.core.config import settings
from app.core.security import decode_access_token
from app.database import SessionLocal

security = HTTPBearer(auto_error=False)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _raw_token(credentials, request):
    """(token, from_cookie): the browser apps' session cookie wins over a stray Authorization header."""
    cookie = auth_cookies.read_access_cookie(request) if request is not None else None
    if cookie:
        return cookie, True
    return (credentials.credentials if credentials is not None else None), False


def _enforce_cookie_csrf(request, payload, from_cookie):
    if from_cookie:
        try:
            user_id = int(payload.get("sub"))
        except (TypeError, ValueError):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token payload")
        auth_cookies.enforce_csrf(request, user_id)


def get_current_claims(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    request: Request = None,
) -> dict:
    """Decode and verify the bearer JWT; return claims for ANY valid user.

    Unlike `get_current_superadmin_claims`, this does not require the
    `superadmin` role — used by endpoints that both platform agents and
    tenant-side requesters legitimately reach (e.g. platform live support,
    where a tenant admin opens a chat and a super-admin answers it).
    """
    raw_token, from_cookie = _raw_token(credentials, request)
    if raw_token is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )
    payload = decode_access_token(raw_token)
    if payload is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if payload.get("mfa_pending"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="MFA verification required. Complete /auth/mfa/complete-login first.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    from app.core.cache import token_blacklist_cache
    jti = payload.get("jti")
    if jti and token_blacklist_cache.get(f"revoked_jti:{jti}"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has been revoked",
            headers={"WWW-Authenticate": "Bearer"},
        )
    _enforce_cookie_csrf(request, payload, from_cookie)
    request_context.set_tenant_from_claims(payload)
    tenant_rate_limit.enforce(request, payload.get("tenant_id"), payload.get("role"))
    return payload


def get_current_superadmin_claims(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    request: Request = None,
) -> dict:
    """Decode and verify the bearer JWT, then require role == 'superadmin'.

    Returns the raw claims dict: {sub, role, email?, tenant_id?, exp, iat, jti}.
    No DB query, no network call -- purely a signature + claims check.
    """
    raw_token, from_cookie = _raw_token(credentials, request)
    if raw_token is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_access_token(raw_token)
    if payload is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if payload.get("mfa_pending"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="MFA verification required. Complete /auth/mfa/complete-login first.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    from app.core.cache import token_blacklist_cache
    jti = payload.get("jti")
    if jti and token_blacklist_cache.get(f"revoked_jti:{jti}"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has been revoked",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if payload.get("role") != "superadmin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Super admin privileges required",
        )

    _enforce_cookie_csrf(request, payload, from_cookie)
    request_context.set_tenant_from_claims(payload)
    return payload


def verify_lead_webhook_secret(
    x_lead_secret: Optional[str] = Header(default=None, alias="X-Lead-Secret"),
) -> None:
    """Authenticate the ShippySoft website's enquiry webhook.

    Accepts the raw shared secret or "Bearer <secret>" (both forms appear in the integration
    spec). Fails closed: with no secret configured, every request is refused. The same message
    is returned in both cases so the response does not reveal configuration.
    """
    expected = settings.LEAD_WEBHOOK_SECRET
    presented = (x_lead_secret or "").strip()
    if presented.lower().startswith("bearer "):
        presented = presented[7:].strip()
    valid = bool(expected) and bool(presented) and hmac.compare_digest(presented.encode(), expected.encode())
    if not valid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid lead webhook secret",
            headers={"WWW-Authenticate": "Bearer"},
        )


__all__ = [
    "get_db",
    "get_current_claims",
    "get_current_superadmin_claims",
    "verify_lead_webhook_secret",
    "Session",
]
