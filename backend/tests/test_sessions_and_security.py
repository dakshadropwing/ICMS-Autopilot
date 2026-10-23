"""Settings > Security: MFA enrolment, sessions, idle timeout, single-device rules, sign-in history."""
import datetime

import pyotp
import pytest

from app.core.security import decode_access_token
from app.database import SessionLocal
from app.services import session_service
from app.models.user import User
from app.models.user_session import UserSession
from app.services import session_service


PASSWORD = "Password123!"


def _login(client, email, password=PASSWORD, user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/128.0 Safari/537.36",
           forwarded_for=None):
    headers = {"User-Agent": user_agent}
    if forwarded_for:
        headers["X-Forwarded-For"] = forwarded_for
    res = client.post("/api/auth/login", json={"email": email, "password": password}, headers=headers)
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


def _staff(client, make_user):
    made = make_user(role="admin")
    return made["email"], made["headers"]


def test_mfa_setup_then_enable_persists_secret(client, make_user):
    _, headers = _staff(client, make_user)
    setup = client.post("/api/auth/mfa/setup", headers=headers)
    assert setup.status_code == 200, setup.text
    secret = setup.json()["secret"]

    enable = client.post("/api/auth/mfa/enable", headers=headers,
                         json={"totp_code": pyotp.TOTP(secret).now()})
    assert enable.status_code == 200, enable.text
    assert len(enable.json()["backup_codes"]) >= 1


def test_login_opens_a_session_visible_as_current(client, make_user):
    email, _ = _staff(client, make_user)
    token = _login(client, email)
    listed = client.get("/api/auth/sessions", headers=_auth(token))
    assert listed.status_code == 200, listed.text
    sessions = listed.json()["sessions"]
    current = [s for s in sessions if s["is_current"]]
    assert len(current) == 1
    assert current[0]["id"] == decode_access_token(token)["sid"]
    assert current[0]["browser"] == "Chrome"
    assert current[0]["operating_system"] == "Windows 10/11"
    assert current[0]["ip_address"] is not None


def test_revoke_other_sessions_keeps_current(client, make_user):
    email, _ = _staff(client, make_user)
    first = _login(client, email)
    second = _login(client, email)
    res = client.post("/api/auth/sessions/revoke-others", headers=_auth(second))
    assert res.status_code == 200 and res.json()["ended"] >= 1
    assert client.get("/api/auth/me", headers=_auth(first)).status_code == 401
    assert client.get("/api/auth/me", headers=_auth(second)).status_code == 200


def test_revoke_single_session_by_id(client, make_user):
    email, _ = _staff(client, make_user)
    victim = _login(client, email)
    actor = _login(client, email)
    victim_sid = decode_access_token(victim)["sid"]
    res = client.delete(f"/api/auth/sessions/{victim_sid}", headers=_auth(actor))
    assert res.status_code == 204
    assert client.get("/api/auth/me", headers=_auth(victim)).status_code == 401


def test_idle_timeout_ends_session(client, make_user):
    email, _ = _staff(client, make_user)
    token = _login(client, email)
    sid = decode_access_token(token)["sid"]
    client.put("/api/auth/security/preferences", headers=_auth(token), json={"session_timeout_minutes": 15})
    session = SessionLocal()
    try:
        row = session.get(UserSession, sid)
        row.last_seen_at = datetime.datetime.utcnow() - datetime.timedelta(hours=2)
        session.commit()
    finally:
        session.close()
    res = client.get("/api/auth/me", headers=_auth(token))
    assert res.status_code == 401
    assert "inactivity" in res.json()["detail"].lower()


def test_single_device_enforcement_ends_previous_sessions(client, make_user):
    email, _ = _staff(client, make_user)
    old = _login(client, email)
    client.put("/api/auth/security/preferences", headers=_auth(old), json={"single_device_enforcement": True})
    new = _login(client, email)
    assert client.get("/api/auth/me", headers=_auth(old)).status_code == 401
    assert client.get("/api/auth/me", headers=_auth(new)).status_code == 200


def test_logout_ends_session_and_refresh_stops_working(client, make_user):
    email, _ = _staff(client, make_user)
    res = client.post("/api/auth/login", json={"email": email, "password": PASSWORD},
                      headers={"User-Agent": "Mozilla/5.0 Chrome/128.0 Safari/537.36"})
    body = res.json()
    client.post("/api/auth/logout", json={"refresh_token": body["refresh_token"]})
    assert client.get("/api/auth/me", headers=_auth(body["access_token"])).status_code == 401
    refresh = client.post("/api/auth/refresh", json={"refresh_token": body["refresh_token"]})
    assert refresh.status_code == 401


def test_revoked_session_cannot_refresh(client, make_user):
    email, _ = _staff(client, make_user)
    res = client.post("/api/auth/login", json={"email": email, "password": PASSWORD},
                      headers={"User-Agent": "Mozilla/5.0 Chrome/128.0 Safari/537.36"})
    body = res.json()
    sid = decode_access_token(body["access_token"])["sid"]
    client.delete(f"/api/auth/sessions/{sid}", headers=_auth(body["access_token"]))
    assert client.post("/api/auth/refresh", json={"refresh_token": body["refresh_token"]}).status_code == 401


def test_refresh_keeps_the_same_session(client, make_user):
    email, _ = _staff(client, make_user)
    res = client.post("/api/auth/login", json={"email": email, "password": PASSWORD},
                      headers={"User-Agent": "Mozilla/5.0 Chrome/128.0 Safari/537.36"})
    body = res.json()
    refreshed = client.post("/api/auth/refresh", json={"refresh_token": body["refresh_token"]})
    assert refreshed.status_code == 200, refreshed.text
    assert decode_access_token(refreshed.json()["access_token"])["sid"] == decode_access_token(body["access_token"])["sid"]


def test_sign_in_history_records_failure_and_success(client, make_user):
    email, _ = _staff(client, make_user)
    client.post("/api/auth/login", json={"email": email, "password": "wrong-password-1"})
    token = _login(client, email)
    events = client.get("/api/auth/security/events", headers=_auth(token)).json()["events"]
    types = {e["event_type"] for e in events}
    assert "login_success" in types
    assert "login_failed" in types


def test_preferences_validate_and_persist(client, make_user):
    email, _ = _staff(client, make_user)
    token = _login(client, email)
    bad = client.put("/api/auth/security/preferences", headers=_auth(token), json={"session_timeout_minutes": 7})
    assert bad.status_code == 422
    good = client.put("/api/auth/security/preferences", headers=_auth(token),
                      json={"session_timeout_minutes": 60, "suspicious_login_alerts": False})
    assert good.status_code == 200
    view = client.get("/api/auth/security/preferences", headers=_auth(token)).json()
    assert view["session_timeout_minutes"] == 60
    assert view["suspicious_login_alerts"] is False
    assert view["single_device_enforcement"] is False


def test_user_agent_parsing():
    assert session_service.parse_user_agent(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/128.0 Safari/537.36")[:2] == ("Chrome", "Windows 10/11")
    assert session_service.parse_user_agent(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Version/17.5 Mobile/15E148 Safari/604.1")[2] == "mobile"
    assert session_service.parse_user_agent(None)[0] == "Unknown browser"


@pytest.mark.parametrize("peer,headers,expected", [
    ("203.0.113.9", {"cf-connecting-ip": "198.51.100.7"}, "203.0.113.9"),
    ("10.0.0.5", {"cf-connecting-ip": "198.51.100.7"}, "198.51.100.7"),
    ("10.0.0.5", {"x-forwarded-for": "198.51.100.7, 10.0.0.9"}, "198.51.100.7"),
    ("10.0.0.5", {}, None),
])
def test_client_ip_trusts_forwarded_headers_only_from_trusted_proxies(monkeypatch, peer, headers, expected):
    from app.core.config import settings
    monkeypatch.setattr(settings, "TRUSTED_PROXY_IPS", "10.0.0.0/8")
    assert session_service.resolve_client_ip(headers, peer) == expected


def _devices(client, token):
    """Listed devices, minus the test client's own sign-up session (an unrecognised browser)."""
    listed = client.get("/api/auth/sessions", headers=_auth(token)).json()["sessions"]
    return [d for d in listed if d["browser"] != "Unknown browser"]


def _rows_for(email):
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == email.lower()).first()
        return [r.id for r in db.query(UserSession).filter(UserSession.user_id == user.id).all()]
    finally:
        db.close()


def test_same_device_signing_in_repeatedly_is_listed_once(client, make_user):
    email, _ = _staff(client, make_user)
    tokens = [_login(client, email) for _ in range(3)]
    listed = _devices(client, tokens[-1])
    assert len(listed) == 1
    device = listed[0]
    assert device["is_current"] is True
    assert device["session_count"] == 3
    assert set(device["session_ids"]) == {decode_access_token(t)["sid"] for t in tokens}
    # The individual session records are untouched (3 sign-ins + the sign-up session).
    assert len(_rows_for(email)) == 4


def test_a_different_device_is_listed_separately(client, make_user):
    email, _ = _staff(client, make_user)
    laptop = _login(client, email)
    _login(client, email)
    phone = _login(client, email, user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1")
    listed = _devices(client, laptop)
    assert len(listed) == 2
    assert sorted(d["session_count"] for d in listed) == [1, 2]
    assert [d["is_current"] for d in listed].count(True) == 1
    assert phone  # the phone's own session exists


def test_idle_session_is_not_listed_as_active(client, make_user):
    email, _ = _staff(client, make_user)
    stale = _login(client, email, user_agent="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/17.0 Safari/605.1.15")
    current = _login(client, email)
    client.put("/api/auth/security/preferences", headers=_auth(current), json={"session_timeout_minutes": 15})
    db = SessionLocal()
    try:
        row = db.get(UserSession, decode_access_token(stale)["sid"])
        row.last_seen_at = datetime.datetime.utcnow() - datetime.timedelta(minutes=45)
        db.commit()
    finally:
        db.close()
    listed = _devices(client, current)
    assert [d["browser"] for d in listed] == ["Chrome"]
    assert len(_rows_for(email)) == 3  # the stale record is kept, just not shown as active


def test_revoking_every_session_of_a_device_signs_it_out(client, make_user):
    email, _ = _staff(client, make_user)
    phone_ua = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"
    phone_tokens = [_login(client, email, user_agent=phone_ua) for _ in range(2)]
    laptop = _login(client, email)
    listed = _devices(client, laptop)
    phone = next(d for d in listed if d["session_count"] == 2)
    for sid in phone["session_ids"]:
        assert client.delete(f"/api/auth/sessions/{sid}", headers=_auth(laptop)).status_code == 204
    assert all(client.get("/api/auth/me", headers=_auth(t)).status_code == 401 for t in phone_tokens)
    assert len(_devices(client, laptop)) == 1
