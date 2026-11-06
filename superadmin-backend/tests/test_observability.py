"""superadmin-backend: health endpoints, error events (tenant from the verified token only), redaction, alert dedup."""
import json
import logging
import time

import pytest
from fastapi import Depends, HTTPException
from fastapi.testclient import TestClient

from app.core import observability
from app.core.config import settings
from app.core.deps import get_current_claims
from app.main import app
from conftest import mint_token


@pytest.fixture()
def events():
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
    def _boom():
        raise ValueError("boom for someone@example.com password=hunter2 token=s3cr3tT0ken")

    def _auth_boom(claims=Depends(get_current_claims)):
        raise RuntimeError("authenticated failure")

    def _unavailable():
        raise HTTPException(status_code=503, detail="monolith unavailable")

    app.add_api_route("/api/_o/boom", _boom)
    app.add_api_route("/api/_o/authboom", _auth_boom)
    app.add_api_route("/api/_o/unavailable", _unavailable)
    yield
    app.router.routes[:] = [r for r in app.router.routes if not getattr(r, "path", "").startswith("/api/_o/")]


@pytest.mark.parametrize("raw", [
    "Authorization: Bearer abcdef.ghijkl.mnopqr", "token=s3cr3tT0ken", "{\"password\": \"hunter2\"}",
    "Cookie: uniex_super-admin_at=abc123cookie", "user someone@example.com", "call +91 98000 12345",
    "postgresql://uniex:hunter2@postgres:5432/x", "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig-12345",
])
def test_redact(raw):
    out = observability.redact(raw)
    for leaked in ("hunter2", "s3cr3tT0ken", "someone@example.com", "98000 12345", "abc123cookie", "abcdef.ghijkl", "eyJhbGci"):
        assert leaked not in out, (raw, out)


def test_liveness_and_readiness(client, monkeypatch):
    import app.main as m
    assert client.get("/api/health").json() == {"status": "ok"}
    res = client.get("/api/health/ready")
    assert (res.status_code, res.json()) == (200, {"status": "ready"})

    def broken():
        raise RuntimeError("connection to 10.0.0.9 refused password=hunter2")
    monkeypatch.setattr(m, "_check_database", broken)
    res = client.get("/api/health/ready")
    assert res.status_code == 503 and res.json() == {"status": "not_ready"}
    assert "hunter2" not in res.text and "10.0.0.9" not in res.text
    monkeypatch.setattr(m, "_check_database", lambda: time.sleep(5))
    started = time.monotonic()
    assert client.get("/api/health/ready").status_code == 503 and time.monotonic() - started < 4.5


def test_event_context_and_no_sensitive_data(client, boom_routes, events, monkeypatch):
    monkeypatch.setattr(settings, "RELEASE", "abc1234")
    with TestClient(app, raise_server_exceptions=False) as c:
        res = c.get("/api/_o/boom", headers={"Authorization": "Bearer s3cr3tT0ken", "X-Tenant-ID": "999",
                                             "Cookie": "uniex_super-admin_at=abc123cookie", "Origin": "https://evil.example.test"})
    assert res.status_code == 500 and res.json() == {"detail": "Internal server error"}
    assert "access-control-allow-origin" not in res.headers
    (event,) = [e for e in events() if e["error_type"] == "ValueError"]
    assert (event["service"], event["release"], event["status"]) == ("superadmin-backend", "abc1234", 500)
    assert event["request_id"] == res.headers["x-request-id"] and event["tenant_id"] is None
    for leaked in ("hunter2", "s3cr3tT0ken", "someone@example.com", "abc123cookie", "Bearer"):
        assert leaked not in events.raw()


def test_tenant_comes_from_the_verified_claim_only(client, boom_routes, events):
    token = mint_token(role="admin", sub="50", tenant_id=7)
    with TestClient(app, raise_server_exceptions=False) as c:
        c.get("/api/_o/authboom", headers={"Authorization": f"Bearer {token}", "X-Tenant-ID": "999"})
    assert [e for e in events() if e["error_type"] == "RuntimeError"][-1]["tenant_id"] == 7


def test_protective_5xx_warning_and_dedup(client, boom_routes, events, monkeypatch):
    sent = []
    monkeypatch.setattr(settings, "ALERT_WEBHOOK_URL", "https://hooks.example.test/T/B/SECRET")
    monkeypatch.setattr(observability, "post_webhook", lambda payload: sent.append(payload))
    with TestClient(app, raise_server_exceptions=False) as c:
        for _ in range(4):
            assert c.get("/api/_o/unavailable").status_code == 503
    time.sleep(0.3)
    assert len(sent) == 1 and sent[0]["severity"] == "SEV3" and sent[0]["service"] == "superadmin-backend"
    assert "SECRET" not in json.dumps(sent[0])
    assert [e for e in events() if e["error_type"] == "HTTPException"][-1]["level"] == "warning"


def test_reporting_failure_never_breaks_the_response(client, boom_routes, monkeypatch):
    monkeypatch.setattr(observability, "emit", lambda e: (_ for _ in ()).throw(RuntimeError("sink down")))
    with TestClient(app, raise_server_exceptions=False) as c:
        assert c.get("/api/_o/boom").status_code == 500


def test_uvicorn_access_log_masks_credential_query_values():
    from app.main import _RedactAccessQuery
    record = logging.LogRecord("uvicorn.access", logging.INFO, "", 0, '%s - "%s %s HTTP/%s" %d',
                               ("127.0.0.1:5000", "GET", "/api/x?page=2&token=QUERYSECRET999", "1.1", 200), None)
    _RedactAccessQuery().filter(record)
    assert "QUERYSECRET999" not in record.getMessage() and "page=2" in record.getMessage()
