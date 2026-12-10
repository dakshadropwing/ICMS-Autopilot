"""Per-tenant API rate limits, applied in addition to the per-IP limits (app/middleware/rate_limiter.py).

Who is counted: authenticated requests, against the tenant of the verified user (`get_current_user`, set from the
database row / API key, never from X-Tenant-ID or any other client-supplied value). Not counted: super-admins,
anonymous traffic (a tenant derived from Origin/Host could be spoofed by anyone to exhaust another tenant's
budget, so anonymous traffic keeps only the per-IP limits), accounts with no tenant, and routes that do not
authenticate through `get_current_user` (health, /internal, webhooks).

Storage: Redis (REDIS_URL, the same instance the app already uses) so all workers and instances share one
counter per tenant. If Redis is unset or fails, counting continues in a per-process memory store instead of
being switched off, and Redis is retried after a short back-off; limits therefore never silently disappear,
they only become per-worker (looser) while Redis is down. Fixed windows keep the Redis cost to one INCR per
request.

Over the limit: `RateLimitExceededError`, rendered by main.py as 429 with the same JSON shape as the per-IP
limiter and a Retry-After header.
"""
import json
import logging
import math
import threading
import time
from typing import Dict, List, Optional

from limits import parse_many
from limits.storage import MemoryStorage, storage_from_string
from limits.strategies import FixedWindowRateLimiter

from app.core.config import settings

logger = logging.getLogger("icms.ratelimit")

_REDIS_RETRY_SECONDS = 30


class RateLimitExceededError(Exception):
    """Raised when a tenant (or other non-IP) limit is exceeded; carries what the 429 response needs."""

    def __init__(self, scope: str, retry_after: int):
        super().__init__(f"{scope} rate limit exceeded")
        self.scope = scope
        self.retry_after = max(1, int(retry_after))


class TenantRateLimiter:
    def __init__(self, shared_storage=None):
        self._memory = FixedWindowRateLimiter(shared_storage if shared_storage is not None else MemoryStorage())
        self._shared_storage = shared_storage
        self._redis: Optional[FixedWindowRateLimiter] = None
        self._redis_down_until = 0.0
        self._parsed: Dict[str, list] = {}
        self._lock = threading.Lock()
        self.stats = {"allowed": 0, "limited": 0, "storage_errors": 0}

    # -- configuration ----------------------------------------------------
    def _items(self, spec: str):
        items = self._parsed.get(spec)
        if items is None:
            items = parse_many(spec)
            self._parsed[spec] = items
        return items

    def limit_spec_for(self, tenant_id: int) -> str:
        raw = (settings.TENANT_RATE_LIMIT_OVERRIDES or "").strip()
        if raw:
            try:
                override = json.loads(raw).get(str(tenant_id))
                if override:
                    parse_many(str(override))  # validate before use
                    return str(override)
            except Exception:
                logger.warning("TENANT_RATE_LIMIT_OVERRIDES is invalid; using the default limit")
        return settings.TENANT_RATE_LIMIT

    # -- storage ----------------------------------------------------------
    def _strategy(self):
        if self._shared_storage is not None:
            return self._memory
        if settings.REDIS_URL and time.monotonic() >= self._redis_down_until:
            if self._redis is None:
                try:
                    self._redis = FixedWindowRateLimiter(storage_from_string(
                        settings.REDIS_URL, socket_connect_timeout=0.5, socket_timeout=0.5))
                except Exception:
                    self._mark_redis_down("connect")
                    return self._memory
            return self._redis
        return self._memory

    def _mark_redis_down(self, why: str) -> None:
        self.stats["storage_errors"] += 1
        self._redis = None
        self._redis_down_until = time.monotonic() + _REDIS_RETRY_SECONDS
        logger.warning("tenant rate limit: Redis unavailable (%s); using per-process counters for %ds",
                       why, _REDIS_RETRY_SECONDS)

    @staticmethod
    def _hit_all(strategy, items: List, tenant_id: int) -> Optional[int]:
        for item in items:
            if not strategy.hit(item, "tenant", str(tenant_id)):
                reset = strategy.get_window_stats(item, "tenant", str(tenant_id)).reset_time
                return max(1, math.ceil(reset - time.time()))
        return None

    # -- public -----------------------------------------------------------
    def hit(self, tenant_id: int) -> Optional[int]:
        """Count one request. Returns seconds to wait when the tenant is over its limit, else None."""
        items = self._items(self.limit_spec_for(tenant_id))
        strategy = self._strategy()
        try:
            retry = self._hit_all(strategy, items, tenant_id)
        except Exception:
            if strategy is self._memory:
                raise
            self._mark_redis_down("hit")
            retry = self._hit_all(self._memory, items, tenant_id)
        self.stats["limited" if retry else "allowed"] += 1
        return retry

    def reset(self) -> None:
        self._memory = FixedWindowRateLimiter(MemoryStorage())
        self._redis, self._redis_down_until = None, 0.0
        self.stats.update(allowed=0, limited=0, storage_errors=0)


tenant_limiter = TenantRateLimiter()


def enforce(request, tenant_id: Optional[int], role: Optional[str]) -> None:
    """Count this request against its tenant; raise RateLimitExceededError when over the limit.

    Called once per request from `get_current_user` after the user is verified.
    """
    if (
        request is None
        or tenant_id is None
        or role == "superadmin"
        or not settings.RATE_LIMITS_ENABLED
        or not settings.TENANT_RATE_LIMITS_ENABLED
    ):
        return
    try:
        tenant_id = int(tenant_id)
    except (TypeError, ValueError):
        return  # not a usable tenant identity: no tenant bucket (per-IP limits still apply)
    state = request.state
    if getattr(state, "tenant_rate_checked", False):
        return  # several auth dependencies in one request count once
    state.tenant_rate_checked = True
    retry = tenant_limiter.hit(tenant_id)
    if retry:
        logger.warning("RATE_LIMITED scope=tenant tenant_id=%s retry_after=%s", tenant_id, retry)
        raise RateLimitExceededError("tenant", retry)
