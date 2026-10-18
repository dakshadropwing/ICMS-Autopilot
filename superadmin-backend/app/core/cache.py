"""Thread-safe in-process TTL micro-cache.

Copied verbatim from the monolith (backend/app/core/cache.py) -- dependency
free, no Redis required. Used to wrap read-heavy, low-freshness-need
endpoints (dashboard stats, billing summary) with a 30-60s cache.

If this service ever runs multiple replicas, a shared Redis cache would be
the natural upgrade (each replica currently has its own independent cache,
so cache hit rate/consistency degrades a bit under horizontal scaling --
acceptable for a single-replica deployment, out of scope for this pass).
"""

import time
import threading
from typing import Any, Dict, Optional, Tuple


class TTLCache:
    def __init__(self, default_ttl_seconds: int = 60, max_size: int = 10000):
        self.default_ttl = default_ttl_seconds
        self.max_size = max_size
        self._store: Dict[str, Tuple[float, Any, int]] = {}
        self._lock = threading.RLock()

    def get(self, key: str) -> Optional[Any]:
        with self._lock:
            if key not in self._store:
                return None
            created_at, val, ttl = self._store[key]
            if time.time() - created_at < ttl:
                return val
            del self._store[key]
            return None

    def set(self, key: str, val: Any, ttl_seconds: Optional[int] = None) -> None:
        with self._lock:
            if len(self._store) >= self.max_size:
                now = time.time()
                expired = [k for k, (ts, _, ttl) in self._store.items() if now - ts >= ttl]
                if expired:
                    for k in expired:
                        del self._store[k]
                elif len(self._store) >= self.max_size:
                    oldest = sorted(self._store.items(), key=lambda x: x[1][0])[:max(1, len(self._store) // 10)]
                    for k, _ in oldest:
                        del self._store[k]

            ttl = ttl_seconds if ttl_seconds is not None else self.default_ttl
            self._store[key] = (time.time(), val, ttl)

    def delete(self, key: str) -> None:
        with self._lock:
            self._store.pop(key, None)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()


# Global singleton caches for read-heavy superadmin endpoints
dashboard_cache = TTLCache(default_ttl_seconds=30)   # 30s: dashboard stats
billing_cache = TTLCache(default_ttl_seconds=60)     # 60s: billing summary
token_blacklist_cache = TTLCache(default_ttl_seconds=86400) # 24h: revoked token JTIs
