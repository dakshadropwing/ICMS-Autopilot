"""Security / observability middleware -- generic, copied from the monolith
(backend/app/middleware/*) and merged into a single module for this smaller
service.
"""
import json
import logging
import time
import uuid

from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from app.core import auth_cookies, request_context
from app.core.config import settings

audit_logger = logging.getLogger("superadmin.audit")


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Adds HTTP security headers to every response."""

    async def dispatch(self, request: Request, call_next) -> Response:
        response: Response = await call_next(request)

        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-XSS-Protection"] = "1; mode=block"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = (
            "geolocation=(), microphone=(), camera=(), payment=()"
        )

        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
            response.headers["Pragma"] = "no-cache"

        return response


class AuditLogMiddleware(BaseHTTPMiddleware):
    """Structured JSON request log on every call, adds X-Request-ID.

    `tenant_id` comes from the verified token's tenant claim only (null / "unresolved" otherwise);
    client-supplied tenant headers are never used."""

    _SKIP_PATHS = {"/", "/docs", "/openapi.json", "/redoc"}

    async def dispatch(self, request: Request, call_next) -> Response:
        request_id = uuid.uuid4().hex[:12]
        request.state.request_id = request_id

        tenant_ctx = request_context.begin_request()
        start = time.perf_counter()
        response: Response = await call_next(request)
        duration_ms = round((time.perf_counter() - start) * 1000)

        path = request.url.path
        if path not in self._SKIP_PATHS:
            auth_header = request.headers.get("authorization", "")
            record = {
                "request_id": request_id,
                "method": request.method,
                "path": path,
                "query": request_context.redact_query(str(request.url.query)),
                "status": response.status_code,
                "duration_ms": duration_ms,
                "client_ip": (
                    request.headers.get("x-forwarded-for")
                    or (request.client.host if request.client else "unknown")
                ),
                "authenticated": auth_header.startswith("Bearer "),
                "auth_mode": (
                    "cookie" if auth_cookies.read_access_cookie(request)
                    else "bearer" if auth_header.lower().startswith("bearer ") else "none"
                ),
                "tenant_id": tenant_ctx["tenant_id"],
                "tenant_source": tenant_ctx["tenant_source"],
                "user_agent": request.headers.get("user-agent", "")[:120],
            }
            audit_logger.info(json.dumps(record))

        response.headers["X-Request-ID"] = request_id
        return response


# Key by the client's remote IP address, same pattern as the monolith.
limiter = Limiter(
    key_func=get_remote_address,
    default_limits=[settings.API_RATE_LIMIT],
    enabled=settings.RATE_LIMITS_ENABLED,
)

rate_limit_handler = _rate_limit_exceeded_handler

__all__ = [
    "SecurityHeadersMiddleware",
    "AuditLogMiddleware",
    "limiter",
    "rate_limit_handler",
]
