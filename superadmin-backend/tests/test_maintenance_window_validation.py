"""Scheduled-window and bypass-list validation; state itself lives in the monolith."""
import datetime
from unittest.mock import patch

from conftest import sa_headers

BASE = "/api/superadmin/maintenance"


def _iso(delta_hours):
    return (datetime.datetime.utcnow() + datetime.timedelta(hours=delta_hours)).strftime("%Y-%m-%dT%H:%M:%SZ")


def _state(**over):
    s = {"enabled": False, "message": "m", "scheduled_start": None, "scheduled_end": None,
         "schedule_note": "", "bypass_ips": [], "scheduled_active": False}
    s.update(over)
    return s


def _post(client, body):
    with patch("app.services.monolith_client.set_maintenance_schedule", side_effect=lambda s, e, n, u: _state(scheduled_start=s, scheduled_end=e, schedule_note=n)) as m:
        r = client.post(f"{BASE}/scheduled", json=body, headers=sa_headers())
    return r, m


def test_valid_window_is_forwarded_and_returned(client):
    r, m = _post(client, {"start": _iso(1), "end": _iso(2), "note": " Upgrade "})
    assert r.status_code == 200, r.text
    assert m.called and r.json()["note"] == "Upgrade"


def test_rejects_bad_windows(client):
    for body, text in [
        ({"start": _iso(2), "end": _iso(1)}, "after start"),
        ({"start": _iso(1)}, "both a start and an end"),
        ({"start": _iso(-3), "end": _iso(-2)}, "already ended"),
        ({"start": "nonsense", "end": _iso(1)}, "valid date"),
        ({"start": _iso(1), "end": _iso(24 * 20)}, "14 days"),
        ({"start": _iso(1), "end": _iso(2), "note": "x" * 301}, "300"),
    ]:
        r, m = _post(client, body)
        assert r.status_code == 422 and text in r.text, (body, r.text)
        assert not m.called


def test_clearing_the_window_is_allowed(client):
    r, m = _post(client, {"start": None, "end": None, "note": ""})
    assert r.status_code == 200 and m.called


def test_bypass_list_validation_and_dedupe(client):
    with patch("app.services.monolith_client.set_maintenance_bypass", side_effect=lambda ips, u: _state(bypass_ips=ips)):
        ok = client.post(f"{BASE}/ip-bypass", json={"ip_list": [" 203.0.113.0/24 ", "203.0.113.0/24", "2001:db8::1", ""]}, headers=sa_headers())
        assert ok.status_code == 200 and ok.json()["ip_list"] == ["203.0.113.0/24", "2001:db8::1"]
        bad = client.post(f"{BASE}/ip-bypass", json={"ip_list": ["999.1.1.1"]}, headers=sa_headers())
        assert bad.status_code == 422 and "999.1.1.1" in bad.text


def test_toggle_validates_message_and_flag(client):
    with patch("app.services.monolith_client.set_maintenance_mode", return_value=_state(enabled=True)):
        assert client.post(f"{BASE}/toggle", json={"enabled": "yes"}, headers=sa_headers()).status_code == 422
        assert client.post(f"{BASE}/toggle", json={"enabled": True, "message": "x" * 501}, headers=sa_headers()).status_code == 422
        assert client.post(f"{BASE}/toggle", json={"enabled": True, "message": "Back soon"}, headers=sa_headers()).status_code == 200
