"""Security / observability middleware -- generic, copied from the monolith
(backend/app/middleware/*) and merged into a single module for this smaller
service.
"""
import json
import logging
import math
import time
import uuid

from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from app.core import auth_cookies, request_context
from app.core.config import settings
from app.core.tenant_rate_limit import RateLimitExceededError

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

    def _log(self, request: Request, request_id: str, status: int, start: float, tenant_ctx: dict) -> None:
        path = request.url.path
        if path in self._SKIP_PATHS:
            return
        auth_header = request.headers.get("authorization", "")
        record = {
            "request_id": request_id,
            "method": request.method,
            "path": path,
            "query": request_context.redact_query(str(request.url.query)),
            "status": status,
            "duration_ms": round((time.perf_counter() - start) * 1000),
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

    async def dispatch(self, request: Request, call_next) -> Response:
        request_id = uuid.uuid4().hex[:12]
        request.state.request_id = request_id

        tenant_ctx = request_context.begin_request()
        request.state.tenant_ctx = tenant_ctx  # also reachable from exception handlers (outside this middleware)
        start = time.perf_counter()
        try:
            response: Response = await call_next(request)
        except Exception:
            # An unhandled exception used to skip the request log (the 500 is built by the error handler, outside this
            # middleware). Log it as a 500, then re-raise.
            self._log(request, request_id, 500, start, tenant_ctx)
            raise

        self._log(request, request_id, response.status_code, start, tenant_ctx)
        response.headers["X-Request-ID"] = request_id
        return response


def _make_limiter() -> Limiter:
    kwargs = dict(
        key_func=get_remote_address,
        default_limits=[settings.API_RATE_LIMIT],
        enabled=settings.RATE_LIMITS_ENABLED,
    )
    if settings.REDIS_URL:
        # Shared by every worker; if Redis fails at run time slowapi falls back to per-process counters.
        try:
            return Limiter(**kwargs, storage_uri=settings.REDIS_URL, in_memory_fallback_enabled=True)
        except Exception:
            pass
    return Limiter(**kwargs)


# Key by the client's remote IP address, same pattern as the monolith.
limiter = _make_limiter()


def rate_limit_response(scope: str, retry_after: int) -> JSONResponse:
    """The one 429 shape used for per-IP and per-tenant limits (same as the monolith)."""
    retry_after = max(1, int(retry_after))
    return JSONResponse(
        status_code=429,
        content={
            "detail": f"Too many requests. Please retry in {retry_after} seconds.",
            "rate_limited": True,
            "scope": scope,
            "retry_after_seconds": retry_after,
        },
        headers={"Retry-After": str(retry_after)},
    )


def rate_limit_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    try:
        reset_time = limiter.limiter.get_window_stats(*request.state.view_rate_limit).reset_time
        retry_after = math.ceil(reset_time - time.time())
    except Exception:
        retry_after = exc.limit.limit.get_expiry() if getattr(exc, "limit", None) else 60
    return rate_limit_response("ip", retry_after)


def tenant_rate_limit_handler(request: Request, exc: RateLimitExceededError) -> JSONResponse:
    return rate_limit_response(exc.scope, exc.retry_after)


__all__ = [
    "SecurityHeadersMiddleware",
    "AuditLogMiddleware",
    "limiter",
    "rate_limit_handler",
    "tenant_rate_limit_handler",
]
