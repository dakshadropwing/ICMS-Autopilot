"""Settings sections persisted on the server: validation, scope, IP allow-list and webhook test.

Client addresses are simulated by patching session_service.resolve_client_ip, because the
TestClient's peer is not an IP address. The middleware calls that function on every request.
"""
import pytest

from app.services import session_service

ORG = {
    "orgName": "Acme Logistics",
    "orgGstin": "33AABCU9603R1ZM",
    "orgEmail": "ops@acme.example",
    "orgPhone": "+91 44 1234 5678",
    "orgHub": "Chennai Central",
    "orgAddress": "1 Market Road, Chennai",
}


@pytest.fixture(autouse=True)
def client_ip(monkeypatch, db):
    from app.models.tenant_settings import TenantSetting
    state = {"ip": "203.0.113.5"}
    monkeypatch.setattr(session_service, "resolve_client_ip", lambda headers, peer: state["ip"])
    db.query(TenantSetting).filter(TenantSetting.key == "ip_allowlist").delete(synchronize_session=False)
    db.commit()
    return state


@pytest.fixture()
def admin(client, make_user):
    return make_user(role="admin")["headers"]


def test_organization_round_trip(client, admin):
    assert client.put("/api/settings/tenant/organization", headers=admin, json=ORG).status_code == 200
    body = client.get("/api/settings/tenant/organization", headers=admin).json()
    assert body == ORG


def test_profile_defaults_for_a_new_user(client, make_user):
    headers = make_user()["headers"]
    assert client.get("/api/settings/me/profile_prefs", headers=headers).json() == {
        "timezone": "Asia/Kolkata", "currency": "INR"}
    assert all(client.get("/api/settings/me/notification_channels", headers=headers).json().values())


def test_bad_gstin_is_rejected(client, admin):
    res = client.put("/api/settings/tenant/organization", headers=admin, json={**ORG, "orgGstin": "NOTAGSTIN"})
    assert res.status_code == 422
    assert "GSTIN" in res.json()["detail"]


def test_ops_defaults_round_trip_and_bad_cutoff(client, admin):
    ops = {
        "cutoffTime": "17:30", "volumetricDivisor": 6000, "dispatchStrategy": "round_robin",
        "minDriverPayout": 150.0, "autoAllocationEnabled": False, "podOtpMandatory": True,
        "podSignatureMandatory": False, "podGeofenceEnforced": True, "maxCodLimit": 25000.0,
        "sameDayHandoverEnforced": True,
    }
    assert client.put("/api/settings/tenant/ops_defaults", headers=admin, json=ops).status_code == 200
    assert client.get("/api/settings/tenant/ops_defaults", headers=admin).json() == ops
    bad = client.put("/api/settings/tenant/ops_defaults", headers=admin, json={**ops, "cutoffTime": "25:00"})
    assert bad.status_code == 422
    assert "HH:MM" in bad.json()["detail"]


def test_profile_round_trip_and_bad_timezone(client, make_user):
    headers = make_user()["headers"]
    assert client.put("/api/settings/me/profile_prefs", headers=headers,
                      json={"timezone": "Europe/London", "currency": "GBP"}).status_code == 200
    assert client.get("/api/settings/me/profile_prefs", headers=headers).json() == {
        "timezone": "Europe/London", "currency": "GBP"}
    bad = client.put("/api/settings/me/profile_prefs", headers=headers, json={"timezone": "Mars/Olympus"})
    assert bad.status_code == 422


def test_notification_channels_round_trip(client, make_user):
    headers = make_user()["headers"]
    channels = {"emailAlerts": False, "smsAlerts": True, "inAppAlerts": True, "subShipmentCreated": True,
                "subExceptions": False, "subKycQueue": True, "subFinanceRecon": True, "subSecurityAlerts": True}
    assert client.put("/api/settings/me/notification_channels", headers=headers, json=channels).status_code == 200
    assert client.get("/api/settings/me/notification_channels", headers=headers).json() == channels


def test_webhook_requires_https_and_hides_secret(client, admin):
    assert client.put("/api/settings/tenant/webhook", headers=admin,
                      json={"url": "http://hooks.example.com/x"}).status_code == 422
    ok = client.put("/api/settings/tenant/webhook", headers=admin, json={"url": "https://hooks.example.com/uniex"})
    assert ok.status_code == 200
    body = ok.json()
    assert body == {"url": "https://hooks.example.com/uniex", "has_secret": True}
    assert "secret" not in body


def test_customer_cannot_read_or_change_tenant_settings(client, make_user):
    customer = make_user()["headers"]
    assert client.get("/api/settings/tenant/organization", headers=customer).status_code == 403
    assert client.put("/api/settings/tenant/organization", headers=customer, json=ORG).status_code == 403


def test_unknown_setting_key_is_404(client, admin):
    assert client.get("/api/settings/tenant/not_a_setting", headers=admin).status_code == 404


def test_ip_allowlist_refuses_to_lock_out_the_requester(client, admin, client_ip):
    client_ip["ip"] = "203.0.113.5"
    res = client.put("/api/settings/tenant/ip_allowlist", headers=admin, json={"ips": ["10.0.0.0/8"]})
    assert res.status_code == 422
    assert "lock you out" in res.json()["detail"]
    ok = client.put("/api/settings/tenant/ip_allowlist", headers=admin, json={"ips": ["203.0.113.0/24"]})
    assert ok.status_code == 200
    assert client.get("/api/settings/tenant/ip_allowlist", headers=admin).json() == {"ips": ["203.0.113.0/24"]}


def test_ip_allowlist_rejects_malformed_entries(client, admin, client_ip):
    res = client.put("/api/settings/tenant/ip_allowlist", headers=admin, json={"ips": ["not-an-ip"]})
    assert res.status_code == 422


def test_allowlist_blocks_staff_from_unlisted_address_but_not_customers(client, admin, make_user, client_ip):
    customer = make_user()["headers"]
    client_ip["ip"] = "203.0.113.5"
    assert client.put("/api/settings/tenant/ip_allowlist", headers=admin,
                      json={"ips": ["203.0.113.0/24"]}).status_code == 200

    client_ip["ip"] = "198.51.100.9"
    blocked = client.get("/api/auth/me", headers=admin)
    assert blocked.status_code == 403
    assert "IP allow-list" in blocked.json()["detail"]
    assert client.get("/api/auth/me", headers=customer).status_code == 200


def test_clearing_the_allowlist_restores_access(client, admin, client_ip):
    client_ip["ip"] = "203.0.113.5"
    client.put("/api/settings/tenant/ip_allowlist", headers=admin, json={"ips": ["203.0.113.0/24"]})
    client.put("/api/settings/tenant/ip_allowlist", headers=admin, json={"ips": []})
    client_ip["ip"] = "198.51.100.9"
    assert client.get("/api/auth/me", headers=admin).status_code == 200


def test_webhook_test_refuses_loopback_without_network(client, admin):
    res = client.post("/api/settings/webhook/test", headers=admin, json={"url": "https://127.0.0.1/hook"})
    assert res.status_code == 200
    body = res.json()
    assert body["ok"] is False
    assert "private or reserved" in body["error"]
    assert body["status_code"] is None


def test_webhook_test_refuses_plain_http(client, admin):
    res = client.post("/api/settings/webhook/test", headers=admin, json={"url": "http://example.com/hook"})
    assert res.status_code == 422


def test_webhook_test_is_for_admins_only(client, make_user):
    customer = make_user()["headers"]
    assert client.post("/api/settings/webhook/test", headers=customer, json={}).status_code == 403
