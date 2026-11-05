"""Record one idempotent API request event for authenticated tenant traffic."""
import logging

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from app.services.usage_service import record_usage_event

logger = logging.getLogger("icms.usage")


class UsageMeteringMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        response = None
        try:
            response = await call_next(request)
            return response
        finally:
            tenant_id = getattr(request.state, "authenticated_tenant_id", None)
            path = request.url.path
            if tenant_id and path.startswith("/api/"):
                request_id = getattr(request.state, "request_id", None)
                if request_id:
                    record_usage_event(tenant_id, "api_requests", request_id)
