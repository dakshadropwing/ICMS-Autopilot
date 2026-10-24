"""Tenant API & Webhooks: URL safety, targeted test ping, event validation."""
from unittest.mock import patch, MagicMock

from app.models.user import User
from app.models.webhook import WebhookSubscription


def _admin(client, make_user, db, email):
    a = make_user(role="admin", email=email)
    db.query(User).filter(User.id == a["user_id"]).update({"tenant_id": 1})
    db.commit()
    return a


def test_webhook_urls_must_be_public_https(client, make_user, db):
    a = _admin(client, make_user, db, "wh_url_admin@tenant1.com")
    for bad in ("http://example.com/hook", "https://127.0.0.1/hook", "https://10.0.0.5/x", "https://169.254.169.254/latest",
                "https://localhost/x", "https://user:pw@example.com/x", "ftp://example.com/x", "not a url"):
        r = client.post("/api/developer/webhooks", json={"url": bad, "events": ["shipment.created"]}, headers=a["headers"])
        assert r.status_code == 422, (bad, r.text)
    with patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))]):
        ok = client.post("/api/developer/webhooks", json={"url": "https://hooks.example.org/in", "events": ["shipment.created"]}, headers=a["headers"])
    assert ok.status_code == 201, ok.text
    wid = ok.json()["id"]
    # editing cannot smuggle in an internal address either
    bad = client.put(f"/api/developer/webhooks/{wid}", json={"url": "https://192.168.1.10/x"}, headers=a["headers"])
    assert bad.status_code == 422
    with patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("10.1.2.3", 443))]):
        dns = client.post("/api/developer/webhooks", json={"url": "https://sneaky.example.org/in"}, headers=a["headers"])
    assert dns.status_code == 422 and "private" in dns.text.lower()
    unknown = client.post("/api/developer/webhooks", json={"url": "https://hooks.example.org/in", "events": ["nope.event"]}, headers=a["headers"])
    assert unknown.status_code == 422


def test_test_ping_goes_only_to_the_clicked_webhook(client, make_user, db):
    a = _admin(client, make_user, db, "wh_ping_admin@tenant1.com")
    db.query(WebhookSubscription).filter(WebhookSubscription.tenant_id == 1).delete()
    db.commit()
    with patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))]):
        one = client.post("/api/developer/webhooks", json={"url": "https://one.example.org/in", "events": ["shipment.created"]}, headers=a["headers"]).json()
        two = client.post("/api/developer/webhooks", json={"url": "https://two.example.org/in", "events": ["*"]}, headers=a["headers"]).json()
    posted = []

    class FakeClient:
        def __init__(self, *a, **k): pass
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def post(self, url, content=None, headers=None):
            posted.append(url)
            r = MagicMock(); r.status_code = 200; r.text = "ok"
            return r

    with patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))]), patch("httpx.Client", FakeClient):
        r = client.post(f"/api/developer/webhooks/{one['id']}/test-ping", headers=a["headers"])
    assert r.status_code == 200, r.text
    logs = r.json()
    # "one" does not subscribe to test.ping, but it is the one that was clicked: it is pinged, and only it
    assert posted == ["https://one.example.org/in"]
    assert len(logs) == 1 and logs[0]["subscription_id"] == one["id"] and logs[0]["status"] == "SUCCESS"


def test_delivery_to_an_address_that_turns_internal_is_blocked(client, make_user, db):
    a = _admin(client, make_user, db, "wh_dns_admin@tenant1.com")
    with patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))]):
        sub = client.post("/api/developer/webhooks", json={"url": "https://rebind.example.org/in", "events": ["*"]}, headers=a["headers"]).json()
    with patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("127.0.0.1", 443))]), patch("httpx.Client") as http:
        r = client.post(f"/api/developer/webhooks/{sub['id']}/test-ping", headers=a["headers"])
    assert r.status_code == 200
    assert r.json()[0]["status"] == "FAILED" and "private" in (r.json()[0]["error_message"] or "").lower()
    http.assert_not_called()
