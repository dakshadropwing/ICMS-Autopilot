"""
AuditLogMiddleware
Logs every inbound request with: request-id, method, path, status code,
duration, client IP, and whether the call was authenticated.
Each log line is a flat JSON record so it can be shipped to any log aggregator.

`tenant_id` is the server-resolved tenant (see app.core.request_context): the authenticated user's
own tenant, else the registered domain the request came from, else null with
`tenant_source: "unresolved"`. Client-supplied tenant headers/params are never used. Health, internal
and docs paths are not resolved (null).
"""
import json
import logging
import time
import uuid

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from app.core import auth_cookies, metrics, request_context
from app.core.file_access import is_sensitive_path, redact_sensitive_path

# Use a dedicated logger so operators can route audit lines separately
audit_logger = logging.getLogger("icms.audit")


class AuditLogMiddleware(BaseHTTPMiddleware):
    # Paths that are too noisy to log individually
    _SKIP_PATHS = {"/", "/docs", "/openapi.json", "/redoc"}
    # No tenant is resolved for these (health checks, service-to-service control plane, docs).
    _NO_TENANT_PREFIXES = ("/api/health", "/internal", "/docs", "/redoc", "/openapi.json")

    def _log(self, request: Request, request_id: str, status: int, start: float, tenant_ctx: dict) -> None:
        path = request.url.path
        if path in self._SKIP_PATHS:
            return
        auth_header = request.headers.get("authorization", "")
        if tenant_ctx["tenant_id"] is None and not auth_header.startswith("Bearer ") \
                and not path.startswith(self._NO_TENANT_PREFIXES):
            domain_tenant = request_context.resolve_domain_tenant(
                request.headers.get("origin"), request.headers.get("host"))
            request_context.set_tenant(domain_tenant, "domain")
        record = {
            "request_id": request_id,
            "method": request.method,
            # Document paths and signed links identify (or unlock) stored files: never logged in clear.
            "path": redact_sensitive_path(path),
            "query": None if is_sensitive_path(path) else request_context.redact_query(str(request.url.query)),
            "status": status,
            "duration_ms": round((time.perf_counter() - start) * 1000),
            "client_ip": (
                request.headers.get("x-forwarded-for")
                or (request.client.host if request.client else "unknown")
            ),
            "authenticated": auth_header.startswith("Bearer "),
            # How the caller presented credentials: browser session cookie, Bearer header, or none.
            # Used during the cookie-auth rollout to see when legacy Bearer use from browsers has stopped.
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

        # Tag request context in Sentry APM
        try:
            import sentry_sdk
            sentry_sdk.set_tag("request_id", request_id)
            sentry_sdk.set_tag("path", request.url.path)
            if request.headers.get("host"):
                sentry_sdk.set_tag("host", request.headers.get("host"))
        except Exception:
            pass

        tenant_ctx = request_context.begin_request(request_id=request_id)
        request.state.tenant_ctx = tenant_ctx  # also reachable from exception handlers (outside this middleware)
        start = time.perf_counter()
        try:
            response: Response = await call_next(request)
        except Exception:
            # An unhandled exception used to skip the request log entirely (the 500 is built by the error handler,
            # outside this middleware), which hid exactly the failures that matter. Log it as a 500, then re-raise.
            metrics.record_http_request(500)
            self._log(request, request_id, 500, start, tenant_ctx)
            raise

        metrics.record_http_request(response.status_code)
        self._log(request, request_id, response.status_code, start, tenant_ctx)

        # Stamp every response with a traceable request ID
        response.headers["X-Request-ID"] = request_id
        return response
