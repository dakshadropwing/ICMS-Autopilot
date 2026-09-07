"""
Test monolith internal endpoints and auth verification for multi-tenancy.
"""
import os
import sys
import uuid
from fastapi.testclient import TestClient

root_dir = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, root_dir)

from app.main import app
from app.core.config import settings

client = TestClient(app)
internal_headers = {"X-Internal-Secret": settings.INTERNAL_SERVICE_SECRET}

def main():
    print("=" * 70)
    print("TESTING MONOLITH INTERNAL API & MULTI-TENANT AUTHENTICATION")
    print("=" * 70)

    # 1. Sync new tenant to monolith
    tenant_id = 101
    slug = f"acme-{uuid.uuid4().hex[:6]}"
    res_sync = client.post("/internal/tenant-sync", json={
        "tenant_id": tenant_id,
        "company_name": "Acme Global Deliveries",
        "slug": slug,
        "email": f"contact@{slug}.com",
        "status": "active",
        "is_active": True,
        "plan_id": 1,
        "plan_name": "Growth Plan",
        "plan_price_monthly": 4999.0
    }, headers=internal_headers)
    print(f"Tenant Sync: {res_sync.status_code}")
    assert res_sync.status_code == 200

    # 2. Provision Admin User for this Tenant
    admin_email = f"admin@{slug}.com"
    admin_password = "AcmeAdminPassword@2026"
    res_user = client.post(f"/internal/tenants/{tenant_id}/users", json={
        "email": admin_email,
        "full_name": "Acme Administrator",
        "role": "admin",
        "phone": "+919876543210",
        "password": admin_password
    }, headers=internal_headers)
    print(f"Invite Tenant Admin: {res_user.status_code}")
    assert res_user.status_code == 200
    user_data = res_user.json()
    assert user_data["success"] is True
    print(f"  [OK] User created with ID: {user_data['user_id']}")

    # 3. Direct Login with New Tenant Admin Credentials on Port 8000 (/api/auth/login)
    res_login = client.post("/api/auth/login", json={
        "email": admin_email,
        "password": admin_password
    })
    print(f"Admin Login: {res_login.status_code}")
    assert res_login.status_code == 200, f"Login failed: {res_login.text}"
    login_data = res_login.json()
    assert login_data["role"] == "admin"
    assert login_data["access_token"] is not None
    print(f"  [OK] Login Successful! JWT Token received for {admin_email}")

    # 4. List Tenant Users via Internal API
    res_users = client.get(f"/internal/tenants/{tenant_id}/users", headers=internal_headers)
    assert res_users.status_code == 200
    users_list = res_users.json()
    assert len(users_list) >= 1
    assert any(u["email"] == admin_email for u in users_list)
    print(f"  [OK] List Tenant Users: Found {len(users_list)} users.")

    # 5. Test Impersonation
    res_imp = client.post("/internal/impersonate", json={
        "tenant_id": tenant_id,
        "tenant_name": "Acme Global Deliveries",
        "superadmin_email": "superadmin@uniex.in"
    }, headers=internal_headers)
    assert res_imp.status_code == 200
    imp_data = res_imp.json()
    assert "exchange_code" in imp_data
    print(f"  [OK] Impersonation exchange code generated: {imp_data['exchange_code']}")

    # 6. Global Stats & Tenant Stats
    res_stats = client.get("/internal/stats/global", headers=internal_headers)
    assert res_stats.status_code == 200
    print(f"  [OK] Global stats: {res_stats.json()}")

    res_tstats = client.get(f"/internal/tenants/stats?tenant_ids={tenant_id},1", headers=internal_headers)
    assert res_tstats.status_code == 200
    print(f"  [OK] Tenant stats batch: {res_tstats.json()}")

    print("\n" + "=" * 70)
    print("ALL MONOLITH MULTI-TENANT INTERNAL & AUTH TESTS PASSED 100%!")
    print("=" * 70)

if __name__ == "__main__":
    main()
