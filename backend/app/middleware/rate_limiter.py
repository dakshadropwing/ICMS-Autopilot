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
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded

from app.core.config import settings

# Key by the client's remote IP address
limiter = Limiter(
    key_func=get_remote_address,
    default_limits=[settings.API_RATE_LIMIT],
    enabled=settings.RATE_LIMITS_ENABLED,
)

# Re-export the standard handler so main.py only needs one import
rate_limit_handler = _rate_limit_exceeded_handler

__all__ = ["limiter", "rate_limit_handler", "RateLimitExceeded"]
