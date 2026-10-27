"""Statement timeout, pool configuration, connection budget, per-tenant + per-IP rate limits."""
import os
import uuid

import pytest
from fastapi import Depends, Request
from sqlalchemy import text
from sqlalchemy.exc import OperationalError, TimeoutError as SATimeoutError

from app import database
from app.core.config import settings
from app.core.deps import get_current_user
from app.core.tenant_rate_limit import TenantRateLimiter, tenant_limiter
from app.main import app
from app.middleware.rate_limiter import limiter
from app.models.tenant import Tenant


# ── database configuration ──────────────────────────────────────────────────

def test_postgres_engine_gets_pool_limits_and_statement_timeout(monkeypatch):
    captured = {}
    monkeypatch.setattr(database, "create_engine", lambda url, **kw: captured.update(kw, url=url) or object())
    monkeypatch.setattr(settings, "DB_POOL_SIZE", 7)
    monkeypatch.setattr(settings, "DB_MAX_OVERFLOW", 3)
    monkeypatch.setattr(settings, "DB_POOL_TIMEOUT", 12)
    monkeypatch.setattr(settings, "DB_STATEMENT_TIMEOUT_MS", 4500)
    database._make_engine("postgresql://u:p@db/x")
    assert (captured["pool_size"], captured["max_overflow"], captured["pool_timeout"]) == (7, 3, 12)
    assert captured["connect_args"]["options"] == "-c statement_timeout=4500"
    assert captured["pool_pre_ping"] is True and captured["pool_recycle"] == settings.DB_POOL_RECYCLE


def test_statement_timeout_can_be_disabled_and_sqlite_is_untouched(monkeypatch):
    captured = {}
    monkeypatch.setattr(database, "create_engine", lambda url, **kw: captured.update(kw, url=url) or object())
    monkeypatch.setattr(settings, "DB_STATEMENT_TIMEOUT_MS", 0)
    database._make_engine("postgresql://u:p@db/x")
    assert captured["connect_args"] == {}
    captured.clear()
    database._make_engine("sqlite:///x.db")
    assert "pool_size" not in captured and captured["connect_args"] == {"check_same_thread": False}


def test_set_statement_timeout_is_a_noop_off_postgres(db):
    database.set_statement_timeout(db, 0)  # SQLite test database: must not raise
    assert db.execute(text("SELECT 1")).scalar() == 1


@pytest.mark.skipif(not os.environ.get("TEST_POSTGRES_URL"), reason="needs a disposable PostgreSQL (TEST_POSTGRES_URL)")
def test_real_postgres_enforces_and_overrides_statement_timeout(monkeypatch):
    from sqlalchemy.exc import OperationalError as OpErr
    monkeypatch.setattr(settings, "DB_STATEMENT_TIMEOUT_MS", 300)
    engine = database._make_engine(os.environ["TEST_POSTGRES_URL"])
    with engine.connect() as conn:
        assert conn.execute(text("SHOW statement_timeout")).scalar() == "300ms"
        with pytest.raises(OpErr) as exc:
            conn.execute(text("SELECT pg_sleep(2)"))
        assert getattr(exc.value.orig, "pgcode", None) == "57014"
        conn.rollback()
        # per-transaction override, then it reverts for the next transaction on the same connection
        from sqlalchemy.orm import Session
        with Session(bind=conn) as s:
            database.set_statement_timeout(s, 0)
            assert s.execute(text("SHOW statement_timeout")).scalar() == "0"
            s.execute(text("SELECT pg_sleep(0.6)"))
            s.rollback()
            assert s.execute(text("SHOW statement_timeout")).scalar() == "300ms"
    engine.dispose()


def test_default_connection_budget_fits_postgres():
    budget = database.connection_budget()
    assert budget["within_budget"], budget
    assert budget["app_max"] == settings.DB_WORKERS * (settings.DB_POOL_SIZE + settings.DB_MAX_OVERFLOW)


def test_budget_detects_overcommit(monkeypatch):
    monkeypatch.setattr(settings, "DB_POOL_SIZE", 30)
    monkeypatch.setattr(settings, "DB_MAX_OVERFLOW", 30)
    assert database.connection_budget()["within_budget"] is False
    monkeypatch.setattr(settings, "DB_POOL_SIZE", 5)
    monkeypatch.setattr(settings, "DB_MAX_OVERFLOW", 10)
    monkeypatch.setattr(settings, "DB_OTHER_CONNECTIONS", 80)  # e.g. an unthrottled Celery worker
    assert database.connection_budget()["within_budget"] is False


@pytest.fixture()
def failing_routes():
    def _statement_timeout():
        class Orig(Exception):
            pgcode = "57014"
        raise OperationalError("SELECT secret_sql FROM t", {}, Orig("canceling statement due to statement timeout"))

    def _other_db_error():
        raise OperationalError("SELECT 1", {}, Exception("connection refused"))

    def _pool_exhausted():
        raise SATimeoutError("QueuePool limit of size 5 overflow 10 reached")

    for path, fn in (("/api/_t/timeout", _statement_timeout), ("/api/_t/dberr", _other_db_error), ("/api/_t/pool", _pool_exhausted)):
        app.add_api_route(path, fn)
    yield
    app.router.routes[:] = [r for r in app.router.routes if not getattr(r, "path", "").startswith("/api/_t/")]


def test_database_protection_errors_get_clear_responses(client, failing_routes):
    from fastapi.testclient import TestClient
    with TestClient(app, raise_server_exceptions=False) as c:
        timeout = c.get("/api/_t/timeout")
        assert timeout.status_code == 504 and "secret_sql" not in timeout.text
        pool = c.get("/api/_t/pool")
        assert pool.status_code == 503 and pool.headers["retry-after"] == "5" and "QueuePool" not in pool.text
        assert c.get("/api/_t/dberr").status_code == 500  # other database errors keep default handling


# ── per-tenant and per-IP rate limits ───────────────────────────────────────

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


def _tenant(db):
    tag = uuid.uuid4().hex[:8]
    t = Tenant(company_name=f"RL {tag}", slug=f"rl-{tag}", is_active=True)
    db.add(t)
    db.commit()
    return t.id


def _assign(user_id, tenant_id):
    from app.database import engine
    with engine.begin() as conn:
        conn.execute(text("UPDATE users SET tenant_id=:t WHERE id=:u"), {"t": tenant_id, "u": user_id})


def _me(client, user, **headers):
    return client.get("/api/auth/me", headers={**user["headers"], **headers})


def test_tenant_over_limit_gets_429_with_retry_info(client, db, make_user, tenant_limits):
    user = make_user()
    _assign(user["user_id"], _tenant(db))
    assert [_me(client, user).status_code for _ in range(3)] == [200, 200, 200]
    res = _me(client, user)
    assert res.status_code == 429
    body = res.json()
    assert body["rate_limited"] is True and body["scope"] == "tenant"
    assert 1 <= body["retry_after_seconds"] <= 60 and res.headers["retry-after"] == str(body["retry_after_seconds"])
    assert "Too many requests" in body["detail"] and user["email"] not in res.text


def test_limit_is_per_tenant_not_per_user_and_isolated_between_tenants(client, db, make_user, tenant_limits):
    t1, t2 = _tenant(db), _tenant(db)
    a, b, other = make_user(), make_user(), make_user()
    _assign(a["user_id"], t1)
    _assign(b["user_id"], t1)
    _assign(other["user_id"], t2)
    for _ in range(2):
        assert _me(client, a).status_code == 200
    assert _me(client, b).status_code == 200            # same tenant, third request overall
    assert _me(client, a).status_code == 429            # the tenant budget is shared by its users
    assert _me(client, b).status_code == 429
    assert [_me(client, other).status_code for _ in range(3)] == [200, 200, 200]  # other tenant unaffected


def test_client_supplied_tenant_headers_cannot_move_the_counter(client, db, make_user, tenant_limits):
    t1, t2 = _tenant(db), _tenant(db)
    victim, attacker = make_user(), make_user()
    _assign(victim["user_id"], t1)
    _assign(attacker["user_id"], t2)
    slug = db.query(Tenant).filter(Tenant.id == t1).one().slug
    for _ in range(3):  # the attacker names the victim's tenant in every header form
        assert _me(client, attacker, **{"X-Tenant-ID": str(t1), "X-Tenant-Slug": slug}).status_code == 200
    assert _me(client, attacker, **{"X-Tenant-ID": str(t1)}).status_code == 429  # counted against the attacker's own tenant
    assert [_me(client, victim).status_code for _ in range(3)] == [200, 200, 200]  # the victim's budget is untouched


def test_exempt_and_uncounted_traffic_is_never_throttled(client, db, make_user, tenant_limits):
    from app.core.config import settings as s
    for _ in range(10):
        assert client.get("/api/health").status_code == 200
        assert client.get("/internal/maintenance", headers={"X-Internal-Secret": s.INTERNAL_SERVICE_SECRET}).status_code == 200
        assert client.get("/api/tenant/public/features").status_code == 200       # anonymous
        assert client.get("/api/auth/me", headers={"Authorization": "Bearer garbage"}).status_code == 401
    sa = make_user(role="superadmin")
    for _ in range(8):
        assert client.get("/api/auth/me", headers=sa["headers"]).status_code == 200  # super-admin: not counted
    nobody = make_user()
    _assign(nobody["user_id"], None)
    for _ in range(6):
        assert client.get("/api/auth/me", headers=nobody["headers"]).status_code == 200  # no tenant: per-IP only


def test_normal_traffic_under_the_default_limit_is_not_throttled(client, db, make_user, monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMITS_ENABLED", True)
    monkeypatch.setattr(settings, "TENANT_RATE_LIMIT", "1200/minute")
    monkeypatch.setattr(settings, "REDIS_URL", "")
    tenant_limiter.reset()
    user = make_user()
    _assign(user["user_id"], _tenant(db))
    assert all(_me(client, user).status_code == 200 for _ in range(60))
    tenant_limiter.reset()


def test_tenant_limit_switches_follow_settings(client, db, make_user, tenant_limits, monkeypatch):
    user = make_user()
    _assign(user["user_id"], _tenant(db))
    monkeypatch.setattr(settings, "TENANT_RATE_LIMITS_ENABLED", False)
    assert all(_me(client, user).status_code == 200 for _ in range(6))
    monkeypatch.setattr(settings, "TENANT_RATE_LIMITS_ENABLED", True)
    monkeypatch.setattr(settings, "RATE_LIMITS_ENABLED", False)   # the global kill switch also disables it
    assert all(_me(client, user).status_code == 200 for _ in range(6))


def test_multiple_windows_and_per_tenant_overrides(client, db, make_user, tenant_limits, monkeypatch):
    big, small = make_user(), make_user()
    t_big, t_small = _tenant(db), _tenant(db)
    _assign(big["user_id"], t_big)
    _assign(small["user_id"], t_small)
    monkeypatch.setattr(settings, "TENANT_RATE_LIMIT_OVERRIDES", '{"%d": "10/minute"}' % t_big)
    assert all(_me(client, big).status_code == 200 for _ in range(6))   # override lifts this tenant
    assert [_me(client, small).status_code for _ in range(4)] == [200, 200, 200, 429]
    monkeypatch.setattr(settings, "TENANT_RATE_LIMIT_OVERRIDES", "not json")  # invalid: default applies, no crash
    tenant_limiter.reset()
    assert [_me(client, small).status_code for _ in range(4)] == [200, 200, 200, 429]
    monkeypatch.setattr(settings, "TENANT_RATE_LIMIT_OVERRIDES", "")
    monkeypatch.setattr(settings, "TENANT_RATE_LIMIT", "2/second;100/minute")
    tenant_limiter.reset()
    third = make_user()
    _assign(third["user_id"], _tenant(db))
    assert [_me(client, third).status_code for _ in range(3)] == [200, 200, 429]


@pytest.fixture()
def probe_route(monkeypatch):
    monkeypatch.setattr(limiter, "enabled", True)
    limiter.reset()

    @limiter.limit("2/minute")
    def _probe(request: Request, user=Depends(get_current_user)):
        return {"ok": True}

    app.add_api_route("/api/_probe", _probe)
    yield
    app.router.routes[:] = [r for r in app.router.routes if getattr(r, "path", "") != "/api/_probe"]
    limiter.reset()


def test_per_ip_and_per_tenant_limits_apply_together(client, db, make_user, tenant_limits, probe_route, monkeypatch):
    user = make_user()
    _assign(user["user_id"], _tenant(db))
    monkeypatch.setattr(settings, "TENANT_RATE_LIMIT", "100/minute")
    ip1 = {"X-Forwarded-For": "203.0.113.1"}

    def probe(**h):
        return client.get("/api/_probe", headers={**user["headers"], **h})

    assert [probe(**ip1).status_code for _ in range(3)] == [200, 200, 429]
    res = probe(**ip1)
    assert res.json()["scope"] == "ip" and res.headers["retry-after"] == str(res.json()["retry_after_seconds"])
    assert probe(**{"X-Forwarded-For": "203.0.113.2"}).status_code == 200   # another IP still gets through

    monkeypatch.setattr(settings, "TENANT_RATE_LIMIT", "2/minute")           # now the tenant is the tighter limit
    tenant_limiter.reset()
    limiter.reset()
    assert [probe(**{"X-Forwarded-For": f"198.51.100.{i}"}).status_code for i in range(1, 4)] == [200, 200, 429]
    assert probe(**{"X-Forwarded-For": "198.51.100.200"}).json()["scope"] == "tenant"  # a fresh IP does not bypass it


# ── storage failures ────────────────────────────────────────────────────────

def test_redis_failure_falls_back_to_counting_not_to_unlimited(monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMITS_ENABLED", True)
    monkeypatch.setattr(settings, "TENANT_RATE_LIMIT", "3/minute")
    monkeypatch.setattr(settings, "TENANT_RATE_LIMIT_OVERRIDES", "")
    monkeypatch.setattr(settings, "REDIS_URL", "redis://127.0.0.1:1/0")   # nothing listens here
    rl = TenantRateLimiter()
    results = [rl.hit(42) for _ in range(5)]
    assert results[:3] == [None, None, None] and results[3] and results[4]   # still limited
    assert rl.stats["storage_errors"] >= 1 and rl.stats["limited"] == 2
    errors = rl.stats["storage_errors"]
    rl.hit(42)
    assert rl.stats["storage_errors"] == errors   # inside the back-off window Redis is not retried per request


@pytest.mark.skipif(not os.environ.get("TEST_REDIS_URL"), reason="needs a disposable Redis (TEST_REDIS_URL)")
def test_counters_are_shared_between_workers_through_redis(monkeypatch):
    monkeypatch.setattr(settings, "TENANT_RATE_LIMIT", "4/minute")
    monkeypatch.setattr(settings, "TENANT_RATE_LIMIT_OVERRIDES", "")
    monkeypatch.setattr(settings, "REDIS_URL", os.environ["TEST_REDIS_URL"])
    worker_a, worker_b = TenantRateLimiter(), TenantRateLimiter()
    tenant = 900000 + uuid.uuid4().int % 100000
    assert [worker_a.hit(tenant), worker_b.hit(tenant), worker_a.hit(tenant), worker_b.hit(tenant)] == [None] * 4
    assert worker_a.hit(tenant) and worker_b.hit(tenant)   # 5th and 6th, from either worker, are refused
    assert worker_a.stats["storage_errors"] == 0
