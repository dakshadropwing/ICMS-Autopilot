"""
Unit tests for UX-103: Subscription Plans Dynamic Catalog, Quota Synchronization,
and Upgrade Inquiries in ICMS Standard (Zero-AI Architecture).
"""
import uuid
import json
import datetime
import pytest
from app.models.tenant import Tenant, Plan, TenantSubscription
from app.models.user import User
from app.models.audit_log import AuditLog
from app.api.internal import sync_tenant, TenantSyncIn
from app.api.tenant import list_available_subscription_plans, get_tenant_subscription_overview, request_subscription_upgrade
from app.schemas.tenant import UpgradeRequestIn


@pytest.fixture()
def setup_plans_and_tenant(db):
    """Seed sample ICMS Standard plans and tenant."""
    uniq = uuid.uuid4().hex[:6]

    # Create canonical ICMS Standard plans
    starter = Plan(
        name="Starter Plan",
        code=f"starter_{uniq}",
        price_monthly=2999.0,
        price_annual=30590.0,
        max_users=5,
        max_shipments_per_month=500,
        max_customers=1000,
        features=json.dumps({"crm": True, "tracking": True, "invoices": True}),
        is_active=True,
    )
    pro = Plan(
        name="Professional Plan",
        code=f"pro_{uniq}",
        price_monthly=7999.0,
        price_annual=81590.0,
        max_users=25,
        max_shipments_per_month=5000,
        max_customers=10000,
        features=json.dumps({"crm": True, "tracking": True, "invoices": True, "hub_sortation": True, "whatsapp_api": True}),
        is_active=True,
    )
    ent = Plan(
        name="Enterprise Plan",
        code=f"ent_{uniq}",
        price_monthly=19999.0,
        price_annual=203990.0,
        max_users=200,
        max_shipments_per_month=50000,
        max_customers=100000,
        features=json.dumps({"crm": True, "tracking": True, "invoices": True, "developer_webhooks": True, "direct_thermal": True}),
        is_active=True,
    )
    db.add_all([starter, pro, ent])
    db.commit()

    tenant = Tenant(
        company_name=f"Standard Express {uniq}",
        slug=f"stdexp_{uniq}",
        plan_id=starter.id,
        status="active",
        subscription_ends_at=datetime.datetime.utcnow() + datetime.timedelta(days=30),
    )
    db.add(tenant)
    db.commit()

    admin = User(
        email=f"admin_{uniq}@standardexpress.com",
        hashed_password="mock_password",
        full_name="Admin Standard",
        tenant_id=tenant.id,
        role="admin",
        is_active=True,
    )
    db.add(admin)
    db.commit()

    return tenant, [starter, pro, ent], admin


def test_list_available_subscription_plans(db, setup_plans_and_tenant):
    """Verifies that list_available_subscription_plans returns plans with correct quotas and pricing."""
    tenant, plans, admin = setup_plans_and_tenant

    results = list_available_subscription_plans(db=db, tenant_id=tenant.id, current_user=admin)
    assert len(results) >= 3

    # Check pricing and quotas
    starter_res = next(r for r in results if r.id == plans[0].id)
    assert starter_res.price_monthly == 2999.0
    assert starter_res.max_users == 5
    assert starter_res.max_shipments_per_month == 500
    assert starter_res.max_customers == 1000

    pro_res = next(r for r in results if r.id == plans[1].id)
    assert pro_res.price_monthly == 7999.0
    assert pro_res.max_users == 25
    assert pro_res.max_shipments_per_month == 5000
    assert pro_res.max_customers == 10000

    ent_res = next(r for r in results if r.id == plans[2].id)
    assert ent_res.price_monthly == 19999.0
    assert ent_res.max_users == 200
    assert ent_res.max_shipments_per_month == 50000
    assert ent_res.max_customers == 100000


def test_tenant_sync_persists_full_plan_quotas(db, setup_plans_and_tenant):
    """Verifies that sync_tenant updates Plan quotas (max_users, max_shipments, max_customers, price_annual)."""
    tenant, plans, admin = setup_plans_and_tenant
    new_plan_id = 9999

    payload = TenantSyncIn(
        tenant_id=tenant.id,
        company_name=tenant.company_name,
        slug=tenant.slug,
        status="active",
        is_active=True,
        plan_id=new_plan_id,
        plan_name="Custom High Scale",
        plan_code="custom_scale",
        plan_price_monthly=24999.0,
        plan_price_annual=249990.0,
        plan_max_users=350,
        plan_max_shipments_per_month=120000,
        plan_max_customers=250000,
        plan_features='{"hub_sortation": true, "direct_thermal": true}',
    )

    sync_tenant(payload, db=db)

    # Check newly created plan in DB
    created_plan = db.query(Plan).filter(Plan.id == new_plan_id).first()
    assert created_plan is not None
    assert created_plan.name == "Custom High Scale"
    assert created_plan.price_monthly == 24999.0
    assert created_plan.price_annual == 249990.0
    assert created_plan.max_users == 350
    assert created_plan.max_shipments_per_month == 120000
    assert created_plan.max_customers == 250000

    # Verify subscription overview now reflects updated quotas
    overview = get_tenant_subscription_overview(db=db, tenant_id=tenant.id, current_user=admin)
    assert overview.plan_name == "Custom High Scale"
    assert overview.max_users == 350
    assert overview.max_shipments_per_month == 120000
    assert overview.max_customers == 250000
    assert overview.price_monthly == 24999.0


def test_upgrade_request_logs_audit_trail(db, setup_plans_and_tenant):
    """Verifies that requesting a subscription upgrade writes an audit log."""
    tenant, plans, admin = setup_plans_and_tenant

    req = UpgradeRequestIn(
        target_plan_code="enterprise",
        contact_phone="+91 9944784251",
        notes="Scale to 50k shipments with multi-hub sortation",
    )
    res = request_subscription_upgrade(payload=req, db=db, tenant_id=tenant.id, current_user=admin)
    assert res["success"] is True

    audit = db.query(AuditLog).filter(
        AuditLog.tenant_id == tenant.id,
        AuditLog.action == "TENANT_SUBSCRIPTION_UPGRADE_REQUESTED"
    ).first()
    assert audit is not None
    assert audit.actor_email == admin.email
    assert "enterprise" in audit.new_value
