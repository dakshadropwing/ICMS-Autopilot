"""
Redis Queue, Priority Scheduling, and Distributed Mutex Locks Subsystem.
Provides async Redis connection pooling with graceful in-memory fallback for local dev & testing.
"""

import json
import logging
import asyncio
import uuid
import time
from typing import Dict, Any, Optional, List
from collections import deque

try:
    import redis.asyncio as aioredis
except ImportError:
    aioredis = None

from app.core.config import settings

logger = logging.getLogger("icms.core.redis_queue")


class RedisQueueManager:
    """
    Manages Redis connection pooling, priority queues (HIGH, DEFAULT, LOW),
    distributed mutex locks with TTL leases, and dead letter queues (DLQ).
    """

    def __init__(self, redis_url: Optional[str] = None):
        self.redis_url = redis_url or settings.REDIS_URL
        self._redis: Optional[Any] = None
        self._use_in_memory: bool = False
        
        # In-memory fallbacks when Redis is not running or unavailable
        self._memory_queues: Dict[str, deque] = {
            "queue:high:default": deque(),
            "queue:default:default": deque(),
            "queue:low:default": deque(),
            "queue:dlq": deque(),
        }
        self._memory_locks: Dict[str, float] = {}  # lock_key -> expiry_timestamp

    async def get_client(self) -> Optional[Any]:
        """Returns the async Redis client, or None if in fallback memory mode."""
        if self._use_in_memory or aioredis is None:
            return None

        if self._redis is None:
            try:
                client = aioredis.from_url(
                    self.redis_url,
                    encoding="utf-8",
                    decode_responses=True,
                    max_connections=20,
                    socket_connect_timeout=1.0,
                )
                await client.ping()
                self._redis = client
                logger.info(f"Connected to Redis at {self.redis_url}")
            except Exception as e:
                logger.warning(f"Redis unavailable ({e}). Falling back to high-performance in-memory queue & lock engine.")
                self._use_in_memory = True
                self._redis = None

        return self._redis

    async def acquire_lock(self, lock_key: str, ttl_ms: int = 10000) -> bool:
        """
        Acquires a distributed mutex lock with a TTL lease.
        Returns True if acquired, False if already held by another process.
        """
        client = await self.get_client()
        if client:
            try:
                res = await client.set(f"lock:{lock_key}", "locked", nx=True, px=ttl_ms)
                return bool(res)
            except Exception as e:
                logger.warning(f"Redis lock acquisition error: {e}")

        # In-memory lock fallback with TTL expiration check
        now = time.time()
        # Clean expired locks
        expired = [k for k, exp in self._memory_locks.items() if exp <= now]
        for k in expired:
            del self._memory_locks[k]

        if lock_key in self._memory_locks:
            return False

        self._memory_locks[lock_key] = now + (ttl_ms / 1000.0)
        return True

    async def release_lock(self, lock_key: str) -> None:
        """Releases a distributed mutex lock."""
        client = await self.get_client()
        if client:
            try:
                await client.delete(f"lock:{lock_key}")
                return
            except Exception as e:
                logger.warning(f"Redis lock release error: {e}")

        self._memory_locks.pop(lock_key, None)

    async def enqueue_task(
        self,
        queue_name: str,
        payload: Dict[str, Any],
        priority: str = "DEFAULT",
    ) -> str:
        """
        Enqueues a task payload into a priority queue.
        Priority options: 'HIGH', 'DEFAULT', 'LOW', or 'DLQ'.
        """
        task_id = payload.get("task_id") or f"task_{uuid.uuid4().hex[:12]}"
        payload["task_id"] = task_id
        payload["enqueued_at"] = time.time()
        payload["priority"] = priority.upper()

        target_queue = f"queue:{priority.lower()}:{queue_name}" if priority.upper() != "DLQ" else "queue:dlq"
        serialized = json.dumps(payload)

        client = await self.get_client()
        if client:
            try:
                await client.rpush(target_queue, serialized)
                logger.debug(f"Enqueued task [{task_id}] to Redis [{target_queue}]")
                return task_id
            except Exception as e:
                logger.warning(f"Redis enqueue failed ({e}), falling back to memory queue.")

        if target_queue not in self._memory_queues:
            self._memory_queues[target_queue] = deque()
        self._memory_queues[target_queue].append(serialized)
        logger.debug(f"Enqueued task [{task_id}] to Memory [{target_queue}]")
        return task_id

    async def dequeue_task(self, queue_name: str, priority: str = "DEFAULT") -> Optional[Dict[str, Any]]:
        """Pops the next task from the specified priority queue."""
        target_queue = f"queue:{priority.lower()}:{queue_name}" if priority.upper() != "DLQ" else "queue:dlq"

        client = await self.get_client()
        if client:
            try:
                raw = await client.lpop(target_queue)
                if raw:
                    return json.loads(raw)
            except Exception as e:
                logger.warning(f"Redis dequeue failed: {e}")

        if target_queue in self._memory_queues and len(self._memory_queues[target_queue]) > 0:
            raw = self._memory_queues[target_queue].popleft()
            return json.loads(raw)

        return None

    async def get_queue_depth(self, queue_name: str, priority: str = "DEFAULT") -> int:
        """Returns the number of pending tasks in the queue."""
        target_queue = f"queue:{priority.lower()}:{queue_name}" if priority.upper() != "DLQ" else "queue:dlq"

        client = await self.get_client()
        if client:
            try:
                return await client.llen(target_queue)
            except Exception:
                pass

        return len(self._memory_queues.get(target_queue, []))

    async def clear_all_queues(self) -> None:
        """Clears all in-memory and Redis queues (used in test teardown)."""
        for q in self._memory_queues.values():
            q.clear()
        self._memory_locks.clear()

        client = await self.get_client()
        if client:
            try:
                keys = await client.keys("queue:*")
                if keys:
                    await client.delete(*keys)
                lock_keys = await client.keys("lock:*")
                if lock_keys:
                    await client.delete(*lock_keys)
            except Exception:
                pass


redis_queue = RedisQueueManager()
