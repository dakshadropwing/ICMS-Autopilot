"""Browser error intake: POST /api/client-errors.

The portal, admin and super-admin apps report uncaught errors, unhandled promise rejections and React render errors here
(packages/api-client/src/errorReporting.ts). The endpoint is public (an error can happen before sign-in) so it is hardened:
 * field lengths are capped by the schema (oversize bodies are rejected with 422, never stored),
 * per-IP rate limit plus a global ceiling so it cannot be used to flood the logs or the alert webhook,
 * every text field is passed through observability.redact() (tokens, cookies, e-mails, numbers, connection strings),
 * the tenant id is NOT taken from the payload or any header: it is attached only when the request carries a valid session
   (get_current_user_optional), i.e. the same trusted source the rest of the app uses,
 * the response is 204 with no body: nothing about the server is reflected back.
"""
import threading
import time
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field

from app.core import observability
from app.core.config import settings
from app.core.deps import get_current_user_optional
from app.middleware.rate_limiter import limiter

router = APIRouter(prefix="/client-errors", tags=["observability"])

_GLOBAL_PER_MINUTE = 120
_window = {"start": 0.0, "count": 0}
_window_lock = threading.Lock()


def _global_budget() -> bool:
    now = time.monotonic()
    with _window_lock:
        if now - _window["start"] >= 60:
            _window["start"], _window["count"] = now, 0
        _window["count"] += 1
        return _window["count"] <= _GLOBAL_PER_MINUTE


class ClientErrorIn(BaseModel):
    app: Literal["portal", "admin", "super-admin"]
    kind: Literal["error", "unhandledrejection", "render"] = "error"
    release: str = Field(default="unknown", max_length=40)
    message: str = Field(default="", max_length=500)
    stack: str = Field(default="", max_length=3000)
    route: str = Field(default="", max_length=200)


@router.post("", status_code=204)
@limiter.limit("30/minute")
def report_client_error(request: Request, body: ClientErrorIn, current_user=Depends(get_current_user_optional)):
    if settings.CLIENT_ERRORS_ENABLED and _global_budget():
        tenant_id = getattr(current_user, "tenant_id", None) if current_user is not None else None
        observability.report_client_event(
            app=body.app, release=body.release, kind=body.kind, message=body.message, stack=body.stack,
            route=body.route, request_id=getattr(request.state, "request_id", None), tenant_id=tenant_id)
    return Response(status_code=204)
