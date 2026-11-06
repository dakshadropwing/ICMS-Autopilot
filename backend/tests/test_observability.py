"""Health endpoints, error reporting, tenant context, redaction, dedup/alerts, client error intake."""
import json
import logging
import time
import uuid

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.core import observability
from app.core.config import settings
from app.main import app
from app.models.tenant import Tenant

SECRETS = ["hunter2", "s3cr3tT0ken", "someone@example.com", "9800012345", "uniex_portal_at=abc123cookie"]


@pytest.fixture()
def events():
    """Capture the structured error events (attach to the logger itself: alembic's fileConfig disables loggers)."""
    lines = []

    class _Grab(logging.Handler):
        def emit(self, record):
            lines.append(record.getMessage())

    logger = logging.getLogger("uniex.errors")
    handler, old_level, was_disabled = _Grab(), logger.level, logger.disabled
    logger.disabled = False
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    observability.reset_dedup()

    def _events():
        out = []
        for line in lines:
            try:
                out.append(json.loads(line))
            except ValueError:
                pass
        return out
    _events.raw = lambda: "\n".join(lines)
    try:
        yield _events
    finally:
        logger.removeHandler(handler)
        logger.setLevel(old_level)
        logger.disabled = was_disabled
        observability.reset_dedup()


@pytest.fixture()
def boom_routes():
    def _boom(item_id: int):
        raise ValueError("boom for someone@example.com password=hunter2 token=s3cr3tT0ken phone 9800012345")

    def _unavailable():
        raise HTTPException(status_code=503, detail="upstream carrier unavailable")

    app.add_api_route("/api/_o/boom/{item_id}", _boom)
    app.add_api_route("/api/_o/unavailable", _unavailable)
    yield
    app.router.routes[:] = [r for r in app.router.routes if not getattr(r, "path", "").startswith("/api/_o/")]


def _tenant(db):
    tag = uuid.uuid4().hex[:8]
    t = Tenant(company_name=f"Obs {tag}", slug=f"obs-{tag}", is_active=True)
    db.add(t)
    db.commit()
    return t.id


def _assign(user_id, tenant_id):
    from app.database import engine
    with engine.begin() as conn:
        conn.execute(text("UPDATE users SET tenant_id=:t WHERE id=:u"), {"t": tenant_id, "u": user_id})


# ── redaction ───────────────────────────────────────────────────────────────

@pytest.mark.parametrize("raw", [
    "Authorization: Bearer abcdef.ghijkl.mnopqr",
    "failed for token=s3cr3tT0ken",
    "payload {\"password\": \"hunter2\", \"x\": 1}",
    "Cookie: uniex_portal_at=abc123cookie; uniex_portal_rt=def",
    "user someone@example.com not found",
    "call +91 98000 12345 failed",
    "postgresql://uniex:hunter2@postgres:5432/uniex refused",
    "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.sig_nature-123",
    "api_key=AIzaSyA1234567890abcdefghijklmnopq",
    "X-CSRF-Token: v1.9999999999.abcDEF",
    "secret=00112233445566778899aabbccddeeff",
])
def test_redact_removes_secrets_and_personal_data(raw):
    out = observability.redact(raw)
    for leaked in ("hunter2", "s3cr3tT0ken", "someone@example.com", "98000 12345", "abc123cookie", "abcdef.ghijkl", "eyJhbGci",
                   "AIzaSy", "abcDEF", "00112233445566778899"):
        assert leaked not in out, (raw, out)
    assert "\n" not in out and len(out) <= observability.MAX_MESSAGE


def test_redact_keeps_useful_context_and_caps_length():
    assert observability.redact("shipment 123 not found in hub 7") == "shipment 123 not found in hub 7"
    assert observability.redact("x" * 1000) == "x" * observability.MAX_MESSAGE
    assert observability.redact(None) == ""


def test_route_templates_hide_ids_and_queries():
    class R:
        scope = {}
        class url:  # noqa: N801
            path = "/api/shipments/12345/events/7f9c2a1e-aaaa-bbbb-cccc-1234567890ab"
    assert observability.route_template(R) == "/api/shipments/{id}/events/{id}"
    assert observability.route_template_from_path("/dashboard/shipments/42?token=abc#x") == "/dashboard/shipments/{id}"


# ── health ──────────────────────────────────────────────────────────────────

def test_liveness_is_cheap_and_reveals_nothing(client):
    res = client.get("/api/health")
    assert res.status_code == 200 and res.json() == {"status": "ok"}


def test_readiness_ready_degraded_and_not_ready(client, monkeypatch):
    import app.main as m
    res = client.get("/api/health/ready")
    assert (res.status_code, res.json()) == (200, {"status": "ready"})
    assert "no-store" in res.headers["cache-control"]

    monkeypatch.setattr(m, "_check_redis", lambda: False)
    res = client.get("/api/health/ready")
    assert (res.status_code, res.json()) == (200, {"status": "degraded"})
    monkeypatch.undo()

    def broken():
        raise RuntimeError("could not connect to server at 10.0.0.5 password=hunter2")
    monkeypatch.setattr(m, "_check_database", broken)
    res = client.get("/api/health/ready")
    assert res.status_code == 503 and res.json() == {"status": "not_ready"} and res.headers["retry-after"] == "5"
    assert "hunter2" not in res.text and "10.0.0.5" not in res.text


def test_readiness_answers_within_a_few_seconds_when_the_database_hangs(client, monkeypatch):
    import app.main as m
    monkeypatch.setattr(m, "_check_database", lambda: time.sleep(5))
    started = time.monotonic()
    res = client.get("/api/health/ready")
    assert res.status_code == 503 and time.monotonic() - started < 4.5


def test_health_endpoints_are_not_blocked_by_tenant_or_ip_limits(client):
    for _ in range(40):
        assert client.get("/api/health").status_code == 200
        assert client.get("/api/health/ready").status_code in (200,)


# ── error reporting ─────────────────────────────────────────────────────────

def test_unhandled_error_event_has_context_and_no_sensitive_data(client, boom_routes, events, monkeypatch):
    monkeypatch.setattr(settings, "RELEASE", "abc1234")
    monkeypatch.setattr(settings, "ENV", "production")
    with TestClient(app, raise_server_exceptions=False) as c:
        res = c.get("/api/_o/boom/987?token=s3cr3tT0ken", headers={
            "Authorization": "Bearer s3cr3tT0ken", "Cookie": "uniex_portal_at=abc123cookie", "X-Tenant-ID": "999",
            "X-CSRF-Token": "v1.9999999999.abcDEF", "Origin": "https://evil.example.test"})
    assert res.status_code == 500 and res.json() == {"detail": "Internal server error"}
    assert "access-control-allow-origin" not in res.headers          # untrusted origins are not echoed on errors
    (event,) = [e for e in events() if e["error_type"] == "ValueError"]
    assert (event["service"], event["environment"], event["release"]) == ("backend", "production", "abc1234")
    assert event["request_id"] == res.headers["x-request-id"]
    assert event["route"] == "/api/_o/boom/{item_id}" and event["status"] == 500 and event["method"] == "GET"
    assert event["tenant_id"] is None                                  # anonymous: the spoofed header is not trusted
    assert event["source"] == "backend" and event["fingerprint"] and event["frames"]
    raw = events.raw()
    for leaked in SECRETS + ["987?", "abcDEF", "Bearer", "999"]:
        assert leaked not in raw, leaked


def test_event_carries_the_verified_tenant_only(client, db, make_user, boom_routes, events):
    tenant_id, other = _tenant(db), _tenant(db)
    user = make_user()
    _assign(user["user_id"], tenant_id)
    # add an authenticated failing route
    from fastapi import Depends
    from app.core.deps import get_current_user

    def _auth_boom(u=Depends(get_current_user)):
        raise RuntimeError("authenticated failure")
    app.add_api_route("/api/_o/authboom", _auth_boom)
    with TestClient(app, raise_server_exceptions=False) as c:
        c.get("/api/_o/authboom", headers={**user["headers"], "X-Tenant-ID": str(other)})
    event = [e for e in events() if e["error_type"] == "RuntimeError"][-1]
    assert event["tenant_id"] == tenant_id                              # the user's tenant, not the header's


def test_protective_5xx_are_reported_as_warnings(client, boom_routes, events):
    with TestClient(app, raise_server_exceptions=False) as c:
        res = c.get("/api/_o/unavailable")
    assert res.status_code == 503
    event = [e for e in events() if e["error_type"] == "HTTPException"][-1]
    assert (event["level"], event["status"]) == ("warning", 503)


def test_cors_headers_on_error_responses_only_for_trusted_origins(client, boom_routes):
    with TestClient(app, raise_server_exceptions=False) as c:
        trusted = c.get("/api/_o/boom/1", headers={"Origin": "http://localhost:3000"})
        untrusted = c.get("/api/_o/unavailable", headers={"Origin": "https://evil.example.test"})
    assert trusted.headers["access-control-allow-origin"] == "http://localhost:3000"
    assert "access-control-allow-origin" not in untrusted.headers


def test_reporting_failure_never_breaks_the_response(client, boom_routes, monkeypatch):
    monkeypatch.setattr(observability, "emit", lambda e: (_ for _ in ()).throw(RuntimeError("sink down")))
    with TestClient(app, raise_server_exceptions=False) as c:
        res = c.get("/api/_o/boom/1")
    assert res.status_code == 500 and res.json() == {"detail": "Internal server error"}


def test_reporting_can_be_switched_off(client, boom_routes, events, monkeypatch):
    monkeypatch.setattr(settings, "ERROR_REPORTING_ENABLED", False)
    with TestClient(app, raise_server_exceptions=False) as c:
        c.get("/api/_o/boom/1")
    assert not events()


# ── de-duplicated alert notifications ───────────────────────────────────────

def test_one_notification_per_fingerprint_per_cooldown(client, boom_routes, events, monkeypatch):
    sent = []
    monkeypatch.setattr(settings, "ALERT_WEBHOOK_URL", "https://hooks.example.test/T000/B000/xxxxSECRETxxxx")
    monkeypatch.setattr(settings, "ERROR_ALERT_COOLDOWN_SECONDS", 600)
    monkeypatch.setattr(observability, "post_webhook", lambda payload: sent.append(payload))
    with TestClient(app, raise_server_exceptions=False) as c:
        for _ in range(5):
            c.get("/api/_o/boom/1")
    time.sleep(0.3)
    assert len(sent) == 1                                                # five identical errors, one notification
    payload = sent[0]
    assert payload["severity"] == "SEV2" and payload["service"] == "backend" and payload["state"] == "firing"
    assert set(payload) >= {"text", "environment", "release", "tenant_id", "request_id", "fingerprint"}
    assert "SECRET" not in json.dumps(payload) and "hunter2" not in json.dumps(payload)
    # after the cooldown the next occurrence reports how many were suppressed
    observability._seen.clear()
    monkeypatch.setattr(observability, "_suppressed", {payload["fingerprint"]: 4})
    with TestClient(app, raise_server_exceptions=False) as c:
        c.get("/api/_o/boom/1")
    time.sleep(0.3)
    assert len(sent) == 2 and sent[1]["occurrences"] == 5


def test_webhook_delivery_is_https_only_never_raises_and_never_logs_the_url(caplog, monkeypatch):
    monkeypatch.setattr(settings, "ALERT_WEBHOOK_URL", "http://insecure.example.test/hook")
    observability.post_webhook({"text": "x"})                            # ignored: not https
    monkeypatch.setattr(settings, "ALERT_WEBHOOK_URL", "https://127.0.0.1:1/services/SECRETTOKEN")
    with caplog.at_level(logging.WARNING, logger="uniex.observability"):
        observability.post_webhook({"text": "x"})                        # connection refused: swallowed
    assert "SECRETTOKEN" not in caplog.text and "127.0.0.1" not in caplog.text
    monkeypatch.setattr(settings, "ALERT_WEBHOOK_URL", None)
    observability.post_webhook({"text": "x"})


# ── client (browser) errors ─────────────────────────────────────────────────

PAYLOAD = {"app": "portal", "kind": "error", "release": "abc1234", "route": "/dashboard/shipments/42?token=s3cr3tT0ken",
           "message": "Cannot read properties of undefined (reading 'x') for someone@example.com",
           "stack": "TypeError: x\n    at render (https://customer.example/_next/static/a.js:1:2?token=s3cr3tT0ken)\n    at password=hunter2"}


def test_client_error_is_stored_sanitized_without_trusting_the_client(client, events):
    res = client.post("/api/client-errors", json=PAYLOAD, headers={"X-Tenant-ID": "5", "Cookie": "uniex_portal_at=abc123cookie"})
    assert res.status_code == 204 and res.content == b""
    (event,) = events()
    assert (event["source"], event["frontend_app"], event["frontend_release"]) == ("frontend", "portal", "abc1234")
    assert event["route"] == "/dashboard/shipments/{id}" and event["tenant_id"] is None and event["service"] == "backend"
    assert event["request_id"] == res.headers["x-request-id"]
    for leaked in SECRETS + ["s3cr3tT0ken"]:
        assert leaked not in events.raw(), leaked


def test_client_error_gets_the_tenant_from_the_session_only(client, db, make_user, events):
    tenant_id = _tenant(db)
    user = make_user()
    _assign(user["user_id"], tenant_id)
    client.post("/api/client-errors", json=PAYLOAD, headers={**user["headers"], "X-Tenant-ID": "999999"})
    assert events()[-1]["tenant_id"] == tenant_id
    client.post("/api/client-errors", json={**PAYLOAD, "message": "tenant 77 in body", "tenant_id": 77}, headers={"X-Tenant-ID": "5"})
    assert events()[-1]["tenant_id"] is None


def test_client_error_input_limits(client, events):
    assert client.post("/api/client-errors", json={**PAYLOAD, "message": "x" * 501}).status_code == 422
    assert client.post("/api/client-errors", json={**PAYLOAD, "stack": "x" * 3001}).status_code == 422
    assert client.post("/api/client-errors", json={**PAYLOAD, "app": "mobile"}).status_code == 422
    assert client.post("/api/client-errors", json={**PAYLOAD, "kind": "<script>"}).status_code == 422
    assert client.post("/api/client-errors", data="not json", headers={"Content-Type": "application/json"}).status_code == 422
    assert not events()


def test_client_errors_are_rate_limited_per_ip_and_globally(client, events, monkeypatch):
    from app.api import client_errors
    from app.middleware.rate_limiter import limiter
    monkeypatch.setattr(limiter, "enabled", True)
    limiter.reset()
    codes = [client.post("/api/client-errors", json=PAYLOAD, headers={"X-Forwarded-For": "203.0.113.9"}).status_code for _ in range(32)]
    assert codes[:30] == [204] * 30 and codes[30] == 429
    limiter.reset()
    monkeypatch.setattr(limiter, "enabled", False)
    monkeypatch.setattr(client_errors, "_GLOBAL_PER_MINUTE", 3)
    client_errors._window.update(start=0.0, count=0)
    events_before = len(events())
    for _ in range(6):
        assert client.post("/api/client-errors", json=PAYLOAD).status_code == 204
    assert len(events()) - events_before == 3                          # beyond the ceiling: accepted but not recorded


def test_client_errors_can_be_switched_off(client, events, monkeypatch):
    monkeypatch.setattr(settings, "CLIENT_ERRORS_ENABLED", False)
    assert client.post("/api/client-errors", json=PAYLOAD).status_code == 204
    assert not events()


# ── resilience: health and the request log during failures ──────────────────

def test_health_survives_an_unreadable_maintenance_state(client, monkeypatch):
    """The maintenance check runs for every request; a database outage must not turn health checks into 500s."""
    from app.middleware import maintenance as mm
    mm._state_cache.delete(mm._CACHE_KEY)
    mm._last_good_state = None

    def broken():
        raise RuntimeError("database down")
    monkeypatch.setattr("app.database.SessionLocal", broken)
    assert client.get("/api/health").status_code == 200
    mm._state_cache.delete(mm._CACHE_KEY)
    assert client.get("/api/health/ready").status_code in (200, 503)      # answers (not a 500)
    mm._state_cache.delete(mm._CACHE_KEY)


def test_unhandled_exceptions_appear_in_the_request_log_with_tenant(client, db, make_user, boom_routes):
    lines = []

    class _Grab(logging.Handler):
        def emit(self, record):
            lines.append(record.getMessage())

    logger = logging.getLogger("icms.audit")
    handler, old_level, was_disabled = _Grab(), logger.level, logger.disabled
    logger.disabled = False
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    try:
        tenant_id = _tenant(db)
        user = make_user()
        _assign(user["user_id"], tenant_id)
        from fastapi import Depends
        from app.core.deps import get_current_user

        def _auth_boom(u=Depends(get_current_user)):
            raise RuntimeError("authenticated failure")
        app.add_api_route("/api/_o/authboom2", _auth_boom)
        with TestClient(app, raise_server_exceptions=False) as c:
            res = c.get("/api/_o/authboom2", headers=user["headers"])
    finally:
        logger.removeHandler(handler)
        logger.setLevel(old_level)
        logger.disabled = was_disabled
    records = [json.loads(line) for line in lines if line.startswith("{")]
    rec = next(r for r in records if r["path"] == "/api/_o/authboom2")
    assert (rec["status"], rec["tenant_id"], rec["request_id"]) == (500, tenant_id, res.headers["x-request-id"])


def test_uvicorn_access_log_masks_credential_query_values():
    from app.main import _RedactDocumentPaths
    record = logging.LogRecord("uvicorn.access", logging.INFO, "", 0, '%s - "%s %s HTTP/%s" %d',
                               ("127.0.0.1:5000", "GET", "/api/admin/stats?page=2&token=QUERYSECRET999&email=a@b.co", "1.1", 200), None)
    _RedactDocumentPaths().filter(record)
    text = record.getMessage()
    assert "QUERYSECRET999" not in text and "a@b.co" not in text and "page=2" in text and "token=[redacted]" in text
    plain = logging.LogRecord("uvicorn.access", logging.INFO, "", 0, '%s - "%s %s HTTP/%s" %d',
                              ("127.0.0.1:5000", "GET", "/api/health", "1.1", 200), None)
    _RedactDocumentPaths().filter(plain)
    assert "/api/health " in plain.getMessage()
