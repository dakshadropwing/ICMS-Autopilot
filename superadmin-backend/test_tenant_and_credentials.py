"""
Test superadmin tenant creation, credentials, features, and multi-tenant isolation.
"""
import os
import sys
import uuid
from unittest.mock import patch
from fastapi.testclient import TestClient

root_dir = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, root_dir)

from app.main import app
from app.core.security import decode_access_token
from app.models.provisioning import STEP_READY
from jose import jwt

client = TestClient(app)

from app.core.config import settings

def sa_token():
    claims = {
        "sub": "1",
        "email": "superadmin@uniex.in",
        "role": "superadmin",
        "iat": 1700000000,
        "exp": 2700000000,
    }
    return jwt.encode(claims, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)

def main():
    print("=" * 70)
    print("TESTING SUPERADMIN TENANT CREATION & MULTI-TENANT ISOLATION")
    print("=" * 70)

    token = sa_token()
    headers = {"Authorization": f"Bearer {token}"}

    # Mock monolith client calls
    invited_users = []
    def mock_invite(tenant_id, payload):
        invited_users.append({"tenant_id": tenant_id, **payload})
        return {"id": len(invited_users), "email": payload["email"], "role": payload["role"]}

    def mock_list_users(tenant_id):
        return [u for u in invited_users if u["tenant_id"] == tenant_id]

    def mock_tenant_sync(tenant):
        pass

    with patch("app.services.monolith_client.invite_tenant_user", side_effect=mock_invite), \
         patch("app.services.monolith_client.list_tenant_users", side_effect=mock_list_users), \
         patch("app.services.monolith_client.get_global_stats", return_value={"total_users": 15, "total_customers": 10, "total_shipments": 45, "today_shipments": 5, "monthly_shipments": 30}), \
         patch("app.services.monolith_client.get_tenant_stats_batch", return_value={}), \
         patch("app.services.superadmin_service._notify_monolith_tenant_sync", side_effect=mock_tenant_sync):

        # 1. System Health
        res = client.get("/api/superadmin/system-health", headers=headers)
        print(f"System health: {res.status_code}")
        assert res.status_code == 200

        # 2. Dashboard
        res = client.get("/api/superadmin/dashboard", headers=headers)
        print(f"Dashboard: {res.status_code}")
        assert res.status_code == 200

        # 3. Create Company A (Express Delivery)
        slug_a = f"co-a-{uuid.uuid4().hex[:6]}"
        pass_a = "PassA@2026!Secure"
        res_a = client.post("/api/superadmin/tenants", json={
            "company_name": "Company A Express",
            "slug": slug_a,
            "admin_name": "Admin A",
            "admin_email": f"admin@{slug_a}.com",
            "admin_password": pass_a,
            "admin_phone": "+919000000001",
            "plan_id": 1,
            "subscription_duration_months": 3,
            "initial_features": ["crm", "operations", "tracking"]
        }, headers=headers)
        print(f"Create Company A: {res_a.status_code}")
        assert res_a.status_code == 201
        data_a = res_a.json()
        tenant_a_id = data_a["tenant_id"]
        assert data_a["provisioning_status"] == STEP_READY

        # Verify password was passed to monolith invite
        invited_a = next(u for u in invited_users if u["tenant_id"] == tenant_a_id)
        assert invited_a["password"] == pass_a, f"Password was not passed! Got: {invited_a.get('password')}"
        print(f"  [OK] Company A Admin ({invited_a['email']}) provisioned with requested credentials!")

        # 4. Create Company B (Global Freight)
        slug_b = f"co-b-{uuid.uuid4().hex[:6]}"
        pass_b = "PassB@2026!Secure"
        res_b = client.post("/api/superadmin/tenants", json={
            "company_name": "Company B Freight",
            "slug": slug_b,
            "admin_name": "Admin B",
            "admin_email": f"admin@{slug_b}.com",
            "admin_password": pass_b,
            "admin_phone": "+919000000002",
            "plan_id": 2,
            "subscription_duration_months": 12,
            "initial_features": ["crm", "operations", "tracking", "invoices", "reports", "custom_branding"]
        }, headers=headers)
        print(f"Create Company B: {res_b.status_code}")
        assert res_b.status_code == 201
        data_b = res_b.json()
        tenant_b_id = data_b["tenant_id"]
        assert data_b["provisioning_status"] == STEP_READY

        invited_b = next(u for u in invited_users if u["tenant_id"] == tenant_b_id)
        assert invited_b["password"] == pass_b
        print(f"  [OK] Company B Admin ({invited_b['email']}) provisioned with requested credentials!")

        # 5. Multi-Tenant Courier Service Configuration & Isolation
        print("\nTesting Courier Service Customization per Company:")
        # Configure Company A: FedEx
        res_a_fedex = client.patch(f"/api/superadmin/tenants/{tenant_a_id}/integrations/fedex", json={
            "is_enabled": True,
            "environment": "production",
            "api_key": "FEDEX_CO_A_KEY",
            "api_secret": "SECRET_A",
            "account_number": "ACT-CO-A-100"
        }, headers=headers)
        assert res_a_fedex.status_code == 200

        # Configure Company B: FedEx with different credentials & DHL
        res_b_fedex = client.patch(f"/api/superadmin/tenants/{tenant_b_id}/integrations/fedex", json={
            "is_enabled": False,
            "environment": "sandbox",
            "api_key": "FEDEX_CO_B_KEY",
            "api_secret": "SECRET_B",
            "account_number": "ACT-CO-B-200"
        }, headers=headers)
        assert res_b_fedex.status_code == 200

        res_b_dhl = client.patch(f"/api/superadmin/tenants/{tenant_b_id}/integrations/dhl", json={
            "is_enabled": True,
            "environment": "production",
            "api_key": "DHL_CO_B_KEY",
            "api_secret": "DHL_SECRET_B",
            "account_number": "DHL-CO-B-999"
        }, headers=headers)
        assert res_b_dhl.status_code == 200

        # Retrieve integrations for both
        ints_a = client.get(f"/api/superadmin/tenants/{tenant_a_id}/integrations", headers=headers).json()
        ints_b = client.get(f"/api/superadmin/tenants/{tenant_b_id}/integrations", headers=headers).json()

        fedex_a = next(i for i in ints_a if i["provider_code"] == "fedex")
        fedex_b = next(i for i in ints_b if i["provider_code"] == "fedex")
        dhl_a = next(i for i in ints_a if i["provider_code"] == "dhl")
        dhl_b = next(i for i in ints_b if i["provider_code"] == "dhl")

        assert fedex_a["is_enabled"] is True
        assert fedex_a["environment"] == "production"
        assert fedex_a["credentials_masked"]["account_number"].endswith("-100")

        assert fedex_b["is_enabled"] is False
        assert fedex_b["environment"] == "sandbox"
        assert fedex_b["credentials_masked"]["account_number"].endswith("-200")

        assert dhl_a["has_custom_credentials"] is False
        assert dhl_b["has_custom_credentials"] is True
        assert dhl_b["credentials_masked"]["account_number"].endswith("-999")

        print("  [OK] Company A and Company B have completely independent courier configurations!")

        # 6. Test Feature Flags Isolation
        feats_a = client.get(f"/api/superadmin/tenants/{tenant_a_id}/features", headers=headers).json()
        feats_b = client.get(f"/api/superadmin/tenants/{tenant_b_id}/features", headers=headers).json()
        branding_a = next(f for f in feats_a if f["feature_key"] == "custom_branding")
        branding_b = next(f for f in feats_b if f["feature_key"] == "custom_branding")
        assert branding_a["is_enabled"] is False
        assert branding_b["is_enabled"] is True
        print("  [OK] Feature flags isolated per company!")

        # 7. Test Plans & Master Data & Audit Logs
        res_plans = client.get("/api/superadmin/plans", headers=headers)
        assert res_plans.status_code == 200
        res_master = client.get("/api/superadmin/master-data", headers=headers)
        assert res_master.status_code == 200
        res_audit = client.get("/api/superadmin/audit-logs", headers=headers)
        assert res_audit.status_code == 200
        audit_events = res_audit.json()
        print(f"  [OK] Plans, Master Data, and Audit Logs verified (total audit events: {len(audit_events) if isinstance(audit_events, list) else audit_events.get('total')})!")

    print("\n" + "=" * 70)
    print("ALL SUPERADMIN AND MULTI-TENANCY FEATURES PASSED WITH 100% SUCCESS!")
    print("=" * 70)

if __name__ == "__main__":
    main()
