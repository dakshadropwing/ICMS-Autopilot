"""Comprehensive security tests for the superadmin-backend service.

Tests:
1. JWT enforcement — no token → 401; tenant-role token → 403
2. Tenant isolation — wrong tenant_id in URL → 404
3. Tenant status transitions — basic mutations work with a valid superadmin token
4. Audit logging — tenant status change writes an audit log entry
"""
import uuid
import datetime

import pytest
from unittest.mock import patch

# ── Helpers (mirrors conftest exports) ────────────────────────────────────────

from conftest import mint_token, sa_headers, tenant_headers


def _make_tenant(db, *, suffix: str = None, status: str = "active"):
    """Insert a minimal tenant row and return it."""
    from app.models.tenant import Tenant, Plan

    # Ensure a plan exists (tenants optionally reference it)
    plan = db.query(Plan).filter(Plan.code == "test-plan").first()
    if plan is None:
        plan = Plan(name="Test Plan", code="test-plan", price_monthly=0.0,
                    max_users=10, max_shipments_per_month=100)
        db.add(plan)
        db.flush()

    slug = f"tenant-{suffix or uuid.uuid4().hex[:8]}"
    t = db.query(Tenant).filter(Tenant.slug == slug).first()
    if t is None:
        t = Tenant(
            company_name=f"Company {slug}",
            slug=slug,
            status=status,
            is_active=(status in ("active", "trial")),
            plan_id=plan.id,
        )
        db.add(t)
        db.commit()
        db.refresh(t)
    return t


# ── 1. JWT Enforcement ────────────────────────────────────────────────────────

class TestJWTEnforcement:
    """Requests with missing or insufficient tokens must be rejected."""

    def test_no_token_returns_401(self, client):
        r = client.get("/api/superadmin/tenants")
        assert r.status_code == 401

    def test_malformed_bearer_returns_401(self, client):
        r = client.get("/api/superadmin/tenants",
                       headers={"Authorization": "Bearer not.a.real.token"})
        assert r.status_code == 401

    def test_expired_token_returns_401(self, client):
        expired = mint_token(expire_delta_seconds=-1)
        r = client.get("/api/superadmin/tenants",
                       headers={"Authorization": f"Bearer {expired}"})
        assert r.status_code == 401

    def test_tenant_admin_role_returns_403(self, client):
        """A token with role=admin (not superadmin) must get 403."""
        r = client.get("/api/superadmin/tenants",
                       headers=tenant_headers())
        assert r.status_code == 403

    def test_valid_superadmin_token_is_accepted(self, client, db):
        """A token with role=superadmin must pass JWT enforcement."""
        with patch("app.services.monolith_client.get_global_stats", return_value={}):
            r = client.get("/api/superadmin/tenants",
                           headers=sa_headers())
        # Any 2xx means the token was accepted; we only check it's not 401/403
        assert r.status_code not in (401, 403)

    def test_plans_endpoint_requires_superadmin(self, client):
        r = client.get("/api/superadmin/plans")
        assert r.status_code == 401
        r2 = client.get("/api/superadmin/plans", headers=tenant_headers())
        assert r2.status_code == 403


# ── 2. Tenant Isolation ───────────────────────────────────────────────────────

class TestTenantIsolation:
    """Accessing a non-existent tenant must return 404, not leak data."""

    def test_nonexistent_tenant_id_returns_404(self, client):
        r = client.get("/api/superadmin/tenants/999999",
                       headers=sa_headers())
        assert r.status_code == 404

    def test_get_tenant_a_data_succeeds(self, client, db):
        t = _make_tenant(db, suffix="isolation-a")
        with patch("app.services.monolith_client.get_tenant_stats_batch", return_value={str(t.id): {"users_count": 0, "shipments_count": 0}}):
            r = client.get(f"/api/superadmin/tenants/{t.id}",
                           headers=sa_headers())
        assert r.status_code == 200
        body = r.json()
        assert body["id"] == t.id

    def test_get_tenant_b_via_wrong_id_returns_404(self, client, db):
        """Requesting a tenant ID that was never created must return 404."""
        t = _make_tenant(db, suffix="isolation-b")
        wrong_id = t.id + 99999
        r = client.get(f"/api/superadmin/tenants/{wrong_id}",
                       headers=sa_headers())
        assert r.status_code == 404

    def test_status_update_on_wrong_tenant_returns_404(self, client):
        r = client.post("/api/superadmin/tenants/999999/status",
                        json={"status": "suspended"},
                        headers=sa_headers())
        assert r.status_code == 404


# ── 3. Tenant Status Transitions ─────────────────────────────────────────────

class TestTenantStatusTransitions:
    """Basic status mutations work end-to-end for a superadmin."""

    def _create_tenant(self, db, suffix):
        return _make_tenant(db, suffix=suffix, status="active")

    def test_suspend_active_tenant(self, client, db):
        t = self._create_tenant(db, "suspend-me")
        with patch("app.services.superadmin_service._notify_monolith_tenant_sync"):
            r = client.post(f"/api/superadmin/tenants/{t.id}/status",
                            json={"status": "suspended"},
                            headers=sa_headers())
        assert r.status_code == 200
        assert r.json()["status"] == "suspended"

        db.refresh(t)
        assert t.status == "suspended"
        assert t.is_active is False

    def test_reactivate_suspended_tenant(self, client, db):
        t = self._create_tenant(db, "reactivate-me")
        # First suspend
        with patch("app.services.superadmin_service._notify_monolith_tenant_sync"):
            client.post(f"/api/superadmin/tenants/{t.id}/status",
                        json={"status": "suspended"}, headers=sa_headers())
            # Then reactivate
            r = client.post(f"/api/superadmin/tenants/{t.id}/status",
                            json={"status": "active"}, headers=sa_headers())
        assert r.status_code == 200
        assert r.json()["status"] == "active"

        db.refresh(t)
        assert t.is_active is True

    def test_invalid_status_rejected(self, client, db):
        t = self._create_tenant(db, "bad-status")
        r = client.post(f"/api/superadmin/tenants/{t.id}/status",
                        json={"status": "flying-saucer"},
                        headers=sa_headers())
        assert r.status_code == 422


# ── 4. Audit Logging ──────────────────────────────────────────────────────────

class TestAuditLogging:
    """Mutating tenant status must produce an audit log entry."""

    def test_status_change_creates_audit_log(self, client, db):
        from app.models.audit_log import AuditLog

        t = _make_tenant(db, suffix="audit-test")
        before_count = db.query(AuditLog).filter(
            AuditLog.tenant_id == t.id,
            AuditLog.action == "TENANT_STATUS_CHANGED",
        ).count()

        with patch("app.services.superadmin_service._notify_monolith_tenant_sync"):
            r = client.post(f"/api/superadmin/tenants/{t.id}/status",
                            json={"status": "trial"},
                            headers=sa_headers())
        assert r.status_code == 200

        after_count = db.query(AuditLog).filter(
            AuditLog.tenant_id == t.id,
            AuditLog.action == "TENANT_STATUS_CHANGED",
        ).count()
        assert after_count == before_count + 1

    def test_audit_log_captures_old_and_new_status(self, client, db):
        from app.models.audit_log import AuditLog

        t = _make_tenant(db, suffix="audit-values")
        assert t.status == "active"

        with patch("app.services.superadmin_service._notify_monolith_tenant_sync"):
            client.post(f"/api/superadmin/tenants/{t.id}/status",
                        json={"status": "cancelled"},
                        headers=sa_headers())

        log = db.query(AuditLog).filter(
            AuditLog.tenant_id == t.id,
            AuditLog.action == "TENANT_STATUS_CHANGED",
        ).order_by(AuditLog.id.desc()).first()

        assert log is not None
        assert log.old_value == "active"
        assert log.new_value == "cancelled"


# ── 5. SaaS Control Plane Features ──────────────────────────────────────────

class TestSuperAdminControlPlaneFeatures:
    def test_announcements_crud_and_monolith_sync(self, client, db):
        with patch("app.services.monolith_client.sync_announcement") as mock_sync, \
             patch("app.services.monolith_client.delete_announcement_sync") as mock_del:
            mock_sync.return_value = {"status": "synced"}
            mock_del.return_value = {"status": "deleted"}

            # 1. Create announcement
            r = client.post(
                "/api/superadmin/announcements",
                json={
                    "title": "Platform Upgrade Advisory",
                    "message": "Routine DB migration tonight.",
                    "severity": "warning",
                    "is_active": True,
                },
                headers=sa_headers(),
            )
            assert r.status_code == 201
            ann_id = r.json()["id"]
            assert mock_sync.called

            # 2. List announcements
            r_list = client.get("/api/superadmin/announcements", headers=sa_headers())
            assert r_list.status_code == 200
            assert any(a["id"] == ann_id for a in r_list.json())

            # 3. Patch announcement
            r_patch = client.patch(
                f"/api/superadmin/announcements/{ann_id}",
                json={"severity": "critical"},
                headers=sa_headers(),
            )
            assert r_patch.status_code == 200
            assert r_patch.json()["severity"] == "critical"

            # 4. Delete announcement
            r_del = client.delete(f"/api/superadmin/announcements/{ann_id}", headers=sa_headers())
            assert r_del.status_code == 200
            assert mock_del.called

    def test_revoke_tenant_sessions_endpoint(self, client, db):
        t = _make_tenant(db, suffix="revoke-sess")
        with patch("app.services.monolith_client.revoke_tenant_sessions") as mock_revoke:
            mock_revoke.return_value = {"status": "success", "tenant_id": t.id, "revoked_refresh_tokens": 3}
            r = client.post(f"/api/superadmin/tenants/{t.id}/revoke-sessions", headers=sa_headers())
            assert r.status_code == 200
            assert r.json()["revoked_refresh_tokens"] == 3
            mock_revoke.assert_called_once_with(tenant_id=t.id, actor_user_id=1)

    def test_export_tenant_data_endpoint(self, client, db):
        t = _make_tenant(db, suffix="export-data")
        with patch("app.services.monolith_client.export_tenant_data") as mock_export:
            mock_export.return_value = {
                "metadata": {"tenant_id": t.id, "tenant_slug": t.slug},
                "tenant": {"id": t.id},
                "users": [],
            }
            r = client.get(f"/api/superadmin/tenants/{t.id}/export", headers=sa_headers())
            assert r.status_code == 200
            assert r.json()["metadata"]["tenant_id"] == t.id
            mock_export.assert_called_once_with(tenant_id=t.id)
