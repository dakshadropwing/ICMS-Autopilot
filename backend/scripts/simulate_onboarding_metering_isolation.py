"""
End-to-End Dual-Backend Simulation & Isolation Verification Suite.

Launches:
- Monolith Backend (:8005)
- SuperAdmin Backend (:8105)

Simulates & Verifies:
1. Cross-Backend Tenant Onboarding Flow (SuperAdmin -> Monolith)
2. Provisioning State Machine & Credentials Verification
3. Tenant Login & JWT Authentication on Port 8005
4. Multi-Tenant Data & Resource Isolation (List, Direct IDOR, Mutation)
5. Modular Add-On Gating (MOD-PRINT direct_thermal) & Tenant Self-Service Toggle
6. Metering & Plan Quota Enforcement (Shipment Limits, Staff User Limits, Usage Reporting)
"""
import os
import secrets
import sys
import time
import uuid
import datetime
import subprocess
import signal
import httpx
from jose import jwt

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BACKEND_DIR = os.path.join(REPO_ROOT, "backend")
SUPERADMIN_DIR = os.path.join(REPO_ROOT, "superadmin-backend")

SHARED_INTERNAL_SECRET = os.environ.get("SIM_INTERNAL_SECRET") or secrets.token_hex(32)
SHARED_JWT_SECRET = os.environ.get("SIM_JWT_SECRET") or secrets.token_hex(32)

MONOLITH_PORT = 8005
SUPERADMIN_PORT = 8105

MONOLITH_URL = f"http://127.0.0.1:{MONOLITH_PORT}"
SUPERADMIN_URL = f"http://127.0.0.1:{SUPERADMIN_PORT}"


def sa_jwt_token() -> str:
    now = datetime.datetime.now()
    claims = {
        "sub": "1",
        "email": "superadmin@uniex.in",
        "role": "superadmin",
        "iat": int(now.timestamp()),
        "exp": int((now + datetime.timedelta(hours=2)).timestamp()),
    }
    return jwt.encode(claims, SHARED_JWT_SECRET, algorithm="HS256")


def wait_for_server(url: str, timeout: int = 15) -> bool:
    start = time.time()
    while time.time() - start < timeout:
        try:
            r = httpx.get(f"{url}/api/health", timeout=1.0)
            if r.status_code == 200:
                return True
        except Exception:
            pass
        time.sleep(0.5)
    return False


def main():
    print("=" * 80)
    print("ICMS STANDARD: END-TO-END DUAL-BACKEND SIMULATION & TEST")
    print(f"Monolith Port: {MONOLITH_PORT} | SuperAdmin Port: {SUPERADMIN_PORT}")
    print("=" * 80)

    # Environment for Monolith
    env_mono = os.environ.copy()
    env_mono.update({
        "PORT": str(MONOLITH_PORT),
        "ENV": "development",
        "ALLOW_SQLITE_FALLBACK": "true",
        "ALLOW_DEV_OTP": "true",
        "OTP_DEBUG_LOG": "true",
        "PAYMENT_MOCK_MODE": "true",
        "EMAIL_ENABLED": "false",
        "RATE_LIMITS_ENABLED": "false",
        "INTERNAL_SERVICE_SECRET": SHARED_INTERNAL_SECRET,
        "JWT_SECRET": SHARED_JWT_SECRET,
    })

    # Environment for SuperAdmin
    env_sa = os.environ.copy()
    env_sa.update({
        "PORT": str(SUPERADMIN_PORT),
        "ENV": "development",
        "MONOLITH_INTERNAL_URL": MONOLITH_URL,
        "INTERNAL_SERVICE_SECRET": SHARED_INTERNAL_SECRET,
        "JWT_SECRET": SHARED_JWT_SECRET,
        "RATE_LIMITS_ENABLED": "false",
        "SEED_FEATURE_CATALOG_ON_STARTUP": "true",
        "ENABLE_DOCS": "true",
    })

    proc_mono = None
    proc_sa = None

    try:
        print("\n[+] Starting Monolith Backend on port 8005...")
        proc_mono = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(MONOLITH_PORT), "--host", "127.0.0.1"],
            cwd=BACKEND_DIR,
            env=env_mono,
        )

        print("[+] Starting SuperAdmin Backend on port 8105...")
        proc_sa = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(SUPERADMIN_PORT), "--host", "127.0.0.1"],
            cwd=SUPERADMIN_DIR,
            env=env_sa,
        )

        print("[+] Waiting for both services to become healthy...")
        if not wait_for_server(MONOLITH_URL):
            err = proc_mono.stderr.read().decode()
            raise RuntimeError(f"Monolith failed to boot on port {MONOLITH_PORT}:\n{err}")
        print("    -> Monolith (:8005) is ONLINE (HTTP 200).")

        if not wait_for_server(SUPERADMIN_URL):
            err = proc_sa.stderr.read().decode()
            raise RuntimeError(f"SuperAdmin failed to boot on port {SUPERADMIN_PORT}:\n{err}")
        print("    -> SuperAdmin (:8105) is ONLINE (HTTP 200).")

        client_sa = httpx.Client(base_url=SUPERADMIN_URL, timeout=10.0)
        client_mono = httpx.Client(base_url=MONOLITH_URL, timeout=10.0)
        sa_headers = {"Authorization": f"Bearer {sa_jwt_token()}"}

        # ---------------------------------------------------------------------
        # PHASE 1: TENANT ONBOARDING SIMULATION
        # ---------------------------------------------------------------------
        print("\n" + "=" * 70)
        print("PHASE 1: DUAL-BACKEND ONBOARDING & STATE-MACHINE PROVISIONING")
        print("=" * 70)

        # 1. Create Plans in SuperAdmin
        print("[+] Creating Commercial Subscription Plans in SuperAdmin...")
        res_plan_a = client_sa.post("/api/superadmin/plans", json={
            "name": f"Enterprise Tier {uuid.uuid4().hex[:4]}",
            "code": f"plan-ent-{uuid.uuid4().hex[:6]}",
            "price_monthly": 4999.0,
            "price_annual": 49990.0,
            "max_users": 5,
            "max_shipments_per_month": 50,
            "max_customers": 100,
            "features": '{"crm": true, "direct_thermal": true, "whatsapp_api": true}',
            "is_active": True,
        }, headers=sa_headers)
        assert res_plan_a.status_code == 201, f"Plan A creation failed: {res_plan_a.text}"
        plan_a_id = res_plan_a.json()["id"]

        res_plan_b = client_sa.post("/api/superadmin/plans", json={
            "name": f"Starter Micro {uuid.uuid4().hex[:4]}",
            "code": f"plan-micro-{uuid.uuid4().hex[:6]}",
            "price_monthly": 999.0,
            "price_annual": 9990.0,
            "max_users": 1,
            "max_shipments_per_month": 1,
            "max_customers": 5,
            "features": '{}',
            "is_active": True,
        }, headers=sa_headers)
        assert res_plan_b.status_code == 201, f"Plan B creation failed: {res_plan_b.text}"
        plan_b_id = res_plan_b.json()["id"]
        print(f"    -> Created Plan A (ID: {plan_a_id}) and Plan B (ID: {plan_b_id}).")

        # 2. Provision Tenant Alpha (Enterprise)
        suffix_a = uuid.uuid4().hex[:6]
        slug_a = f"alpha-{suffix_a}"
        admin_email_a = f"admin@{slug_a}.com"
        admin_pass_a = "AlphaPass@2026!Secure"

        print(f"[+] Provisioning Tenant Alpha ('{slug_a}')...")
        res_onboard_a = client_sa.post("/api/superadmin/tenants", json={
            "company_name": f"Alpha Logistics {suffix_a}",
            "slug": slug_a,
            "admin_name": "Alpha Director",
            "admin_email": admin_email_a,
            "admin_password": admin_pass_a,
            "admin_phone": "+919800000001",
            "plan_id": plan_a_id,
            "subscription_duration_months": 3,
            "initial_features": ["crm", "direct_thermal", "whatsapp_api"],
        }, headers=sa_headers)
        assert res_onboard_a.status_code == 201, f"Alpha onboarding failed: {res_onboard_a.text}"
        tenant_a = res_onboard_a.json()
        tenant_a_id = tenant_a["tenant_id"]
        assert tenant_a["provisioning_status"] == "ready"
        print(f"    -> Tenant Alpha Provisioned: ID={tenant_a_id}, Status={tenant_a['provisioning_status']}")

        # 3. Provision Tenant Beta (Starter Micro)
        suffix_b = uuid.uuid4().hex[:6]
        slug_b = f"beta-{suffix_b}"
        admin_email_b = f"admin@{slug_b}.com"
        admin_pass_b = "BetaPass@2026!Secure"

        print(f"[+] Provisioning Tenant Beta ('{slug_b}')...")
        res_onboard_b = client_sa.post("/api/superadmin/tenants", json={
            "company_name": f"Beta Express {suffix_b}",
            "slug": slug_b,
            "admin_name": "Beta Manager",
            "admin_email": admin_email_b,
            "admin_password": admin_pass_b,
            "admin_phone": "+919800000002",
            "plan_id": plan_b_id,
            "subscription_duration_months": 1,
            "initial_features": [],
        }, headers=sa_headers)
        assert res_onboard_b.status_code == 201, f"Beta onboarding failed: {res_onboard_b.text}"
        tenant_b = res_onboard_b.json()
        tenant_b_id = tenant_b["tenant_id"]
        assert tenant_b["provisioning_status"] == "ready"
        print(f"    -> Tenant Beta Provisioned: ID={tenant_b_id}, Status={tenant_b['provisioning_status']}")

        # 4. Verify Immediate Login on Monolith Port 8005
        print("[+] Testing Admin Credentials on Monolith (:8005/api/auth/login)...")
        res_login_a = client_mono.post("/api/auth/login", json={
            "email": admin_email_a,
            "password": admin_pass_a,
        })
        assert res_login_a.status_code == 200, f"Alpha login failed: {res_login_a.text}"
        token_a = res_login_a.json()["access_token"]
        headers_a = {"Authorization": f"Bearer {token_a}"}

        res_login_b = client_mono.post("/api/auth/login", json={
            "email": admin_email_b,
            "password": admin_pass_b,
        })
        assert res_login_b.status_code == 200, f"Beta login failed: {res_login_b.text}"
        token_b = res_login_b.json()["access_token"]
        headers_b = {"Authorization": f"Bearer {token_b}"}
        print("    -> Login Successful: Both Tenant Alpha and Beta authenticated and issued JWT tokens.")

        # ---------------------------------------------------------------------
        # PHASE 2: MULTI-TENANT ISOLATION SIMULATION
        # ---------------------------------------------------------------------
        print("\n" + "=" * 70)
        print("PHASE 2: DATA & WORKSPACE ISOLATION TESTING (RLS & IDOR SHIELDS)")
        print("=" * 70)

        # 1. Book Shipment under Tenant Alpha
        print("[+] Booking Shipment A under Tenant Alpha...")
        res_book_a = client_mono.post("/api/shipments", json={
            "sender_name": "Alpha Sender Corp",
            "sender_phone": "+919876543210",
            "sender_email": f"sender@{slug_a}.com",
            "sender_address": "123 Alpha Hub Road",
            "sender_city": "Chennai",
            "sender_state": "Tamil Nadu",
            "sender_pincode": "600002",
            "receiver_name": "Alpha Consignee US",
            "receiver_phone": "+14155552671",
            "receiver_email": "consignee@alpha-us.com",
            "receiver_address": "100 California Street",
            "receiver_city": "San Francisco",
            "receiver_state": "CA",
            "receiver_pincode": "94111",
            "receiver_country": "United States",
            "actual_weight": 2.5,
            "category": "Documents",
            "description": "Alpha Legal Contract Documents",
            "declared_value": 50.0,
        }, headers=headers_a)
        assert res_book_a.status_code == 201, f"Booking A failed: {res_book_a.text}"
        shipment_a_id = res_book_a.json()["id"]
        print(f"    -> Shipment A Created: ID={shipment_a_id}, Tenant={tenant_a_id}")

        # 2. Book Shipment under Tenant Beta
        print("[+] Booking Shipment B under Tenant Beta...")
        res_book_b = client_mono.post("/api/shipments", json={
            "sender_name": "Beta Sender UK",
            "sender_phone": "+919876543211",
            "sender_email": f"sender@{slug_b}.com",
            "sender_address": "456 Beta Logistics Hub",
            "sender_city": "Mumbai",
            "sender_state": "Maharashtra",
            "sender_pincode": "400001",
            "receiver_name": "Beta Recipient London",
            "receiver_phone": "+442079460912",
            "receiver_email": "recipient@beta-uk.co.uk",
            "receiver_address": "221B Baker Street",
            "receiver_city": "London",
            "receiver_state": "Greater London",
            "receiver_pincode": "NW1 6XE",
            "receiver_country": "United Kingdom",
            "actual_weight": 1.2,
            "category": "Electronics",
            "description": "Beta Prototype Hardware Board",
            "declared_value": 200.0,
        }, headers=headers_b)
        assert res_book_b.status_code == 201, f"Booking B failed: {res_book_b.text}"
        shipment_b_id = res_book_b.json()["id"]
        print(f"    -> Shipment B Created: ID={shipment_b_id}, Tenant={tenant_b_id}")

        # 3. Test List Query Isolation
        print("[+] Testing List Query Isolation...")
        list_a = client_mono.get("/api/admin/shipments", headers=headers_a).json()
        list_b = client_mono.get("/api/admin/shipments", headers=headers_b).json()
        a_ids = [s["id"] for s in list_a]
        b_ids = [s["id"] for s in list_b]
        assert shipment_a_id in a_ids and shipment_b_id not in a_ids, "Leak: Alpha sees Beta's data!"
        assert shipment_b_id in b_ids and shipment_a_id not in b_ids, "Leak: Beta sees Alpha's data!"
        print("    -> List Isolation: PASS (Zero cross-tenant list contamination).")

        # 4. Test Direct ID Object Isolation (IDOR)
        print("[+] Testing Cross-Tenant Object Access & Mutation (IDOR Shield)...")
        res_idor_read = client_mono.get(f"/api/shipments/{shipment_a_id}", headers=headers_b)
        assert res_idor_read.status_code == 404, f"IDOR Vulnerability! Expected 404, got {res_idor_read.status_code}"

        res_idor_mutate = client_mono.patch(
            f"/api/shipments/{shipment_a_id}/status",
            json={"status": "cancelled", "notes": "Hacker attempt"},
            headers=headers_b,
        )
        assert res_idor_mutate.status_code == 404, f"IDOR Mutation! Expected 404, got {res_idor_mutate.status_code}"
        print("    -> Object Access Shield: PASS (Returned stealth 404 on cross-tenant read & write).")

        # ---------------------------------------------------------------------
        # PHASE 3: MODULAR ADD-ONS & FEATURE FLAG ISOLATION
        # ---------------------------------------------------------------------
        print("\n" + "=" * 70)
        print("PHASE 3: MODULAR ADD-ON ENTITLEMENTS (MOD-PRINT DIRECT THERMAL)")
        print("=" * 70)

        # Alpha has direct_thermal enabled in plan
        print("[+] Testing MOD-PRINT on Tenant Alpha (Entitled)...")
        res_zpl_a = client_mono.get(f"/api/shipments/{shipment_a_id}/thermal-zpl", headers=headers_a)
        assert res_zpl_a.status_code == 200, f"ZPL print failed: {res_zpl_a.text}"
        assert "^XA" in res_zpl_a.text and "^XZ" in res_zpl_a.text
        print("    -> Tenant Alpha MOD-PRINT: HTTP 200 OK (Native Zebra ZPL II vector stream returned).")

        # Beta has direct_thermal disabled in plan
        print("[+] Testing MOD-PRINT on Tenant Beta (Unentitled)...")
        res_zpl_b = client_mono.get(f"/api/shipments/{shipment_b_id}/thermal-zpl", headers=headers_b)
        assert res_zpl_b.status_code == 403, f"Expected 403, got {res_zpl_b.status_code}"
        assert "direct_thermal" in res_zpl_b.text
        print("    -> Tenant Beta MOD-PRINT: HTTP 403 Forbidden (Blocked by require_tenant_feature).")

        # Self-Service Tenant Plugin Activation
        print("[+] Tenant Beta activates MOD-PRINT via Self-Service Admin Portal...")
        res_toggle = client_mono.post(
            "/api/tenant/plugins/direct_thermal/toggle",
            json={"enabled": True},
            headers=headers_b,
        )
        assert res_toggle.status_code == 200, f"Toggle failed: {res_toggle.text}"
        print("    -> Plugin 'direct_thermal' toggled to ACTIVE by Tenant Beta Admin.")

        # Retest after self-service toggle
        res_zpl_b_unlocked = client_mono.get(f"/api/shipments/{shipment_b_id}/thermal-zpl", headers=headers_b)
        assert res_zpl_b_unlocked.status_code == 200, f"Failed after unlock: {res_zpl_b_unlocked.text}"
        print("    -> Tenant Beta MOD-PRINT: HTTP 200 OK (Immediately unlocked post-activation).")

        # ---------------------------------------------------------------------
        # PHASE 4: METERING & QUOTA HARD GATING
        # ---------------------------------------------------------------------
        print("\n" + "=" * 70)
        print("PHASE 4: LIVE USAGE METERING & QUOTA ENFORCEMENT")
        print("=" * 70)

        # 1. Monthly Usage Reporting to SuperAdmin
        month_key = datetime.datetime.now().strftime("%Y-%m")
        print(f"[+] Querying Monthly Metering Usage for {month_key} via SuperAdmin Control Plane...")
        res_usage = client_sa.get("/api/superadmin/usage", params={"month_key": month_key}, headers=sa_headers)
        assert res_usage.status_code == 200, f"Usage query failed: {res_usage.text}"
        usage_rows = res_usage.json()

        usage_a = next(u for u in usage_rows if u["tenant_id"] == tenant_a_id)
        usage_b = next(u for u in usage_rows if u["tenant_id"] == tenant_b_id)
        assert usage_a["shipments_used"] >= 1
        assert usage_b["shipments_used"] >= 1
        print(f"    -> Tenant Alpha Usage: {usage_a['shipments_used']} shipments, {usage_a['users_used']} user(s).")
        print(f"    -> Tenant Beta Usage:  {usage_b['shipments_used']} shipments, {usage_b['users_used']} user(s).")

        # 2. Hard Quota: Shipment Limit (Plan Micro = 1 shipment)
        print("[+] Testing Monthly Shipment Limit Hard Quota on Tenant Beta (Limit: 1)...")
        res_quota_block = client_mono.post("/api/shipments", json={
            "sender_name": "Beta Sender Exceeded",
            "sender_phone": "+919876543211",
            "sender_email": f"sender@{slug_b}.com",
            "sender_address": "456 Beta Hub",
            "sender_city": "Mumbai",
            "sender_state": "Maharashtra",
            "sender_pincode": "400001",
            "receiver_name": "Beta Consignee",
            "receiver_phone": "+442079460912",
            "receiver_email": "consignee@beta-uk.co.uk",
            "receiver_address": "10 Downing Street",
            "receiver_city": "London",
            "receiver_state": "Greater London",
            "receiver_pincode": "SW1A 2AA",
            "receiver_country": "United Kingdom",
            "actual_weight": 1.0,
            "category": "Documents",
            "description": "Exceeded quota document",
            "declared_value": 10.0,
        }, headers=headers_b)
        assert res_quota_block.status_code == 402, f"Expected 402, got {res_quota_block.status_code}"
        assert "Monthly shipment quota reached" in res_quota_block.text
        print("    -> Monthly Shipment Quota Guard: PASS (HTTP 402 Payment Required: 'Monthly shipment quota reached').")

        # 3. Hard Quota: Staff User Limit (Plan Micro = 1 user)
        print("[+] Testing Staff User Limit Hard Quota on Tenant Beta (Limit: 1)...")
        res_user_block = client_mono.post(
            f"/internal/tenants/{tenant_b_id}/users",
            json={
                "email": f"staff@{slug_b}.com",
                "full_name": "Beta Field Rider",
                "role": "pickup_executive",
                "password": "RiderPassword123!",
            },
            headers={"X-Internal-Secret": SHARED_INTERNAL_SECRET},
        )
        assert res_user_block.status_code == 402, f"Expected 402, got {res_user_block.status_code}"
        assert "Staff user account limit reached" in res_user_block.text
        print("    -> Staff Seat Quota Guard: PASS (HTTP 402 Payment Required: 'Staff user account limit reached').")

        print("\n" + "=" * 80)
        print("SUCCESS: ALL ONBOARDING, METERING & MULTI-TENANT ISOLATION TESTS PASSED 100%!")
        print("=" * 80)

    finally:
        print("\n[+] Tearing down test servers...")
        if proc_mono and proc_mono.poll() is None:
            proc_mono.terminate()
            try:
                proc_mono.wait(timeout=3)
            except subprocess.TimeoutExpired:
                proc_mono.kill()
        if proc_sa and proc_sa.poll() is None:
            proc_sa.terminate()
            try:
                proc_sa.wait(timeout=3)
            except subprocess.TimeoutExpired:
                proc_sa.kill()
        print("    -> Both test processes terminated cleanly.")


if __name__ == "__main__":
    main()
