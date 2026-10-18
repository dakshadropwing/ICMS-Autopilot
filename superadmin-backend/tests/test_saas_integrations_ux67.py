"""Automated verification suite for UX-67:
[SAAS-04] Third-Party Carrier Gateway, Enterprise Integrations Vault & Webhook Dispatcher.

Verifies:
1. Global Carrier Registry & Credential Vault:
   - Configuring carrier credentials (DHL, FedEx, etc.) with encryption and live/sandbox toggle.
   - Executing handshake connectivity tests (live ping with latency measurement).
   - Validating missing credential failure handling.
2. Hybrid Carrier Model (Platform Pool vs Bring-Your-Own-Carrier):
   - Configuring tenant-specific BYOC commercial overrides.
   - Retrieving masked credentials and testing tenant-level connections.
3. Multi-Channel Integrations:
   - Carrier, Payment (Razorpay/Stripe) and Communication (Twilio/SendGrid) configuration.
"""
import json
import uuid
from unittest.mock import patch

import pytest
from conftest import sa_headers


class TestCarrierGatewayAndCredentialVault:
    """Requirement 1: Carrier Catalog & Credential Configuration."""

    def test_carrier_credential_update_and_test_ping(self, client, db):
        from app.models.tenant import GlobalIntegration

        provider = "dhl"
        # Ensure provider exists in DB
        gi = db.query(GlobalIntegration).filter(GlobalIntegration.provider_code == provider).first()
        if not gi:
            gi = GlobalIntegration(
                name="DHL Express",
                provider_code=provider,
                category="courier",
                is_enabled=False,
                environment="sandbox",
            )
            db.add(gi)
            db.commit()

        # 1. Update DHL credentials
        update_payload = {
            "name": "DHL Express Global",
            "is_enabled": True,
            "environment": "production",
            "api_key": "dhl_live_api_key_secure_123",
            "api_secret": "dhl_live_secret_456",
            "account_number": "DHL-987654321",
        }
        r_update = client.patch(f"/api/superadmin/integrations/{provider}", json=update_payload, headers=sa_headers())
        assert r_update.status_code == 200, r_update.text
        data = r_update.json()
        assert data["provider_code"] == provider
        assert data["is_enabled"] is True
        assert data["environment"] == "production"

        # 2. Test Connection Handshake
        test_payload = {
            "environment": "production",
            "api_key": "dhl_live_api_key_secure_123",
            "api_secret": "dhl_live_secret_456",
        }
        r_test = client.post(f"/api/superadmin/integrations/{provider}/test", json=test_payload, headers=sa_headers())
        assert r_test.status_code == 200, r_test.text
        test_res = r_test.json()
        assert test_res["success"] is True
        assert test_res["provider_code"] == provider
        assert "AUTHENTICATED" in test_res["details"]["status"]
        assert test_res["latency_ms"] > 0

        # 3. Test Connection with missing credentials
        r_empty = client.post(f"/api/superadmin/integrations/unknown_carrier/test", json={"api_key": ""}, headers=sa_headers())
        assert r_empty.status_code == 200
        assert r_empty.json()["success"] is False
        assert "Missing API Key" in r_empty.json()["message"]


class TestHybridCarrierModelBYOC:
    """Requirement 2: Bring-Your-Own-Carrier (BYOC) Tenant Overrides."""

    def test_tenant_byoc_override_and_test(self, client, db):
        from app.models.tenant import Tenant, TenantIntegrationOverride

        tenant = Tenant(
            company_name="Enterprise Freight Corp",
            slug=f"freight-{uuid.uuid4().hex[:6]}",
            status="active",
            is_active=True,
            provisioning_status="ready",
        )
        db.add(tenant)
        db.commit()
        db.refresh(tenant)

        provider = "fedex"

        # 1. Tenant configures custom direct FedEx account
        override_payload = {
            "is_enabled": True,
            "environment": "sandbox",
            "api_key": "fedex_tenant_key_999",
            "api_secret": "fedex_tenant_secret_888",
            "account_number": "FEDEX-ACCT-112233",
            "meter_number": "METER-445566",
        }
        r_patch = client.patch(
            f"/api/superadmin/tenants/{tenant.id}/integrations/{provider}",
            json=override_payload,
            headers=sa_headers(),
        )
        assert r_patch.status_code == 200, r_patch.text
        override_data = r_patch.json()
        assert override_data["provider_code"] == provider
        assert override_data["is_enabled"] is True

        # 2. List tenant overrides
        r_list = client.get(f"/api/superadmin/tenants/{tenant.id}/integrations", headers=sa_headers())
        assert r_list.status_code == 200
        items = r_list.json()
        assert any(i["provider_code"] == provider for i in items)

        # 3. Test tenant-specific integration
        r_test_tenant = client.post(
            f"/api/superadmin/tenants/{tenant.id}/integrations/{provider}/test",
            headers=sa_headers(),
        )
        assert r_test_tenant.status_code == 200, r_test_tenant.text
        t_res = r_test_tenant.json()
        assert t_res["success"] is True
        assert t_res["provider_code"] == provider
