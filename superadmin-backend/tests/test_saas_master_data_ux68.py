"""Automated verification suite for UX-68:
[SAAS-05] Master Data Synchronization, Geofenced Routing & White-Label Custom Domains Engine.

Verifies:
1. Master Data Lifecycle:
   - Creation of master data items across categories (postal_codes, zones, hs_codes, fx_rates).
   - Category-filtered queries.
   - Partial updates (PATCH) on metadata, name, and status.
   - Deactivation (DELETE) with audit log generation and active filtering.
2. White-Label Custom Domains & DNS Verification:
   - Domain registration under a tenant workspace with conflict rejection (409).
   - Verification challenge token generation (_uniex-verify.<domain>).
   - Unverified domain rejection in public lookup.
   - DNS TXT verification challenge check updating domain to is_verified=True & ssl_status="provisioning".
   - Tenant resolution by custom domain (/api/public/tenant-by-domain).
   - Domain deletion and lifecycle cleanup.
"""
import json
import uuid
from unittest.mock import patch, MagicMock

import pytest
from conftest import sa_headers


class TestMasterDataLifecycle:
    """Master Data Synchronization & Catalog Management."""

    def test_master_data_crud_and_category_filtering(self, client, db):
        from app.models.tenant import GlobalMasterData
        from app.models.audit_log import AuditLog

        headers = sa_headers()
        uid = uuid.uuid4().hex[:6]

        # 1. Create postal code master data
        postal_payload = {
            "category": "postal_codes",
            "code": f"IN-600{uid[:3]}",
            "name": f"Chennai Hub Central {uid}",
            "parent_code": "IN-TN",
            "metadata_json": json.dumps({"zone": "South-1", "hub_code": "MAA-01", "serviceable": True}),
        }
        res = client.post("/api/superadmin/master-data", json=postal_payload, headers=headers)
        assert res.status_code == 201, res.text
        postal_data = res.json()
        assert postal_data["category"] == "postal_codes"
        assert postal_data["code"] == postal_payload["code"]
        assert postal_data["is_active"] is True
        postal_id = postal_data["id"]

        # 2. Create zone master data
        zone_payload = {
            "category": "zones",
            "code": f"ZONE-S{uid[:2]}",
            "name": f"Southern Cargo Corridor {uid}",
            "parent_code": "IN",
            "metadata_json": json.dumps({"transit_days": 2, "surcharge_pct": 5.0}),
        }
        res = client.post("/api/superadmin/master-data", json=zone_payload, headers=headers)
        assert res.status_code == 201, res.text
        zone_id = res.json()["id"]

        # 3. Create HS code master data
        hs_payload = {
            "category": "hs_codes",
            "code": f"8471.{uid[:4]}",
            "name": "Automatic Data Processing Machines",
            "parent_code": "8471",
            "metadata_json": json.dumps({"duty_rate": 7.5, "restricted": False}),
        }
        res = client.post("/api/superadmin/master-data", json=hs_payload, headers=headers)
        assert res.status_code == 201, res.text
        hs_id = res.json()["id"]

        # 4. Filter by category
        res = client.get("/api/superadmin/master-data?category=postal_codes", headers=headers)
        assert res.status_code == 200
        postal_list = res.json()
        assert any(item["id"] == postal_id for item in postal_list)
        assert not any(item["id"] == hs_id for item in postal_list)

        # 5. Patch / update master data
        updated_meta = json.dumps({"duty_rate": 5.0, "restricted": False, "verified": True})
        patch_payload = {
            "name": "Automatic Data Processing Equipment (Updated)",
            "metadata_json": updated_meta,
        }
        res = client.patch(f"/api/superadmin/master-data/{hs_id}", json=patch_payload, headers=headers)
        assert res.status_code == 200
        updated_hs = res.json()
        assert updated_hs["name"] == patch_payload["name"]
        assert json.loads(updated_hs["metadata_json"])["duty_rate"] == 5.0

        # Verify audit log recorded update
        audit = db.query(AuditLog).filter(
            AuditLog.entity_type == "global_master_data",
            AuditLog.entity_id == str(hs_id),
            AuditLog.action == "master_data_updated",
        ).first()
        assert audit is not None

        # 6. Deactivate master data
        res = client.delete(f"/api/superadmin/master-data/{zone_id}", headers=headers)
        assert res.status_code == 200
        assert res.json()["success"] is True

        # Ensure deactivated item is excluded from active master-data list
        res = client.get("/api/superadmin/master-data?category=zones", headers=headers)
        assert res.status_code == 200
        zones_list = res.json()
        assert not any(item["id"] == zone_id for item in zones_list)

        # Direct DB check
        deactivated = db.query(GlobalMasterData).filter(GlobalMasterData.id == zone_id).first()
        assert deactivated is not None
        assert deactivated.is_active is False


class TestCustomDomainsAndDNSVerification:
    """White-Label Custom Domain Management & Verification Engine."""

    def _create_tenant(self, client, db):
        from app.models.tenant import Plan
        plan = db.query(Plan).first()
        if not plan:
            plan = Plan(
                name="Domain Test Plan",
                code="domain-test-plan",
                price_monthly=2999.0,
                max_users=20,
                max_shipments_per_month=1000,
                max_customers=500,
            )
            db.add(plan)
            db.commit()
            db.refresh(plan)

        slug = f"custom-tenant-{uuid.uuid4().hex[:6]}"
        payload = {
            "company_name": "Apex Worldwide Logistics",
            "slug": slug,
            "admin_name": "Apex Admin",
            "admin_email": f"admin@{slug}.com",
            "admin_password": "Password123!",
            "admin_phone": "+919988776655",
            "subscription_duration_months": 6,
            "plan_id": plan.id,
        }
        with patch("app.services.monolith_client.list_tenant_users", return_value=[]), \
             patch("app.services.monolith_client.invite_tenant_user", return_value={"id": 42}), \
             patch("app.services.superadmin_service._notify_monolith_tenant_sync"):
            res = client.post("/api/superadmin/tenants", json=payload, headers=sa_headers())
        assert res.status_code == 201, res.text
        return res.json()["tenant_id"], slug

    def test_custom_domain_lifecycle_and_verification(self, client, db):
        from app.models.tenant import TenantDomain

        tenant_id, slug = self._create_tenant(client, db)
        headers = sa_headers()
        domain_headers = {**headers, "X-Tenant-ID": str(tenant_id)}
        custom_domain = f"portal-{uuid.uuid4().hex[:6]}.apexlogistics.com"

        # 1. Add domain to tenant
        create_res = client.post(
            "/api/tenant/domains",
            json={"domain": custom_domain, "is_primary": True},
            headers=domain_headers,
        )
        assert create_res.status_code == 201, create_res.text
        domain_data = create_res.json()
        domain_id = domain_data["id"]
        assert domain_data["domain"] == custom_domain
        assert domain_data["is_primary"] is True
        assert domain_data["is_verified"] is False
        assert domain_data["ssl_status"] == "pending"

        # 2. Duplicate domain rejection (409 Conflict)
        conflict_res = client.post(
            "/api/tenant/domains",
            json={"domain": custom_domain, "is_primary": False},
            headers=domain_headers,
        )
        assert conflict_res.status_code == 409

        # 3. List domains for tenant
        list_res = client.get("/api/tenant/domains", headers=domain_headers)
        assert list_res.status_code == 200
        domains = list_res.json()
        assert any(d["id"] == domain_id for d in domains)

        # 4. Public lookup for unverified domain should fail (404)
        lookup_res = client.get(f"/api/public/tenant-by-domain?domain={custom_domain}")
        assert lookup_res.status_code == 404

        dv_headers = sa_headers()  # domain verification now requires a super-admin session
        # 5. Fetch domain verification token
        token_res = client.get(
            f"/api/public/domain-verification-token?tenant_id={tenant_id}&domain={custom_domain}",
            headers=dv_headers,
        )
        assert token_res.status_code == 200
        token_data = token_res.json()
        challenge_token = token_data["record_value"]
        assert challenge_token.startswith("uniex-verify=")
        assert token_data["record_name"] == f"_uniex-verify.{custom_domain}"

        # 6. Attempt verification without DNS setup -> should fail gracefully
        with patch("dns.resolver.resolve", side_effect=Exception("NXDOMAIN")):
            verify_res = client.post(
                f"/api/public/domain-verification?tenant_id={tenant_id}&domain={custom_domain}",
                headers=dv_headers,
            )
            assert verify_res.status_code == 200
            assert verify_res.json()["verified"] is False

        # 7. Perform verification with matching DNS TXT answer
        mock_answer = MagicMock()
        mock_answer.strings = [challenge_token.encode("utf-8")]
        with patch("dns.resolver.resolve", return_value=[mock_answer]):
            verify_res = client.post(
                f"/api/public/domain-verification?tenant_id={tenant_id}&domain={custom_domain}",
                headers=dv_headers,
            )
            assert verify_res.status_code == 200
            assert verify_res.json()["verified"] is True
            assert verify_res.json()["ssl_status"] == "provisioning"

        # Verify DB status updated
        domain_row = db.query(TenantDomain).filter(TenantDomain.id == domain_id).first()
        assert domain_row.is_verified is True
        assert domain_row.ssl_status == "provisioning"

        # 8. Public lookup for verified domain now succeeds
        lookup_res = client.get(f"/api/public/tenant-by-domain?domain={custom_domain}")
        assert lookup_res.status_code == 200
        assert lookup_res.json()["tenant_id"] == tenant_id
        assert lookup_res.json()["slug"] == slug

        # 9. Public branding lookup by verified custom domain
        branding_res = client.get(f"/api/public/branding/{custom_domain}")
        assert branding_res.status_code == 200
        assert branding_res.json()["slug"] == slug

        # 10. Delete domain
        del_res = client.delete(f"/api/tenant/domains/{domain_id}", headers=domain_headers)
        assert del_res.status_code == 200
        assert del_res.json()["success"] is True

        # Verify deletion from list and DB
        assert db.query(TenantDomain).filter(TenantDomain.id == domain_id).first() is None
