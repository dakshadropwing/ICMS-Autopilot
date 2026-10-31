"""
Unit tests for White-Label Custom Domains & Automated SSL Provisioning (UX-152).
"""
import uuid
import pytest
from app.models.tenant import Tenant, TenantDomain, TenantBranding
from app.services import custom_domain_service


@pytest.fixture()
def custom_domain_test_data(db):
    uid = uuid.uuid4().hex[:6]
    tenant = Tenant(
        company_name=f"Custom Courier {uid}",
        slug=f"courier_{uid}",
        status="active",
        is_active=True,
    )
    db.add(tenant)
    db.commit()

    branding = TenantBranding(
        tenant_id=tenant.id,
        primary_color="#10b981",
        secondary_color="#047857",
        white_label_portal_name=f"Courier Brand {uid}",
    )
    db.add(branding)

    domain = TenantDomain(
        tenant_id=tenant.id,
        domain=f"express-{uid}.courierbrand.com",
        is_primary=True,
        is_verified=False,
        ssl_status="pending",
    )
    db.add(domain)
    db.commit()
    db.refresh(domain)
    return tenant, domain


def test_challenge_token_generation():
    """Challenge token must be deterministic for the same tenant/domain and distinct across tenants."""
    t1 = custom_domain_service.generate_domain_challenge_token(10, "courier.com")
    t2 = custom_domain_service.generate_domain_challenge_token(10, "courier.com")
    t3 = custom_domain_service.generate_domain_challenge_token(11, "courier.com")
    assert t1 == t2
    assert t1 != t3
    assert len(t1) == 32


def test_domain_verification_flow(db, custom_domain_test_data):
    """Verifying domain ownership marks is_verified=True and transitions ssl_status to provisioning."""
    tenant, domain = custom_domain_test_data
    assert domain.is_verified is False
    assert domain.ssl_status == "pending"

    # Simulate verification with skip_dns=True
    res = custom_domain_service.verify_and_provision_domain(db, domain, skip_dns=True)
    assert res["verified"] is True
    assert domain.is_verified is True
    assert domain.ssl_status in ("provisioning", "active")


def test_caddy_on_demand_tls_ask_endpoint(client, db, custom_domain_test_data):
    """Caddy on-demand TLS hook permits verified domains (200) and rejects unverified/unknown (404)."""
    tenant, domain = custom_domain_test_data

    # 1. Unverified domain -> 404
    r1 = client.get(f"/api/public/tenant/caddy-check-domain?domain={domain.domain}")
    assert r1.status_code == 404

    # 2. Unknown domain -> 404
    r2 = client.get("/api/public/tenant/caddy-check-domain?domain=completely-fake-domain.xyz")
    assert r2.status_code == 404

    # 3. Mark verified -> 200 OK
    domain.is_verified = True
    db.commit()
    r3 = client.get(f"/api/public/tenant/caddy-check-domain?domain={domain.domain}")
    assert r3.status_code == 200
    assert "Domain authorized" in r3.text


def test_tls_certificate_probe_handles_mock():
    """Probe handles unreachable domains gracefully with structured diagnostic error."""
    probe = custom_domain_service.probe_tls_certificate("nonexistent-unreachable-domain-123.test", timeout=1)
    assert probe["valid"] is False
    assert probe["error"] is not None
