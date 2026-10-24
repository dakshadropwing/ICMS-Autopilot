"""A feature added to the catalog reaches every tenant; flag updates validate the tenant."""
import uuid
from unittest.mock import patch

from conftest import sa_headers


def _tenant(db):
    from app.models.tenant import Tenant
    suffix = uuid.uuid4().hex[:8]
    t = Tenant(company_name=f"Catalog Test {suffix}", slug=f"cat-{suffix}", is_active=True, status="active")
    db.add(t)
    db.commit()
    db.refresh(t)
    return t


def _create(client, **over):
    body = {"key": f"feat_{uuid.uuid4().hex[:8]}", "name": "Test Feature", "category": "core",
            "default_enabled": False, "is_active": True}
    body.update(over)
    return client.post("/api/superadmin/platform-features", json=body, headers=sa_headers())


def _flags(client, tid):
    r = client.get(f"/api/superadmin/tenants/{tid}/features", headers=sa_headers())
    assert r.status_code == 200
    return {f["feature_key"]: f["is_enabled"] for f in r.json()}


def test_new_catalog_feature_appears_on_every_tenant(client, db):
    t1, t2 = _tenant(db), _tenant(db)
    with patch("app.services.monolith_client.sync_tenant_features") as sync:
        off = _create(client, default_enabled=False).json()
        on = _create(client, default_enabled=True).json()
    for t in (t1, t2):
        flags = _flags(client, t.id)
        assert flags[off["key"]] is False
        assert flags[on["key"]] is True
    assert sync.called


def test_provisioning_does_not_overwrite_an_existing_flag(client, db):
    t = _tenant(db)
    f = _create(client, default_enabled=False).json()
    h = sa_headers()
    assert client.post(f"/api/superadmin/tenants/{t.id}/features",
                       json={"feature_key": f["key"], "is_enabled": True}, headers=h).status_code == 200
    # retire then reactivate: the tenant's own choice must survive
    client.patch(f"/api/superadmin/platform-features/{f['id']}", json={"is_active": False}, headers=h)
    client.patch(f"/api/superadmin/platform-features/{f['id']}", json={"is_active": True}, headers=h)
    assert _flags(client, t.id)[f["key"]] is True


def test_toggle_for_unknown_tenant_is_404_not_500(client):
    r = client.post("/api/superadmin/tenants/99999999/features",
                    json={"feature_key": "x", "is_enabled": True}, headers=sa_headers())
    assert r.status_code == 404
