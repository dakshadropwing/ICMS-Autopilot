"""Regression coverage for authenticated tenant context versus caller headers."""

import uuid

import pytest
from fastapi import HTTPException
from starlette.requests import Request

from app.core.deps import get_tenant_id, resolve_tenant_for_authentication
from app.core.security import get_password_hash
from app.schemas.auth import LoginRequest
from app.services.auth_service import login_user
from app.models.tenant import Tenant, TenantDomain
from app.models.user import User


def test_authenticated_tenant_context_ignores_spoofed_tenant_headers_and_domains(db):
    suffix = uuid.uuid4().hex[:10]
    tenant_a = Tenant(company_name=f"Audit A {suffix}", slug=f"audit-a-{suffix}", status="active", is_active=True)
    tenant_b = Tenant(company_name=f"Audit B {suffix}", slug=f"audit-b-{suffix}", status="active", is_active=True)
    db.add_all([tenant_a, tenant_b])
    db.flush()
    db.add_all([
        TenantDomain(tenant_id=tenant_a.id, domain=f"a-{suffix}.audit.test", is_primary=True),
        TenantDomain(tenant_id=tenant_b.id, domain=f"b-{suffix}.audit.test", is_primary=True),
    ])
    user_b = User(
        email=f"audit-b-{suffix}@example.test",
        hashed_password=get_password_hash("AuditOnly-Password-123!"),
        full_name="Tenant B audit user",
        role="admin",
        tenant_id=tenant_b.id,
        is_active=True,
        is_verified=True,
    )
    db.add(user_b)
    db.commit()

    # Authenticated tenant dependencies derive scope from the database user.
    assert get_tenant_id(
        current_user=user_b,
        x_tenant_id=str(tenant_a.id),
        x_tenant_slug=tenant_a.slug,
    ) == tenant_b.id


def test_tenant_login_rejects_spoofed_tenant_header_when_request_domain_maps_elsewhere(db):
    """The mapped domain must win over a spoofed X-Tenant-ID on the login request."""
    suffix = uuid.uuid4().hex[:10]
    tenant_a = Tenant(company_name=f"Login A {suffix}", slug=f"login-a-{suffix}", status="active", is_active=True)
    tenant_b = Tenant(company_name=f"Login B {suffix}", slug=f"login-b-{suffix}", status="active", is_active=True)
    db.add_all([tenant_a, tenant_b])
    db.flush()
    db.add(TenantDomain(tenant_id=tenant_a.id, domain=f"login-a-{suffix}.audit.test", is_primary=True))
    user_b = User(
        email=f"login-b-{suffix}@example.com",
        hashed_password=get_password_hash("AuditOnly-Password-123!"),
        full_name="Tenant B login audit user",
        role="admin",
        tenant_id=tenant_b.id,
        is_active=True,
        is_verified=True,
    )
    db.add(user_b)
    db.commit()

    request = Request({
        "type": "http",
        "method": "POST",
        "path": "/api/auth/login",
        "headers": [
            (b"host", f"login-a-{suffix}.audit.test".encode()),
            (b"x-tenant-id", str(tenant_b.id).encode()),
            (b"x-tenant-slug", tenant_b.slug.encode()),
            (b"origin", f"https://login-b-{suffix}.audit.test".encode()),
        ],
        "query_string": b"",
        "server": ("testserver", 80),
        "client": ("127.0.0.1", 12345),
        "scheme": "http",
    })
    request_tenant_id = resolve_tenant_for_authentication(request, db)
    assert request_tenant_id == tenant_a.id

    with pytest.raises(HTTPException) as exc:
        login_user(
            db,
            LoginRequest(email=user_b.email, password="AuditOnly-Password-123!"),
            request_tenant_id=request_tenant_id,
        )

    assert exc.value.status_code == 401
