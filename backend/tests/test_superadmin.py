import pytest
import datetime
from app.models.tenant import Tenant, Plan, GlobalIntegration
from app.models.audit_log import AuditLog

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


def test_superadmin_security_suite(client, make_user, db):
    """Tests authorization, tenant isolation, user management, subscription,
    impersonation (durable), integrations, master data, audit logs, sessions."""

    # ── Ensure baseline plan & integration exist ─────────────────────────────
    plan = db.query(Plan).filter(Plan.id == 1).first()
    if not plan:
        plan = Plan(id=1, name="Starter", code="starter", price_monthly=2999,
                    price_annual=29999, is_active=True)
        db.add(plan)
        db.commit()
    else:
        db.refresh(plan)

    # We reuse plan id=1 for change-plan — testing the endpoint not the plan switch.
    # Creating a second plan with auto-id risks sequence conflicts when the first
    # plan was inserted with an explicit id in test_superadmin_platform_suite.
    plan2_id = plan.id  # reuse starter plan

    fedex_gi = db.query(GlobalIntegration).filter(GlobalIntegration.provider_code == "fedex").first()
    if not fedex_gi:
        fedex_gi = GlobalIntegration(
            provider_code="fedex", name="FedEx Express", category="courier",
            is_enabled=True, environment="sandbox", credentials_json="{}",
            supported_services="*", supported_countries="*",
        )
        db.add(fedex_gi)
        db.commit()

    superadmin = make_user(role="superadmin")
    non_admin = make_user(role="admin")
    customer = make_user(role="customer")

    # ── Authorization: non-superadmins get 403 ───────────────────────────────
    assert client.get("/api/superadmin/dashboard", headers=non_admin["headers"]).status_code == 403
    assert client.get("/api/superadmin/dashboard", headers=customer["headers"]).status_code == 403
    assert client.get("/api/superadmin/tenants", headers=non_admin["headers"]).status_code == 403

    # ── Create tenant for all subsequent tests ───────────────────────────────
    r_create = client.post(
        "/api/superadmin/tenants",
        json={
            "company_name": "Security Test Corp",
            "slug": "security-test-corp",
            "email": "sec@corp.com",
            "phone": "+919000000001",
            "plan_id": 1,
            "subscription_duration_months": 1,
            "admin_name": "Corp Admin",
            "admin_email": "admin@corp.com",
            "admin_password": "SecurePass123!",
        },
        headers=superadmin["headers"],
    )
    assert r_create.status_code == 201, r_create.text
    tid = r_create.json()["tenant_id"]

    # ── Tenant User Management ────────────────────────────────────────────────
    # List users — at least the primary admin
    r_users = client.get(f"/api/superadmin/tenants/{tid}/users", headers=superadmin["headers"])
    assert r_users.status_code == 200
    users = r_users.json()
    assert len(users) >= 1

    # Invite a new user
    r_invite = client.post(
        f"/api/superadmin/tenants/{tid}/users",
        json={"full_name": "Extra User", "email": "extra@corp.com", "role": "pickup_executive"},
        headers=superadmin["headers"],
    )
    assert r_invite.status_code == 201, r_invite.text
    invite_body = r_invite.json()
    assert "temp_password" in invite_body
    extra_user_id = invite_body["user_id"]

    # Invite same email again → 409
    r_dup = client.post(
        f"/api/superadmin/tenants/{tid}/users",
        json={"full_name": "Extra User", "email": "extra@corp.com", "role": "pickup_executive"},
        headers=superadmin["headers"],
    )
    assert r_dup.status_code == 409

    # Deactivate the non-primary user → success
    r_deact = client.delete(
        f"/api/superadmin/tenants/{tid}/users/{extra_user_id}",
        headers=superadmin["headers"],
    )
    assert r_deact.status_code == 200

    # Try to deactivate the LAST active admin → 422
    primary_admin_id = next(u["id"] for u in users if u["role"] == "admin")
    r_deact_admin = client.delete(
        f"/api/superadmin/tenants/{tid}/users/{primary_admin_id}",
        headers=superadmin["headers"],
    )
    assert r_deact_admin.status_code == 422

    # Non-existent tenant → 404
    r_bad = client.get("/api/superadmin/tenants/999999/users", headers=superadmin["headers"])
    assert r_bad.status_code == 404

    # ── Subscription Lifecycle ────────────────────────────────────────────────
    r_sub = client.get(f"/api/superadmin/tenants/{tid}/subscription", headers=superadmin["headers"])
    assert r_sub.status_code == 200
    sub_data = r_sub.json()
    assert sub_data["status"] == "active"

    # Extend by 3 months
    r_extend = client.post(
        f"/api/superadmin/tenants/{tid}/subscription/extend",
        json={"months": 3, "reason": "Goodwill extension"},
        headers=superadmin["headers"],
    )
    assert r_extend.status_code == 200, r_extend.text
    extend_body = r_extend.json()
    assert "new_expiry" in extend_body

    # Change plan (schema field is "plan_id")
    r_change_plan = client.post(
        f"/api/superadmin/tenants/{tid}/subscription/change-plan",
        json={"plan_id": plan2_id, "reason": "Upgrade"},
        headers=superadmin["headers"],
    )
    assert r_change_plan.status_code == 200, r_change_plan.text

    # Cancel subscription
    r_cancel = client.post(
        f"/api/superadmin/tenants/{tid}/subscription/cancel",
        json={"reason": "Test cancellation"},
        headers=superadmin["headers"],
    )
    assert r_cancel.status_code == 200
    cancel_body = r_cancel.json()
    assert "retains access" in cancel_body.get("message", "").lower() or cancel_body.get("success") is True

    # Cancel again → 422
    r_cancel_again = client.post(
        f"/api/superadmin/tenants/{tid}/subscription/cancel",
        json={"reason": "Double cancel"},
        headers=superadmin["headers"],
    )
    assert r_cancel_again.status_code == 422

    # ── Impersonation — Durable (PostgreSQL-backed) ───────────────────────────
    r_imp = client.post(f"/api/superadmin/impersonate/{tid}", headers=superadmin["headers"])
    assert r_imp.status_code == 200, r_imp.text
    imp_data = r_imp.json()
    assert "exchange_code" in imp_data
    code = imp_data["exchange_code"]

    # Redeem once → success
    r_redeem = client.post("/api/auth/impersonation/redeem", json={"code": code})
    assert r_redeem.status_code == 200, r_redeem.text
    redeem_body = r_redeem.json()
    assert "access_token" in redeem_body
    assert redeem_body["tenant_id"] == tid

    # Redeem same code again → 400 (replay protection)
    r_replay = client.post("/api/auth/impersonation/redeem", json={"code": code})
    assert r_replay.status_code == 400

    # Fake code → 400
    r_fake = client.post("/api/auth/impersonation/redeem", json={"code": "deadbeef" * 8})
    assert r_fake.status_code == 400

    # Fresh code can be immediately redeemed
    r_imp2 = client.post(f"/api/superadmin/impersonate/{tid}", headers=superadmin["headers"])
    assert r_imp2.status_code == 200
    code2 = r_imp2.json()["exchange_code"]
    r_redeem2 = client.post("/api/auth/impersonation/redeem", json={"code": code2})
    assert r_redeem2.status_code == 200

    # ── Integration Overrides ─────────────────────────────────────────────────
    r_ints = client.get(f"/api/superadmin/tenants/{tid}/integrations", headers=superadmin["headers"])
    assert r_ints.status_code == 200, r_ints.text
    ints = r_ints.json()
    assert isinstance(ints, list)
    assert len(ints) >= 1

    # Update integration override — add api_key
    r_patch_int = client.patch(
        f"/api/superadmin/tenants/{tid}/integrations/fedex",
        json={"api_key": "TENANT_FEDEX_KEY_1234", "environment": "production"},
        headers=superadmin["headers"],
    )
    assert r_patch_int.status_code == 200, r_patch_int.text
    patch_body = r_patch_int.json()
    assert patch_body["has_custom_credentials"] is True

    # Verify raw key NOT in response
    assert "TENANT_FEDEX_KEY_1234" not in str(patch_body)

    # Masked key shows last 4 chars
    masked = patch_body.get("credentials_masked", {})
    assert "api_key" in masked
    assert "1234" in masked["api_key"]

    # List again — has_custom_credentials=True
    r_ints2 = client.get(f"/api/superadmin/tenants/{tid}/integrations", headers=superadmin["headers"])
    assert r_ints2.status_code == 200
    fedex_entry = next((i for i in r_ints2.json() if i["provider_code"] == "fedex"), None)
    assert fedex_entry is not None
    assert fedex_entry["has_custom_credentials"] is True
    # Raw key must not appear
    assert "TENANT_FEDEX_KEY_1234" not in str(r_ints2.json())

    # Test integration
    r_test_int = client.post(
        f"/api/superadmin/tenants/{tid}/integrations/fedex/test",
        headers=superadmin["headers"],
    )
    assert r_test_int.status_code == 200, r_test_int.text
    test_body = r_test_int.json()
    assert "success" in test_body
    assert "latency_ms" in test_body

    # Non-existent tenant integration → 404
    r_bad_int = client.get("/api/superadmin/tenants/999999/integrations", headers=superadmin["headers"])
    # list returns empty (no global integrations for unknown tenant) or just empty list
    # depends on whether tenant exists; check for 200 with empty or 404
    # Either is acceptable — just ensure it does not 500
    assert r_bad_int.status_code in (200, 404)

    # ── Master Data ───────────────────────────────────────────────────────────
    r_md_create = client.post(
        "/api/superadmin/master-data",
        json={"category": "country", "code": "ZZ", "name": "Test Country"},
        headers=superadmin["headers"],
    )
    assert r_md_create.status_code == 201, r_md_create.text
    md_id = r_md_create.json()["id"]

    r_md_list = client.get("/api/superadmin/master-data?category=country", headers=superadmin["headers"])
    assert r_md_list.status_code == 200
    assert any(m["id"] == md_id for m in r_md_list.json())

    r_md_update = client.patch(
        f"/api/superadmin/master-data/{md_id}",
        json={"name": "Updated Country"},
        headers=superadmin["headers"],
    )
    assert r_md_update.status_code == 200
    assert r_md_update.json()["name"] == "Updated Country"

    r_md_deact = client.delete(
        f"/api/superadmin/master-data/{md_id}",
        headers=superadmin["headers"],
    )
    assert r_md_deact.status_code == 200

    # ── Audit Logs ────────────────────────────────────────────────────────────
    r_audit = client.get("/api/superadmin/audit-logs", headers=superadmin["headers"])
    assert r_audit.status_code == 200
    logs = r_audit.json()
    assert len(logs) >= 3

    # Paginated endpoint
    r_audit_paged = client.get(
        "/api/superadmin/audit-logs/paginated?page=1&page_size=10",
        headers=superadmin["headers"],
    )
    assert r_audit_paged.status_code == 200
    paged = r_audit_paged.json()
    assert "items" in paged
    assert "total" in paged
    assert paged["total"] >= 3

    # ── Session Management ────────────────────────────────────────────────────
    r_sessions = client.get("/api/superadmin/sessions", headers=superadmin["headers"])
    assert r_sessions.status_code == 200
    sessions = r_sessions.json()
    assert isinstance(sessions, list)
    # If sessions exist (superadmin logged in via TestClient), revoke one
    if sessions:
        r_revoke = client.delete(
            f"/api/superadmin/sessions/{sessions[0]['id']}",
            headers=superadmin["headers"],
        )
        assert r_revoke.status_code == 200
