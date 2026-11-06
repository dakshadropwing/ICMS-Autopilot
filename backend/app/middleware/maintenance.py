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

Precedence (highest first):
  0. Allow-listed IPs (`maintenance_state.bypass_ips`) keep working under 1 and 2.
  1. Global override: the manual flag (`maintenance_state.enabled`) or the planned window
     (`scheduled_start` <= now < `scheduled_end`). Every tenant gets 503 with the global message.
  2. Tenant maintenance (`tenant_maintenance_state`): only requests that resolve to that tenant (existing
     request-domain resolution) get 503. It applies while `enabled` and `expires_at` is empty or in
     the future. Expiry is checked per request, so an expired row stops applying on its own even
     if nothing has cleaned it up.
  3. Otherwise the request proceeds. Exempt paths and superadmin tokens bypass 1 and 2.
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

from app.core import auth_cookies
from app.core.config import settings
from app.core.cache import TTLCache

logger = logging.getLogger("icms.maintenance")

_DEFAULT_MESSAGE = "System is currently undergoing scheduled maintenance. Please check back shortly."
_CACHE_KEY = "maintenance_state"
# 5s TTL: bounds how stale a worker's view of the flag can be after another
# worker/instance toggles it, without hitting the DB on every request.
_state_cache = TTLCache(default_ttl_seconds=5)
_TENANT_CACHE_KEY = "tenant_maintenance_rows"
_DEFAULT_RETRY_AFTER = 300
_last_good_state: Optional[dict] = None


def _iso(dt: Optional[datetime.datetime]) -> Optional[str]:
    return (dt.replace(microsecond=0).isoformat() + "Z") if dt else None


def _iso_utc(value: Optional[datetime.datetime]) -> Optional[str]:
    return value.isoformat() + "Z" if value else None


def _parse_iso(value: Optional[str]) -> Optional[datetime.datetime]:
    if not value:
        return None
    try:
        return datetime.datetime.fromisoformat(str(value).rstrip("Z"))
    except ValueError:
        return None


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
    global _last_good_state
    if use_cache:
        cached = _state_cache.get(_CACHE_KEY)
        if cached is not None:
            return cached

    from app.database import SessionLocal
    from app.models.maintenance_state import MaintenanceState

    db = None
    try:
        db = SessionLocal()
        row = db.query(MaintenanceState).filter(MaintenanceState.id == 1).first()
        if row is None:
            row = MaintenanceState(id=1, enabled=False, message=_DEFAULT_MESSAGE)
            db.add(row)
            db.commit()
            db.refresh(row)
        state = _row_to_dict(row)
        _last_good_state = state
        _state_cache.set(_CACHE_KEY, state)
        return state
    except Exception:
        # The database is unreachable or the table is missing. This runs for EVERY request (health checks included), so
        # it must not turn a database outage into a 500 on every route: keep serving with the last known state
        # (or "not in maintenance") and retry after the cache TTL instead of on every request.
        logger.warning("maintenance state unreadable; using the last known state", exc_info=False)
        fallback = _last_good_state or {
            "enabled": False, "message": _DEFAULT_MESSAGE, "updated_at": None, "updated_by": None,
            "scheduled_start": None, "scheduled_end": None, "schedule_note": "", "bypass_ips": [],
        }
        _state_cache.set(_CACHE_KEY, fallback)
        return fallback
    finally:
        if db is not None:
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


# ---------------------------------------------------------------------------
# Per-tenant maintenance (table `tenant_maintenance_state`)
# ---------------------------------------------------------------------------

def _tenant_row_to_dict(row) -> dict:
    return {
        "tenant_id": row.tenant_id,
        "enabled": bool(row.enabled),
        "message": row.message or _DEFAULT_MESSAGE,
        "expires_at": row.expires_at,  # naive UTC datetime or None
        "updated_at": _iso_utc(row.updated_at),
        "updated_by": row.updated_by,
    }


def _tenant_row_active(row: dict, now: Optional[datetime.datetime] = None) -> bool:
    if not row["enabled"]:
        return False
    expires_at = row["expires_at"]
    return expires_at is None or expires_at > (now or datetime.datetime.utcnow())


def _public_tenant_state(row: dict, now: Optional[datetime.datetime] = None) -> dict:
    return {
        **row,
        "expires_at": _iso_utc(row["expires_at"]),
        "active": _tenant_row_active(row, now),
    }


def _load_tenant_rows(use_cache: bool = True) -> dict:
    """{tenant_id: row dict} for every enabled tenant row (expired or not)."""
    if use_cache:
        cached = _state_cache.get(_TENANT_CACHE_KEY)
        if cached is not None:
            return cached

    from app.database import SessionLocal
    from app.models.maintenance_state import TenantMaintenanceState

    db = SessionLocal()
    try:
        rows = db.query(TenantMaintenanceState).filter(TenantMaintenanceState.enabled.is_(True)).all()
        result = {r.tenant_id: _tenant_row_to_dict(r) for r in rows}
    except Exception:
        # Expand-first compatibility: the table may not exist yet (new code started before the migration
        # ran, or rolled back). Treat that as "no tenant in maintenance"; never fail the request.
        logger.warning("maintenance: tenant_maintenance_state unreadable, treating as empty", exc_info=True)
        result = {}
    finally:
        db.close()
    _state_cache.set(_TENANT_CACHE_KEY, result)
    return result


def get_tenant_maintenance(tenant_id: int) -> dict:
    """Current setting for one tenant (read straight from the DB, includes `active`)."""
    from app.database import SessionLocal
    from app.models.maintenance_state import TenantMaintenanceState

    db = SessionLocal()
    try:
        row = db.query(TenantMaintenanceState).filter(TenantMaintenanceState.tenant_id == tenant_id).first()
        if row is None:
            return {"tenant_id": tenant_id, "enabled": False, "message": _DEFAULT_MESSAGE,
                    "expires_at": None, "updated_at": None, "updated_by": None, "active": False}
        return _public_tenant_state(_tenant_row_to_dict(row))
    finally:
        db.close()


def set_tenant_maintenance(
    tenant_id: int,
    enabled: bool,
    message: Optional[str] = None,
    expires_at: Optional[datetime.datetime] = None,
    updated_by: Optional[str] = None,
) -> dict:
    """Create/update one tenant's maintenance window. `expires_at` is naive UTC; disabling clears it."""
    from app.database import SessionLocal
    from app.models.maintenance_state import TenantMaintenanceState

    db = SessionLocal()
    try:
        row = db.query(TenantMaintenanceState).filter(TenantMaintenanceState.tenant_id == tenant_id).first()
        if row is None:
            row = TenantMaintenanceState(tenant_id=tenant_id)
            db.add(row)
        row.enabled = bool(enabled)
        if message:
            row.message = str(message)
        row.expires_at = expires_at if enabled else None
        row.updated_at = datetime.datetime.utcnow()
        row.updated_by = updated_by
        db.commit()
        db.refresh(row)
        state = _public_tenant_state(_tenant_row_to_dict(row))
        _state_cache.delete(_TENANT_CACHE_KEY)
        logger.warning("TENANT_MAINTENANCE_CHANGED tenant_id=%s enabled=%s expires_at=%s updated_by=%s",
                       tenant_id, state["enabled"], state["expires_at"], updated_by)
        return state
    finally:
        db.close()


def list_tenant_maintenance() -> list:
    from app.database import SessionLocal
    from app.models.maintenance_state import TenantMaintenanceState

    db = SessionLocal()
    try:
        rows = db.query(TenantMaintenanceState).order_by(TenantMaintenanceState.tenant_id).all()
        return [_public_tenant_state(_tenant_row_to_dict(r)) for r in rows]
    finally:
        db.close()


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


def _resolve_request_tenant(request: Request) -> Optional[int]:
    """Existing request-domain resolution (X-Tenant-ID / slug / Origin / Host)."""
    from app.core.deps import resolve_tenant_from_request
    from app.database import SessionLocal

    db = SessionLocal()
    try:
        return resolve_tenant_from_request(request, db)
    except Exception:
        logger.exception("maintenance: tenant resolution failed")
        return None
    finally:
        db.close()


def maintenance_response(request: Request, message: str, scope: str,
                         expires_at: Optional[datetime.datetime] = None) -> JSONResponse:
    """The single 503 shape used for global and tenant maintenance."""
    retry_after = _DEFAULT_RETRY_AFTER
    if expires_at is not None:
        remaining = int((expires_at - datetime.datetime.utcnow()).total_seconds())
        retry_after = max(1, min(remaining, 86400)) if remaining > 0 else _DEFAULT_RETRY_AFTER
    headers = {"Retry-After": str(retry_after)}
    origin = request.headers.get("origin")
    if origin and origin.rstrip("/").lower() in {o.lower() for o in settings.get_allowed_origins()}:
        # Credentialed CORS: echo only an explicitly trusted origin, never an arbitrary one.
        headers["Access-Control-Allow-Origin"] = origin
        headers["Access-Control-Allow-Credentials"] = "true"
    return JSONResponse(
        status_code=503,
        content={
            "detail": message,
            "maintenance": True,
            "scope": scope,
            "expires_at": _iso_utc(expires_at),
            "retry_after_seconds": retry_after,
        },
        headers=headers,
    )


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
        global_on = state["active"]
        tenant_rows = {} if global_on else _load_tenant_rows()
        if not global_on and not tenant_rows:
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

        # 2. Allow requests with Superadmin JWT (bearer header or session cookie)
        token = auth_cookies.request_token(request)
        if token:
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

        # 4. Global override wins over any tenant setting
        if global_on:
            return maintenance_response(request, state["message"], scope="global",
                                        expires_at=_parse_iso(state.get("expires_at")))

        # 5. Tenant maintenance: only the tenant this request resolves to is affected
        tenant_id = _resolve_request_tenant(request)
        row = tenant_rows.get(tenant_id) if tenant_id is not None else None
        if row is not None and _tenant_row_active(row):
            return maintenance_response(request, row["message"], scope="tenant",
                                        expires_at=row["expires_at"])

        return await call_next(request)
