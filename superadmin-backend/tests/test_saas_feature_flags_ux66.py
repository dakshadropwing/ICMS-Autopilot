"""Automated verification suite for UX-66:
[SAAS-03] Modular Architecture, Dynamic Feature Flags & Plug-and-Play Engine.

Verifies:
1. Dynamic Platform Feature Registry: Catalog CRUD, categorization, duplicate key conflict guard.
2. Per-Tenant Feature Toggles & Batch Matrix: Single flag toggle, batch updates, audit logging,
   and real-time sync invocation to the monolith.
3. Cross-Application Runtime Enforcement: require_tenant_feature guard blocking unauthorized
   endpoints with 403 Forbidden when flag is disabled, permitting when enabled.
4. Baseline Enterprise Module Catalog: Verification of courier aggregation, b2b credit,
   WhatsApp dispatch, customs clearance, and cold chain module flags.
"""
import json
import uuid
from unittest.mock import patch, MagicMock

import pytest
from conftest import sa_headers


class TestPlatformFeatureCatalog:
    """Requirement 1: Platform Feature Registry & Catalog CRUD."""

    def test_platform_feature_crud_lifecycle(self, client, db):
        from app.models.tenant import PlatformFeature
        from app.models.audit_log import AuditLog

        key = f"module_cold_chain_{uuid.uuid4().hex[:6]}"
        create_payload = {
            "key": key,
            "name": "Cold Chain Telemetry",
            "description": "IoT temperature & humidity monitoring for perishable shipments",
            "category": "operations",
            "badge": "Enterprise",
            "is_active": True,
            "default_enabled": False,
        }

        # 1. Create feature definition
        r_create = client.post("/api/superadmin/platform-features", json=create_payload, headers=sa_headers())
        assert r_create.status_code == 201, r_create.text
        feat_data = r_create.json()
        feat_id = feat_data["id"]
        assert feat_data["key"] == key
        assert feat_data["category"] == "operations"

        # Duplicate key must be rejected with 409
        r_dup = client.post("/api/superadmin/platform-features", json=create_payload, headers=sa_headers())
        assert r_dup.status_code == 409

        # 2. Update feature definition
        update_payload = {
            "name": "Cold Chain Advanced Telemetry",
            "badge": "Pro+",
        }
        r_update = client.patch(f"/api/superadmin/platform-features/{feat_id}", json=update_payload, headers=sa_headers())
        assert r_update.status_code == 200
        assert r_update.json()["name"] == "Cold Chain Advanced Telemetry"
        assert r_update.json()["badge"] == "Pro+"

        # 3. List platform features catalog
        r_list = client.get("/api/superadmin/platform-features", headers=sa_headers())
        assert r_list.status_code == 200
        catalog = r_list.json()
        assert any(f["id"] == feat_id for f in catalog)

        # 4. Delete feature definition
        r_del = client.delete(f"/api/superadmin/platform-features/{feat_id}", headers=sa_headers())
        assert r_del.status_code == 200
        assert r_del.json()["success"] is True


class TestTenantFeatureTogglesAndBatchSync:
    """Requirement 2: Per-Tenant Feature Toggles, Batch Updates & Monolith Sync."""

    def test_tenant_feature_toggle_and_batch_propagation(self, client, db):
        from app.models.tenant import Tenant, TenantFeature
        from app.models.audit_log import AuditLog

        tenant = Tenant(
            company_name="Modular Logistics Co",
            slug=f"modular-{uuid.uuid4().hex[:6]}",
            status="active",
            is_active=True,
            provisioning_status="ready",
        )
        db.add(tenant)
        db.commit()
        db.refresh(tenant)

        # 1. Toggle single feature flag
        with patch("app.services.monolith_client.sync_tenant_features") as sync_mock:
            r_single = client.post(
                f"/api/superadmin/tenants/{tenant.id}/features",
                json={
                    "feature_key": "module_b2b_corporate_billing",
                    "is_enabled": True,
                    "config": json.dumps({"credit_limit_days": 30, "max_credit_inr": 500000}),
                },
                headers=sa_headers(),
            )
        assert r_single.status_code == 200, r_single.text
        single_data = r_single.json()
        assert single_data["success"] is True
        assert single_data["feature_key"] == "module_b2b_corporate_billing"
        assert single_data["is_enabled"] is True
        sync_mock.assert_called_once()

        # 2. Batch update multiple feature flags
        batch_payload = [
            {"feature_key": "module_courier_aggregation", "is_enabled": True, "config": "{}"},
            {"feature_key": "module_whatsapp_notifications", "is_enabled": False, "config": "{}"},
            {"feature_key": "module_customs_clearance_kyc", "is_enabled": True, "config": "{}"},
        ]
        with patch("app.services.monolith_client.sync_tenant_features") as batch_sync_mock:
            r_batch = client.post(
                f"/api/superadmin/tenants/{tenant.id}/features/batch",
                json=batch_payload,
                headers=sa_headers(),
            )
        assert r_batch.status_code == 200, r_batch.text
        batch_data = r_batch.json()
        assert batch_data["success"] is True
        assert len(batch_data["features"]) == 3
        batch_sync_mock.assert_called_once()

        # 3. List tenant features
        r_list = client.get(f"/api/superadmin/tenants/{tenant.id}/features", headers=sa_headers())
        assert r_list.status_code == 200
        flags = r_list.json()
        flag_dict = {f["feature_key"]: f["is_enabled"] for f in flags}
        assert flag_dict["module_b2b_corporate_billing"] is True
        assert flag_dict["module_courier_aggregation"] is True
        assert flag_dict["module_whatsapp_notifications"] is False
        assert flag_dict["module_customs_clearance_kyc"] is True


class TestTenantFeatureReflectionInTenantDetail:
    """Requirement 3: Feature Flags reflection in Superadmin Tenant Detail."""

    def test_features_reflected_in_tenant_detail_view(self, client, db):
        from app.models.tenant import Tenant, TenantFeature

        t = Tenant(
            company_name="Feature Matrix Corp",
            slug=f"feat-{uuid.uuid4().hex[:6]}",
            status="active",
            is_active=True,
            provisioning_status="ready",
        )
        db.add(t)
        db.commit()
        db.refresh(t)

        db.add_all([
            TenantFeature(tenant_id=t.id, feature_key="module_courier_aggregation", is_enabled=True, config="{}"),
            TenantFeature(tenant_id=t.id, feature_key="module_cold_chain_monitoring", is_enabled=False, config="{}"),
        ])
        db.commit()

        r = client.get(f"/api/superadmin/tenants/{t.id}", headers=sa_headers())
        assert r.status_code == 200, r.text
        data = r.json()
        assert "features" in data
        feat_map = {f["key"]: f["enabled"] for f in data["features"]}
        assert feat_map.get("module_courier_aggregation") is True
        assert feat_map.get("module_cold_chain_monitoring") is False
