"""
Idempotency and Deduplication Manager for Automation Workflows.
Uses SHA-256 fingerprinting and Redis/In-Memory TTL locks to guarantee exactly-once execution.
"""
import time
import hashlib
import threading
from typing import Optional, Dict, Any, Tuple

from app.core.config import settings
from app.core import redis_state


class InMemoryLockStore:
    """Thread-safe TTL in-memory lock store for local dev and testing."""

    def __init__(self):
        self._locks: Dict[str, float] = {}  # key -> expiry_timestamp
        self._lock = threading.Lock()

    def acquire(self, key: str, ttl_seconds: int = 3600) -> bool:
        now = time.time()
        with self._lock:
            # Clean expired
            if key in self._locks and self._locks[key] <= now:
                del self._locks[key]

            if key in self._locks:
                return False  # Already locked

            self._locks[key] = now + ttl_seconds
            return True

    def release(self, key: str) -> None:
        with self._lock:
            if key in self._locks:
                del self._locks[key]

    def exists(self, key: str) -> bool:
        now = time.time()
        with self._lock:
            if key in self._locks:
                if self._locks[key] > now:
                    return True
                del self._locks[key]
            return False

    def clear(self) -> None:
        with self._lock:
            self._locks.clear()


class RedisLockStore:
    """Distributed lock store backed by shared Redis (`redis_state.acquire_lock`)."""

    def acquire(self, key: str, ttl_seconds: int = 3600) -> bool:
        return redis_state.acquire_lock(key, ttl_seconds=ttl_seconds)

    def release(self, key: str) -> None:
        redis_state.delete_key(key)

    def exists(self, key: str) -> bool:
        return redis_state.key_exists(key)

    def clear(self) -> None:
        redis_state.delete_prefix("lock:auto:")


# Global lock stores
_in_memory_lock_store = InMemoryLockStore()
_redis_lock_store = RedisLockStore()


class IdempotencyManager:
    """Computes event fingerprints and acquires execution locks."""

    def __init__(self, custom_store: Optional[Any] = None):
        self.store = custom_store or _redis_lock_store

    @staticmethod
    def compute_fingerprint(
        event_type: str,
        entity_id: str,
        state_version: str = "v1",
        trigger_window: Optional[str] = None,
    ) -> str:
        """
        Calculates a unique SHA-256 fingerprint for an automation event.
        Format: hash(event_type:entity_id:state_version:trigger_window)
        """
        raw_key = f"{event_type}:{entity_id}:{state_version}"
        if trigger_window:
            raw_key += f":{trigger_window}"

        return hashlib.sha256(raw_key.encode("utf-8")).hexdigest()

    def acquire_event_lock(
        self,
        event_type: str,
        entity_id: str,
        state_version: str = "v1",
        trigger_window: Optional[str] = None,
        ttl_seconds: int = 3600,
    ) -> Tuple[bool, str]:
        """
        Attempts to acquire an execution lock for the event.
        Returns: (is_acquired: bool, lock_key: str)
        If lock already exists, returns (False, lock_key) indicating a duplicate event.
        """
        fingerprint = self.compute_fingerprint(
            event_type=event_type,
            entity_id=entity_id,
            state_version=state_version,
            trigger_window=trigger_window,
        )
        lock_key = f"lock:auto:{event_type}:{fingerprint}"
        acquired = self.store.acquire(lock_key, ttl_seconds=ttl_seconds)
        return acquired, lock_key

    def release_event_lock(self, lock_key: str) -> None:
        """Explicitly release a lock (e.g. on unrecoverable pre-execution failure)."""
        self.store.release(lock_key)

    def is_event_locked(self, lock_key: str) -> bool:
        """Check if a lock is currently active."""
        return self.store.exists(lock_key)


from typing import Tuple
