"""Shared Redis state store for AI sessions, governance records, cost/rate counters, and single-use tokens (D-9).

All cross-worker mutable AI state lives in Redis when `REDIS_URL` is configured (or when
an explicit Redis-protocol client is injected for multi-worker testing), ensuring identical
state across 2+ workers. When neither is configured, a thread-safe in-process Redis-protocol
fallback keeps single-worker local dev working cleanly without breaking tests.
"""
from __future__ import annotations

import functools
import inspect
import json
import logging
import threading
import time
from typing import Any, Callable, Dict, Iterable, List, Optional, TypeVar

from app.core.config import settings

logger = logging.getLogger("icms.redis_state")

T = TypeVar("T")


class InMemoryRedisFallback:
    """Thread-safe subset of redis.Redis(decode_responses=True) for single-process dev or shared test doubles."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._kv: Dict[str, tuple[str, Optional[float]]] = {}
        self._hashes: Dict[str, Dict[str, str]] = {}
        self._sets: Dict[str, set[str]] = {}
        self._lists: Dict[str, List[str]] = {}

    def _prune(self, key: str) -> None:
        item = self._kv.get(key)
        if item and item[1] is not None and time.time() >= item[1]:
            self._kv.pop(key, None)

    def ping(self) -> bool:
        return True

    def exists(self, key: str) -> int:
        with self._lock:
            self._prune(key)
            return int(key in self._kv or key in self._hashes or key in self._sets)

    def get(self, key: str) -> Optional[str]:
        with self._lock:
            self._prune(key)
            item = self._kv.get(key)
            return item[0] if item else None

    def set(self, key: str, value: Any, ex: Optional[int] = None, nx: bool = False) -> bool:
        with self._lock:
            self._prune(key)
            if nx and key in self._kv:
                return False
            exp = (time.time() + ex) if ex is not None else None
            self._kv[key] = (str(value), exp)
            return True

    def setex(self, key: str, ttl: int, value: Any) -> bool:
        return self.set(key, value, ex=int(ttl))

    def delete(self, *keys: str) -> int:
        with self._lock:
            removed = 0
            for k in keys:
                if k in self._kv:
                    self._kv.pop(k, None)
                    removed += 1
                if k in self._hashes:
                    self._hashes.pop(k, None)
                    removed += 1
                if k in self._sets:
                    self._sets.pop(k, None)
                    removed += 1
            return removed

    def expire(self, key: str, ttl: int) -> bool:
        with self._lock:
            if key in self._kv:
                val, _ = self._kv[key]
                self._kv[key] = (val, time.time() + int(ttl))
            return True

    def incrbyfloat(self, key: str, amount: float) -> float:
        with self._lock:
            self._prune(key)
            cur = float(self._kv[key][0]) if key in self._kv else 0.0
            exp = self._kv[key][1] if key in self._kv else None
            nxt = cur + float(amount)
            self._kv[key] = (repr(nxt), exp)
            return nxt

    def incrby(self, key: str, amount: int) -> int:
        with self._lock:
            self._prune(key)
            cur = int(float(self._kv[key][0])) if key in self._kv else 0
            exp = self._kv[key][1] if key in self._kv else None
            nxt = cur + int(amount)
            self._kv[key] = (str(nxt), exp)
            return nxt

    def sadd(self, key: str, *members: str) -> int:
        with self._lock:
            bucket = self._sets.setdefault(key, set())
            added = 0
            for m in members:
                ms = str(m)
                if ms not in bucket:
                    bucket.add(ms)
                    added += 1
            return added

    def sismember(self, key: str, member: str) -> bool:
        with self._lock:
            return str(member) in self._sets.get(key, set())

    def hset(self, key: str, field: str, value: Any) -> int:
        with self._lock:
            bucket = self._hashes.setdefault(key, {})
            is_new = str(field) not in bucket
            bucket[str(field)] = str(value)
            return 1 if is_new else 0

    def hget(self, key: str, field: str) -> Optional[str]:
        with self._lock:
            return self._hashes.get(key, {}).get(str(field))

    def hdel(self, key: str, *fields: str) -> int:
        with self._lock:
            bucket = self._hashes.get(key, {})
            deleted = 0
            for f in fields:
                if str(f) in bucket:
                    bucket.pop(str(f), None)
                    deleted += 1
            return deleted

    def hgetall(self, key: str) -> Dict[str, str]:
        with self._lock:
            return dict(self._hashes.get(key, {}))

    def rpush(self, key: str, *values: Any) -> int:
        with self._lock:
            lst = self._lists.setdefault(key, [])
            lst.extend(str(v) for v in values)
            return len(lst)

    def llen(self, key: str) -> int:
        with self._lock:
            return len(self._lists.get(key, ()))

    def scan_iter(self, match: Optional[str] = None) -> Iterable[str]:
        with self._lock:
            prefix = match[:-1] if (match and match.endswith("*")) else match
            keys = set(self._kv.keys()) | set(self._hashes.keys()) | set(self._sets.keys())
            for k in sorted(keys):
                if prefix is None or k.startswith(prefix):
                    yield k


_redis_client = None
_redis_attempted = False
_test_client = None
_fallback_client = InMemoryRedisFallback()


def set_test_redis_client(client: Any) -> None:
    """Inject a shared Redis-protocol client for multi-worker tests."""
    global _test_client
    _test_client = client


def reset_redis_state() -> None:
    """Clear local fallback state and retry connection on next access."""
    global _redis_client, _redis_attempted
    _fallback_client.__init__()
    _redis_client = None
    _redis_attempted = False


def get_state_client():
    """Return active Redis client (test double > configured REDIS_URL > in-process fallback)."""
    global _redis_client, _redis_attempted
    if _test_client is not None:
        return _test_client
    if not _redis_attempted:
        _redis_attempted = True
        if settings.REDIS_URL:
            try:
                import redis
                c = redis.from_url(
                    settings.REDIS_URL,
                    decode_responses=True,
                    socket_connect_timeout=2,
                    socket_timeout=2,
                )
                c.ping()
                _redis_client = c
                logger.info("Shared AI Redis state connected: %s", settings.REDIS_URL.split("@")[-1])
            except Exception as exc:
                logger.warning("Redis state unavailable — falling back cleanly: %s", exc)
                _redis_client = None
    return _redis_client if _redis_client is not None else _fallback_client


def _safe_exec(fn: Callable[[Any], T], default: T) -> T:
    client = get_state_client()
    try:
        return fn(client)
    except Exception as exc:
        logger.warning("Redis state op failed (%s); falling back to process memory", exc)
        return fn(_fallback_client)


def get_json(key: str, default: Any = None) -> Any:
    raw = _safe_exec(lambda c: c.get(key), None)
    if raw is None:
        return default
    try:
        return json.loads(raw)
    except Exception:
        return default


def set_json(key: str, value: Any, ttl_seconds: Optional[int] = None) -> None:
    payload = json.dumps(value, default=str)
    if ttl_seconds is not None:
        _safe_exec(lambda c: c.setex(key, int(ttl_seconds), payload), None)
    else:
        _safe_exec(lambda c: c.set(key, payload), None)


def delete_key(key: str) -> None:
    _safe_exec(lambda c: c.delete(key), 0)


def key_exists(key: str) -> bool:
    return bool(_safe_exec(lambda c: c.exists(key), 0))


def acquire_lock(key: str, ttl_seconds: int = 60) -> bool:
    """Best-effort atomic Redis lock (`SET NX EX`) for multi-worker leader/idempotency gating."""
    return bool(_safe_exec(lambda c: c.set(key, "1", ex=int(ttl_seconds), nx=True), False))


def delete_prefix(prefix: str) -> None:
    def _op(c):
        for k in list(c.scan_iter(match=f"{prefix}*")):
            c.delete(k)
    _safe_exec(_op, None)


def incr_float(key: str, amount: float, ttl_seconds: Optional[int] = 604800) -> float:
    def _op(c):
        val = float(c.incrbyfloat(key, float(amount)))
        if ttl_seconds:
            c.expire(key, int(ttl_seconds))
        return val
    return _safe_exec(_op, 0.0)


def incr_int(key: str, amount: int, ttl_seconds: Optional[int] = 604800) -> int:
    def _op(c):
        val = int(c.incrby(key, int(amount)))
        if ttl_seconds:
            c.expire(key, int(ttl_seconds))
        return val
    return _safe_exec(_op, 0)


def get_float(key: str) -> Optional[float]:
    raw = _safe_exec(lambda c: c.get(key), None)
    if raw is None:
        return None
    try:
        return float(raw)
    except Exception:
        return None


def get_int(key: str) -> Optional[int]:
    raw = _safe_exec(lambda c: c.get(key), None)
    if raw is None:
        return None
    try:
        return int(float(raw))
    except Exception:
        return None


def sadd_member(key: str, member: str, ttl_seconds: Optional[int] = 86400) -> None:
    def _op(c):
        c.sadd(key, str(member))
        if ttl_seconds:
            c.expire(key, int(ttl_seconds))
    _safe_exec(_op, None)


def sismember(key: str, member: str) -> bool:
    return bool(_safe_exec(lambda c: c.sismember(key, str(member)), False))


def hset_json(hash_key: str, field: str, obj: Any) -> None:
    payload = json.dumps(obj, default=str)
    _safe_exec(lambda c: c.hset(hash_key, str(field), payload), None)


def hget_json(hash_key: str, field: str) -> Optional[Any]:
    raw = _safe_exec(lambda c: c.hget(hash_key, str(field)), None)
    if raw is None:
        return None
    try:
        return json.loads(raw)
    except Exception:
        return None


def hdel_field(hash_key: str, field: str) -> None:
    _safe_exec(lambda c: c.hdel(hash_key, str(field)), 0)


def hgetall_json(hash_key: str) -> Dict[str, Any]:
    raw_map = _safe_exec(lambda c: c.hgetall(hash_key), {}) or {}
    out: Dict[str, Any] = {}
    for k, v in raw_map.items():
        try:
            out[k] = json.loads(v)
        except Exception:
            pass
    return out


def get_list_length(key: str) -> int:
    return int(_safe_exec(lambda c: c.llen(key), 0) or 0)


class SharedSessionStore:
    """Dict-like session container synced with Redis (`ai:session:{namespace}:{session_id}`)."""

    def __init__(
        self,
        namespace: str,
        factory: Callable[[str], Any],
        *,
        ttl_seconds: int = 86400,
    ) -> None:
        self.namespace = namespace
        self.factory = factory
        self.ttl_seconds = ttl_seconds
        self._local: Dict[str, Any] = {}

    def _rkey(self, session_id: str) -> str:
        return f"ai:session:{self.namespace}:{session_id}"

    @staticmethod
    def serialize(session_obj: Any) -> Dict[str, Any]:
        out: Dict[str, Any] = {}
        for k, v in vars(session_obj).items():
            if k == "session_id":
                continue
            out[k] = v
        return out

    def load(self, session_id: str) -> Optional[Any]:
        data = get_json(self._rkey(session_id))
        if not isinstance(data, dict):
            return self._local.get(session_id)
        sess = self.factory(session_id)
        for k, v in data.items():
            if hasattr(sess, k):
                setattr(sess, k, v)
        self._local[session_id] = sess
        return sess

    def save(self, session_id: str, session_obj: Any) -> None:
        self._local[session_id] = session_obj
        set_json(self._rkey(session_id), self.serialize(session_obj), ttl_seconds=self.ttl_seconds)

    def get_or_create(self, session_id: str) -> Any:
        existing = self.load(session_id)
        if existing is not None:
            return existing
        sess = self.factory(session_id)
        self.save(session_id, sess)
        return sess

    def get(self, session_id: str, default: Any = None) -> Any:
        found = self.load(session_id)
        return found if found is not None else default

    def __contains__(self, session_id: object) -> bool:
        if not isinstance(session_id, str):
            return False
        return self.load(session_id) is not None

    def __getitem__(self, session_id: str) -> Any:
        found = self.load(session_id)
        if found is None:
            raise KeyError(session_id)
        return found

    def __setitem__(self, session_id: str, session_obj: Any) -> None:
        self.save(session_id, session_obj)

    def clear_local(self) -> None:
        """Simulate a fresh worker process (drops local cache while preserving Redis state)."""
        self._local.clear()


def sync_agent_session(fn: Callable[..., Any]) -> Callable[..., Any]:
    """Persist any mutations to `self._sessions[session_id]` back to Redis on return/error."""
    sig = inspect.signature(fn)

    @functools.wraps(fn)
    async def wrapper(self: Any, *args: Any, **kwargs: Any) -> Any:
        try:
            return await fn(self, *args, **kwargs)
        finally:
            try:
                bound = sig.bind_partial(self, *args, **kwargs)
                sid = bound.arguments.get("session_id")
                store = getattr(self, "_sessions", None)
                if sid and isinstance(store, SharedSessionStore):
                    sess = store._local.get(sid)
                    if sess is not None:
                        store.save(sid, sess)
            except Exception as exc:
                logger.warning("Failed to flush agent session to Redis: %s", exc)

    return wrapper
