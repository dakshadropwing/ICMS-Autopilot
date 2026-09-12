"""Thin Redis caching helper — distinct from app/core/cache.py's in-memory
TTLCache (used for auth/tenant/pricing lookups within a single process).
This one is Redis-backed so cached values are shared across the backend's
worker processes and survive a restart, which matters for public,
high-traffic reads like the blog listing.

Redis is treated as pure-optimization infrastructure, never a hard
dependency: every function here degrades to a no-op cache miss if
REDIS_URL is unset or the server is unreachable, so a Redis outage never
takes down a request path that merely wanted a faster read. Callers must
still work correctly when every call here returns None / does nothing.
"""
import json
import logging
from typing import Any, Optional

from app.core.config import settings

logger = logging.getLogger("icms.cache")

_client = None
_client_attempted = False


def get_client():
    """Lazily connect to Redis. Returns None (and stays None) if unconfigured
    or unreachable — callers must treat that as a cache miss, not an error."""
    global _client, _client_attempted
    if _client_attempted:
        return _client
    _client_attempted = True
    if not settings.REDIS_URL:
        return None
    try:
        import redis  # local import: keeps this module importable without the package if REDIS_URL is unset
        _client = redis.from_url(
            settings.REDIS_URL,
            decode_responses=True,
            socket_connect_timeout=2,
            socket_timeout=2,
        )
        _client.ping()
        logger.info("Redis cache connected: %s", settings.REDIS_URL.split("@")[-1])
    except Exception as exc:
        logger.warning("Redis unavailable — caching disabled for this process: %s", exc)
        _client = None
    return _client


def cache_get(key: str) -> Optional[Any]:
    client = get_client()
    if not client:
        return None
    try:
        raw = client.get(key)
        return json.loads(raw) if raw is not None else None
    except Exception as exc:
        logger.warning("Redis GET failed for key=%s: %s", key, exc)
        return None


def cache_set(key: str, value: Any, ttl_seconds: int = 300) -> None:
    client = get_client()
    if not client:
        return
    try:
        client.setex(key, ttl_seconds, json.dumps(value, default=str))
    except Exception as exc:
        logger.warning("Redis SET failed for key=%s: %s", key, exc)


def cache_delete_prefix(prefix: str) -> None:
    """Invalidate every key starting with `prefix` — used after a write so
    stale list/detail pages aren't served from cache."""
    client = get_client()
    if not client:
        return
    try:
        for key in client.scan_iter(match=f"{prefix}*"):
            client.delete(key)
    except Exception as exc:
        logger.warning("Redis prefix-delete failed for prefix=%s: %s", prefix, exc)
