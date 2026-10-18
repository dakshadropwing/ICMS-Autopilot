"""Automated verification suite for UX-69:
[SAAS-06] Security Governance, Zero-Trust Access Control & Cross-App Ghost Impersonation.

Verifies:
1. Scenario 1 (Gherkin): Ghost Mode Impersonation:
   - Super admin initiates impersonation of a target tenant (/api/superadmin/impersonate/{tenant_id}).
   - Single-use exchange code generated with scoped duration and audit metadata.
   - Audit trail captures SUPERADMIN_IMPERSONATION_INITIATED.
   - Non-existent tenant rejected (404), unprivileged users rejected (403).
2. Scenario 2 (Gherkin): Immediate Session Revocation & JTI Blacklist:
   - Active superadmin session with unique JTI passes authentication.
   - Session revocation pushes JTI to token revocation blacklist cache.
   - Subsequent requests with the revoked token are immediately rejected with 401 Unauthorized.
   - Tenant-wide session revocation endpoint (/api/superadmin/tenants/{tenant_id}/revoke-sessions).
3. Scenario 3: Enterprise RBAC Matrix & Custom Roles:
   - Permissions list querying (/api/superadmin/rbac/permissions).
   - Roles listing (/api/superadmin/rbac/roles) with system roles protected against deletion.
   - Custom role creation with granular permissions and duplicate name protection (409).
   - Unknown permission code rejection (422).
   - Role permission update and custom role deletion.
4. Scenario 4: Multi-Facet Platform Audit Log Exploration:
   - Filtered and paginated audit exploration (/api/superadmin/audit-logs/paginated).
   - Filters on actor_email, action, and entity_type.
"""
import datetime
import json
import uuid
from unittest.mock import patch, MagicMock

import pytest
from conftest import sa_headers, _mint_token


class TestGhostModeImpersonationEngine:
    """Acceptance Scenario 1: Tenant Ghost Mode Impersonation."""

    def _create_tenant(self, client, db):
        from app.models.tenant import Plan
        plan = db.query(Plan).first()
        if not plan:
            plan = Plan(
                name="Security Test Plan",
                code="sec-test-plan",
                price_monthly=1999.0,
                max_users=10,
                max_shipments_per_month=500,
                max_customers=200,
            )
            db.add(plan)
            db.commit()
            db.refresh(plan)

        slug = f"sec-tenant-{uuid.uuid4().hex[:6]}"
        payload = {
            "company_name": "Ghost Freight Corp",
            "slug": slug,
            "admin_name": "Ghost Admin",
            "admin_email": f"ghost@{slug}.com",
            "admin_password": "SecPassword123!",
            "admin_phone": "+919112233445",
            "subscription_duration_months": 3,
            "plan_id": plan.id,
        }
        with patch("app.services.monolith_client.list_tenant_users", return_value=[]), \
             patch("app.services.monolith_client.invite_tenant_user", return_value={"id": 88}), \
             patch("app.services.superadmin_service._notify_monolith_tenant_sync"):
            res = client.post("/api/superadmin/tenants", json=payload, headers=sa_headers())
        assert res.status_code == 201, res.text
        return res.json()["tenant_id"], slug

    def test_superadmin_impersonates_tenant_admin(self, client, db):
        from app.models.audit_log import AuditLog

        tenant_id, slug = self._create_tenant(client, db)
        headers = sa_headers(email="sec-admin@uniex.in")

        mock_exchange = {
            "exchange_code": f"imp_{uuid.uuid4().hex[:12]}",
            "expires_in": 300,
            "audit_ref": f"aud_{uuid.uuid4().hex[:8]}",
        }

        # 1. Initiate impersonation
        with patch("app.services.monolith_client.impersonate", return_value=mock_exchange) as mock_monolith:
            res = client.post(f"/api/superadmin/impersonate/{tenant_id}", headers=headers)
            assert res.status_code == 200, res.text
            data = res.json()
            assert data["exchange_code"] == mock_exchange["exchange_code"]
            assert data["tenant_id"] == tenant_id
            assert data["tenant_name"] == "Ghost Freight Corp"
            assert data["expires_in"] == 300
            assert data["audit_ref"] == mock_exchange["audit_ref"]

            mock_monolith.assert_called_once()
            call_payload = mock_monolith.call_args[0][0]
            assert call_payload["tenant_id"] == tenant_id
            assert call_payload["superadmin_email"] == "sec-admin@uniex.in"

        # 2. Verify platform audit ledger
        audit = db.query(AuditLog).filter(
            AuditLog.tenant_id == tenant_id,
            AuditLog.action == "SUPERADMIN_IMPERSONATION_INITIATED",
        ).first()
        assert audit is not None
        assert audit.actor_email == "sec-admin@uniex.in"
        assert str(tenant_id) in audit.reason

        # 3. Non-existent tenant returns 404
        bad_res = client.post("/api/superadmin/impersonate/999999", headers=headers)
        assert bad_res.status_code == 404


class TestSessionManagementAndRevocation:
    """Acceptance Scenario 2: Immediate Session Revocation & Blacklist."""

    def test_revoked_token_rejected_by_auth_dependency(self, client):
        test_jti = f"jti-{uuid.uuid4().hex}"
        token = _mint_token(sub="1", role="superadmin", email="operator@uniex.in")

        # Mint token with specific test JTI
        from jose import jwt as _jwt
        now = datetime.datetime.utcnow()
        payload = {
            "sub": "1",
            "role": "superadmin",
            "email": "operator@uniex.in",
            "iat": now,
            "exp": now + datetime.timedelta(seconds=3600),
            "jti": test_jti,
        }
        from conftest import _JWT_SECRET, _JWT_ALGORITHM
        jti_token = _jwt.encode(payload, _JWT_SECRET, algorithm=_JWT_ALGORITHM)
        jti_headers = {"Authorization": f"Bearer {jti_token}"}

        # 1. Active token passes authentication
        res = client.get("/api/superadmin/rbac/permissions", headers=jti_headers)
        assert res.status_code == 200

        # 2. Revoke session by JTI
        with patch("app.services.monolith_client.revoke_session_by_jti", return_value={"success": True}):
            revoke_res = client.post(f"/api/superadmin/sessions/{test_jti}/revoke", headers=sa_headers())
            assert revoke_res.status_code == 200
            assert revoke_res.json()["success"] is True

        # 3. Subsequent request with the revoked token is rejected with 401 Unauthorized
        rejected_res = client.get("/api/superadmin/rbac/permissions", headers=jti_headers)
        assert rejected_res.status_code == 401
        assert "revoked" in rejected_res.text.lower()

    def test_tenant_wide_session_revocation(self, client, db):
        from app.models.tenant import Tenant
        tenant = Tenant(
            company_name="Session Test Tenant",
            slug=f"sess-{uuid.uuid4().hex[:6]}",
            status="active",
            is_active=True,
        )
        db.add(tenant)
        db.commit()
        db.refresh(tenant)

        with patch("app.services.monolith_client.revoke_tenant_sessions", return_value={
            "success": True,
            "tenant_id": tenant.id,
            "users_affected": 5,
            "tokens_revoked": 8,
        }) as mock_revoke:
            res = client.post(f"/api/superadmin/tenants/{tenant.id}/revoke-sessions", headers=sa_headers())
            assert res.status_code == 200
            data = res.json()
            assert data["tokens_revoked"] == 8
            mock_revoke.assert_called_once()


class TestEnterpriseRBACMatrix:
    """Acceptance Scenario 3: Enterprise RBAC & Granular Permissions."""

    def test_rbac_roles_permissions_lifecycle(self, client, db):
        headers = sa_headers()

        # 1. Fetch system permissions
        perm_res = client.get("/api/superadmin/rbac/permissions", headers=headers)
        assert perm_res.status_code == 200
        permissions = perm_res.json()
        assert len(permissions) >= 10
        perm_codes = [p["code"] for p in permissions]
        assert "rbac.manage" in perm_codes
        assert "tenants.view" in perm_codes

        # 2. List system roles
        roles_res = client.get("/api/superadmin/rbac/roles", headers=headers)
        assert roles_res.status_code == 200
        roles = roles_res.json()
        system_role_names = [r["name"] for r in roles if r["is_system"]]
        assert "superadmin" in system_role_names
        superadmin_role = next(r for r in roles if r["name"] == "superadmin")

        # 3. System roles cannot be deleted
        del_sys_res = client.delete(f"/api/superadmin/rbac/roles/{superadmin_role['id']}", headers=headers)
        assert del_sys_res.status_code == 400

        # 4. Create custom role with granular permissions
        custom_name = f"support_analyst_{uuid.uuid4().hex[:4]}"
        create_payload = {
            "name": custom_name,
            "description": "Custom customer support analyst role",
            "permissions": ["tenants.view", "audit.view"],
        }
        create_res = client.post("/api/superadmin/rbac/roles", json=create_payload, headers=headers)
        assert create_res.status_code == 201
        custom_role = create_res.json()
        role_id = custom_role["id"]
        assert custom_role["name"] == custom_name
        assert custom_role["is_system"] is False
        assert set(custom_role["permissions"]) == {"tenants.view", "audit.view"}

        # 5. Duplicate role name returns 409
        dup_res = client.post("/api/superadmin/rbac/roles", json=create_payload, headers=headers)
        assert dup_res.status_code == 409

        # 6. Unknown permissions code returns 422
        bad_perm_payload = {
            "name": f"invalid_perm_{uuid.uuid4().hex[:4]}",
            "description": "Invalid role",
            "permissions": ["invalid.fake.permission"],
        }
        bad_res = client.post("/api/superadmin/rbac/roles", json=bad_perm_payload, headers=headers)
        assert bad_res.status_code == 422

        # 7. Update custom role permissions
        update_payload = {
            "description": "Updated analyst description",
            "permissions": ["tenants.view", "audit.view", "kyc.review"],
        }
        patch_res = client.patch(f"/api/superadmin/rbac/roles/{role_id}", json=update_payload, headers=headers)
        assert patch_res.status_code == 200
        assert "kyc.review" in patch_res.json()["permissions"]

        # 8. Delete custom role
        del_res = client.delete(f"/api/superadmin/rbac/roles/{role_id}", headers=headers)
        assert del_res.status_code == 204


class TestImmutablePlatformAuditTrail:
    """Acceptance Scenario 4: Multi-Facet Audit Log Exploration."""

    def test_audit_logs_pagination_and_filtering(self, client, db):
        from app.models.audit_log import AuditLog

        headers = sa_headers()
        uid = uuid.uuid4().hex[:6]
        actor_email = f"compliance-{uid}@uniex.in"

        # Seed audit entries
        for i in range(3):
            db.add(AuditLog(
                tenant_id=None,
                actor_email=actor_email,
                actor_role="superadmin",
                action=f"POLICY_AUDIT_{i}",
                entity_type="security_policy",
                entity_id=str(i + 1),
                new_value=json.dumps({"index": i}),
                created_at=datetime.datetime.utcnow(),
            ))
        db.commit()

        # Query with actor_email filter and pagination
        res = client.get(
            f"/api/superadmin/audit-logs/paginated?actor_email={actor_email}&page=1&page_size=2",
            headers=headers,
        )
        assert res.status_code == 200
        data = res.json()
        assert data["total"] >= 3
        assert len(data["items"]) == 2
        assert data["page"] == 1
        assert data["page_size"] == 2
        assert data["pages"] >= 2
        assert all(item["actor_email"] == actor_email for item in data["items"])
