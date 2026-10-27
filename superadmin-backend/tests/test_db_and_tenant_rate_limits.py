"""superadmin-backend: statement timeout, pool configuration, connection budget, per-tenant and per-IP limits."""
import os
import uuid

import pytest
from fastapi import Depends, Request
from sqlalchemy.exc import OperationalError, TimeoutError as SATimeoutError

from app import database
from app.core.config import settings
from app.core.deps import get_current_claims
from app.core.tenant_rate_limit import TenantRateLimiter, tenant_limiter
from app.main import app
from app.middleware import limiter
from conftest import mint_token

URL = "/api/superadmin/support/conversations"   # authenticated for tenant users and super-admins alike


def _ms(value: str) -> int:
    """PostgreSQL reports 30000ms as '30s'."""
    if value.endswith("ms"):
        return int(value[:-2])
    if value.endswith("min"):
        return int(value[:-3]) * 60000
    return int(value[:-1]) * 1000 if value.endswith("s") else int(value)


def test_engine_gets_pool_limits_and_statement_timeout(monkeypatch):
    # database.py builds the engine at import; check the resulting pool and the connect options on the live engine.
    assert database.engine.pool.size() == settings.DB_POOL_SIZE
    assert database.engine.pool._max_overflow == settings.DB_MAX_OVERFLOW
    assert database.engine.pool._timeout == settings.DB_POOL_TIMEOUT
    if settings.DB_STATEMENT_TIMEOUT_MS > 0:
        with database.engine.connect() as conn:
            assert _ms(conn.exec_driver_sql("SHOW statement_timeout").scalar()) == settings.DB_STATEMENT_TIMEOUT_MS


def test_set_statement_timeout_is_transaction_local(db):
    from sqlalchemy import text
    database.set_statement_timeout(db, 0)
    assert db.execute(text("SHOW statement_timeout")).scalar() == "0"
    db.rollback()
    assert _ms(db.execute(text("SHOW statement_timeout")).scalar()) == settings.DB_STATEMENT_TIMEOUT_MS


def test_real_statement_timeout_cancels_slow_queries(db):
    from sqlalchemy import text
    database.set_statement_timeout(db, 200)
    with pytest.raises(OperationalError) as exc:
        db.execute(text("SELECT pg_sleep(2)"))
    assert getattr(exc.value.orig, "pgcode", None) == "57014"
    db.rollback()


def test_default_connection_budget_fits_postgres(monkeypatch):
    assert database.connection_budget()["within_budget"]
    monkeypatch.setattr(settings, "DB_POOL_SIZE", 40)
    assert database.connection_budget()["within_budget"] is False


def test_database_protection_errors_get_clear_responses(client):
    from fastapi.testclient import TestClient

    def _timeout():
        class Orig(Exception):
            pgcode = "57014"
        raise OperationalError("SELECT secret_sql", {}, Orig("canceling statement"))

    def _pool():
        raise SATimeoutError("QueuePool limit reached")

    app.add_api_route("/api/_t/timeout", _timeout)
    app.add_api_route("/api/_t/pool", _pool)
    try:
        with TestClient(app, raise_server_exceptions=False) as c:
            t = c.get("/api/_t/timeout")
            assert t.status_code == 504 and "secret_sql" not in t.text
            p = c.get("/api/_t/pool")
            assert p.status_code == 503 and p.headers["retry-after"] == "5" and "QueuePool" not in p.text
    finally:
        app.router.routes[:] = [r for r in app.router.routes if not getattr(r, "path", "").startswith("/api/_t/")]


@pytest.fixture()
def tenant_limits(monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMITS_ENABLED", True)
    monkeypatch.setattr(settings, "TENANT_RATE_LIMITS_ENABLED", True)
    monkeypatch.setattr(settings, "TENANT_RATE_LIMIT", "3/minute")
    monkeypatch.setattr(settings, "TENANT_RATE_LIMIT_OVERRIDES", "")
    monkeypatch.setattr(settings, "REDIS_URL", "")
    tenant_limiter.reset()
    yield
    tenant_limiter.reset()


def _h(tenant_id, role="admin", sub="50", **extra):
    return {"Authorization": f"Bearer {mint_token(sub=sub, role=role, tenant_id=tenant_id)}", **extra}


def test_tenant_claim_is_limited_with_consistent_429(client, tenant_limits):
    codes = [client.get(URL, headers=_h(7)).status_code for _ in range(3)]
    assert 429 not in codes
    res = client.get(URL, headers=_h(7))
    assert res.status_code == 429
    body = res.json()
    assert body["scope"] == "tenant" and body["rate_limited"] is True
    assert res.headers["retry-after"] == str(body["retry_after_seconds"]) and 1 <= body["retry_after_seconds"] <= 60
    assert client.get(URL, headers=_h(8)).status_code != 429                 # other tenant unaffected


def test_spoofed_tenant_header_does_not_move_the_counter(client, tenant_limits):
    for _ in range(3):
        assert client.get(URL, headers=_h(21, **{"X-Tenant-ID": "20"})).status_code != 429
    assert client.get(URL, headers=_h(21, **{"X-Tenant-ID": "20"})).status_code == 429
    assert client.get(URL, headers=_h(20)).status_code != 429               # the named tenant was never charged


def test_superadmins_anonymous_and_health_are_not_throttled(client, tenant_limits):
    from conftest import sa_headers
    for _ in range(8):
        assert client.get(URL, headers=sa_headers()).status_code != 429
        assert client.get("/api/health").status_code == 200
        assert client.get(URL).status_code == 401
        assert client.get(URL, headers={"Authorization": "Bearer junk"}).status_code == 401
        assert client.get(URL, headers={"Authorization": f"Bearer {mint_token(role='admin', tenant_id=None)}"}).status_code != 429


def test_per_ip_and_per_tenant_limits_apply_together(client, tenant_limits, monkeypatch):
    monkeypatch.setattr(limiter, "enabled", True)
    limiter.reset()

    @limiter.limit("2/minute")
    def _probe(request: Request, claims=Depends(get_current_claims)):
        return {"ok": True}

    app.add_api_route("/api/_probe", _probe)
    try:
        monkeypatch.setattr(settings, "TENANT_RATE_LIMIT", "100/minute")
        ip = lambda n: {"X-Forwarded-For": f"203.0.113.{n}"}  # noqa: E731
        # get_remote_address ignores X-Forwarded-For (TestClient peer is one IP): the per-IP limit trips for everyone
        codes = [client.get("/api/_probe", headers=_h(31, **ip(1))).status_code for _ in range(3)]
        assert codes[:2] == [200, 200] and codes[2] == 429
        assert client.get("/api/_probe", headers=_h(31)).json()["scope"] == "ip"
        monkeypatch.setattr(settings, "TENANT_RATE_LIMIT", "2/minute")
        tenant_limiter.reset()
        limiter.reset()
        assert [client.get("/api/_probe", headers=_h(32)).status_code for _ in range(2)] == [200, 200]
        # the per-IP limit (2/min) and the tenant limit (2/min) trip together; either way the answer is a 429
        assert client.get("/api/_probe", headers=_h(32)).status_code == 429
    finally:
        app.router.routes[:] = [r for r in app.router.routes if getattr(r, "path", "") != "/api/_probe"]
        limiter.reset()


def test_redis_failure_falls_back_to_counting_not_to_unlimited(monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMITS_ENABLED", True)
    monkeypatch.setattr(settings, "TENANT_RATE_LIMIT", "3/minute")
    monkeypatch.setattr(settings, "TENANT_RATE_LIMIT_OVERRIDES", "")
    monkeypatch.setattr(settings, "REDIS_URL", "redis://127.0.0.1:1/0")
    rl = TenantRateLimiter()
    results = [rl.hit(5) for _ in range(5)]
    assert results[:3] == [None] * 3 and results[3] and results[4]
    assert rl.stats["storage_errors"] >= 1


@pytest.mark.skipif(not os.environ.get("TEST_REDIS_URL"), reason="needs a disposable Redis (TEST_REDIS_URL)")
def test_counters_are_shared_between_workers_through_redis(monkeypatch):
    pytest.importorskip("redis")
    monkeypatch.setattr(settings, "TENANT_RATE_LIMIT", "4/minute")
    monkeypatch.setattr(settings, "TENANT_RATE_LIMIT_OVERRIDES", "")
    monkeypatch.setattr(settings, "REDIS_URL", os.environ["TEST_REDIS_URL"])
    a, b = TenantRateLimiter(), TenantRateLimiter()
    t = 800000 + uuid.uuid4().int % 100000
    assert [a.hit(t), b.hit(t), a.hit(t), b.hit(t)] == [None] * 4
    assert a.hit(t) and b.hit(t)
