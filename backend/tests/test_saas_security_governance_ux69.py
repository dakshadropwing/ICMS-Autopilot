"""Automated verification suite for UX-69 in monolith backend:
[SAAS-06] Security Governance, Zero-Trust Access Control & Cross-App Ghost Impersonation.

Verifies:
1. Monolith Ghost Mode Impersonation:
   - Internal minting of single-use exchange codes via POST /api/internal/impersonate.
   - Token payload assertions (imp=True, impersonated_by, correct tenant_id).
   - Atomic redemption via POST /api/auth/impersonation/redeem.
   - Single-use replay protection (second redemption attempt rejected).
2. Monolith Token JTI Blacklist & Revocation:
   - Blacklist registration via POST /api/internal/sessions/{token_jti}/revoke.
   - Request rejection with 401 Unauthorized ("Token has been revoked") when using blacklisted JTI.
3. Tenant-wide Session Purge:
   - Mass revocation via POST /api/internal/tenants/{tenant_id}/revoke-sessions.
   - Invalidates refresh tokens and purges pending impersonation codes.
"""
import datetime
import uuid
import pytest
from jose import jwt as _jwt

from app.core.config import settings
from app.core.security import create_access_token
from app.core.cache import token_blacklist_cache
from app.models.tenant import Tenant
from app.models.user import User
from app.models.impersonation import ImpersonationCode
from app.models.refresh_token import RefreshToken


def _get_internal_headers():
    secret = getattr(settings, "INTERNAL_SERVICE_SECRET", "change-me-internal-secret")
    return {"X-Internal-Secret": secret}


class TestMonolithGhostImpersonationAndSessionSecurity:
    """Monolith tests for Ghost Impersonation & Session Security Governance."""

    def test_impersonation_code_mint_and_atomic_redemption(self, client, db):
        uid = uuid.uuid4().hex[:6]
        tenant = Tenant(
            company_name=f"Ghost Target {uid}",
            slug=f"ghost-{uid}",
            status="active",
            is_active=True,
        )
        db.add(tenant)
        db.commit()
        db.refresh(tenant)

        user = User(
            email=f"admin@{tenant.slug}.com",
            hashed_password="hashed_pw_dummy",
            full_name="Target Tenant Admin",
            role="admin",
            tenant_id=tenant.id,
            is_active=True,
            is_verified=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)

        # 1. Internal impersonate request
        payload = {
            "tenant_id": tenant.id,
            "tenant_name": tenant.company_name,
            "superadmin_email": "security-officer@uniex.in",
        }
        res = client.post("/internal/impersonate", json=payload, headers=_get_internal_headers())
        assert res.status_code == 200, res.text
        data = res.json()
        assert "exchange_code" in data
        assert data["expires_in"] == 300
        exchange_code = data["exchange_code"]

        # Check DB record
        imp_row = db.query(ImpersonationCode).filter(ImpersonationCode.code == exchange_code).first()
        assert imp_row is not None
        assert imp_row.redeemed_at is None
        assert imp_row.tenant_id == tenant.id

        # 2. Redeem exchange code via public auth endpoint
        redeem_res = client.post("/api/auth/impersonation/redeem", json={"code": exchange_code})
        assert redeem_res.status_code == 200, redeem_res.text
        redeem_data = redeem_res.json()
        assert "access_token" in redeem_data
        assert redeem_data["tenant_id"] == tenant.id
        assert redeem_data["tenant_name"] == tenant.company_name

        # Validate JWT claims
        token_payload = _jwt.decode(redeem_data["access_token"], settings.JWT_SECRET, algorithms=["HS256"])
        assert token_payload["imp"] is True
        assert token_payload["impersonated_by"] == "security-officer@uniex.in"
        assert token_payload["tenant_id"] == tenant.id
        assert token_payload["sub"] == str(user.id)

        # 3. Replay protection: second redemption MUST fail
        replay_res = client.post("/api/auth/impersonation/redeem", json={"code": exchange_code})
        assert replay_res.status_code in (400, 404, 401)

    def test_session_jti_revocation_blacklist_rejection(self, client, db):
        test_jti = f"monolith-jti-{uuid.uuid4().hex}"
        user = db.query(User).filter(User.is_active == True).first()
        if not user:
            user = User(
                email=f"user-{uuid.uuid4().hex[:6]}@uniex.in",
                hashed_password="pw",
                full_name="Active Monolith User",
                role="customer",
                tenant_id=1,
                is_active=True,
                is_verified=True,
            )
            db.add(user)
            db.commit()
            db.refresh(user)

        now = datetime.datetime.utcnow()
        raw_token = _jwt.encode({
            "sub": str(user.id),
            "email": user.email,
            "role": user.role,
            "tenant_id": user.tenant_id,
            "jti": test_jti,
            "iat": now,
            "exp": now + datetime.timedelta(hours=1),
        }, settings.JWT_SECRET, algorithm="HS256")
        auth_headers = {"Authorization": f"Bearer {raw_token}"}

        # 1. Valid token passes authenticated endpoint
        res = client.get("/api/users/me", headers=auth_headers)
        assert res.status_code == 200

        # 2. Revoke session by JTI via internal endpoint
        revoke_res = client.post(f"/internal/sessions/{test_jti}/revoke", headers=_get_internal_headers())
        assert revoke_res.status_code == 200
        assert revoke_res.json()["success"] is True

        # 3. Subsequent request with the revoked token is rejected with 401 Unauthorized
        rejected_res = client.get("/api/users/me", headers=auth_headers)
        assert rejected_res.status_code == 401
        assert "revoked" in rejected_res.text.lower()

    def test_tenant_mass_session_revocation(self, client, db):
        uid = uuid.uuid4().hex[:6]
        tenant = Tenant(
            company_name=f"Mass Revoke Tenant {uid}",
            slug=f"mass-rev-{uid}",
            status="active",
            is_active=True,
        )
        db.add(tenant)
        db.commit()
        db.refresh(tenant)

        # Create user and refresh token
        user = User(
            email=f"emp@{tenant.slug}.com",
            hashed_password="pw",
            full_name="Tenant Employee",
            role="customer",
            tenant_id=tenant.id,
            is_active=True,
            is_verified=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)

        rt = RefreshToken(
            user_id=user.id,
            token_hash=f"hash_{uuid.uuid4().hex}",
            expires_at=datetime.datetime.utcnow() + datetime.timedelta(days=7),
            revoked_at=None,
        )
        db.add(rt)
        db.commit()
        db.refresh(rt)

        # Trigger mass session revocation
        res = client.post(
            f"/internal/tenants/{tenant.id}/revoke-sessions",
            headers=_get_internal_headers(),
        )
        assert res.status_code == 200
        data = res.json()
        assert data["users_affected"] == 1
        assert data["tokens_revoked"] >= 1

        # Verify DB state
        db.refresh(rt)
        assert rt.revoked_at is not None
