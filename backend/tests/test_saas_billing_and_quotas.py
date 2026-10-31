"""
Unit tests for SaaS Recurring Billing, Webhooks, GST Invoices, and Quota Limiters.
"""
import uuid
import datetime
import pytest
from fastapi import HTTPException

from app.models.tenant import Tenant, Plan, TenantSubscription
from app.models.billing_invoice import BillingInvoice
from app.models.user import User
from app.models.shipment import Shipment
from app.models.notification import Notification
from app.services import billing_service
from app.core.tenant import check_tenant_shipment_quota


@pytest.fixture()
def test_tenant_context(db):
    """Creates a distinct Plan, Tenant, and Admin user for billing tests."""
    uniq = uuid.uuid4().hex[:6]
    plan = Plan(
        name=f"Pro Plan {uniq}",
        code=f"pro_{uniq}",
        price_monthly=2999.0,
        max_shipments_per_month=100,
        max_users=10,
    )
    db.add(plan)
    db.commit()

    tenant = Tenant(
        company_name=f"Test Logistics {uniq}",
        slug=f"testlogistics_{uniq}",
        plan_id=plan.id,
        status="active",
        subscription_ends_at=datetime.datetime.utcnow() + datetime.timedelta(days=15),
        grace_period_days=3,
    )
    db.add(tenant)
    db.commit()

    admin = User(
        email=f"admin_{uniq}@testlogistics.com",
        hashed_password="mock_hashed_pw",
        full_name="Admin Test",
        tenant_id=tenant.id,
        role="admin",
        is_active=True,
    )
    db.add(admin)
    db.commit()

    return tenant, plan, admin


def test_gst_billing_invoice_calculation(db, test_tenant_context):
    """Verifies SAC 998313, 18% GST (9% CGST + 9% SGST), and sequential invoice number."""
    tenant, plan, admin = test_tenant_context

    inv = billing_service.create_gst_billing_invoice(
        db=db,
        tenant_id=tenant.id,
        subscription_id=None,
        subtotal=1000.0,
        gateway="razorpay",
        payment_id="pay_test_12345",
        currency="INR",
        tax_rate=18.0,
        is_interstate=False,
    )
    assert inv.id is not None
    assert inv.invoice_number.startswith("INV-")
    assert inv.hsn_sac_code == "998313"
    assert inv.subtotal == 1000.0
    assert inv.tax_rate == 18.0
    assert inv.cgst_amount == 90.0
    assert inv.sgst_amount == 90.0
    assert inv.igst_amount == 0.0
    assert inv.total_amount == 1180.0
    assert inv.status == "paid"

    # Verify notification created
    notif = db.query(Notification).filter(Notification.user_id == admin.id).first()
    assert notif is not None
    assert "Tax Invoice" in notif.title


def test_subscription_renewal_flow(db, test_tenant_context):
    """Verifies that recurring payment advances validity and generates invoice."""
    tenant, plan, admin = test_tenant_context
    now = datetime.datetime.utcnow()

    sub = TenantSubscription(
        tenant_id=tenant.id,
        plan_id=plan.id,
        status="active",
        billing_cycle="monthly",
        amount=3538.82,
        gateway="razorpay",
        gateway_subscription_id=f"sub_test_{tenant.id}",
        start_date=now - datetime.timedelta(days=25),
        renewal_date=now + datetime.timedelta(days=5),
    )
    db.add(sub)
    db.commit()

    success, msg, inv = billing_service.process_subscription_renewal(
        db=db,
        gateway="razorpay",
        gateway_subscription_id=f"sub_test_{tenant.id}",
        payment_id="pay_renewal_999",
        amount_paid=3538.82,
        currency="INR",
    )
    assert success is True
    assert inv is not None
    assert inv.gateway_payment_id == "pay_renewal_999"

    # Tenant validity should be extended by 30 days
    db.refresh(tenant)
    assert tenant.status == "active"
    assert tenant.subscription_ends_at > now + datetime.timedelta(days=25)


def test_quota_hard_limit_and_alerts(db, test_tenant_context):
    """Verifies hard quota blocker at 100% and alert triggering."""
    tenant, plan, admin = test_tenant_context
    # Plan limit is 100 shipments
    # Add 96 shipments to hit >= 95% threshold
    now = datetime.datetime.utcnow()
    for i in range(96):
        db.add(Shipment(
            booking_number=f"BK-TEST-{tenant.id}-{i}",
            tenant_id=tenant.id,
            customer_id=admin.id,
            sender_name="Sender",
            receiver_name="Receiver",
            receiver_country="US",
            actual_weight=1.0,
            status="booked",
            created_at=now,
        ))
    db.commit()

    # Checking 1 shipment: 96 + 1 = 97% -> triggers 95% alert, should not raise 402
    check_tenant_shipment_quota(tenant, db, additional_count=1)

    # Verify 95% threshold alert notification exists for admin
    notif = (
        db.query(Notification)
        .filter(Notification.user_id == admin.id, Notification.title.like("%Quota Alert (95%)%"))
        .first()
    )
    assert notif is not None

    # Now add 4 more shipments to reach 100
    for i in range(4):
        db.add(Shipment(
            booking_number=f"BK-TEST-MAX-{tenant.id}-{i}",
            tenant_id=tenant.id,
            customer_id=admin.id,
            sender_name="Sender",
            receiver_name="Receiver",
            receiver_country="US",
            actual_weight=1.0,
            status="booked",
            created_at=now,
        ))
    db.commit()

    # Now booking 1 more shipment exceeds max quota (100) -> must raise HTTP 402 Payment Required
    with pytest.raises(HTTPException) as excinfo:
        check_tenant_shipment_quota(tenant, db, additional_count=1)
    assert excinfo.value.status_code == 402
    assert "quota reached" in excinfo.value.detail.lower()


def test_inactive_subscription_blocked(db, test_tenant_context):
    """Verifies that expired / past_due tenants cannot book new shipments."""
    tenant, plan, admin = test_tenant_context
    tenant.status = "past_due"
    db.commit()

    with pytest.raises(HTTPException) as excinfo:
        check_tenant_shipment_quota(tenant, db)
    assert excinfo.value.status_code == 402
    assert "past_due" in excinfo.value.detail.lower()
