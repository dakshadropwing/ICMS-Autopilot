import pytest
from app.models.tenant import Tenant
from app.models.user import User
from app.models.api_key import ApiKey
from app.models.webhook import WebhookSubscription, WebhookDeliveryLog
from app.services.webhook_service import sign_payload


def test_api_key_lifecycle_and_authentication(client, make_user, db):
    # Setup Admin on Tenant 1
    admin_auth = make_user(role="admin", email="dev_admin@tenant1.com")
    db.query(User).filter(User.id == admin_auth["user_id"]).update({"tenant_id": 1})
    db.commit()

    # 1. Admin generates new API key
    key_payload = {
        "name": "Shopify Production Connector",
        "scopes": ["shipments:read", "shipments:write", "rates:read"],
        "expires_in_days": 30,
    }
    r_create = client.post("/api/developer/api-keys", json=key_payload, headers=admin_auth["headers"])
    assert r_create.status_code == 201, r_create.text
    key_data = r_create.json()
    raw_key = key_data["raw_key"]
    key_id = key_data["id"]
    assert raw_key.startswith("unx_live_")
    assert key_data["key_prefix"] == raw_key[:16]
    assert "shipments:write" in key_data["scopes"]

    # 2. List API keys (raw_key should NOT be present in list)
    r_list = client.get("/api/developer/api-keys", headers=admin_auth["headers"])
    assert r_list.status_code == 200
    items = r_list.json()
    assert any(k["id"] == key_id for k in items)
    matched = next(k for k in items if k["id"] == key_id)
    assert "raw_key" not in matched

    # 3. Authenticate to a standard API endpoint using X-API-Key header!
    r_api_auth = client.get("/api/admin/shipments", headers={"X-API-Key": raw_key})
    assert r_api_auth.status_code == 200, r_api_auth.text

    # 4. Authenticate using Authorization: Bearer unx_live_...
    r_bearer_auth = client.get("/api/admin/shipments", headers={"Authorization": f"Bearer {raw_key}"})
    assert r_bearer_auth.status_code == 200, r_bearer_auth.text

    # 5. Revoke API key
    r_del = client.delete(f"/api/developer/api-keys/{key_id}", headers=admin_auth["headers"])
    assert r_del.status_code == 204

    # 6. Verify key no longer works (returns 401)
    r_revoked = client.get("/api/admin/shipments", headers={"X-API-Key": raw_key})
    assert r_revoked.status_code == 401


def test_webhook_subscription_and_test_ping(client, make_user, db):
    admin_auth = make_user(role="admin", email="wh_admin@tenant1.com")
    db.query(User).filter(User.id == admin_auth["user_id"]).update({"tenant_id": 1})
    db.commit()

    # 1. Create webhook subscription
    wh_payload = {
        "url": "https://webhook.site/test-uniex-receiver",
        "description": "Warehouse Management Dispatch Sync",
        "events": ["shipment.created", "shipment.delivered", "test.ping"],
    }
    r_create = client.post("/api/developer/webhooks", json=wh_payload, headers=admin_auth["headers"])
    assert r_create.status_code == 201, r_create.text
    wh_data = r_create.json()
    wh_id = wh_data["id"]
    assert wh_data["secret"].startswith("whsec_")
    assert "shipment.delivered" in wh_data["events"]

    # 2. List webhooks
    r_list = client.get("/api/developer/webhooks", headers=admin_auth["headers"])
    assert r_list.status_code == 200
    assert any(w["id"] == wh_id for w in r_list.json())

    # 3. Trigger test ping
    r_ping = client.post(f"/api/developer/webhooks/{wh_id}/test-ping", headers=admin_auth["headers"])
    assert r_ping.status_code == 200
    logs = r_ping.json()
    assert len(logs) >= 1
    latest_log = logs[0]
    assert latest_log["event_type"] == "test.ping"
    assert latest_log["subscription_id"] == wh_id

    # 4. View logs for subscription
    r_logs = client.get(f"/api/developer/webhooks/{wh_id}/logs", headers=admin_auth["headers"])
    assert r_logs.status_code == 200
    assert len(r_logs.json()) >= 1


def test_developer_tenant_isolation(client, make_user, db):
    t1 = db.query(Tenant).filter(Tenant.id == 1).first()
    if not t1:
        t1 = Tenant(id=1, company_name="Tenant One", slug="tenant-1", status="active", is_active=True)
        db.add(t1)
    t2 = db.query(Tenant).filter(Tenant.id == 2).first()
    if not t2:
        t2 = Tenant(id=2, company_name="Tenant Two", slug="tenant-2", status="active", is_active=True)
        db.add(t2)
    db.commit()

    a1_auth = make_user(role="admin", email="t1_dev@tenant1.com")
    a2_auth = make_user(role="admin", email="t2_dev@tenant2.com")
    db.query(User).filter(User.id == a1_auth["user_id"]).update({"tenant_id": 1})
    db.query(User).filter(User.id == a2_auth["user_id"]).update({"tenant_id": 2})
    db.commit()

    # Create Key on Tenant 1
    r_k1 = client.post("/api/developer/api-keys", json={
        "name": "Tenant 1 Key",
        "scopes": ["shipments:read"],
    }, headers=a1_auth["headers"])
    assert r_k1.status_code == 201
    k1_id = r_k1.json()["id"]

    # Tenant 2 cannot see Tenant 1's API keys
    r_k2_list = client.get("/api/developer/api-keys", headers=a2_auth["headers"])
    assert r_k2_list.status_code == 200
    t2_key_ids = [k["id"] for k in r_k2_list.json()]
    assert k1_id not in t2_key_ids

    # Tenant 2 cannot delete Tenant 1's API key
    r_del = client.delete(f"/api/developer/api-keys/{k1_id}", headers=a2_auth["headers"])
    assert r_del.status_code == 404
