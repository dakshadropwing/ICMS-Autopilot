import json
import urllib.request
import urllib.error
import sys

def post_json(url, data=None, headers=None):
    headers = headers or {}
    headers["Content-Type"] = "application/json"
    req_data = json.dumps(data).encode("utf-8") if data is not None else None
    req = urllib.request.Request(url, data=req_data, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8")
        try:
            return e.code, json.loads(body)
        except Exception:
            return e.code, {"error": body}
    except Exception as e:
        return 0, {"error": str(e)}

def get_json(url, headers=None):
    headers = headers or {}
    req = urllib.request.Request(url, headers=headers, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8")
        try:
            return e.code, json.loads(body)
        except Exception:
            return e.code, {"error": body}
    except Exception as e:
        return 0, {"error": str(e)}

def patch_json(url, data=None, headers=None):
    headers = headers or {}
    headers["Content-Type"] = "application/json"
    req_data = json.dumps(data).encode("utf-8") if data is not None else None
    req = urllib.request.Request(url, data=req_data, headers=headers, method="PATCH")
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8")
        try:
            return e.code, json.loads(body)
        except Exception:
            return e.code, {"error": body}
    except Exception as e:
        return 0, {"error": str(e)}

def main():
    print("=" * 70)
    print("UNIEX SUPERADMIN & MULTI-TENANCY END-TO-END VERIFICATION")
    print("=" * 70)

    # 1. Login as Superadmin on Monolith (Port 8000)
    print("\n[Step 1] Authenticating Super Admin on Monolith (Port 8000)...")
    status, res = post_json("http://localhost:8000/api/auth/login", {
        "email": "superadmin@uniex.in",
        "password": "SuperAdmin@2026"
    })
    if status != 200:
        print(f"FAILED to login as superadmin: {status} {res}")
        return False
    sa_token = res.get("access_token")
    print(f"  [OK] Superadmin Logged in. Token received (user_id={res.get('user_id')}, role={res.get('role')})")
    sa_headers = {"Authorization": f"Bearer {sa_token}"}

    # 2. Test Superadmin Dashboard & Health (Port 8100)
    print("\n[Step 2] Testing Superadmin Dashboard & Health on Superadmin-Backend (Port 8100)...")
    status, dash = get_json("http://localhost:8100/api/superadmin/dashboard", sa_headers)
    print(f"  Dashboard Status: {status} | Total Tenants: {dash.get('total_tenants')} | Active: {dash.get('active_tenants')}")
    assert status == 200, f"Dashboard failed: {dash}"

    status, health = get_json("http://localhost:8100/api/superadmin/system-health", sa_headers)
    print(f"  System Health Status: {status} | Services: {list(health.keys()) if isinstance(health, dict) else health}")
    assert status == 200, f"Health check failed: {health}"

    # 3. Create New Tenant with Working Admin Credentials
    import uuid
    rand_suffix = uuid.uuid4().hex[:6]
    slug = f"acme-{rand_suffix}"
    admin_email = f"admin.{slug}@acme-corp.com"
    admin_password = "AcmePassword@2026"

    print(f"\n[Step 3] Onboarding New Tenant: {slug} with Admin ({admin_email})...")
    tenant_payload = {
        "company_name": f"Acme Logistics {rand_suffix.upper()}",
        "slug": slug,
        "legal_name": f"Acme Logistics Private Limited {rand_suffix.upper()}",
        "email": f"contact@{slug}.com",
        "phone": "+919876543210",
        "address": "100 Industrial Zone, Tech Park",
        "city": "Bengaluru",
        "state": "Karnataka",
        "country": "India",
        "gst_number": "29ABCDE1234F1Z5",
        "plan_id": 1,
        "subscription_duration_months": 3,
        "admin_name": f"Acme Admin {rand_suffix}",
        "admin_email": admin_email,
        "admin_phone": "+919876543210",
        "admin_password": admin_password,
        "initial_features": ["crm", "operations", "tracking", "invoices", "reports", "custom_branding"]
    }

    status, created_tenant = post_json("http://localhost:8100/api/superadmin/tenants", tenant_payload, sa_headers)
    print(f"  Tenant Creation Response: {status} | ID: {created_tenant.get('tenant_id')} | Status: {created_tenant.get('status')} | Provisioning: {created_tenant.get('provisioning_status')}")
    assert status == 201, f"Tenant creation failed: {created_tenant}"
    new_tenant_id = created_tenant["tenant_id"]

    # 4. Verify New Tenant Admin Can Log In on Port 8000 / Operations Portal
    print(f"\n[Step 4] Testing Direct Admin Login for New Tenant ({admin_email})...")
    status, login_res = post_json("http://localhost:8000/api/auth/login", {
        "email": admin_email,
        "password": admin_password
    })
    print(f"  Login Result: {status} | Role: {login_res.get('role')} | UserID: {login_res.get('user_id')}")
    assert status == 200, f"New tenant admin login failed: {login_res}"
    tenant_admin_token = login_res.get("access_token")
    tenant_admin_headers = {"Authorization": f"Bearer {tenant_admin_token}"}

    # 5. Test Multi-Tenant Courier Services / Integration Isolation
    print(f"\n[Step 5] Testing Multi-Tenant Courier Services Isolation...")
    # List courier integrations for new tenant
    status, overrides = get_json(f"http://localhost:8100/api/superadmin/tenants/{new_tenant_id}/integrations", sa_headers)
    print(f"  Tenant {new_tenant_id} Integrations: {status} | Providers: {[o.get('provider_code') for o in overrides] if isinstance(overrides, list) else overrides}")
    assert status == 200, f"List integrations failed: {overrides}"

    # Configure custom DHL integration for new tenant
    print(f"  Configuring Tenant-Specific DHL Credentials for Tenant {new_tenant_id}...")
    status, updated_override = patch_json(
        f"http://localhost:8100/api/superadmin/tenants/{new_tenant_id}/integrations/dhl",
        {
            "is_enabled": True,
            "environment": "production",
            "api_key": f"ACME_DHL_KEY_{rand_suffix}",
            "api_secret": "acme_secret_9999",
            "account_number": "DHL-ACME-8888"
        },
        sa_headers
    )
    print(f"  Update Result: {status} | Enabled: {updated_override.get('is_enabled')} | Masked: {updated_override.get('credentials_masked')}")
    assert status == 200, f"Integration update failed: {updated_override}"

    # Test integration connectivity
    status, test_res = post_json(
        f"http://localhost:8100/api/superadmin/tenants/{new_tenant_id}/integrations/dhl/test",
        {},
        sa_headers
    )
    print(f"  Test Integration Result: {status} | Latency: {test_res.get('latency_ms')}ms | Connected: {test_res.get('connected')}")
    assert status == 200, f"Test integration failed: {test_res}"

    # 6. Test Impersonation from Superadmin to New Tenant
    print(f"\n[Step 6] Testing Superadmin Impersonation for Tenant {new_tenant_id}...")
    status, imp_res = post_json(
        f"http://localhost:8100/api/superadmin/tenants/{new_tenant_id}/impersonate",
        {},
        sa_headers
    )
    print(f"  Impersonation Exchange Code: {status} | Code: {imp_res.get('exchange_code')}")
    assert status == 200, f"Impersonation failed: {imp_res}"

    # 7. Test Master Data & Features & Plans
    print(f"\n[Step 7] Testing Master Data, Plans, and Feature Toggles...")
    status, plans = get_json("http://localhost:8100/api/superadmin/plans", sa_headers)
    print(f"  Plans: {status} | Count: {len(plans) if isinstance(plans, list) else plans}")
    assert status == 200, f"Plans failed: {plans}"

    status, master = get_json("http://localhost:8100/api/superadmin/master-data", sa_headers)
    print(f"  Master Data: {status} | Count: {len(master) if isinstance(master, list) else master}")
    assert status == 200, f"Master data failed: {master}"

    status, features = get_json(f"http://localhost:8100/api/superadmin/tenants/{new_tenant_id}/features", sa_headers)
    print(f"  Tenant Features: {status} | Count: {len(features) if isinstance(features, list) else features}")
    assert status == 200, f"Features failed: {features}"

    # 8. Test Audit Logs
    print(f"\n[Step 8] Testing Superadmin Audit Logs...")
    status, audit = get_json("http://localhost:8100/api/superadmin/audit-logs", sa_headers)
    print(f"  Audit Logs: {status} | Total Events: {audit.get('total') if isinstance(audit, dict) else len(audit)}")
    assert status == 200, f"Audit logs failed: {audit}"

    print("\n" + "=" * 70)
    print("ALL SUPERADMIN AND MULTI-TENANCY FEATURES PASSED WITH 100% SUCCESS!")
    print("=" * 70)
    return True

if __name__ == "__main__":
    success = main()
    sys.exit(0 if success else 1)
