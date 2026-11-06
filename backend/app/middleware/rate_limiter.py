"""
Rate limiting via SlowAPI (a FastAPI-compatible wrapper around `limits`).

Usage in endpoint:
    from app.middleware.rate_limiter import limiter
    from slowapi import _rate_limit_exceeded_handler
    from slowapi.errors import RateLimitExceeded

    @router.post("/login")
    @limiter.limit("10/minute")
    async def login(request: Request, ...):
        ...

The limiter instance is created here and shared across all routers.
`rate_limit_handler` (per-IP) and `tenant_rate_limit_handler` (per-tenant, app/core/tenant_rate_limit.py) are
registered in main.py; both answer 429 with the same JSON body and a Retry-After header.
Counters live in Redis when REDIS_URL is set (shared by all workers), otherwise in process memory.
"""
import math
import time

from starlette.requests import Request
from starlette.responses import JSONResponse
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded

from app.core.config import settings
from app.core.tenant_rate_limit import RateLimitExceededError


def _get_real_client_ip(request: Request) -> str:
    """Return the original client IP even when the app is behind a reverse proxy.

    `request.client.host` is the TCP peer address — behind Docker+nginx this
    is always the nginx container IP, making every request look identical and
    IP-based rate limits useless. nginx forwards the real IP in
    X-Forwarded-For as `<client>, <proxy1>, ...`; the first element is the
    original client IP, which is what we key on.

    Trusted-proxy note: we only trust X-Forwarded-For here because nginx is the
    sole entry point in the Docker Compose stack. If you add another proxy layer,
    extend this logic to strip the last N known-proxy hops instead.
    """
    forwarded_for = request.headers.get("x-forwarded-for", "")
    if forwarded_for:
        # Convention: leftmost IP is the original client.
        return forwarded_for.split(",")[0].strip()
    return request.client.host if request.client else "127.0.0.1"


def _make_limiter() -> Limiter:
    kwargs = dict(
        key_func=_get_real_client_ip,
        default_limits=[settings.API_RATE_LIMIT],
        enabled=settings.RATE_LIMITS_ENABLED,
    )
    if settings.REDIS_URL:
        # Shared with every worker/instance. If Redis fails at run time slowapi falls back to per-process memory
        # counters (still limiting) instead of disabling the limit.
        try:
            return Limiter(**kwargs, storage_uri=settings.REDIS_URL, in_memory_fallback_enabled=True)
        except Exception:
            pass
    return Limiter(**kwargs)


limiter = _make_limiter()


def rate_limit_response(scope: str, retry_after: int) -> JSONResponse:
    """The one 429 shape used for per-IP and per-tenant limits."""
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
    """429 for the per-IP (slowapi) limits, with an accurate Retry-After."""
    try:
        reset_time = limiter.limiter.get_window_stats(*request.state.view_rate_limit).reset_time
        retry_after = math.ceil(reset_time - time.time())
    except Exception:
        retry_after = exc.limit.limit.get_expiry() if getattr(exc, "limit", None) else 60
    return rate_limit_response("ip", retry_after)


def tenant_rate_limit_handler(request: Request, exc: RateLimitExceededError) -> JSONResponse:
    return rate_limit_response(exc.scope, exc.retry_after)


__all__ = ["limiter", "rate_limit_handler", "tenant_rate_limit_handler", "RateLimitExceeded", "RateLimitExceededError"]
