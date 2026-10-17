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
`rate_limit_handler` is registered in main.py via:
    app.add_exception_handler(RateLimitExceeded, rate_limit_handler)
"""
from starlette.requests import Request
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from app.core.config import settings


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


limiter = Limiter(
    key_func=_get_real_client_ip,
    default_limits=[settings.API_RATE_LIMIT],
    enabled=settings.RATE_LIMITS_ENABLED,
)

# Re-export the standard handler so main.py only needs one import
rate_limit_handler = _rate_limit_exceeded_handler

__all__ = ["limiter", "rate_limit_handler", "RateLimitExceeded"]
