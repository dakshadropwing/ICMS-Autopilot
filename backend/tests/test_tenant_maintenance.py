"""Per-tenant maintenance: scoping, precedence over/under the global flag, expiry, 503 shape, exemptions."""
import datetime
import uuid

import pytest
from jose import jwt as _jwt

from app.core.cache import tenant_cache
from app.core.config import settings
from app.middleware import maintenance as m
from app.models.tenant import Tenant, TenantDomain


def _tenant_with_domain(db):
    tag = uuid.uuid4().hex[:8]
    tenant = Tenant(company_name=f"Maint {tag}", slug=f"maint-{tag}", is_active=True)
    db.add(tenant)
    db.flush()
    domain = f"{tag}.maint.example.test"
    db.add(TenantDomain(tenant_id=tenant.id, domain=domain, is_verified=True))
    db.commit()
    return tenant.id, domain


@pytest.fixture()
def two_tenants(db):
    a = _tenant_with_domain(db)
    b = _tenant_with_domain(db)
    yield a, b
    m.set_maintenance_state(enabled=False, updated_by="test")
    for tenant_id, domain in (a, b):
        m.set_tenant_maintenance(tenant_id, enabled=False, updated_by="test")
        tenant_cache.delete(f"domain:{domain}")
    m._state_cache.delete(m._TENANT_CACHE_KEY)


def _get(client, domain, path="/api/shipments", **headers):
    return client.get(path, headers={"host": domain, **headers})


def _future(minutes=30):
    return datetime.datetime.utcnow() + datetime.timedelta(minutes=minutes)


def test_tenant_maintenance_affects_only_that_tenant(client, two_tenants):
    (a_id, a_domain), (_, b_domain) = two_tenants
    m.set_tenant_maintenance(a_id, enabled=True, message="Tenant A upgrade", expires_at=_future(), updated_by="t")

    blocked = _get(client, a_domain)
    assert blocked.status_code == 503
    body = blocked.json()
    assert body["maintenance"] is True and body["scope"] == "tenant"
    assert body["detail"] == "Tenant A upgrade"
    assert body["expires_at"].endswith("Z")
    assert 1 <= int(blocked.headers["retry-after"]) <= 1800

    assert _get(client, b_domain).status_code != 503


def test_global_override_wins_over_tenant_setting(client, two_tenants):
    (a_id, a_domain), (_, b_domain) = two_tenants
    m.set_tenant_maintenance(a_id, enabled=True, message="Tenant A upgrade", expires_at=_future(), updated_by="t")
    m.set_maintenance_state(enabled=True, message="Platform down", updated_by="t")

    for domain in (a_domain, b_domain):
        res = _get(client, domain)
        assert res.status_code == 503
        assert res.json()["scope"] == "global"
        assert res.json()["detail"] == "Platform down"
        assert res.json()["expires_at"] is None

    m.set_maintenance_state(enabled=False, updated_by="t")
    res = _get(client, a_domain)
    assert res.status_code == 503 and res.json()["scope"] == "tenant"


def test_expired_tenant_setting_stops_applying_without_cleanup(client, two_tenants):
    (a_id, a_domain), _ = two_tenants
    m.set_tenant_maintenance(a_id, enabled=True, expires_at=_future(), updated_by="t")
    assert _get(client, a_domain).status_code == 503

    # Row is still enabled in the DB (and in the cache); only the clock moved.
    from app.database import SessionLocal
    from app.models.maintenance_state import TenantMaintenance
    db = SessionLocal()
    try:
        row = db.query(TenantMaintenance).filter(TenantMaintenance.tenant_id == a_id).one()
        row.expires_at = datetime.datetime.utcnow() - datetime.timedelta(seconds=1)
        db.commit()
    finally:
        db.close()
    m._state_cache.delete(m._TENANT_CACHE_KEY)

    assert m.get_tenant_maintenance(a_id)["enabled"] is True
    assert m.get_tenant_maintenance(a_id)["active"] is False
    assert _get(client, a_domain).status_code != 503


def test_tenant_maintenance_without_expiry_applies_until_disabled(client, two_tenants):
    (a_id, a_domain), _ = two_tenants
    m.set_tenant_maintenance(a_id, enabled=True, updated_by="t")
    res = _get(client, a_domain)
    assert res.status_code == 503 and res.json()["expires_at"] is None
    assert res.headers["retry-after"] == "300"

    m.set_tenant_maintenance(a_id, enabled=False, updated_by="t")
    assert _get(client, a_domain).status_code != 503


def test_exempt_paths_and_superadmin_bypass_tenant_maintenance(client, two_tenants):
    (a_id, a_domain), _ = two_tenants
    m.set_tenant_maintenance(a_id, enabled=True, expires_at=_future(), updated_by="t")

    assert _get(client, a_domain, "/api/health").status_code != 503
    secret = settings.INTERNAL_SERVICE_SECRET
    assert _get(client, a_domain, "/internal/maintenance", **{"X-Internal-Secret": secret}).status_code == 200
    assert _get(client, a_domain, "/api/superadmin/anything").status_code != 503

    token = _jwt.encode({"sub": "1", "role": "superadmin"}, settings.JWT_SECRET, algorithm="HS256")
    assert _get(client, a_domain, Authorization=f"Bearer {token}").status_code != 503


def test_internal_endpoints_set_and_validate_tenant_maintenance(client, two_tenants):
    (a_id, a_domain), _ = two_tenants
    headers = {"X-Internal-Secret": settings.INTERNAL_SERVICE_SECRET}

    past = (datetime.datetime.utcnow() - datetime.timedelta(minutes=1)).isoformat() + "Z"
    assert client.post(f"/internal/maintenance/tenants/{a_id}", json={"enabled": True, "expires_at": past},
                       headers=headers).status_code == 422
    assert client.post(f"/internal/maintenance/tenants/{a_id}", json={"enabled": True, "expires_at": "nope"},
                       headers=headers).status_code == 422
    assert client.post("/internal/maintenance/tenants/99999999", json={"enabled": True},
                       headers=headers).status_code == 404

    future = (datetime.datetime.utcnow() + datetime.timedelta(hours=1)).isoformat() + "Z"
    res = client.post(f"/internal/maintenance/tenants/{a_id}",
                      json={"enabled": True, "message": "Hello", "expires_at": future}, headers=headers)
    assert res.status_code == 200 and res.json()["active"] is True
    assert any(r["tenant_id"] == a_id for r in client.get("/internal/maintenance/tenants", headers=headers).json())
    assert _get(client, a_domain).status_code == 503


def test_missing_tenant_maintenance_table_does_not_break_requests(client, monkeypatch):
    """Expand-first: new code running before the migration (or after a rollback) must keep serving."""
    from app.models import maintenance_state

    class _Broken:
        enabled = None
        def __getattr__(self, name):
            raise RuntimeError("no such table: tenant_maintenance")

    m._state_cache.delete(m._TENANT_CACHE_KEY)
    monkeypatch.setattr(maintenance_state, "TenantMaintenance", _Broken())
    try:
        assert client.get("/api/health").status_code == 200
        assert client.get("/api/shipments").status_code != 503
    finally:
        m._state_cache.delete(m._TENANT_CACHE_KEY)
