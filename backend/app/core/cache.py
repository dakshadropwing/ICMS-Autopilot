"""
Thread-safe In-Memory TTL Micro-Cache for ICMS Backend.

Caches high-frequency read-only or slow-changing queries:
- User auth tokens & profiles (2 min TTL)
- Multi-tenant domain lookups (5 min TTL)
- Pricing configuration & lane rates (10 min TTL)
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
            # Expired
            del self._store[key]
            return None

    def set(self, key: str, val: Any, ttl_seconds: Optional[int] = None) -> None:
        with self._lock:
            # Simple eviction if at capacity
            if len(self._store) >= self.max_size:
                now = time.time()
                expired = [k for k, (ts, _, ttl) in self._store.items() if now - ts >= ttl]
                if expired:
                    for k in expired:
                        del self._store[k]
                elif len(self._store) >= self.max_size:
                    # Evict oldest 10%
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


# Global Singleton Caches
user_cache = TTLCache(default_ttl_seconds=120)        # 2-minute user auth cache
tenant_cache = TTLCache(default_ttl_seconds=300)      # 5-minute domain resolution cache
pricing_cache = TTLCache(default_ttl_seconds=600)     # 10-minute pricing config & lane cache
token_blacklist_cache = TTLCache(default_ttl_seconds=86400) # 24h: revoked token JTIs
