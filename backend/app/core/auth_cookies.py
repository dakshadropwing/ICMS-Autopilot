"""httpOnly-cookie authentication for the browser apps, with CSRF protection.

The portal, admin and super-admin apps send `X-UniEx-App: portal|admin|super-admin` on every API call. For those
requests the access and refresh tokens live only in httpOnly cookies set by this service; JavaScript never sees
them. Each app has its own cookie names, so signing in to the admin app does not replace the customer's session in
the same browser. Requests without that header (mobile apps, API keys, scripts) are unaffected: Bearer headers
keep working.

Cookies
  uniex_<app>_at  access token   Path=/          Max-Age = access-token lifetime
  uniex_<app>_rt  refresh token  Path=/api/auth  Max-Age = refresh-token lifetime (only sent to auth endpoints)
  All HttpOnly; Secure in production/staging; SameSite/Domain from settings.

CSRF (cookie-authenticated, state-changing requests: POST/PUT/PATCH/DELETE)
  1. Origin (or, failing that, Referer) must be one of the configured trusted origins.
  2. `X-CSRF-Token` must be a valid token bound to the authenticated user and app. The server issues it in the JSON
     body of login, refresh, /auth/session and /auth/csrf; the app keeps it in memory. It is HMAC-signed, so a
     forged cross-site request cannot produce one, and reading it requires a credentialed, allowed-origin response.
  Safe methods (GET/HEAD/OPTIONS) are never CSRF-checked. /auth/refresh and /auth/logout carry no CSRF token (the
  app may have none after a reload) but require the Origin check and the X-UniEx-App header, and the refresh cookie
  is path-scoped and SameSite.
"""
import base64
import hashlib
import hmac
import time
import urllib.parse
from typing import Optional

from fastapi import HTTPException, Request, Response

from app.core.config import settings

APPS = ("portal", "admin", "super-admin")
APP_HEADER = "x-uniex-app"
CSRF_HEADER = "x-csrf-token"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
REFRESH_COOKIE_PATH = "/api/auth"


def app_from_request(request: Request) -> Optional[str]:
    value = (request.headers.get(APP_HEADER) or "").strip().lower()
    return value if value in APPS else None


def cookies_requested(request: Request) -> Optional[str]:
    """The app id when this request should use cookie auth, else None (legacy / API client)."""
    return app_from_request(request) if settings.AUTH_COOKIES_ENABLED else None


def access_cookie_name(app: str) -> str:
    return f"uniex_{app}_at"


def refresh_cookie_name(app: str) -> str:
    return f"uniex_{app}_rt"


def _samesite() -> str:
    return str(settings.AUTH_COOKIE_SAMESITE).lower()


def _cookie_kwargs(path: str, max_age: int) -> dict:
    return dict(
        max_age=max_age, path=path, httponly=True, secure=settings.auth_cookie_secure,
        samesite=_samesite(), domain=settings.AUTH_COOKIE_DOMAIN or None,
    )


def set_auth_cookies(response: Response, app: str, access_token: str, refresh_token: Optional[str] = None) -> None:
    response.set_cookie(access_cookie_name(app), access_token,
                        **_cookie_kwargs("/", settings.JWT_EXPIRE_MINUTES * 60))
    if refresh_token:
        response.set_cookie(refresh_cookie_name(app), refresh_token,
                            **_cookie_kwargs(REFRESH_COOKIE_PATH, settings.REFRESH_TOKEN_DAYS * 86400))


def clear_auth_cookies(response: Response, app: str) -> None:
    kw = dict(secure=settings.auth_cookie_secure, httponly=True, samesite=_samesite(),
              domain=settings.AUTH_COOKIE_DOMAIN or None)
    response.delete_cookie(access_cookie_name(app), path="/", **kw)
    response.delete_cookie(refresh_cookie_name(app), path=REFRESH_COOKIE_PATH, **kw)


def read_access_cookie(request: Request) -> Optional[str]:
    app = cookies_requested(request)
    return request.cookies.get(access_cookie_name(app)) if app else None


def read_refresh_cookie(request: Request) -> Optional[str]:
    app = cookies_requested(request)
    return request.cookies.get(refresh_cookie_name(app)) if app else None


# ── CSRF ────────────────────────────────────────────────────────────────────

def _csrf_key() -> bytes:
    return hashlib.sha256(("csrf-v1:" + settings.JWT_SECRET).encode("utf-8")).digest()


def _sign(app: str, user_id: int, exp: int) -> str:
    mac = hmac.new(_csrf_key(), f"{app}:{user_id}:{exp}".encode("utf-8"), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(mac).rstrip(b"=").decode("ascii")


def issue_csrf_token(app: str, user_id: int, now: Optional[float] = None) -> str:
    exp = int((now if now is not None else time.time()) + settings.REFRESH_TOKEN_DAYS * 86400)
    return f"v1.{exp}.{_sign(app, int(user_id), exp)}"


def verify_csrf_token(token: Optional[str], app: str, user_id: int, now: Optional[float] = None) -> bool:
    try:
        version, exp_s, sig = (token or "").split(".", 2)
        exp = int(exp_s)
        if version != "v1" or exp < (now if now is not None else time.time()):
            return False
        return hmac.compare_digest(sig, _sign(app, int(user_id), exp))
    except (ValueError, TypeError):
        return False


def _origin_of(url: str) -> Optional[str]:
    try:
        p = urllib.parse.urlparse(url)
        return f"{p.scheme}://{p.netloc}".lower() if p.scheme and p.netloc else None
    except ValueError:
        return None


def origin_is_trusted(request: Request, allowed_origins=None) -> bool:
    """Origin header, else Referer's origin, must be in the trusted list. Missing both is not trusted."""
    allowed = {o.lower() for o in (allowed_origins if allowed_origins is not None else settings.get_allowed_origins())}
    origin = request.headers.get("origin")
    candidate = origin.strip().lower() if origin else _origin_of(request.headers.get("referer", ""))
    return bool(candidate) and candidate in allowed


def enforce_origin(request: Request, allowed_origins=None) -> None:
    if not origin_is_trusted(request, allowed_origins):
        raise HTTPException(status_code=403, detail="Request origin is not allowed.")


def enforce_csrf(request: Request, user_id: int, allowed_origins=None) -> None:
    """Raise 403 unless a cookie-authenticated, state-changing request passes the Origin and CSRF-token checks."""
    if request.method.upper() in SAFE_METHODS:
        return
    enforce_origin(request, allowed_origins)
    app = app_from_request(request)
    if not app or not verify_csrf_token(request.headers.get(CSRF_HEADER), app, user_id):
        raise HTTPException(status_code=403, detail="CSRF validation failed.")


def request_token(request: Request) -> str:
    """The access token this request authenticates with: its session cookie (browser apps) else Bearer header."""
    cookie = read_access_cookie(request)
    if cookie:
        return cookie
    header = request.headers.get("authorization", "")
    return header.split(" ", 1)[1].strip() if header.lower().startswith("bearer ") else ""


def finish_token_response(request: Request, response: Response, token_response):
    """Deliver a freshly issued token pair the right way for this client.

    Cookie clients get httpOnly cookies and a CSRF token; the tokens are removed from the body. Other clients
    get the body unchanged while AUTH_LEGACY_TOKEN_BODY is on, and a 400 once it is switched off.
    """
    if not getattr(token_response, "access_token", None):
        return token_response  # e.g. an MFA challenge: nothing to deliver yet
    app = cookies_requested(request)
    if app:
        set_auth_cookies(response, app, token_response.access_token, token_response.refresh_token)
        token_response.csrf_token = issue_csrf_token(app, token_response.user_id)
        token_response.access_token = None
        token_response.refresh_token = None
        return token_response
    if not settings.AUTH_LEGACY_TOKEN_BODY:
        raise HTTPException(status_code=400, detail="This client must send X-UniEx-App; tokens are not returned in the response body.")
    return token_response


def websocket_token(websocket, query_token: Optional[str] = None, allowed_origins=None) -> Optional[str]:
    """Access token for a WebSocket handshake.

    Tokens in URL query strings (`?token=` / `query_token`) are rejected so credentials
    never leak into access logs or browser history. Clients authenticate via either
    `Authorization: Bearer <token>` or httpOnly session cookies with a trusted Origin + `?app=`.
    """
    if query_token or (
        hasattr(websocket, "query_params")
        and (websocket.query_params.get("token") or websocket.query_params.get("access_token"))
    ):
        return None
    auth_hdr = (websocket.headers.get("authorization") or "").strip() if hasattr(websocket, "headers") else ""
    if auth_hdr.lower().startswith("bearer "):
        bearer = auth_hdr[7:].strip()
        if bearer:
            return bearer
    app = (websocket.query_params.get("app") or "").strip().lower()
    if not settings.AUTH_COOKIES_ENABLED or app not in APPS:
        return None
    allowed = {o.lower() for o in (allowed_origins if allowed_origins is not None else settings.get_allowed_origins())}
    if (websocket.headers.get("origin") or "").strip().lower() not in allowed:
        return None
    return websocket.cookies.get(access_cookie_name(app))
