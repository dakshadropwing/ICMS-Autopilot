"""
AuditLogMiddleware
Logs every inbound request with: request-id, method, path, status code,
duration, client IP, and whether the call was authenticated.
Each log line is a flat JSON record so it can be shipped to any log aggregator.
"""
import json
import logging
import time
import uuid

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

# Use a dedicated logger so operators can route audit lines separately
audit_logger = logging.getLogger("icms.audit")


class AuditLogMiddleware(BaseHTTPMiddleware):
    # Paths that are too noisy to log individually
    _SKIP_PATHS = {"/", "/docs", "/openapi.json", "/redoc"}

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
                "query": str(request.url.query) or None,
                "status": response.status_code,
                "duration_ms": duration_ms,
                "client_ip": (
                    request.headers.get("x-forwarded-for")
                    or (request.client.host if request.client else "unknown")
                ),
                "authenticated": auth_header.startswith("Bearer "),
                "user_agent": request.headers.get("user-agent", "")[:120],
            }
            audit_logger.info(json.dumps(record))

        # Stamp every response with a traceable request ID
        response.headers["X-Request-ID"] = request_id
        return response
