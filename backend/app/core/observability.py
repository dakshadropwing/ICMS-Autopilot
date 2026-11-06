"""Error tracking for production: sanitized, structured, tenant-aware error events.

There was no error tracking before: an unhandled exception became one free-text log line (message and stack, often with
user data in the message). This module turns server errors (and, via /api/client-errors, browser errors) into ONE
structured JSON line on the `uniex.errors` logger (stdout, so `docker logs` and the monitor in scripts/monitor/ read it) and,
when ALERT_WEBHOOK_URL is configured, a de-duplicated webhook notification. No third-party service or SDK is involved.

Every event carries: service, environment, release (git SHA set at deploy), request correlation id (the X-Request-ID the
response already carries), the tenant id WHEN it is reliably known, the route template (never the raw URL or query string),
status, error type, a sanitized message and sanitized stack frames (file, function, line; no source lines, no locals).

Tenant id comes only from `request_context` (the verified user, or the registered tenant domain for anonymous traffic;
see app/core/request_context.py), never from X-Tenant-ID or any other client-supplied value. It is attached because an
operator needs to know which customer is affected; it is a number, not a name, and is only shown to operators.

Never captured: request/response bodies, headers (Authorization, Cookie, X-CSRF-Token), query strings, cookies, session ids,
tokens, passwords, secrets, e-mail addresses, phone-like numbers, connection strings. `redact()` is applied to every free-text
field and is covered by tests.
"""
import hashlib
import json
import logging
import os
import re
import threading
import time
import traceback
import urllib.request
from typing import Any, Dict, List, Optional

from app.core import request_context
from app.core.config import settings

error_logger = logging.getLogger("uniex.errors")
_internal = logging.getLogger("uniex.observability")

MAX_MESSAGE = 300
MAX_FRAMES = 12
_REDACTED = "[redacted]"

# Key/value pairs whose value must never be shown (header lines, JSON, query strings, kwargs reprs).
_SENSITIVE_KEYS = (
    r"authorization|proxy-authorization|cookie|set-cookie|x-csrf-token|x-api-key|x-internal-secret|x-system-health-key|"
    r"api[_-]?key|secret|client[_-]?secret|password|passwd|pwd|token|access[_-]?token|refresh[_-]?token|id[_-]?token|"
    r"session|sid|jti|otp|code|signature|credential|private[_-]?key|webhook[_-]?url|dsn"
)
_PATTERNS = [
    (re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._~+/=-]{6,}"), "Bearer " + _REDACTED),
    (re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*"), "[jwt]"),
    (re.compile(r"(?i)\buniex_[a-z-]+_(?:at|rt|csrf)=[^\s;,]+"), "[session-cookie]"),
    (re.compile(r"(?i)([\"']?(?:" + _SENSITIVE_KEYS + r")[\"']?\s*[:=]\s*)(?:\"[^\"]*\"|'[^']*'|[^\s,;&\"'}\]]+)"), r"\1" + _REDACTED),
    (re.compile(r"(?i)\b(?:postgres(?:ql)?|mysql|redis|amqp|mongodb)(?:\+\w+)?://[^\s/@]*@"), "[connection-string]@"),
    (re.compile(r"(?i)\b([a-z][a-z0-9+.-]*://)[^\s/:@]+:[^\s/@]+@"), r"\1[redacted]@"),
    (re.compile(r"(?i)[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}"), "[email]"),
    (re.compile(r"\b(?:unx|rzp)_(?:live|test)?_?[A-Za-z0-9_-]{8,}\b"), "[api-key]"),
    (re.compile(r"\bAIza[0-9A-Za-z_-]{20,}\b"), "[api-key]"),
    (re.compile(r"\b[A-Fa-f0-9]{32,}\b"), "[hex]"),
    (re.compile(r"(?<![\w.])\+?\d[\d\s().-]{8,}\d(?![\w.])"), "[number]"),
]


def redact(text: Any, limit: int = MAX_MESSAGE) -> str:
    """Remove credentials and personal data from free text and cap its length."""
    value = "" if text is None else str(text)
    for pattern, replacement in _PATTERNS:
        value = pattern.sub(replacement, value)
    value = value.replace("\r", " ").replace("\n", " ")
    return value[:limit]


def route_template(request) -> str:
    """The matched route pattern (`/api/shipments/{id}`), else the path with numeric/uuid segments replaced; never a query."""
    route = getattr(request, "scope", {}).get("route")
    path = getattr(route, "path", None)
    if path:
        return path[:120]
    raw = request.url.path if hasattr(request, "url") else str(request)
    raw = re.sub(r"/[0-9a-fA-F-]{8,}(?=/|$)", "/{id}", raw)
    raw = re.sub(r"/\d+(?=/|$)", "/{id}", raw)
    return raw[:120]


def sanitize_frames(exc: Optional[BaseException]) -> List[str]:
    if exc is None or exc.__traceback__ is None:
        return []
    frames = []
    for fs in traceback.extract_tb(exc.__traceback__)[-MAX_FRAMES:]:
        path = fs.filename.replace("\\", "/")
        marker = path.rfind("/app/")
        path = path[marker + 1:] if marker != -1 else "/".join(path.split("/")[-2:])
        frames.append(f"{path}:{fs.name}:{fs.lineno}")  # no source line, no locals
    return frames


def fingerprint(error_type: str, frames: List[str], route: str = "") -> str:
    app_frames = [f for f in frames if f.startswith("app/")] or frames
    basis = "|".join([error_type, route] + app_frames[-3:])
    return hashlib.sha1(basis.encode("utf-8")).hexdigest()[:12]


def build_event(*, source: str, level: str, error_type: str, message: Any, frames: List[str], route: str,
                status: Optional[int] = None, method: Optional[str] = None, request_id: Optional[str] = None,
                tenant_id: Optional[int] = None, extra: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    event = {
        "event": "error",
        "ts": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "service": settings.SERVICE_NAME,
        "environment": settings.ENV,
        "release": settings.RELEASE,
        "source": source,
        "level": level,
        "request_id": request_id,
        "tenant_id": tenant_id,
        "method": method,
        "route": route,
        "status": status,
        "error_type": redact(error_type, 80),
        "message": redact(message),
        "frames": frames,
    }
    event["fingerprint"] = fingerprint(event["error_type"], frames, route)
    if extra:
        event.update(extra)
    return event


# -- de-duplication so one bug does not page on every request ------------------------------------------------------

_seen: Dict[str, float] = {}
_suppressed: Dict[str, int] = {}
_lock = threading.Lock()


def _should_notify(fp: str, now: float) -> int:
    """0 = suppress; otherwise the number of occurrences this notification stands for."""
    with _lock:
        last = _seen.get(fp)
        if last is not None and now - last < settings.ERROR_ALERT_COOLDOWN_SECONDS:
            _suppressed[fp] = _suppressed.get(fp, 0) + 1
            return 0
        if len(_seen) > 500:
            _seen.clear()
            _suppressed.clear()
        count = 1 + _suppressed.pop(fp, 0)
        _seen[fp] = now
        return count


def reset_dedup() -> None:
    with _lock:
        _seen.clear()
        _suppressed.clear()


def post_webhook(payload: Dict[str, Any]) -> None:
    """Best-effort delivery; never raises, never logs the URL (it contains the secret)."""
    url = settings.ALERT_WEBHOOK_URL
    # https only (the URL embeds a secret); plain http is accepted solely for a loopback receiver used to test delivery
    if not url or not (url.startswith("https://") or re.match(r"http://(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(/|$)", url)):
        return
    try:
        req = urllib.request.Request(url, data=json.dumps(payload).encode("utf-8"),
                                     headers={"Content-Type": "application/json"}, method="POST")
        urllib.request.urlopen(req, timeout=3).read()  # noqa: S310 (https or loopback enforced above)
    except Exception as exc:  # noqa: BLE001
        _internal.warning("alert webhook delivery failed: %s", type(exc).__name__)


def _notify(event: Dict[str, Any], occurrences: int) -> None:
    sev = {"error": "SEV2", "warning": "SEV3"}.get(event["level"], "SEV3")
    tenant = f" tenant {event['tenant_id']}" if event.get("tenant_id") is not None else ""
    count = f" (x{occurrences})" if occurrences > 1 else ""
    text = (f"[{sev}] {event['service']} {event['environment']} release {event['release']}{tenant}: "
            f"{event['error_type']} on {event['method'] or event['source']} {event['route']} status {event['status']}{count}")
    payload = {"text": text, "state": "firing", "severity": sev, "service": event["service"], "environment": event["environment"],
               "release": event["release"], "tenant_id": event.get("tenant_id"), "request_id": event.get("request_id"),
               "fingerprint": event["fingerprint"], "occurrences": occurrences}
    threading.Thread(target=post_webhook, args=(payload,), daemon=True).start()


def emit(event: Dict[str, Any]) -> Dict[str, Any]:
    """Log the event (always) and notify (once per fingerprint per cooldown)."""
    if not settings.ERROR_REPORTING_ENABLED:
        return event
    error_logger.log(logging.ERROR if event["level"] == "error" else logging.WARNING, json.dumps(event, sort_keys=True))
    count = _should_notify(event["fingerprint"], time.time())
    if count:
        _notify(event, count)
    return event


def _request_tenant(request) -> Optional[int]:
    """The tenant resolved server-side for this request (see request_context); None when unknown."""
    holder = getattr(getattr(request, "state", None), "tenant_ctx", None)
    if isinstance(holder, dict) and holder.get("tenant_id") is not None:
        return holder["tenant_id"]
    return request_context.current_tenant_id()


def report_exception(request, exc: BaseException, *, status: int = 500, level: str = "error") -> Dict[str, Any]:
    """Server-side error: unhandled exception or a protective 5xx (statement timeout, pool exhaustion)."""
    try:
        route = route_template(request)
        return emit(build_event(
            source="backend", level=level, error_type=type(exc).__name__, message=exc,
            frames=sanitize_frames(exc), route=route, status=status, method=getattr(request, "method", None),
            request_id=getattr(getattr(request, "state", None), "request_id", None),
            tenant_id=_request_tenant(request)))
    except Exception:  # noqa: BLE001 - reporting must never break the response
        _internal.exception("error reporting failed")
        return {}


def report_client_event(*, app: str, release: str, kind: str, message: str, stack: str, route: str, request_id: Optional[str],
                        tenant_id: Optional[int]) -> Dict[str, Any]:
    """Browser error received by /api/client-errors (all text already length-limited by the schema)."""
    frames = [redact(line, 160) for line in stack.splitlines()[:MAX_FRAMES] if line.strip()]
    return emit(build_event(
        source="frontend", level="warning", error_type=kind, message=message, frames=frames,
        route=route_template_from_path(route), status=None, method=None, request_id=request_id, tenant_id=tenant_id,
        extra={"frontend_app": app, "frontend_release": redact(release, 40)}))


def route_template_from_path(path: str) -> str:
    path = (path or "").split("?")[0].split("#")[0]
    path = re.sub(r"/[0-9a-fA-F-]{8,}(?=/|$)", "/{id}", path)
    path = re.sub(r"/\d+(?=/|$)", "/{id}", path)
    return redact(path, 120)
