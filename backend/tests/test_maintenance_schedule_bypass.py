"""Maintenance: manual flag, planned window, IP bypass and the public status endpoint."""
import datetime

import pytest

from app.middleware.maintenance import set_maintenance_state, set_maintenance_schedule, set_maintenance_bypass

MSG = "Back at 6pm IST for the database upgrade."


@pytest.fixture(autouse=True)
def _reset():
    def clear():
        set_maintenance_state(False, None, "test")
        set_maintenance_schedule(None, None, None, "test")
        set_maintenance_bypass([], "test")
    clear()
    yield
    clear()


def _login(client):
    return client.post("/api/auth/login", json={"email": "nobody@example.test", "password": "x"})


def test_manual_flag_returns_the_configured_message_on_login(client):
    set_maintenance_state(True, MSG, "test")
    r = _login(client)
    assert r.status_code == 503
    assert r.json()["detail"] == MSG and r.json()["maintenance"] is True


def test_planned_window_applies_only_inside_the_window(client):
    now = datetime.datetime.utcnow()
    set_maintenance_state(False, MSG, "test")
    set_maintenance_schedule(now + datetime.timedelta(hours=1), now + datetime.timedelta(hours=2), "later", "test")
    assert _login(client).status_code != 503          # upcoming: still open
    set_maintenance_schedule(now - datetime.timedelta(minutes=5), now + datetime.timedelta(hours=1), "now", "test")
    r = _login(client)
    assert r.status_code == 503 and r.json()["detail"] == MSG
    set_maintenance_schedule(now - datetime.timedelta(hours=2), now - datetime.timedelta(hours=1), "past", "test")
    assert _login(client).status_code != 503          # finished: open again


def test_bypass_ip_and_cidr_keep_working(client, monkeypatch):
    from app.services import session_service
    monkeypatch.setattr(session_service, "resolve_client_ip", lambda headers, peer: "203.0.113.9")
    set_maintenance_state(True, MSG, "test")
    set_maintenance_bypass(["198.51.100.0/24"], "test")
    assert _login(client).status_code == 503          # not on the list
    set_maintenance_bypass(["198.51.100.0/24", "203.0.113.0/24"], "test")
    assert _login(client).status_code != 503          # inside an allowed range
    set_maintenance_bypass(["203.0.113.9"], "test")
    assert _login(client).status_code != 503          # exact address


def test_bypass_matching_helper():
    from app.middleware.maintenance import ip_is_bypassed
    assert ip_is_bypassed("203.0.113.9", ["203.0.113.0/24"])
    assert ip_is_bypassed("203.0.113.9", ["203.0.113.9"])
    assert not ip_is_bypassed("203.0.114.9", ["203.0.113.0/24", "garbage"])
    assert not ip_is_bypassed(None, ["203.0.113.0/24"])


def test_public_status_is_reachable_during_maintenance(client):
    set_maintenance_state(True, MSG, "test")
    r = client.get("/api/public/tenant/maintenance")
    assert r.status_code == 200
    body = r.json()
    assert body["active"] is True and body["message"] == MSG


def test_public_status_shows_upcoming_window_before_it_starts(client):
    now = datetime.datetime.utcnow()
    start, end = now + datetime.timedelta(hours=3), now + datetime.timedelta(hours=4)
    set_maintenance_schedule(start, end, "Planned upgrade", "test")
    body = client.get("/api/public/tenant/maintenance").json()
    assert body["active"] is False
    assert body["scheduled_start"].startswith(start.strftime("%Y-%m-%dT%H:%M")) and body["note"] == "Planned upgrade"


def test_internal_schedule_endpoint_validates(client):
    from app.core.config import settings
    h = {"X-Internal-Secret": settings.INTERNAL_SERVICE_SECRET}
    now = datetime.datetime.utcnow()
    bad = client.post("/internal/maintenance/schedule", headers=h, json={
        "start": (now + datetime.timedelta(hours=2)).isoformat(), "end": (now + datetime.timedelta(hours=1)).isoformat()})
    assert bad.status_code == 422
    half = client.post("/internal/maintenance/schedule", headers=h, json={"start": now.isoformat()})
    assert half.status_code == 422


def test_superadmin_can_sign_in_and_refresh_during_maintenance_but_others_cannot(client, make_user):
    sa_email, user_email, pw = "sa-maint@uniex.in", "cust-maint@uniex.in", "Password123!"
    make_user(role="superadmin", email=sa_email, password=pw)
    make_user(email=user_email, password=pw)
    set_maintenance_state(True, MSG, "test")

    # Staff / customer sign-in is blocked with the configured message
    blocked = client.post("/api/auth/login", json={"email": user_email, "password": pw})
    assert blocked.status_code == 503 and blocked.json()["detail"] == MSG

    # Super Admin can still sign in (the call reaches the normal login handler) ...
    ok = client.post("/api/auth/login", json={"email": sa_email, "password": pw})
    assert ok.status_code == 200, ok.text
    body = ok.json()
    assert body.get("access_token") or body.get("mfa_required")

    # ... and keep their session alive
    if body.get("refresh_token"):
        r = client.post("/api/auth/refresh", json={"refresh_token": body["refresh_token"]})
        assert r.status_code == 200, r.text

    # An unknown email, a malformed body or a forged refresh token are not let through
    assert client.post("/api/auth/login", json={"email": "ghost@uniex.in", "password": pw}).status_code == 503
    assert client.post("/api/auth/login", content=b"not json", headers={"content-type": "application/json"}).status_code == 503
    assert client.post("/api/auth/refresh", json={"refresh_token": "forged"}).status_code == 503
    assert client.post("/api/auth/login-otp/complete", json={"mfa_token": "x", "otp": "123456"}).status_code == 503
