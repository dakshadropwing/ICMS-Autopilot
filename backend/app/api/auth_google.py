"""Google OAuth2 — social login for the customer portal.

Simpler and faster than a generic OIDC module because Google's endpoints
are well-known and we skip discovery-document fetching at runtime.

Flow:
  1. GET  /api/auth/google/login?tenant_id=<id>
       → Redirects browser to Google's consent screen
  2. Google redirects to GET /api/auth/google/callback?code=…&state=…
       → Exchanges code for tokens, validates the profile, provisions user
       → Redirects browser to FRONTEND_URL/auth/sso-callback#token=<jwt>&tenant_id=<id>
  3. Frontend (/auth/sso-callback) reads the token from the hash, stores it,
     and routes the customer into the portal — see
     apps/unified-portal/src/app/auth/sso-callback/page.tsx.

Setup (Google Cloud Console):
  1. Create an OAuth2 Client ID (Web application)
  2. Add GOOGLE_REDIRECT_URI to "Authorized redirect URIs" (exact match) —
     this is the backend's own public URL, e.g.
     https://apiuniex.example.com/api/auth/google/callback
  3. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI in .env.
     FRONTEND_URL should already be set to the customer portal's public URL.

Required scopes: openid email profile
"""
import hashlib
import hmac
import secrets
import urllib.parse
from typing import Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db
from app.core.security import create_access_token, get_password_hash
from app.models.user import User
from app.models.tenant import Tenant

router = APIRouter(prefix="/auth/google", tags=["Auth — Google OAuth2"])

_TIMEOUT = httpx.Timeout(10.0, connect=5.0)

# Google's well-known endpoints — stable, no discovery document needed
_GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
_GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
_GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo"
_GOOGLE_CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs"


# ── Configuration guard ───────────────────────────────────────────────────────

def _require_google_config():
    if not (settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET and settings.GOOGLE_REDIRECT_URI):
        raise HTTPException(
            status_code=501,
            detail="Google OAuth2 is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI in .env",
        )


# ── State token (CSRF protection) ─────────────────────────────────────────────

def _make_state(tenant_id: int, nonce: str) -> str:
    """Encode tenant_id + random nonce, signed with JWT_SECRET."""
    payload = f"{tenant_id}:{nonce}"
    sig = hmac.new(settings.JWT_SECRET.encode(), payload.encode(), hashlib.sha256).hexdigest()[:16]
    raw = f"{payload}:{sig}"
    return urllib.parse.quote(raw, safe="")


def _parse_state(state: str) -> int:
    """Verify state integrity and return tenant_id. Raises 400 on tampering."""
    try:
        raw = urllib.parse.unquote(state)
        parts = raw.rsplit(":", 1)
        if len(parts) != 2:
            raise ValueError("bad format")
        payload, sig = parts
        expected = hmac.new(settings.JWT_SECRET.encode(), payload.encode(), hashlib.sha256).hexdigest()[:16]
        if not hmac.compare_digest(sig, expected):
            raise ValueError("signature mismatch")
        tenant_id_str = payload.split(":")[0]
        return int(tenant_id_str)
    except (ValueError, IndexError):
        raise HTTPException(status_code=400, detail="Invalid OAuth state — possible CSRF attempt.")


# ── Token exchange + validation ───────────────────────────────────────────────

def _exchange_code(code: str) -> dict:
    resp = httpx.post(
        _GOOGLE_TOKEN_URL,
        data={
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": settings.GOOGLE_REDIRECT_URI,
            "client_id": settings.GOOGLE_CLIENT_ID,
            "client_secret": settings.GOOGLE_CLIENT_SECRET,
        },
        timeout=_TIMEOUT,
    )
    if not resp.is_success:
        raise HTTPException(status_code=502, detail=f"Google token exchange failed: {resp.text[:200]}")
    return resp.json()


def _get_google_user(access_token: str) -> dict:
    """Fetch verified user info from Google's userinfo endpoint."""
    resp = httpx.get(
        _GOOGLE_USERINFO_URL,
        headers={"Authorization": f"Bearer {access_token}"},
        timeout=_TIMEOUT,
    )
    if not resp.is_success:
        raise HTTPException(status_code=502, detail="Failed to fetch Google user info.")
    return resp.json()


def _provision_user(db: Session, tenant_id: int, google_user: dict) -> User:
    """Find or create a UniEx user from Google profile data."""
    email = (google_user.get("email") or "").lower().strip()
    if not email:
        raise HTTPException(status_code=400, detail="Google account has no verified email address.")

    if not google_user.get("email_verified", True):
        raise HTTPException(status_code=400, detail="Google email address is not verified.")

    user = db.query(User).filter(User.email == email, User.tenant_id == tenant_id).first()
    if not user:
        full_name = google_user.get("name") or f"{google_user.get('given_name', '')} {google_user.get('family_name', '')}".strip()
        user = User(
            email=email,
            full_name=full_name or email,
            tenant_id=tenant_id,
            role="customer",
            is_active=True,
            is_verified=True,  # Google already verified this email address
            # No local password for an OAuth-only account — hash a random
            # value so the (non-nullable) column is set but never usable to
            # log in with a password.
            hashed_password=get_password_hash(secrets.token_urlsafe(32)),
        )
        db.add(user)
        db.commit()
        db.refresh(user)

    if not user.is_active:
        raise HTTPException(status_code=403, detail="Your account has been deactivated. Contact your admin.")

    return user


# ── Routes ────────────────────────────────────────────────────────────────────

@router.get("/status")
def google_status():
    """Returns whether Google OAuth2 is configured (safe to call publicly)."""
    enabled = bool(settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET and settings.GOOGLE_REDIRECT_URI)
    return {"enabled": enabled}


@router.get("/login")
def google_login(
    tenant_id: int = Query(..., description="Tenant to sign in to"),
):
    """Initiate Google OAuth2 login — redirects browser to Google's consent screen."""
    _require_google_config()
    nonce = secrets.token_hex(12)
    state = _make_state(tenant_id, nonce)
    params = urllib.parse.urlencode({
        "client_id": settings.GOOGLE_CLIENT_ID,
        "redirect_uri": settings.GOOGLE_REDIRECT_URI,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "access_type": "online",
        "prompt": "select_account",
    })
    return RedirectResponse(url=f"{_GOOGLE_AUTH_URL}?{params}")


@router.get("/callback")
def google_callback(
    code: str = Query(...),
    state: str = Query(...),
    error: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    """Handle Google's redirect, provision user, redirect to frontend with JWT."""
    portal_url = settings.FRONTEND_URL.rstrip("/")

    if error:
        return RedirectResponse(url=f"{portal_url}/login?error={urllib.parse.quote(error)}")

    _require_google_config()
    tenant_id = _parse_state(state)

    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        return RedirectResponse(url=f"{portal_url}/login?error=tenant_not_found")

    tokens = _exchange_code(code)
    access_token_google = tokens.get("access_token")
    if not access_token_google:
        return RedirectResponse(url=f"{portal_url}/login?error=no_access_token")

    google_user = _get_google_user(access_token_google)
    user = _provision_user(db, tenant_id, google_user)

    jwt_token = create_access_token(data={
        "sub": str(user.id),
        "tenant_id": tenant_id,
        "role": user.role,
        "email": user.email,
    })

    # Deliver token via URL fragment — never appears in server logs or referrer headers
    redirect_url = (
        f"{portal_url}/auth/sso-callback"
        f"#token={urllib.parse.quote(jwt_token, safe='')}"
        f"&tenant_id={tenant_id}"
        f"&provider=google"
    )
    return RedirectResponse(url=redirect_url)
