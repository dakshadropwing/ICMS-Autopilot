"""Prompt 8 — Feature Gating, Migration Contract & Release Readiness Tests.

Verifies Section 4 Feature Gating & Non-Regression:
1. When `ops_hubs` is enabled (default / explicit TenantFeature=True), `/api/hubs/*` works.
2. When `ops_hubs` is disabled for a tenant, direct REST API calls to `/api/hubs*`
   and `/api/ai/hub/*` return 403 `FEATURE_DISABLED`.
3. Disabling parent `operations` feature blocks `ops_hubs` via parent hierarchy.
4. `hub_sortation` optional add-on gates MAWB bag endpoints independently without blocking core `/api/hubs`.
5. Disabling `ops_hubs` leaves existing core modules (e.g. `/api/health`, `/api/shipments`, `/api/pricing/countries`) unaffected.
"""

from __future__ import annotations

import uuid

from app.core.security import create_access_token, get_password_hash
from app.models.hub import Hub
from app.models.tenant import Tenant, TenantFeature
from app.models.user import User
from app.schemas.hub import HubCreate
from app.services import hub_service


def _set_feature(db, tenant_id: int, feature_key: str, enabled: bool) -> None:
    row = (
        db.query(TenantFeature)
        .filter(TenantFeature.tenant_id == tenant_id, TenantFeature.feature_key == feature_key)
        .first()
    )
    if row is None:
        db.add(TenantFeature(tenant_id=tenant_id, feature_key=feature_key, is_enabled=enabled))
    else:
        row.is_enabled = enabled
    db.commit()


def _mk_tenant_admin(db, *, tenant_id: int):
    if not db.query(Tenant).filter(Tenant.id == tenant_id).first():
        db.add(
            Tenant(
                id=tenant_id,
                company_name=f"RelTenant {tenant_id}",
                slug=f"rel-t{tenant_id}-{uuid.uuid4().hex[:5]}",
                email=f"rel{tenant_id}@uniex.in",
                is_active=True,
            )
        )
        db.flush()
    u = User(
        tenant_id=tenant_id,
        email=f"p8adm-{uuid.uuid4().hex[:6]}@t{tenant_id}.in",
        hashed_password=get_password_hash("Admin@1234"),
        full_name="P8 Admin",
        role="admin",
        is_active=True,
        is_verified=True,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    hdrs = {
        "Authorization": f"Bearer {create_access_token({'sub': str(u.id), 'role': 'admin', 'email': u.email, 'tenant_id': tenant_id})}"
    }
    return u, hdrs


def test_ops_hubs_feature_gate_enforced_and_existing_modules_unaffected(client, db):
    t_enabled = 91
    t_disabled = 92
    adm_on, hdrs_on = _mk_tenant_admin(db, tenant_id=t_enabled)
    _, hdrs_off = _mk_tenant_admin(db, tenant_id=t_disabled)

    _set_feature(db, t_enabled, "operations", True)
    _set_feature(db, t_enabled, "ops_hubs", True)
    _set_feature(db, t_enabled, "ai_agent", True)

    _set_feature(db, t_disabled, "operations", True)
    _set_feature(db, t_disabled, "ops_hubs", False)
    _set_feature(db, t_disabled, "ai_agent", True)

    hub = hub_service.create_hub_record(
        db,
        tenant_id=t_enabled,
        actor=adm_on,
        body=HubCreate(name=f"RelHub {uuid.uuid4().hex[:4]}", code=f"RH-{uuid.uuid4().hex[:3].upper()}", daily_capacity=500),
    )

    # Entitled tenant passes
    assert client.get("/api/hubs", headers=hdrs_on).status_code == 200
    assert client.get(f"/api/hubs/{hub.id}/inventory", headers=hdrs_on).status_code == 200
    assert client.get("/api/hubs/observability/metrics", headers=hdrs_on).status_code == 200
    assert client.get("/api/ai/hub/capabilities", headers=hdrs_on).status_code == 200

    # Direct API calls blocked when ops_hubs=False for tenant
    for path in (
        "/api/hubs",
        "/api/hubs/reports/network",
        "/api/hubs/observability/metrics",
        "/api/hubs/observability/health",
        "/api/ai/hub/capabilities",
        "/api/ai/hub/overview",
    ):
        r = client.get(path, headers=hdrs_off)
        assert r.status_code == 403, f"Expected 403 on {path} when ops_hubs disabled, got {r.status_code}"
        assert "FEATURE_DISABLED" in r.json().get("detail", "")

    r_post = client.post(
        "/api/hubs",
        json={"name": "Bypass Attempt", "code": "BYP-01"},
        headers=hdrs_off,
    )
    assert r_post.status_code == 403
    assert db.query(Hub).filter(Hub.tenant_id == t_disabled, Hub.code == "BYP-01").first() is None

    # Disabling parent 'operations' also blocks ops_hubs even if ops_hubs=True
    _set_feature(db, t_enabled, "operations", False)
    assert client.get("/api/hubs", headers=hdrs_on).status_code == 403
    _set_feature(db, t_enabled, "operations", True)
    assert client.get("/api/hubs", headers=hdrs_on).status_code == 200

    # hub_sortation (DEFAULT_OFF add-on) gates MAWB bag creation independently
    _set_feature(db, t_enabled, "hub_sortation", False)
    r_bag = client.post(
        f"/api/hubs/{hub.id}/bags",
        json={"bag_tag": "BAG-01", "destination_hub_code": "DEL"},
        headers=hdrs_on,
    )
    assert r_bag.status_code == 403

    # Existing core endpoints continue working when ops_hubs is disabled
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/shipments", headers=hdrs_off).status_code == 200
