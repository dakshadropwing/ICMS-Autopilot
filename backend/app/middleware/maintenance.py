"""Maintenance Mode Middleware for UniEx ICMS.

When maintenance mode is active, non-superadmin and operational customer
requests are gracefully intercepted with HTTP 503 Service Unavailable,
while Super Admin control-plane, docs, and health monitoring endpoints
remain operational.

State is persisted in the `maintenance_state` singleton DB row so the flag
survives restarts and stays consistent across multiple worker processes --
a plain in-process dict would reset on restart and diverge between workers.
A short-TTL cache avoids a DB round trip on every single request (the
common case is maintenance mode disabled).
"""

import datetime
import ipaddress
import json
import logging
from typing import List, Optional
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from jose import jwt

from app.core.config import settings
from app.core.cache import TTLCache

logger = logging.getLogger("icms.maintenance")

_DEFAULT_MESSAGE = "System is currently undergoing scheduled maintenance. Please check back shortly."
_CACHE_KEY = "maintenance_state"
# 5s TTL: bounds how stale a worker's view of the flag can be after another
# worker/instance toggles it, without hitting the DB on every request.
_state_cache = TTLCache(default_ttl_seconds=5)


def _iso(dt: Optional[datetime.datetime]) -> Optional[str]:
    return (dt.replace(microsecond=0).isoformat() + "Z") if dt else None


def _load_ips(raw: Optional[str]) -> List[str]:
    try:
        data = json.loads(raw or "[]")
    except ValueError:
        return []
    return [str(x) for x in data] if isinstance(data, list) else []


def _row_to_dict(row) -> dict:
    return {
        "enabled": bool(row.enabled),
        "message": row.message or _DEFAULT_MESSAGE,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
        "updated_by": row.updated_by,
        "scheduled_start": _iso(row.scheduled_start),
        "scheduled_end": _iso(row.scheduled_end),
        "schedule_note": row.schedule_note or "",
        "bypass_ips": _load_ips(row.bypass_ips),
    }


def _in_window(state: dict, now: Optional[datetime.datetime] = None) -> bool:
    start, end = state.get("scheduled_start"), state.get("scheduled_end")
    if not start or not end:
        return False
    now = now or datetime.datetime.utcnow()
    s = datetime.datetime.fromisoformat(start.rstrip("Z"))
    e = datetime.datetime.fromisoformat(end.rstrip("Z"))
    return s <= now < e


def _with_activity(state: dict) -> dict:
    """Add the time-dependent fields; never cached because a window opens/closes by itself."""
    scheduled_active = _in_window(state)
    return {**state, "scheduled_active": scheduled_active, "active": bool(state["enabled"] or scheduled_active)}


def ip_is_bypassed(ip: Optional[str], allowed: List[str]) -> bool:
    if not ip or not allowed:
        return False
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return False
    for entry in allowed:
        try:
            if addr in ipaddress.ip_network(entry, strict=False):
                return True
        except ValueError:
            continue
    return False


def get_maintenance_state(use_cache: bool = True) -> dict:
    state = _with_activity(_get_raw_state(use_cache))
    state["expires_at"] = state.get("scheduled_end") if state["active"] else None
    return state


def get_request_maintenance_state(request: Request) -> dict:
    """Global maintenance wins; otherwise apply an active setting for the resolved domain tenant."""
    global_state = get_maintenance_state()
    if global_state["active"]:
        return global_state

    from app.database import SessionLocal
    from app.core.deps import resolve_tenant_from_request
    from app.models.maintenance_state import TenantMaintenanceState

    db = SessionLocal()
    try:
        tenant_id = resolve_tenant_from_request(request, db)
        if tenant_id is None:
            return global_state
        row = db.query(TenantMaintenanceState).filter(
            TenantMaintenanceState.tenant_id == tenant_id,
            TenantMaintenanceState.enabled.is_(True),
        ).first()
        if row is None:
            return global_state
        now = datetime.datetime.utcnow()
        expiry = row.expires_at
        if expiry is not None:
            if expiry.tzinfo is not None:
                expiry = expiry.astimezone(datetime.timezone.utc).replace(tzinfo=None)
            if expiry <= now:
                return global_state
        return {
            **global_state,
            "active": True,
            "message": row.message or _DEFAULT_MESSAGE,
            "expires_at": _iso(row.expires_at),
            "tenant_id": tenant_id,
        }
    finally:
        db.close()


def _get_raw_state(use_cache: bool = True) -> dict:
    if use_cache:
        cached = _state_cache.get(_CACHE_KEY)
        if cached is not None:
            return cached

    from app.database import SessionLocal
    from app.models.maintenance_state import MaintenanceState

    db = SessionLocal()
    try:
        row = db.query(MaintenanceState).filter(MaintenanceState.id == 1).first()
        if row is None:
            row = MaintenanceState(id=1, enabled=False, message=_DEFAULT_MESSAGE)
            db.add(row)
            db.commit()
            db.refresh(row)
        state = _row_to_dict(row)
        _state_cache.set(_CACHE_KEY, state)
        return state
    finally:
        db.close()


def set_maintenance_state(enabled: bool, message: Optional[str] = None, updated_by: Optional[str] = None) -> dict:
    from app.database import SessionLocal
    from app.models.maintenance_state import MaintenanceState

    db = SessionLocal()
    try:
        row = db.query(MaintenanceState).filter(MaintenanceState.id == 1).first()
        if row is None:
            row = MaintenanceState(id=1)
            db.add(row)

        row.enabled = bool(enabled)
        if message:
            row.message = str(message)
        row.updated_at = datetime.datetime.utcnow()
        row.updated_by = updated_by
        db.commit()
        db.refresh(row)

        state = _row_to_dict(row)
        _state_cache.delete(_CACHE_KEY)
        _state_cache.set(_CACHE_KEY, state)
        logger.warning("MAINTENANCE_MODE_CHANGED enabled=%s updated_by=%s", state["enabled"], updated_by)
        return _with_activity(state)
    finally:
        db.close()


def _update_row(**fields) -> dict:
    from app.database import SessionLocal
    from app.models.maintenance_state import MaintenanceState

    db = SessionLocal()
    try:
        row = db.query(MaintenanceState).filter(MaintenanceState.id == 1).first()
        if row is None:
            row = MaintenanceState(id=1, enabled=False, message=_DEFAULT_MESSAGE)
            db.add(row)
        for k, v in fields.items():
            if k == "updated_by":
                row.updated_by = v
            else:
                setattr(row, k, v)
        row.updated_at = datetime.datetime.utcnow()
        db.commit()
        db.refresh(row)
        state = _row_to_dict(row)
        _state_cache.delete(_CACHE_KEY)
        _state_cache.set(_CACHE_KEY, state)
        return _with_activity(state)
    finally:
        db.close()


def set_maintenance_schedule(start: Optional[datetime.datetime], end: Optional[datetime.datetime],
                             note: Optional[str], updated_by: Optional[str] = None) -> dict:
    """Store (or clear, when start/end are None) the planned window. Naive UTC datetimes."""
    return _update_row(scheduled_start=start, scheduled_end=end, schedule_note=(note or None), updated_by=updated_by)


def set_maintenance_bypass(ips: List[str], updated_by: Optional[str] = None) -> dict:
    return _update_row(bypass_ips=json.dumps(ips), updated_by=updated_by)


# Sign-in / session endpoints a Super Admin needs while the platform is in maintenance. They are
# only let through when the request provably belongs to a superadmin account (see below);
# everyone else still gets the maintenance 503.
_SUPERADMIN_AUTH_PATHS = (
    "/api/auth/login",
    "/api/auth/login-otp/complete",
    "/api/auth/login-otp/resend",
    "/api/auth/mfa/complete-login",
    "/api/auth/refresh",
)


def _role_for_user_id(user_id: int) -> Optional[str]:
    from app.database import SessionLocal
    from app.models.user import User
    db = SessionLocal()
    try:
        row = db.query(User.role).filter(User.id == user_id).first()
        return row[0] if row else None
    finally:
        db.close()


def _is_superadmin_auth_request(path: str, body: dict) -> bool:
    """True when this sign-in/refresh request is for a superadmin account."""
    if not isinstance(body, dict):
        return False
    try:
        if path == "/api/auth/login":
            email = str(body.get("email") or "").strip().lower()
            if not email:
                return False
            from app.database import SessionLocal
            from app.models.user import User
            from sqlalchemy import func
            db = SessionLocal()
            try:
                row = db.query(User.role).filter(func.lower(User.email) == email).first()
                return bool(row and row[0] == "superadmin")
            finally:
                db.close()
        if path == "/api/auth/refresh":
            token = body.get("refresh_token")
            if not token:
                return False
            import hashlib
            from app.database import SessionLocal
            from app.models.refresh_token import RefreshToken
            db = SessionLocal()
            try:
                rec = db.query(RefreshToken.user_id).filter(
                    RefreshToken.token_hash == hashlib.sha256(str(token).encode("utf-8")).hexdigest()
                ).first()
            finally:
                db.close()
            return bool(rec and _role_for_user_id(rec[0]) == "superadmin")
        # second-factor steps carry the short-lived mfa_token issued by /login
        mfa = body.get("mfa_token")
        if mfa:
            payload = jwt.decode(str(mfa), settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
            return payload.get("role") == "superadmin" or _role_for_user_id(int(payload.get("sub", 0))) == "superadmin"
    except Exception:
        return False
    return False


class MaintenanceMiddleware(BaseHTTPMiddleware):
    """Intercepts traffic when maintenance mode is active."""

    ALLOWED_PATH_PREFIXES = (
        "/api/superadmin",
        # Service-to-service control-plane calls from superadmin-backend.
        # These MUST stay reachable during maintenance: the call that turns
        # maintenance back OFF is itself an /internal request, so blocking
        # them locks the platform into maintenance mode permanently (the
        # flag is persisted, so a restart no longer clears it either).
        # Safe to allow: every /internal route is gated by the shared
        # X-Internal-Secret and is never reachable from a browser.
        "/internal",
        "/api/health",
        "/docs",
        "/redoc",
        "/openapi.json",
        "/favicon.ico",
        "/uploads",
        # Lets open pages and login screens learn the status/message while maintenance is on.
        "/api/public/tenant/maintenance",
    )

    async def dispatch(self, request: Request, call_next) -> Response:
        state = get_maintenance_state()
        if not state["active"]:
            return await call_next(request)

        path = request.url.path

        # 0. Allow-listed IPs (QA / internal teams) keep working
        if state["bypass_ips"]:
            from app.services import session_service
            peer = request.client.host if request.client else None
            if ip_is_bypassed(session_service.resolve_client_ip(request.headers, peer), state["bypass_ips"]):
                return await call_next(request)

        # 1. Allow root health and whitelisted paths
        if path == "/" or any(path.startswith(prefix) for prefix in self.ALLOWED_PATH_PREFIXES):
            return await call_next(request)

        # 2. Allow requests with Superadmin JWT
        auth_header = request.headers.get("authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header[7:].strip()
            try:
                payload = jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
                if payload.get("role") == "superadmin":
                    return await call_next(request)
            except Exception:
                pass

        # 3. Allow CORS Preflight OPTIONS requests
        if request.method.upper() == "OPTIONS":
            return await call_next(request)

        # 3b. Let a Super Admin sign in / refresh their session so they can end maintenance
        if request.method.upper() == "POST" and path in _SUPERADMIN_AUTH_PATHS:
            try:
                body = json.loads((await request.body()) or b"{}")
            except ValueError:
                body = {}
            if _is_superadmin_auth_request(path, body):
                return await call_next(request)

        # 4. Intercept with 503 Service Unavailable
        origin = request.headers.get("origin")
        headers = {
            "Retry-After": "300",
        }
        if origin:
            headers["Access-Control-Allow-Origin"] = origin
            headers["Access-Control-Allow-Credentials"] = "true"

        return JSONResponse(
            status_code=503,
            content={
                "detail": state["message"],
                "maintenance": True,
                "retry_after_seconds": 300,
            },
            headers=headers,
        )
