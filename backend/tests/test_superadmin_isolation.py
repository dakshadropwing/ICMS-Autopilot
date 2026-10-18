"""Security tests focused on the internal service-to-service API.

Tests three properties:
1. Internal endpoints respond 404 (not 401/403) on wrong/missing secret
2. Users from tenant A cannot be listed via tenant B's internal endpoint
3. Impersonation exchange codes are truly single-use (replay fails)
"""
import uuid
import datetime
import pytest

from sqlalchemy import text

from app.core.config import settings

# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------

INTERNAL_SECRET = settings.INTERNAL_SERVICE_SECRET
BAD_SECRET = "not-the-right-secret"


def _internal(client, method: str, path: str, *, secret=INTERNAL_SECRET, **kwargs):
    """Send a request to an /internal/* endpoint with (or without) the secret."""
    headers = kwargs.pop("headers", {})
    if secret is not None:
        headers["X-Internal-Secret"] = secret
    fn = getattr(client, method)
    return fn(path, headers=headers, **kwargs)


def _make_tenant(db, *, tenant_id: int, slug: str):
    from app.models.tenant import Tenant
    t = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if t is None:
        t = Tenant(id=tenant_id, company_name=f"Tenant {tenant_id}", slug=slug,
                   status="active", is_active=True)
        db.add(t)
        db.commit()
    return t


# --------------------------------------------------------------------------
# 1. Wrong X-Internal-Secret → 404 (must not confirm the path exists)
# --------------------------------------------------------------------------

class TestInternalSecretGating:
    def test_missing_secret_returns_404_on_sessions(self, client):
        r = _internal(client, "get", "/internal/sessions", secret=None)
        assert r.status_code == 404

    def test_wrong_secret_returns_404_on_sessions(self, client):
        r = _internal(client, "get", "/internal/sessions", secret=BAD_SECRET)
        assert r.status_code == 404

    def test_missing_secret_returns_404_on_global_stats(self, client):
        r = _internal(client, "get", "/internal/stats/global", secret=None)
        assert r.status_code == 404

    def test_wrong_secret_returns_404_on_tenant_users(self, client, db):
        _make_tenant(db, tenant_id=10, slug="tenant-10")
        r = _internal(client, "get", "/internal/tenants/10/users", secret=BAD_SECRET)
        assert r.status_code == 404

    def test_wrong_secret_on_delete_session_returns_404(self, client):
        r = _internal(client, "delete", "/internal/sessions/9999", secret=BAD_SECRET)
        assert r.status_code == 404


# --------------------------------------------------------------------------
# 2. Cross-tenant user access — tenant B cannot be read via tenant A's ID
# --------------------------------------------------------------------------

class TestCrossTenantUserAccess:
    def test_users_scoped_to_correct_tenant(self, client, make_user, db):
        """Users created in tenant A must not appear under tenant B's listing."""
        _make_tenant(db, tenant_id=101, slug="tenant-101")
        _make_tenant(db, tenant_id=102, slug="tenant-102")

        # Create a user that belongs to tenant 101
        u = make_user(role="admin", email=f"admin-{uuid.uuid4().hex[:6]}@tenant101.com")
        with db.begin_nested():
            db.execute(
                text("UPDATE users SET tenant_id = 101 WHERE id = :uid"),
                {"uid": u["user_id"]},
            )
        db.commit()

        # Listing tenant 102's users must NOT include the tenant-101 user
        r = _internal(client, "get", "/internal/tenants/102/users")
        assert r.status_code == 200
        ids_in_102 = [x["id"] for x in r.json()]
        assert u["user_id"] not in ids_in_102

    def test_users_appear_under_their_own_tenant(self, client, make_user, db):
        _make_tenant(db, tenant_id=103, slug="tenant-103")

        u = make_user(role="admin", email=f"admin-{uuid.uuid4().hex[:6]}@tenant103.com")
        with db.begin_nested():
            db.execute(
                text("UPDATE users SET tenant_id = 103 WHERE id = :uid"),
                {"uid": u["user_id"]},
            )
        db.commit()

        r = _internal(client, "get", "/internal/tenants/103/users")
        assert r.status_code == 200
        ids_in_103 = [x["id"] for x in r.json()]
        assert u["user_id"] in ids_in_103


# --------------------------------------------------------------------------
# 3. Impersonation replay — redeeming the same exchange code twice must fail
# --------------------------------------------------------------------------

class TestImpersonationReplay:
    def _setup_tenant_with_admin(self, db, make_user, tenant_id: int, slug: str):
        _make_tenant(db, tenant_id=tenant_id, slug=slug)
        u = make_user(role="admin", email=f"admin-{uuid.uuid4().hex[:6]}@{slug}.com")
        with db.begin_nested():
            db.execute(
                text("UPDATE users SET tenant_id = :tid WHERE id = :uid"),
                {"tid": tenant_id, "uid": u["user_id"]},
            )
        db.commit()
        return u

    def test_impersonate_exchange_code_is_single_use(self, client, make_user, db):
        self._setup_tenant_with_admin(db, make_user, tenant_id=200, slug="tenant-200")

        # Obtain an exchange code through the internal impersonation endpoint
        r = _internal(client, "post", "/internal/impersonate", json={
            "tenant_id": 200,
            "tenant_name": "Tenant 200",
            "superadmin_email": "sa@example.com",
        })
        assert r.status_code == 200, r.text
        code = r.json()["exchange_code"]
        assert code

        # First redemption via the public auth endpoint — must succeed
        r1 = client.post("/api/auth/impersonation/redeem", json={"code": code})
        assert r1.status_code == 200, r1.text
        assert "access_token" in r1.json()

        # Second redemption of the same code — must fail (400)
        r2 = client.post("/api/auth/impersonation/redeem", json={"code": code})
        assert r2.status_code == 400

    def test_expired_impersonation_code_is_rejected(self, client, make_user, db):
        self._setup_tenant_with_admin(db, make_user, tenant_id=201, slug="tenant-201")

        r = _internal(client, "post", "/internal/impersonate", json={
            "tenant_id": 201,
            "tenant_name": "Tenant 201",
            "superadmin_email": "sa@example.com",
        })
        assert r.status_code == 200, r.text
        code = r.json()["exchange_code"]

        # Artificially expire it by moving expires_at to the past
        from app.models.impersonation import ImpersonationCode
        obj = db.query(ImpersonationCode).filter(ImpersonationCode.code == code).first()
        assert obj is not None
        obj.expires_at = datetime.datetime.utcnow() - datetime.timedelta(seconds=1)
        db.commit()

        r2 = client.post("/api/auth/impersonation/redeem", json={"code": code})
        assert r2.status_code == 400

    def test_wrong_code_is_rejected(self, client):
        r = client.post("/api/auth/impersonation/redeem", json={"code": "nonexistent" * 4})
        assert r.status_code == 400


# --------------------------------------------------------------------------
# 4. Session revocation also invalidates refresh tokens
# --------------------------------------------------------------------------

class TestSessionRevocationInvalidatesRefreshTokens:
    def test_revoked_session_refresh_tokens_are_invalidated(self, client, make_user, db):
        from app.models.superadmin import SuperAdminSession
        from app.models.refresh_token import RefreshToken

        # Create a superadmin user
        u = make_user(role="superadmin", email=f"sa-{uuid.uuid4().hex[:6]}@example.com")

        # Insert a fake SuperAdminSession for that user
        session = SuperAdminSession(
            user_id=u["user_id"],
            user_email=u["email"],
            ip_address="127.0.0.1",
        )
        db.add(session)
        db.flush()
        session_id = session.id

        # Insert a fake active RefreshToken for the same user
        import hashlib
        fake_token = "fake-token-" + uuid.uuid4().hex
        token_hash = hashlib.sha256(fake_token.encode()).hexdigest()
        rt = RefreshToken(
            user_id=u["user_id"],
            token_hash=token_hash,
            expires_at=datetime.datetime.utcnow() + datetime.timedelta(days=7),
        )
        db.add(rt)
        db.commit()

        assert rt.revoked_at is None  # starts active

        # Revoke the session via the internal endpoint
        r = _internal(client, "delete", f"/internal/sessions/{session_id}")
        assert r.status_code == 200

        db.refresh(rt)
        assert rt.revoked_at is not None, "refresh token must be revoked when session is revoked"

    def test_tenant_sync_plan_and_subscription(self, client, db):
        from app.models.tenant import Tenant, Plan, TenantSubscription
        t_id = 9876
        r = _internal(client, "post", "/internal/tenant-sync", json={
            "tenant_id": t_id,
            "company_name": "Test Sync Co",
            "slug": "test-sync-co",
            "status": "active",
            "plan_id": 99,
            "plan_name": "Enterprise Plus",
            "plan_code": "enterprise-plus",
            "plan_price_monthly": 15000.0,
            "subscription_ends_at": (datetime.datetime.utcnow() + datetime.timedelta(days=90)).isoformat(),
        })
        assert r.status_code == 200

        sub = db.query(TenantSubscription).filter(TenantSubscription.tenant_id == t_id).first()
        assert sub is not None
        assert sub.plan_id == 99
        assert sub.status == "active"
        assert sub.amount == 15000.0

    def test_tenant_integration_override_sync(self, client, db):
        from app.models.tenant import TenantIntegrationOverride
        t_id = 9876
        r = _internal(client, "post", f"/internal/tenants/{t_id}/integrations/razorpay", json={
            "is_enabled": True,
            "environment": "production",
            "credentials_json": '{"api_key": "rzp_live_123", "api_secret": "sec_456"}',
        })
        assert r.status_code == 200

        override = db.query(TenantIntegrationOverride).filter(
            TenantIntegrationOverride.tenant_id == t_id,
            TenantIntegrationOverride.provider_code == "razorpay",
        ).first()
        assert override is not None
        assert override.is_enabled is True
        assert override.environment == "production"
        assert "rzp_live_123" in override.credentials_json

        # Test delete
        r_del = _internal(client, "delete", f"/internal/tenants/{t_id}/integrations/razorpay")
        assert r_del.status_code == 200
        override_after = db.query(TenantIntegrationOverride).filter(
            TenantIntegrationOverride.tenant_id == t_id,
            TenantIntegrationOverride.provider_code == "razorpay",
        ).first()
        assert override_after is None

    def test_tenant_sync_rate_limit_rpm(self, client, db):
        from app.models.tenant import Tenant
        t_id = 9877
        r = _internal(client, "post", "/internal/tenant-sync", json={
            "tenant_id": t_id,
            "company_name": "Rate Limited Tenant",
            "slug": "rate-limited-tenant",
            "status": "active",
            "rate_limit_rpm": 250,
        })
        assert r.status_code == 200

        t = db.query(Tenant).filter(Tenant.id == t_id).first()
        assert t is not None
        assert t.rate_limit_rpm == 250

    def test_tenant_mass_session_revocation(self, client, db):
        from app.models.tenant import Tenant
        from app.models.user import User
        from app.models.refresh_token import RefreshToken
        import hashlib

        t_id = 9878
        _make_tenant(db, tenant_id=t_id, slug="revoke-test-tenant")

        # Create two users and active refresh tokens for this tenant
        u1 = User(email="u1@revoke.test", hashed_password="pw", role="staff", tenant_id=t_id, is_active=True)
        u2 = User(email="u2@revoke.test", hashed_password="pw", role="customer", tenant_id=t_id, is_active=True)
        db.add_all([u1, u2])
        db.commit()

        rt1 = RefreshToken(user_id=u1.id, token_hash=hashlib.sha256(b"tok1").hexdigest(), expires_at=datetime.datetime.utcnow() + datetime.timedelta(days=1))
        rt2 = RefreshToken(user_id=u2.id, token_hash=hashlib.sha256(b"tok2").hexdigest(), expires_at=datetime.datetime.utcnow() + datetime.timedelta(days=1))
        db.add_all([rt1, rt2])
        db.commit()

        assert rt1.revoked_at is None
        assert rt2.revoked_at is None

        # Revoke all sessions for this tenant
        r = _internal(client, "post", f"/internal/tenants/{t_id}/revoke-sessions?actor_user_id=1")
        assert r.status_code == 200
        data = r.json()
        assert data["status"] == "success"
        assert data["tenant_id"] == t_id
        assert data["revoked_refresh_tokens"] >= 2

        db.refresh(rt1)
        db.refresh(rt2)
        assert rt1.revoked_at is not None
        assert rt2.revoked_at is not None

    def test_tenant_data_export_gdpr(self, client, db):
        t_id = 9879
        _make_tenant(db, tenant_id=t_id, slug="gdpr-export-tenant")

        r = _internal(client, "get", f"/internal/tenants/{t_id}/export")
        assert r.status_code == 200
        bundle = r.json()

        assert "metadata" in bundle
        assert bundle["metadata"]["tenant_id"] == t_id
        assert bundle["metadata"]["tenant_slug"] == "gdpr-export-tenant"
        assert "tenant" in bundle
        assert "users" in bundle
        assert "shipments" in bundle
        assert "invoices" in bundle
        assert "claims" in bundle
        assert "audit_trail" in bundle

        # Sensitive password hash must never be exported
        for user in bundle["users"]:
            assert "hashed_password" not in user
            assert "password" not in user

    def test_announcements_sync_and_active_api(self, client, db):
        # 1. Sync an announcement via internal endpoint
        ann_id = 9991
        r_sync = _internal(client, "post", "/internal/announcements/sync", json={
            "id": ann_id,
            "title": "Scheduled API Gateway Maintenance",
            "message": "Routine maintenance is scheduled between 02:00 and 03:00 UTC.",
            "severity": "maintenance",
            "is_active": True,
            "is_dismissible": True,
            "link_url": "https://status.example.com",
            "link_label": "Status Page",
        })
        assert r_sync.status_code == 200

        # 2. Fetch active announcements from public/tenant endpoint
        r_get = client.get("/api/announcements/active")
        assert r_get.status_code == 200
        items = r_get.json()
        matched = [a for a in items if a["id"] == ann_id]
        assert len(matched) == 1
        assert matched[0]["title"] == "Scheduled API Gateway Maintenance"
        assert matched[0]["severity"] == "maintenance"
        assert matched[0]["link_url"] == "https://status.example.com"

        # 3. Clean up announcement via internal delete
        r_del = _internal(client, "delete", f"/internal/announcements/{ann_id}")
        assert r_del.status_code == 200

        # Verify it is no longer returned
        r_after = client.get("/api/announcements/active")
        assert not any(a["id"] == ann_id for a in r_after.json())

