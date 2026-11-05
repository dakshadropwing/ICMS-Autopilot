"""Focused regression coverage for tenant quotas, usage and pricing scope."""
import datetime

import pytest
from fastapi import HTTPException

from app.core.tenant import check_tenant_customer_quota
from app.models.pricing_rule import CustomerPricingRule
from app.models.tenant import Plan, Tenant, TenantFeature, TenantIntegrationOverride
from app.models.user import User
from app.services import usage_service


def _tenant(db, slug, plan):
    tenant = Tenant(company_name=slug, slug=slug, plan=plan, status="active", is_active=True)
    db.add(tenant)
    db.flush()
    return tenant


def _customer(db, tenant, email):
    user = User(
        tenant_id=tenant.id,
        email=email,
        full_name=email,
        hashed_password="test-fixture-only",
        role="customer",
        is_active=True,
    )
    db.add(user)
    db.flush()
    return user


def test_customer_quota_counts_only_the_target_tenant(db):
    plan = Plan(name="One customer", code="test-one-customer", max_customers=1)
    db.add(plan)
    db.flush()
    tenant_a = _tenant(db, "quota-tenant-a", plan)
    tenant_b = _tenant(db, "quota-tenant-b", plan)
    _customer(db, tenant_a, "quota-a@example.test")
    db.commit()

    with pytest.raises(HTTPException) as exc_info:
        check_tenant_customer_quota(tenant_a, db)
    assert exc_info.value.status_code == 402
    assert "Customer account limit reached" in exc_info.value.detail

    # A's usage does not consume B's only customer slot.
    check_tenant_customer_quota(tenant_b, db)
    _customer(db, tenant_b, "quota-b@example.test")
    db.commit()
    with pytest.raises(HTTPException):
        check_tenant_customer_quota(tenant_b, db)


def test_usage_events_are_tenant_scoped_and_idempotent(db):
    plan = Plan(name="Metering", code="test-metering")
    db.add(plan)
    db.flush()
    tenant_a = _tenant(db, "usage-tenant-a", plan)
    tenant_b = _tenant(db, "usage-tenant-b", plan)
    db.commit()

    assert usage_service.record_usage_event(tenant_a.id, "api_requests", "request-1")
    assert not usage_service.record_usage_event(tenant_a.id, "api_requests", "request-1")
    assert usage_service.record_usage_event(tenant_b.id, "tracking_queries", "request-1")

    now = datetime.datetime.utcnow()
    counts = usage_service.monthly_usage_counts(
        db, [tenant_a.id, tenant_b.id], now - datetime.timedelta(days=1), now + datetime.timedelta(days=1)
    )
    assert counts[tenant_a.id]["api_requests"] == 1
    assert counts[tenant_a.id]["tracking_queries"] == 0
    assert counts[tenant_b.id]["tracking_queries"] == 1


def test_failed_or_retried_notification_does_not_duplicate_usage(db):
    import datetime
    from app.services import notification_service

    plan = Plan(name="Notification usage", code="notification-usage")
    db.add(plan)
    db.flush()
    tenant = _tenant(db, "notification-usage-tenant", plan)
    db.commit()

    notification_service._record_delivery_usage(tenant.id, "sms", None)
    notification_service._record_delivery_usage(tenant.id, "sms", "provider-message-7")
    notification_service._record_delivery_usage(tenant.id, "sms", "provider-message-7")
    now = datetime.datetime.utcnow()
    counts = usage_service.monthly_usage_counts(
        db, [tenant.id], now - datetime.timedelta(days=1), now + datetime.timedelta(days=1)
    )
    assert counts[tenant.id]["sms_notifications"] == 1


@pytest.mark.parametrize("feature_key", ["invoices", "wallet", "pricing"])
def test_disabled_billing_feature_blocks_only_that_tenant(db, feature_key):
    from app.core.tenant import assert_tenant_feature_enabled

    plan = Plan(name="Feature test", code=f"feature-{feature_key}")
    db.add(plan)
    db.flush()
    tenant_a = _tenant(db, f"disabled-{feature_key}-a", plan)
    tenant_b = _tenant(db, f"disabled-{feature_key}-b", plan)
    db.add(TenantFeature(tenant_id=tenant_a.id, feature_key=feature_key, is_enabled=False))
    db.commit()

    with pytest.raises(HTTPException) as exc_info:
        assert_tenant_feature_enabled(db, tenant_a.id, feature_key)
    assert exc_info.value.status_code == 403
    assert "FEATURE_DISABLED" in exc_info.value.detail
    assert_tenant_feature_enabled(db, tenant_b.id, feature_key)


def test_staff_cannot_price_a_customer_from_another_tenant(db):
    from app.api.pricing import _scope_customer_id
    from app.schemas.pricing import PricingRequest

    plan = Plan(name="Pricing scope", code="pricing-scope")
    db.add(plan)
    db.flush()
    tenant_a = _tenant(db, "price-tenant-a", plan)
    tenant_b = _tenant(db, "price-tenant-b", plan)
    staff = User(
        tenant_id=tenant_a.id, email="pricing-staff@example.test", full_name="Staff",
        hashed_password="test-fixture-only", role="admin", is_active=True,
    )
    other_customer = _customer(db, tenant_b, "foreign-customer@example.test")
    db.add(staff)
    db.commit()

    request = PricingRequest(destination_country="United Kingdom", customer_id=other_customer.id)
    with pytest.raises(HTTPException) as exc_info:
        _scope_customer_id(request, staff, db, tenant_a.id)
    assert exc_info.value.status_code == 404
    assert "Customer not found" == exc_info.value.detail


def test_null_tenant_customer_pricing_rules_are_platform_only(db):
    from app.services.pricing_service import _tenant_customer_rule_scope

    plan = Plan(name="Rule scope", code="rule-scope")
    db.add(plan)
    db.flush()
    tenant = _tenant(db, "rule-scope-tenant", plan)
    customer = _customer(db, tenant, "rule-customer@example.test")
    platform_customer = User(
        tenant_id=None, email="platform-rule-customer@example.test", full_name="Platform customer",
        hashed_password="test-fixture-only", role="customer", is_active=True,
    )
    db.add(platform_customer)
    db.flush()
    db.add_all([
        CustomerPricingRule(customer_id=customer.id, tenant_id=None, discount_percentage=80),
        CustomerPricingRule(customer_id=customer.id, tenant_id=tenant.id, discount_percentage=5),
        CustomerPricingRule(customer_id=platform_customer.id, tenant_id=None, discount_percentage=3),
    ])
    db.commit()

    tenant_rules = db.query(CustomerPricingRule).filter(
        _tenant_customer_rule_scope(tenant.id, db), CustomerPricingRule.customer_id == customer.id
    ).all()
    platform_rules = db.query(CustomerPricingRule).filter(
        _tenant_customer_rule_scope(None, db)
    ).all()
    assert [rule.discount_percentage for rule in tenant_rules] == [5]
    assert [rule.discount_percentage for rule in platform_rules] == [3]


def test_carrier_adapter_uses_only_selected_tenant_credentials(db, monkeypatch):
    import base64
    import hashlib
    import json
    from cryptography.fernet import Fernet
    from app.carriers.registry import CarrierRegistry
    from app.core.config import settings

    plan = Plan(name="Carrier scope", code="carrier-scope")
    db.add(plan)
    db.flush()
    tenant_a = _tenant(db, "carrier-tenant-a", plan)
    tenant_b = _tenant(db, "carrier-tenant-b", plan)
    encryption_key = "test-integration-key-with-enough-entropy"
    fernet_key = base64.urlsafe_b64encode(hashlib.sha256(encryption_key.encode()).digest())
    encrypted_a = Fernet(fernet_key).encrypt(json.dumps({
        "api_key": "tenant-a-key", "api_secret": "tenant-a-secret", "account_number": "A",
    }).encode()).decode()
    monkeypatch.setattr(settings, "INTEGRATION_ENCRYPTION_KEY", encryption_key)
    db.add_all([
        TenantIntegrationOverride(
            tenant_id=tenant_a.id, provider_code="dhl", is_enabled=True,
            credentials_json=encrypted_a,
        ),
        TenantIntegrationOverride(
            tenant_id=tenant_b.id, provider_code="dhl", is_enabled=True,
            credentials_json=json.dumps({"api_key": "tenant-b-key", "api_secret": "tenant-b-secret", "account_number": "B"}),
        ),
    ])
    db.commit()

    registry = CarrierRegistry()
    adapter_a = registry.get_for_tenant(db, tenant_a.id, "dhl")
    adapter_b = registry.get_for_tenant(db, tenant_b.id, "dhl")
    assert adapter_a._get_credentials()["api_key"] == "tenant-a-key"
    assert adapter_b._get_credentials()["api_key"] == "tenant-b-key"
    assert adapter_a._get_credentials()["account_number"] != adapter_b._get_credentials()["account_number"]

    disabled = db.query(TenantIntegrationOverride).filter_by(tenant_id=tenant_b.id, provider_code="dhl").one()
    disabled.is_enabled = False
    db.commit()
    assert registry.get_for_tenant(db, tenant_b.id, "dhl")._get_credentials() == {}
