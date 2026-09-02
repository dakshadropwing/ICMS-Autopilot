import pytest
import datetime
from app.models.tenant import Tenant, Plan, GlobalIntegration

def test_superadmin_platform_suite(client, make_user, db):
    # Ensure standard plan exists
    p = db.query(Plan).filter(Plan.id == 1).first()
    if not p:
        p = Plan(id=1, name="Starter", code="starter", price_monthly=2999, price_annual=29999, is_active=True)
        db.add(p)
        db.commit()

    superadmin = make_user(role="superadmin")
    regular_user = make_user(role="operations")

    # 1. Non-superadmin cannot access Super Admin endpoints
    r_forbidden = client.get("/api/superadmin/dashboard", headers=regular_user["headers"])
    assert r_forbidden.status_code == 403

    # 2. Superadmin accesses Dashboard
    r_dash = client.get("/api/superadmin/dashboard", headers=superadmin["headers"])
    assert r_dash.status_code == 200
    dash_data = r_dash.json()
    assert "total_tenants" in dash_data
    assert "system_health_status" in dash_data

    # 3. Create / Onboard New Tenant with 2-Month Duration
    tenant_payload = {
        "company_name": "Skyline Express Cargo",
        "slug": "skyline-express",
        "email": "info@skyline.com",
        "phone": "+919123456789",
        "plan_id": 1,
        "subscription_duration_months": 2,
        "admin_name": "Vikram Singh",
        "admin_email": "admin@skyline.com",
        "admin_password": "SecurePassword123!",
    }
    r_create = client.post("/api/superadmin/tenants", json=tenant_payload, headers=superadmin["headers"])
    assert r_create.status_code == 201
    new_t = r_create.json()
    new_tenant_id = new_t["tenant_id"]
    assert new_t["subscription_ends_at"] is not None

    # 4. List Tenants
    r_list = client.get("/api/superadmin/tenants", headers=superadmin["headers"])
    assert r_list.status_code == 200
    assert any(t["id"] == new_tenant_id for t in r_list.json())

    # 5. Customize Plan
    r_plan_patch = client.patch(
        "/api/superadmin/plans/1",
        json={"price_monthly": 3499.0, "max_shipments_per_month": 1200},
        headers=superadmin["headers"]
    )
    assert r_plan_patch.status_code == 200
    assert r_plan_patch.json()["price_monthly"] == 3499.0

    # 6. Dynamic Integration Credential & Handshake Test
    fedex_gi = db.query(GlobalIntegration).filter(GlobalIntegration.provider_code == "fedex").first()
    if not fedex_gi:
        fedex_gi = GlobalIntegration(
            provider_code="fedex",
            name="FedEx Express",
            category="courier",
            is_enabled=True,
            environment="sandbox",
            credentials_json="{}",
            supported_services="*",
            supported_countries="*"
        )
        db.add(fedex_gi)
        db.commit()

    r_test_int = client.post(
        "/api/superadmin/integrations/fedex/test",
        json={"api_key": "test_fedex_key_xyz", "api_secret": "test_fedex_secret_123"},
        headers=superadmin["headers"]
    )
    assert r_test_int.status_code == 200
    test_data = r_test_int.json()
    assert test_data["success"] is True
    assert "latency_ms" in test_data

    # 7. AI Renewal Reminder (Superadmin & Open Webhook)
    r_remind = client.post(
        "/api/superadmin/reminders/send",
        json={"tenant_id": new_tenant_id, "channel": "all"},
        headers=superadmin["headers"]
    )
    assert r_remind.status_code == 200
    assert r_remind.json()["success"] is True

    r_open_ai = client.post(
        "/api/notifications/ai-reminder",
        json={"tenant_id": new_tenant_id, "channel": "whatsapp", "custom_message": "AI reminder test"}
    )
    assert r_open_ai.status_code == 200
    assert r_open_ai.json()["success"] is True

    # 8. Subscription Expiration Scan & Lockout
    # Set subscription_ends_at to 10 days ago to simulate overdue
    tenant_obj = db.query(Tenant).filter(Tenant.id == new_tenant_id).first()
    tenant_obj.subscription_ends_at = datetime.datetime.utcnow() - datetime.timedelta(days=10)
    db.commit()

    r_scan = client.post("/api/superadmin/maintenance/check-expirations", headers=superadmin["headers"])
    assert r_scan.status_code == 200
    assert r_scan.json()["locked_count"] >= 1

    # Verified tenant status is now 'expired'
    db.refresh(tenant_obj)
    assert tenant_obj.status == "expired"

    # 9. Impersonate Tenant (two-step: mint a one-time exchange code, then
    #    redeem it for a scoped JWT via /auth/impersonation/redeem).
    r_imp = client.post(
        f"/api/superadmin/impersonate/{new_tenant_id}",
        headers=superadmin["headers"]
    )
    assert r_imp.status_code == 200
    imp_data = r_imp.json()
    assert imp_data["tenant_id"] == new_tenant_id
    assert "exchange_code" in imp_data

    r_redeem = client.post(
        "/api/auth/impersonation/redeem",
        json={"code": imp_data["exchange_code"]},
    )
    assert r_redeem.status_code == 200, r_redeem.text
    redeem_data = r_redeem.json()
    assert "access_token" in redeem_data
    assert redeem_data["tenant_id"] == new_tenant_id

    # 10. System Health Endpoint
    r_health = client.get("/api/superadmin/system-health", headers=superadmin["headers"])
    assert r_health.status_code == 200
    assert "database" in r_health.json()
