"""Revoked-token (JTI) store shared across workers and restarts.

Uses Redis when REDIS_URL is set (the same Redis the rate limiter uses) so a revoked session is
rejected by every worker and survives a restart; always also keeps an in-process copy so a Redis
outage never makes a revoked token valid again on the worker that revoked it.
"""
import logging
from typing import Optional

from app.core.cache import token_blacklist_cache
from app.core.config import settings

_log = logging.getLogger(__name__)
_PREFIX = "revoked_jti:"
_TTL_SECONDS = 86400
_client = None
_client_failed = False


def _redis():
    global _client, _client_failed
    if _client is not None or _client_failed or not settings.REDIS_URL:
        return _client
    try:
        import redis  # lazy: only needed when REDIS_URL is configured

        _client = redis.Redis.from_url(settings.REDIS_URL, socket_connect_timeout=1, socket_timeout=1)
    except Exception:  # pragma: no cover - misconfiguration
        _log.warning("Redis unavailable for token revocation; using per-process store", exc_info=True)
        _client_failed = True
    return _client


def revoke_jti(jti: str, ttl_seconds: int = _TTL_SECONDS) -> None:
    token_blacklist_cache.set(_PREFIX + jti, True, ttl_seconds=ttl_seconds)
    r = _redis()
    if r is not None:
        try:
            r.setex(_PREFIX + jti, ttl_seconds, "1")
        except Exception:
            _log.warning("Could not write revoked jti to Redis", exc_info=True)


def is_revoked(jti: Optional[str]) -> bool:
    if not jti:
        return False
    if token_blacklist_cache.get(_PREFIX + jti):
        return True
    r = _redis()
    if r is not None:
        try:
            if r.get(_PREFIX + jti):
                token_blacklist_cache.set(_PREFIX + jti, True, ttl_seconds=3600)
                return True
        except Exception:
            _log.warning("Could not read revoked jti from Redis", exc_info=True)
    return False
