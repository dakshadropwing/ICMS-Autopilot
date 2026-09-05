"""Maintenance Mode Middleware for UniEx ICMS.

When maintenance mode is active, non-superadmin and operational customer
requests are gracefully intercepted with HTTP 503 Service Unavailable,
while Super Admin control-plane, docs, and health monitoring endpoints
remain operational.
"""

import json
import logging
from typing import Optional
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from jose import jwt

from app.core.config import settings

logger = logging.getLogger("icms.maintenance")

# In-memory maintenance mode state (can also be backed by DB/cache)
_maintenance_state = {
    "enabled": False,
    "message": "System is currently undergoing scheduled maintenance. Please check back shortly.",
    "updated_at": None,
    "updated_by": None,
}

def get_maintenance_state() -> dict:
    return dict(_maintenance_state)

def set_maintenance_state(enabled: bool, message: Optional[str] = None, updated_by: Optional[str] = None) -> dict:
    import datetime
    _maintenance_state["enabled"] = bool(enabled)
    if message:
        _maintenance_state["message"] = str(message)
    _maintenance_state["updated_at"] = datetime.datetime.utcnow().isoformat()
    _maintenance_state["updated_by"] = updated_by
    logger.warning("MAINTENANCE_MODE_CHANGED enabled=%s updated_by=%s", _maintenance_state["enabled"], updated_by)
    return get_maintenance_state()


class MaintenanceMiddleware(BaseHTTPMiddleware):
    """Intercepts traffic when maintenance mode is active."""

    ALLOWED_PATH_PREFIXES = (
        "/api/superadmin",
        "/api/health",
        "/docs",
        "/redoc",
        "/openapi.json",
        "/favicon.ico",
        "/uploads",
    )

    async def dispatch(self, request: Request, call_next) -> Response:
        if not _maintenance_state["enabled"]:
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
                "detail": _maintenance_state["message"],
                "maintenance": True,
                "retry_after_seconds": 300,
            },
            headers=headers,
        )
