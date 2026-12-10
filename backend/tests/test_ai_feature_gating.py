"""Verification tests for Priority 2 B-4: ai_agent tenant feature-flag gating on AI routes and public features."""
import uuid

from app.core.security import get_password_hash
from app.models.tenant import Plan, Tenant, TenantFeature, TenantSubscription
from app.models.user import User


def _create_tenant_and_admin(db, *, ai_enabled: bool | None):
    tag = uuid.uuid4().hex[:8]
    plan = Plan(
        name=f"B4 Plan {tag}",
        code=f"b4-plan-{tag}",
        price_monthly=1000.0,
        price_annual=10000.0,
        features="{}",
        is_active=True,
    )
    db.add(plan)
    db.commit()
    db.refresh(plan)

    tenant = Tenant(
        slug=f"b4-{tag}",
        company_name=f"B4 Courier {tag}",
        plan_id=plan.id,
        is_active=True,
        status="active",
    )
    db.add(tenant)
    db.commit()
    db.refresh(tenant)

    sub = TenantSubscription(
        tenant_id=tenant.id,
        plan_id=plan.id,
        status="active",
    )
    db.add(sub)

    feat = None
    if ai_enabled is not None:
        feat = TenantFeature(
            tenant_id=tenant.id,
            feature_key="ai_agent",
            is_enabled=ai_enabled,
        )
        db.add(feat)

    admin = User(
        tenant_id=tenant.id,
        email=f"b4-admin-{tag}@uniex.in",
        hashed_password=get_password_hash("Password123!"),
        full_name="B4 Tenant Admin",
        role="admin",
        is_active=True,
        is_verified=True,
    )
    db.add(admin)
    db.commit()
    db.refresh(admin)
    return tenant, plan, sub, feat, admin


def _cleanup(db, tenant, plan, sub, feat, admin):
    from app.models.customer_booking import CustomerBookingSession
    db.query(CustomerBookingSession).filter(CustomerBookingSession.tenant_id == tenant.id).delete()
    if feat is not None:
        db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant.id).delete()
    db.delete(admin)
    db.delete(sub)
    db.delete(tenant)
    db.delete(plan)
    db.commit()


def _login_headers(client, email: str, tenant_id: int) -> dict:
    r = client.post("/api/auth/login", json={"email": email, "password": "Password123!"})
    assert r.status_code == 200, r.text
    token = r.json()["access_token"]
    return {"Authorization": f"Bearer {token}", "X-Tenant-ID": str(tenant_id)}


def test_ai_routes_blocked_when_ai_agent_flag_off(client, db):
    """When ai_agent feature flag is off/default-off, public and staff AI routes return 403."""
    tenant, plan, sub, feat, admin = _create_tenant_and_admin(db, ai_enabled=False)
    try:
        pub = client.get("/api/public/tenant/features", headers={"X-Tenant-ID": str(tenant.id)})
        assert pub.status_code == 200
        assert pub.json().get("ai_agent") is False

        # Non-AI booking metadata still works
        assert client.get("/api/booking-assistant/countries").status_code == 200
        assert client.get("/api/booking-assistant/categories", headers={"X-Tenant-ID": str(tenant.id)}).status_code == 200

        # Public-optional AI routes blocked
        public_posts = [
            ("/api/ai/assistant/chat", {"message": "Hi"}),
            ("/api/ai/concierge/message", {"message": "Hi"}),
            ("/api/ai/pricing/quote", {"message": "2kg to USA"}),
            ("/api/ai/leads/qualify", {"message": "Looking to ship"}),
            ("/api/ai/quotations/request", {"message": "Quote for 2kg to UK"}),
            ("/api/ai/support/request", {"message": "Where is my order?"}),
            ("/api/booking-assistant/session", {}),
        ]
        for path, payload in public_posts:
            res = client.post(path, json=payload, headers={"X-Tenant-ID": str(tenant.id)})
            assert res.status_code == 403, f"Expected 403 for {path}, got {res.status_code}: {res.text}"
            assert "FEATURE_DISABLED" in res.text

        res_status = client.get("/api/ai/concierge/status?session_id=s1", headers={"X-Tenant-ID": str(tenant.id)})
        assert res_status.status_code == 403

        # Authenticated AI routes blocked for tenant admin when flag is off
        headers = _login_headers(client, admin.email, tenant.id)
        for method, path, payload in [
            ("GET", "/api/admin-ai/overview", None),
            ("GET", "/api/admin/ai-conversations", None),
            ("GET", "/api/ai/tools/", None),
            ("POST", "/api/ai/ops-concierge/message", {"message": "Pending pickups?"}),
            ("POST", "/api/ai/pickup/message", {"message": "Check pickup"}),
            ("POST", "/api/ai/accounts/message", {"message": "Invoice status"}),
            ("POST", "/api/ai/booking/message", {"message": "Book parcel"}),
            ("POST", "/api/ai/payment/message", {"message": "Wallet balance"}),
        ]:
            resp = client.request(method, path, json=payload, headers=headers)
            assert resp.status_code == 403, f"Expected 403 for {path}, got {resp.status_code}: {resp.text}"
            assert "FEATURE_DISABLED" in resp.text
    finally:
        _cleanup(db, tenant, plan, sub, feat, admin)


def test_ai_routes_allowed_when_ai_agent_flag_on(client, db):
    """When ai_agent feature flag is enabled for the tenant, public and staff AI routes pass the gate."""
    tenant, plan, sub, feat, admin = _create_tenant_and_admin(db, ai_enabled=True)
    try:
        pub = client.get("/api/public/tenant/features", headers={"X-Tenant-ID": str(tenant.id)})
        assert pub.status_code == 200
        assert pub.json().get("ai_agent") is True

        sess_res = client.post(
            "/api/booking-assistant/session",
            json={},
            headers={"X-Tenant-ID": str(tenant.id)},
        )
        assert sess_res.status_code == 200, sess_res.text

        headers = _login_headers(client, admin.email, tenant.id)
        assert client.get("/api/admin-ai/overview", headers=headers).status_code == 200
        assert client.get("/api/admin/ai-conversations", headers=headers).status_code == 200
        assert client.get("/api/ai/tools/", headers=headers).status_code == 200
    finally:
        _cleanup(db, tenant, plan, sub, feat, admin)
