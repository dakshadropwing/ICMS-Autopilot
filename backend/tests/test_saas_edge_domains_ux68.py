"""Automated verification suite for UX-68 edge virtual host routing:
[SAAS-05] Master Data Synchronization, Geofenced Routing & White-Label Custom Domains Engine.

Verifies:
1. `resolve_tenant_from_request` resolution from Host header matching custom domain.
2. Port stripping on custom domain host headers (e.g. Host: cargo.tenant.com:8080).
3. In-memory caching via `tenant_cache` with TTL (avoids repeated DB lookups).
4. Origin header parsing and resolution.
5. Strict zero-trust domain protection: unknown or unregistered domains return None,
   NEVER falling back to tenant 1 to prevent cross-tenant data leaks.
6. X-Tenant-ID and X-Tenant-Slug priority headers.
"""
import uuid
from unittest.mock import MagicMock
import pytest
from starlette.requests import Request

from app.core.deps import resolve_tenant_from_request
from app.core.cache import tenant_cache
from app.models.tenant import Tenant, TenantDomain


def _make_mock_request(headers=None, query_params=None):
    raw_headers = []
    if headers:
        for k, v in headers.items():
            raw_headers.append((k.lower().encode("latin1"), v.encode("latin1")))

    scope = {
        "type": "http",
        "method": "GET",
        "path": "/api/test",
        "headers": raw_headers,
        "query_string": b"",
    }
    req = Request(scope)
    if query_params:
        req._query_params = query_params
    return req


class TestEdgeVirtualHostRouting:
    """Verifies edge virtual host tenant resolution in the monolith."""

    def test_custom_domain_host_resolution_and_caching(self, db):
        uid = uuid.uuid4().hex[:6]
        custom_domain = f"portal-{uid}.freightgroup.com"

        tenant = Tenant(
            company_name=f"Freight Group {uid}",
            slug=f"freight-{uid}",
            status="active",
            is_active=True,
        )
        db.add(tenant)
        db.commit()
        db.refresh(tenant)

        domain_row = TenantDomain(
            tenant_id=tenant.id,
            domain=custom_domain,
            is_primary=True,
            is_verified=True,
            ssl_status="active",
        )
        db.add(domain_row)
        db.commit()

        # Invalidate cache for domain
        tenant_cache.delete(f"domain:{custom_domain}")

        # 1. Resolve from Host header
        req = _make_mock_request(headers={"host": custom_domain})
        resolved_id = resolve_tenant_from_request(req, db)
        assert resolved_id == tenant.id

        # 2. Verify cache is populated
        cached_id = tenant_cache.get(f"domain:{custom_domain}")
        assert cached_id == tenant.id

        # 3. Port stripping on Host header (e.g. custom port reverse proxy)
        req_with_port = _make_mock_request(headers={"host": f"{custom_domain}:8443"})
        resolved_with_port = resolve_tenant_from_request(req_with_port, db)
        assert resolved_with_port == tenant.id

        # 4. Resolve from Origin header
        origin_domain = f"sub-{uid}.freightgroup.com"
        origin_row = TenantDomain(
            tenant_id=tenant.id,
            domain=origin_domain,
            is_primary=False,
            is_verified=True,
            ssl_status="active",
        )
        db.add(origin_row)
        db.commit()

        tenant_cache.delete(f"domain:{origin_domain}")
        req_origin = _make_mock_request(headers={"origin": f"https://{origin_domain}:443"})
        resolved_origin = resolve_tenant_from_request(req_origin, db)
        assert resolved_origin == tenant.id

    def test_unknown_domain_returns_none_no_default_fallback(self, db):
        """Security guard: unknown domains MUST return None, NEVER tenant 1."""
        unknown_domain = f"unknown-unregistered-{uuid.uuid4().hex[:8]}.com"
        tenant_cache.delete(f"domain:{unknown_domain}")

        req = _make_mock_request(headers={"host": unknown_domain})
        resolved = resolve_tenant_from_request(req, db)
        assert resolved is None, f"Expected None for unknown domain {unknown_domain}, got {resolved}"

    def test_header_overrides_x_tenant_id_and_slug(self, db):
        uid = uuid.uuid4().hex[:6]
        tenant = Tenant(
            company_name=f"Header Tenant {uid}",
            slug=f"header-tenant-{uid}",
            status="active",
            is_active=True,
        )
        db.add(tenant)
        db.commit()
        db.refresh(tenant)

        # X-Tenant-ID
        req_id = _make_mock_request(headers={"x-tenant-id": str(tenant.id)})
        assert resolve_tenant_from_request(req_id, db) == tenant.id

        # X-Tenant-Slug
        req_slug = _make_mock_request(headers={"x-tenant-slug": tenant.slug})
        assert resolve_tenant_from_request(req_slug, db) == tenant.id

        # Inactive tenant header resolution returns None
        tenant.is_active = False
        db.commit()

        req_inactive = _make_mock_request(headers={"x-tenant-id": str(tenant.id)})
        assert resolve_tenant_from_request(req_inactive, db) is None
