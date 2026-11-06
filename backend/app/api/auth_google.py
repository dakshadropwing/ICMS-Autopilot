"""Google OAuth2 — social login, shared across all three frontend apps.

Flows supported:
  1. Standard OAuth2 authorization code redirect flow:
     - GET /api/auth/google/login?tenant_id=<id>&app=<portal|admin|superadmin>[&origin=<app_url>]
       -> Redirects browser to Google's consent screen.
     - GET /api/auth/google/callback?code=...&state=...
       -> Checks the signed, expiring state against a browser-bound state cookie, exchanges the code, resolves or
          provisions the user, sets the app's httpOnly session cookies, and redirects to that app's
          /auth/sso-callback?provider=google&tenant_id=<id>. No token is ever placed in the URL (query, fragment)
          or the browser history; the app then calls GET /api/auth/session to pick up the session.
  2. Direct ID Token / Credential verification (GIS / One Tap):
     - POST /api/auth/google/verify
       -> Takes { credential, app, tenant_id }, verifies with Google, returns TokenResponse
          (cookie clients: httpOnly cookies + csrf_token, no tokens in the body).

Account creation policies:
  - portal (customer): self-service — automatically creates/activates customer account.
  - admin: staff only — requires existing staff account matching the Google email with a staff role.
  - superadmin: superadmin only — requires existing account with role="superadmin".
"""
import base64
import hashlib
import hmac
import json
import logging
import secrets
import time
import urllib.parse
from typing import Literal, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core import auth_cookies
from app.core.config import settings
from app.core.deps import get_db
from app.core.security import create_access_token, get_password_hash
from app.models.tenant import Tenant
from app.models.user import User
from app.schemas.auth import TokenResponse
from app.services import refresh_service, session_service

_MFA_GOOGLE_BLOCKED = (
    "Google sign-in is not available for accounts with two-factor authentication. "
    "Sign in with your password and authenticator code."
)

logger = logging.getLogger("icms.auth_google")

router = APIRouter(prefix="/auth/google", tags=["Auth — Google OAuth2"])

_TIMEOUT = httpx.Timeout(10.0, connect=5.0)

_GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
_GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
_GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo"
_GOOGLE_TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo"

AppName = Literal["portal", "admin", "superadmin"]
_APPS = ("portal", "admin", "superadmin")

_ADMIN_APP_ROLES = {"admin", "operations", "finance", "crm", "pickup_executive", "driver", "superadmin"}


def _app_base_url(app: str) -> str:
    if app == "admin":
        return settings.ADMIN_URL.rstrip("/")
    if app == "superadmin":
        return settings.SUPERADMIN_URL.rstrip("/")
    return settings.FRONTEND_URL.rstrip("/")


def _is_safe_origin(origin: str) -> bool:
    """The post-login redirect target must be exactly one of the configured trusted origins (no suffix matching)."""
    if not origin:
        return False
    try:
        parsed = urllib.parse.urlparse(origin)
        normalised = f"{parsed.scheme}://{parsed.netloc}".lower()
    except ValueError:
        return False
    if not parsed.scheme or not parsed.netloc or origin.rstrip("/").lower() != normalised:
        return False
    return normalised in {o.lower() for o in settings.get_allowed_origins()}


def _resolve_redirect_uri(request: Request, explicit_uri: Optional[str] = None) -> str:
    if settings.GOOGLE_REDIRECT_URI:
        return settings.GOOGLE_REDIRECT_URI.strip()
    if explicit_uri and explicit_uri.startswith("http"):
        return explicit_uri.strip()
    base = str(request.base_url).rstrip("/")
    return f"{base}/api/auth/google/callback"


def _require_google_config():
    if not (settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET):
        raise HTTPException(
            status_code=501,
            detail="Google OAuth2 is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env",
        )


_STATE_TTL_SECONDS = 600
_STATE_COOKIE = "uniex_oauth_state"
_STATE_COOKIE_PATH = "/api/auth/google"
# Frontend app -> cookie namespace used by app/core/auth_cookies.py
_COOKIE_APP = {"portal": "portal", "admin": "admin", "superadmin": "super-admin"}


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _state_mac(body_b64: str) -> str:
    key = hashlib.sha256(("oauth-state-v1:" + settings.JWT_SECRET).encode("utf-8")).digest()
    return _b64(hmac.new(key, body_b64.encode("ascii"), hashlib.sha256).digest())


def _make_state(tenant_id: int, app: str, nonce: str, origin: str = "", redirect_uri: str = "",
                now: Optional[float] = None) -> str:
    """Signed, expiring state carrying tenant, app, nonce, post-login origin and redirect_uri.

    The nonce is also set in a browser-bound cookie at /login and compared at the callback, so a state minted
    for one browser cannot be replayed into another (login CSRF).
    """
    body = {"t": tenant_id, "a": app, "n": nonce, "o": origin, "r": redirect_uri,
            "e": int((now if now is not None else time.time()) + _STATE_TTL_SECONDS)}
    body_b64 = _b64(json.dumps(body, separators=(",", ":"), sort_keys=True).encode("utf-8"))
    return f"{body_b64}.{_state_mac(body_b64)}"


def _parse_state_full(state: str, now: Optional[float] = None) -> dict:
    try:
        body_b64, mac = urllib.parse.unquote(state).split(".", 1)
        if not hmac.compare_digest(mac, _state_mac(body_b64)):
            raise ValueError("signature mismatch")
        body = json.loads(base64.urlsafe_b64decode(body_b64 + "=" * (-len(body_b64) % 4)))
        if int(body["e"]) < (now if now is not None else time.time()):
            raise ValueError("expired")
        if body["a"] not in _APPS:
            raise ValueError("unknown app")
        int(body["t"])
        return body
    except (ValueError, KeyError, TypeError, IndexError):
        raise HTTPException(status_code=400, detail="Invalid OAuth state — possible CSRF attempt.")


def _parse_state(state: str) -> tuple[int, str, str, str]:
    """Verify state integrity/expiry and return (tenant_id, app, origin, redirect_uri)."""
    body = _parse_state_full(state)
    return int(body["t"]), body["a"], body.get("o", ""), body.get("r", "")


def _exchange_code(code: str, redirect_uri: str) -> dict:
    resp = httpx.post(
        _GOOGLE_TOKEN_URL,
        data={
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": redirect_uri,
            "client_id": settings.GOOGLE_CLIENT_ID,
            "client_secret": settings.GOOGLE_CLIENT_SECRET,
        },
        timeout=_TIMEOUT,
    )
    if not resp.is_success:
        logger.error("Google token exchange error: status=%d body=%s", resp.status_code, resp.text[:300])
        raise HTTPException(status_code=502, detail=f"Google token exchange failed: {resp.text[:200]}")
    return resp.json()


def _get_google_user(access_token: str) -> dict:
    resp = httpx.get(
        _GOOGLE_USERINFO_URL,
        headers={"Authorization": f"Bearer {access_token}"},
        timeout=_TIMEOUT,
    )
    if not resp.is_success:
        raise HTTPException(status_code=502, detail="Failed to fetch Google user info.")
    return resp.json()


def _resolve_user(db: Session, tenant_id: int, app: str, google_user: dict) -> User:
    """Find (and for portal only, create) a UniEx user from verified Google profile data."""
    email = (google_user.get("email") or "").lower().strip()
    if not email:
        raise HTTPException(status_code=400, detail="Google account has no verified email address.")

    _verified = google_user.get("email_verified", google_user.get("verified_email", False))
    if not (_verified is True or str(_verified).strip().lower() == "true"):
        raise HTTPException(status_code=400, detail="Google email address is not verified.")

    if app == "superadmin":
        # Superadmins are global across tenants and typically have tenant_id == None
        user = db.query(User).filter(
            User.email == email, User.role == "superadmin", User.tenant_id.is_(None)
        ).first()
        if user is None:
            user = db.query(User).filter(User.email == email, User.role == "superadmin").first()
    elif app == "admin":
        # Prefer a tenant-bound account when the same email also has a legacy
        # global staff account; only fall back to the global account if needed.
        user = db.query(User).filter(User.email == email, User.tenant_id == tenant_id).first()
        if user is None:
            user = db.query(User).filter(User.email == email, User.tenant_id.is_(None)).first()
    else:
        # Customer portal
        user = db.query(User).filter(User.email == email, User.tenant_id == tenant_id).first()

    if app == "portal":
        if not user:
            from app.core.tenant import check_tenant_customer_quota
            from app.models.tenant import Tenant
            tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
            if tenant:
                check_tenant_customer_quota(tenant, db)
            full_name = google_user.get("name") or f"{google_user.get('given_name', '')} {google_user.get('family_name', '')}".strip()
            user = User(
                email=email,
                full_name=full_name or email,
                tenant_id=tenant_id,
                role="customer",
                is_active=True,
                is_verified=True,
                hashed_password=get_password_hash(secrets.token_urlsafe(32)),
            )
            db.add(user)
            db.commit()
            db.refresh(user)
            logger.info("Created new customer via Google OAuth: email=%s id=%d tenant=%d", email, user.id, tenant_id)
        else:
            if not user.is_verified:
                user.is_verified = True
                db.commit()
                db.refresh(user)
    else:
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


# ── Schemas ───────────────────────────────────────────────────────────────────

class GoogleVerifyRequest(BaseModel):
    credential: str = Field(..., description="Google ID Token / Credential from Google Identity Services")
    app: AppName = Field(default="portal", description="Initiating app: portal, admin, or superadmin")
    tenant_id: int = Field(default=1, description="Tenant ID")


# ── Routes ────────────────────────────────────────────────────────────────────

@router.get("/status")
def google_status():
    """Returns whether Google OAuth2 is configured (safe to call publicly)."""
    enabled = bool(settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET)
    return {
        "enabled": enabled,
        "client_id": settings.GOOGLE_CLIENT_ID if enabled else None,
    }


@router.get("/login")
def google_login(
    request: Request,
    tenant_id: int = Query(default=1, description="Tenant to sign in to"),
    app: AppName = Query(default="portal", description="Which frontend app initiated this login"),
    origin: Optional[str] = Query(default=None, description="Initiating app base URL"),
):
    """Initiate Google OAuth2 login — redirects browser to Google's consent screen."""
    _require_google_config()
    nonce = secrets.token_hex(12)
    resolved_origin = origin if _is_safe_origin(origin or "") else ""
    redirect_uri = _resolve_redirect_uri(request)
    state = _make_state(tenant_id, app, nonce, origin=resolved_origin, redirect_uri=redirect_uri)
    params = urllib.parse.urlencode({
        "client_id": settings.GOOGLE_CLIENT_ID,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "access_type": "online",
        "prompt": "select_account",
    })
    redirect = RedirectResponse(url=f"{_GOOGLE_AUTH_URL}?{params}")
    # Lax is required: the callback is a cross-site top-level GET from accounts.google.com.
    redirect.set_cookie(_STATE_COOKIE, nonce, max_age=_STATE_TTL_SECONDS, path=_STATE_COOKIE_PATH,
                        httponly=True, secure=settings.auth_cookie_secure, samesite="lax")
    return redirect


def _error_redirect(url: str) -> RedirectResponse:
    """Error redirect that also drops the one-time state cookie."""
    redirect = RedirectResponse(url=url)
    redirect.delete_cookie(_STATE_COOKIE, path=_STATE_COOKIE_PATH)
    return redirect


@router.get("/callback")
def google_callback(
    request: Request,
    code: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    error: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    """Handle Google's redirect: validate state, sign the user in with httpOnly cookies, redirect to the app.

    Checks, in order: signed + unexpired state; the state's nonce equals the browser-bound state cookie set at
    /login; the post-login origin is an exactly-trusted origin; then the code exchange and account rules. The
    redirect URL never carries a credential.
    """
    fallback_url = settings.FRONTEND_URL.rstrip("/")

    if not state:
        err_msg = error or "missing_oauth_state"
        return _error_redirect(f"{fallback_url}/login?error={urllib.parse.quote(err_msg)}")

    try:
        parsed = _parse_state_full(state)
    except HTTPException as exc:
        return _error_redirect(f"{fallback_url}/login?error={urllib.parse.quote(str(exc.detail))}")
    tenant_id, app = int(parsed["t"]), parsed["a"]
    origin, stored_redirect_uri = parsed.get("o", ""), parsed.get("r", "")

    app_url = origin if (origin and _is_safe_origin(origin)) else _app_base_url(app)

    cookie_nonce = request.cookies.get(_STATE_COOKIE) or ""
    if not cookie_nonce or not hmac.compare_digest(cookie_nonce, str(parsed.get("n", ""))):
        logger.warning("Google callback rejected: state cookie missing or mismatched")
        return _error_redirect(f"{app_url}/login?error=invalid_oauth_state")

    if error:
        return _error_redirect(f"{app_url}/login?error={urllib.parse.quote(error)}")

    if not code:
        return _error_redirect(f"{app_url}/login?error=missing_authorization_code")

    _require_google_config()

    if not settings.AUTH_COOKIES_ENABLED:
        # Without cookie sessions there is no safe way to hand the session to the browser (no tokens in URLs).
        return _error_redirect(f"{app_url}/login?error=sso_unavailable")

    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        return _error_redirect(f"{app_url}/login?error=tenant_not_found")

    redirect_uri = stored_redirect_uri or _resolve_redirect_uri(request)
    try:
        tokens = _exchange_code(code, redirect_uri=redirect_uri)
    except HTTPException as exc:
        return _error_redirect(f"{app_url}/login?error={urllib.parse.quote(str(exc.detail))}")

    access_token_google = tokens.get("access_token")
    if not access_token_google:
        return _error_redirect(f"{app_url}/login?error=no_access_token")

    try:
        google_user = _get_google_user(access_token_google)
        user = _resolve_user(db, tenant_id, app, google_user)
    except HTTPException as exc:
        return _error_redirect(f"{app_url}/login?error={urllib.parse.quote(str(exc.detail))}")
    except Exception as exc:
        logger.exception("Unexpected error resolving Google user: %s", exc)
        return _error_redirect(f"{app_url}/login?error=Failed+to+resolve+user+account")

    if user.mfa_enabled:
        return _error_redirect(f"{app_url}/login?error={urllib.parse.quote(_MFA_GOOGLE_BLOCKED)}")

    sid = session_service.open_session(db, user)
    jwt_token = create_access_token(data={
        "sub": str(user.id),
        "sid": sid,
        "tenant_id": user.tenant_id or tenant_id,
        "role": user.role,
        "email": user.email,
    })
    refresh_token = refresh_service.issue(
        db, user,
        user_agent=request.headers.get("user-agent"),
        ip_address=getattr(request.client, "host", None),
        session_id=sid,
    )

    redirect = RedirectResponse(url=f"{app_url}/auth/sso-callback?provider=google&tenant_id={tenant_id}")
    auth_cookies.set_auth_cookies(redirect, _COOKIE_APP[app], jwt_token, refresh_token)
    redirect.delete_cookie(_STATE_COOKIE, path=_STATE_COOKIE_PATH)
    redirect.headers["Cache-Control"] = "no-store"
    return redirect


@router.post("/verify", response_model=TokenResponse)
def google_verify(
    request: Request,
    response: Response,
    body: GoogleVerifyRequest,
    db: Session = Depends(get_db),
):
    """Verify Google ID token (from Google One Tap / GIS button) and issue a UniEx token pair."""
    _require_google_config()

    try:
        resp = httpx.get(
            f"{_GOOGLE_TOKENINFO_URL}?id_token={urllib.parse.quote(body.credential)}",
            timeout=_TIMEOUT,
        )
    except Exception as exc:
        logger.error("Google tokeninfo connection error: %s", exc)
        raise HTTPException(status_code=502, detail="Failed to contact Google to verify credential.")

    if not resp.is_success:
        logger.warning("Google tokeninfo rejected token: status=%d text=%s", resp.status_code, resp.text[:200])
        raise HTTPException(status_code=400, detail="Invalid Google credential.")

    google_user = resp.json()
    aud = google_user.get("aud") or google_user.get("azp")
    if aud != settings.GOOGLE_CLIENT_ID:
        raise HTTPException(status_code=400, detail="Google token was not issued for this application.")

    user = _resolve_user(db, body.tenant_id, body.app, google_user)
    if user.mfa_enabled:
        raise HTTPException(status_code=403, detail=_MFA_GOOGLE_BLOCKED)

    sid = session_service.open_session(db, user)
    jwt_token = create_access_token(data={
        "sub": str(user.id),
        "sid": sid,
        "tenant_id": user.tenant_id or body.tenant_id,
        "role": user.role,
        "email": user.email,
    })

    ref_token = refresh_service.issue(db, user, session_id=sid)

    return auth_cookies.finish_token_response(request, response, TokenResponse(
        access_token=jwt_token,
        refresh_token=ref_token,
        token_type="bearer",
        user_id=user.id,
        email=user.email,
        phone=user.phone,
        full_name=user.full_name,
        role=user.role,
        mfa_required=False,
    ))
