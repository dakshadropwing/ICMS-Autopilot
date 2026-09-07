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
import logging
from typing import Optional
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


def _row_to_dict(row) -> dict:
    return {
        "enabled": bool(row.enabled),
        "message": row.message or _DEFAULT_MESSAGE,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
        "updated_by": row.updated_by,
    }


def get_maintenance_state(use_cache: bool = True) -> dict:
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
        return state
    finally:
        db.close()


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
    )

    async def dispatch(self, request: Request, call_next) -> Response:
        state = get_maintenance_state()
        if not state["enabled"]:
            return await call_next(request)

        path = request.url.path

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
