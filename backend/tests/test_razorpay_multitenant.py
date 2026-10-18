import json
import pytest
from unittest.mock import MagicMock, patch
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models.tenant import Tenant, TenantIntegrationOverride
from app.models.user import User
from app.models.shipment import Shipment
from app.core.security import get_password_hash
from app.services import payment_service, pricing_service
from fastapi import HTTPException


@pytest.fixture(scope="module")
def db():
    session = SessionLocal()
    yield session
    session.close()


@pytest.fixture(scope="module")
def setup_tenants(db: Session):
    # Tenant 1: Shared default
    t1 = db.query(Tenant).filter(Tenant.slug == "default-tenant-rzp").first()
    if not t1:
        t1 = Tenant(company_name="Default Tenant Logistics", slug="default-tenant-rzp")
        db.add(t1)
        db.commit()

    # Tenant 2: Custom Razorpay merchant override
    t2 = db.query(Tenant).filter(Tenant.slug == "custom-rzp-tenant").first()
    if not t2:
        t2 = Tenant(company_name="Custom Merchant Corp", slug="custom-rzp-tenant")
        db.add(t2)
        db.commit()

    # Add TenantIntegrationOverride for Tenant 2
    override = db.query(TenantIntegrationOverride).filter(
        TenantIntegrationOverride.tenant_id == t2.id,
        TenantIntegrationOverride.provider_code == "razorpay",
    ).first()
    if not override:
        override = TenantIntegrationOverride(
            tenant_id=t2.id,
            provider_code="razorpay",
            is_enabled=True,
            credentials_json=json.dumps({
                "key_id": "rzp_test_custom_tenant_key",
                "key_secret": "custom_tenant_secret_123",
                "webhook_secret": "custom_tenant_whsec_456",
            }),
            environment="sandbox",
        )
        db.add(override)
        db.commit()

    # Customer user for Tenant 2
    u2 = db.query(User).filter(User.email == "cust_rzp_t2@example.com").first()
    if not u2:
        u2 = User(
            email="cust_rzp_t2@example.com",
            hashed_password=get_password_hash("password123"),
            tenant_id=t2.id,
            full_name="Cust RZP",
            role="customer",
            is_active=True,
        )
        db.add(u2)
        db.commit()

    # Customer user for Tenant 1
    u1 = db.query(User).filter(User.email == "cust_rzp_t1@example.com").first()
    if not u1:
        u1 = User(
            email="cust_rzp_t1@example.com",
            hashed_password=get_password_hash("password123"),
            tenant_id=t1.id,
            full_name="Cust Default RZP",
            role="customer",
            is_active=True,
        )
        db.add(u1)
        db.commit()

    # Multi-currency shipment for Tenant 2 in USD
    shipment_usd = db.query(Shipment).filter(Shipment.booking_number == "AWB-USD-TEST").first()
    if not shipment_usd:
        shipment_usd = Shipment(
            booking_number="AWB-USD-TEST",
            tenant_id=t2.id,
            customer_id=u2.id,
            status="pending",
            payment_status="pending",
            currency="USD",
            total_price=75.50,
            actual_weight=2.0,
            sender_name="US Sender",
            sender_phone="+12025550143",
            receiver_name="Global Recipient",
            receiver_phone="+442071838750",
            receiver_address="10 Downing St",
            receiver_country="United Kingdom",
            sender_pincode="10001",
            receiver_pincode="SW1A 2AA",
        )
        db.add(shipment_usd)
        db.commit()

    return {
        "t1": t1,
        "t2": t2,
        "u1": u1,
        "u2": u2,
        "shipment_usd": shipment_usd,
    }


def test_get_razorpay_credentials_tenant_override(setup_tenants, db: Session):
    """Verify that tenant with integration override returns their custom merchant key/secret."""
    t2 = setup_tenants["t2"]
    key_id, key_secret = payment_service.get_razorpay_credentials(db, t2.id)
    assert key_id == "rzp_test_custom_tenant_key"
    assert key_secret == "custom_tenant_secret_123"


def test_get_razorpay_credentials_fallback_platform(setup_tenants, db: Session):
    """Verify that tenant without override falls back to system / platform defaults."""
    t1 = setup_tenants["t1"]
    key_id, key_secret = payment_service.get_razorpay_credentials(db, t1.id)
    # Falls back to module or settings default
    assert key_id == (payment_service.RAZORPAY_KEY_ID or "")
    assert key_secret == (payment_service.RAZORPAY_KEY_SECRET or "")


def test_create_order_multicurrency_usd(setup_tenants, db: Session):
    """Verify order creation respects shipment.currency (USD) and passes tenant key_id."""
    shipment_usd = setup_tenants["shipment_usd"]
    u2 = setup_tenants["u2"]
    t2 = setup_tenants["t2"]

    # In mock or test mode
    res = payment_service.create_order(shipment_usd.id, db, u2.id, t2.id)
    assert res["currency"] == "USD"
    # 75.50 * 100 = 7550 cents
    assert res["amount"] == 7550
    assert res["key_id"] == "rzp_test_custom_tenant_key"
    assert res["booking_number"] == "AWB-USD-TEST"


def test_multi_currency_fx_conversions():
    """Verify compute_currency_conversions computes equivalent rates for major currencies."""
    base_inr = 10000.0  # ₹10,000 INR
    conversions = pricing_service.compute_currency_conversions(base_inr)

    assert "USD" in conversions
    assert "EUR" in conversions
    assert "GBP" in conversions
    assert "AED" in conversions

    # USD check: 10,000 * 0.012 = 120.00
    assert conversions["USD"]["amount"] == 120.00
    assert "$" in conversions["USD"]["symbol"]

    # EUR check: 10,000 * 0.011 = 110.00
    assert conversions["EUR"]["amount"] == 110.00
    assert "€" in conversions["EUR"]["symbol"]

    # AED check: 10,000 * 0.044 = 440.00
    assert conversions["AED"]["amount"] == 440.00
    assert "AED" in conversions["AED"]["symbol"]


def test_verify_and_capture_with_tenant_secret(setup_tenants, db: Session):
    """Verify HMAC signature validation uses the tenant's custom secret when live."""
    shipment_usd = setup_tenants["shipment_usd"]
    u2 = setup_tenants["u2"]
    t2 = setup_tenants["t2"]

    import hmac
    import hashlib

    order_id = "order_custom_t2_12345"
    payment_id = "pay_custom_t2_67890"
    shipment_usd.razorpay_order_id = order_id
    shipment_usd.payment_status = "pending"
    db.commit()

    # Generate signature using Tenant 2's secret "custom_tenant_secret_123"
    body = f"{order_id}|{payment_id}"
    valid_sig = hmac.new("custom_tenant_secret_123".encode(), body.encode(), hashlib.sha256).hexdigest()

    # When signature is invalid (testing live signature verification path)
    with patch.object(payment_service, "MOCK_MODE", False):
        with pytest.raises(HTTPException) as exc_info:
            payment_service.verify_and_capture(
                razorpay_order_id=order_id,
                razorpay_payment_id=payment_id,
                razorpay_signature="invalid_signature_test",
                db=db,
                customer_id=u2.id,
                tenant_id=t2.id,
            )
        assert exc_info.value.status_code == 400
        assert "Invalid payment signature" in exc_info.value.detail

        # When signature is valid with Tenant 2's secret
        shipment = payment_service.verify_and_capture(
            razorpay_order_id=order_id,
            razorpay_payment_id=payment_id,
            razorpay_signature=valid_sig,
            db=db,
            customer_id=u2.id,
            tenant_id=t2.id,
        )
        assert shipment.payment_status == "paid"
        assert shipment.payment_id == payment_id
