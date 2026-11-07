"""Read-side cookie authentication for the super-admin app (mirrors backend/app/core/auth_cookies.py).

The monolith issues the httpOnly session cookies (same JWT secret). This service only reads the access cookie when
the request carries `X-UniEx-App`, and applies the same CSRF rules to cookie-authenticated, state-changing requests:
a trusted Origin (or Referer) plus an HMAC-signed `X-CSRF-Token` bound to the user and app. The token derivation is
identical on both services, so a token issued by the monolith's login/session endpoint validates here.
"""
import base64
import hashlib
import hmac
import time
import urllib.parse
from typing import Optional

from fastapi import HTTPException, Request

from app.core.config import settings

APPS = ("portal", "admin", "super-admin")
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def app_from_request(request: Request) -> Optional[str]:
    value = (request.headers.get("x-uniex-app") or "").strip().lower()
    return value if value in APPS else None


def cookies_requested(request: Request) -> Optional[str]:
    return app_from_request(request) if settings.AUTH_COOKIES_ENABLED else None


def access_cookie_name(app: str) -> str:
    return f"uniex_{app}_at"


def read_access_cookie(request: Request) -> Optional[str]:
    app = cookies_requested(request)
    return request.cookies.get(access_cookie_name(app)) if app else None


def request_token(request: Request) -> str:
    cookie = read_access_cookie(request)
    if cookie:
        return cookie
    header = request.headers.get("authorization", "")
    return header.split(" ", 1)[1].strip() if header.lower().startswith("bearer ") else ""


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
    allowed = {o.lower() for o in (allowed_origins if allowed_origins is not None else settings.get_allowed_origins())}
    origin = request.headers.get("origin")
    candidate = origin.strip().lower() if origin else _origin_of(request.headers.get("referer", ""))
    return bool(candidate) and candidate in allowed


def enforce_csrf(request: Request, user_id: int, allowed_origins=None) -> None:
    if request.method.upper() in SAFE_METHODS:
        return
    if not origin_is_trusted(request, allowed_origins):
        raise HTTPException(status_code=403, detail="Request origin is not allowed.")
    app = app_from_request(request)
    if not app or not verify_csrf_token(request.headers.get("x-csrf-token"), app, user_id):
        raise HTTPException(status_code=403, detail="CSRF validation failed.")


def websocket_token(websocket, query_token: Optional[str] = None, allowed_origins=None) -> Optional[str]:
    """Cookie clients name their app in `?app=` and must connect from a trusted Origin; `?token=` is legacy."""
    if query_token and settings.AUTH_LEGACY_TOKEN_BODY:
        return query_token
    app = (websocket.query_params.get("app") or "").strip().lower()
    if not settings.AUTH_COOKIES_ENABLED or app not in APPS:
        return None
    allowed = {o.lower() for o in (allowed_origins if allowed_origins is not None else settings.get_allowed_origins())}
    if (websocket.headers.get("origin") or "").strip().lower() not in allowed:
        return None
    return websocket.cookies.get(access_cookie_name(app))
