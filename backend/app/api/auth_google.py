"""Google OAuth2 — social login, shared across all three frontend apps.

Simpler and faster than a generic OIDC module because Google's endpoints
are well-known and we skip discovery-document fetching at runtime.

Flow:
  1. GET  /api/auth/google/login?tenant_id=<id>&app=<portal|admin|superadmin>
       → Redirects browser to Google's consent screen
  2. Google redirects to GET /api/auth/google/callback?code=…&state=…
       → Exchanges code for tokens, validates the profile, provisions/finds
         the user, redirects to that app's own /auth/sso-callback#token=<jwt>
  3. Each app's /auth/sso-callback page reads the token from the hash,
     stores it, and continues into the app.

SECURITY: which apps may auto-create an account is deliberately different.
  - portal (customer-facing): self-service — a new Google sign-in creates a
    "customer" account, same as the public register form.
  - admin / superadmin (staff-facing): NEVER auto-create. Google only signs
    a person in if a UniEx staff account with that exact email already
    exists (provisioned by an admin/superadmin through the normal invite
    flow) — otherwise anyone with a Google account could grant themselves
    staff or platform-admin access simply by knowing a tenant_id. The
    superadmin app additionally requires the existing account's role to be
    literally "superadmin"; the admin app accepts any non-customer staff
    role but rejects "customer" accounts.

Setup (Google Cloud Console):
  1. Create an OAuth2 Client ID (Web application)
  2. Add GOOGLE_REDIRECT_URI to "Authorized redirect URIs" (exact match) —
     this is the backend's own public callback URL, e.g.
     https://apiuniex.example.com/api/auth/google/callback
  3. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI in .env.
     FRONTEND_URL / ADMIN_URL / SUPERADMIN_URL should already point at each
     app's public URL.

Required scopes: openid email profile
"""
import hashlib
import hmac
import secrets
import urllib.parse
from typing import Literal, Optional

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

AppName = Literal["portal", "admin", "superadmin"]
_APPS = ("portal", "admin", "superadmin")

# Staff roles the admin app's Google sign-in may authenticate. Deliberately
# excludes "customer" (that's the portal's account type, not staff) and
# doesn't special-case "superadmin" (that role can also use the admin app,
# but the superadmin *app* itself requires the stricter check below).
_ADMIN_APP_ROLES = {"admin", "operations", "finance", "crm", "pickup_executive", "driver", "superadmin"}


def _app_base_url(app: str) -> str:
    if app == "admin":
        return settings.ADMIN_URL.rstrip("/")
    if app == "superadmin":
        return settings.SUPERADMIN_URL.rstrip("/")
    return settings.FRONTEND_URL.rstrip("/")


# ── Configuration guard ───────────────────────────────────────────────────────

def _require_google_config():
    if not (settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET and settings.GOOGLE_REDIRECT_URI):
        raise HTTPException(
            status_code=501,
            detail="Google OAuth2 is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI in .env",
        )


# ── State token (CSRF protection) ─────────────────────────────────────────────

def _make_state(tenant_id: int, app: str, nonce: str) -> str:
    """Encode tenant_id + app + a random nonce, signed with JWT_SECRET."""
    payload = f"{tenant_id}:{app}:{nonce}"
    sig = hmac.new(settings.JWT_SECRET.encode(), payload.encode(), hashlib.sha256).hexdigest()[:16]
    raw = f"{payload}:{sig}"
    return urllib.parse.quote(raw, safe="")


def _parse_state(state: str) -> tuple[int, str]:
    """Verify state integrity and return (tenant_id, app). Raises 400 on tampering."""
    try:
        raw = urllib.parse.unquote(state)
        payload, sig = raw.rsplit(":", 1)
        expected = hmac.new(settings.JWT_SECRET.encode(), payload.encode(), hashlib.sha256).hexdigest()[:16]
        if not hmac.compare_digest(sig, expected):
            raise ValueError("signature mismatch")
        tenant_id_str, app, _nonce = payload.split(":", 2)
        if app not in _APPS:
            raise ValueError("unknown app")
        return int(tenant_id_str), app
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


def _resolve_user(db: Session, tenant_id: int, app: str, google_user: dict) -> User:
    """Find (and for the portal only, create) a UniEx user from Google profile data."""
    email = (google_user.get("email") or "").lower().strip()
    if not email:
        raise HTTPException(status_code=400, detail="Google account has no verified email address.")
    # Require the IdP to explicitly assert a verified email. Default to False
    # (was True) so a missing/blank claim is treated as unverified rather than
    # trusted — the safe direction, and important if a non-Google IdP is ever added.
    _verified = google_user.get("email_verified", google_user.get("verified_email", False))
    if not (_verified is True or str(_verified).strip().lower() == "true"):
        raise HTTPException(status_code=400, detail="Google email address is not verified.")

    user = db.query(User).filter(User.email == email, User.tenant_id == tenant_id).first()

    if app == "portal":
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
                # value so the (non-nullable) column is set but never usable
                # to log in with a password.
                hashed_password=get_password_hash(secrets.token_urlsafe(32)),
            )
            db.add(user)
            db.commit()
            db.refresh(user)
    else:
        # admin / superadmin: never auto-create — only link an existing
        # staff account. See module docstring for why.
        if not user:
            raise HTTPException(
                status_code=403,
                detail="No staff account exists for this Google email. Ask an administrator to invite you first.",
            )
        if app == "superadmin" and user.role != "superadmin":
            raise HTTPException(status_code=403, detail="This Google account is not a super-admin account.")
        if app == "admin" and user.role not in _ADMIN_APP_ROLES:
            raise HTTPException(status_code=403, detail="This Google account does not have staff access.")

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
    app: AppName = Query(default="portal", description="Which frontend app initiated this login"),
):
    """Initiate Google OAuth2 login — redirects browser to Google's consent screen."""
    _require_google_config()
    nonce = secrets.token_hex(12)
    state = _make_state(tenant_id, app, nonce)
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
    """Handle Google's redirect, resolve the user, redirect to the initiating app with a JWT."""
    # The app name is inside the signed state, so even the error path below
    # (which fires before that's parsed) falls back to the portal — the
    # worst case is a customer's failed-login redirect landing on the
    # portal's /login instead of e.g. the admin app's, not a security issue.
    fallback_url = settings.FRONTEND_URL.rstrip("/")

    if error:
        return RedirectResponse(url=f"{fallback_url}/login?error={urllib.parse.quote(error)}")

    _require_google_config()
    tenant_id, app = _parse_state(state)
    app_url = _app_base_url(app)

    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        return RedirectResponse(url=f"{app_url}/login?error=tenant_not_found")

    tokens = _exchange_code(code)
    access_token_google = tokens.get("access_token")
    if not access_token_google:
        return RedirectResponse(url=f"{app_url}/login?error=no_access_token")

    google_user = _get_google_user(access_token_google)
    try:
        user = _resolve_user(db, tenant_id, app, google_user)
    except HTTPException as exc:
        return RedirectResponse(url=f"{app_url}/login?error={urllib.parse.quote(str(exc.detail))}")

    jwt_token = create_access_token(data={
        "sub": str(user.id),
        "tenant_id": tenant_id,
        "role": user.role,
        "email": user.email,
    })

    # Deliver token via URL fragment — never appears in server logs or referrer headers
    redirect_url = (
        f"{app_url}/auth/sso-callback"
        f"#token={urllib.parse.quote(jwt_token, safe='')}"
        f"&tenant_id={tenant_id}"
        f"&provider=google"
    )
    return RedirectResponse(url=redirect_url)
