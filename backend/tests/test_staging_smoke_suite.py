"""Tests for Priority 2 B-5 staging smoke suite (passing run + per-failure ticket logging)."""
import os
import sys
import uuid
from unittest.mock import AsyncMock, patch

from app.core.security import get_password_hash
from app.models.support import SupportTicket
from app.models.tenant import Plan, Tenant, TenantFeature, TenantSubscription
from app.models.user import User

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if REPO_ROOT not in sys.path:
    sys.path.insert(0, REPO_ROOT)

from scripts.staging_smoke_test import login_token, run_smoke_suite  # noqa: E402


def _setup_smoke_tenant(db, *, ai_enabled: bool):
    tag = uuid.uuid4().hex[:8]
    plan = Plan(
        name=f"Smoke Plan {tag}",
        code=f"smoke-plan-{tag}",
        price_monthly=1000.0,
        price_annual=10000.0,
        features="{}",
        is_active=True,
    )
    db.add(plan)
    db.commit()
    db.refresh(plan)

    tenant = Tenant(
        slug=f"smoke-{tag}",
        company_name=f"Smoke Courier {tag}",
        plan_id=plan.id,
        is_active=True,
        status="active",
    )
    db.add(tenant)
    db.commit()
    db.refresh(tenant)

    sub = TenantSubscription(tenant_id=tenant.id, plan_id=plan.id, status="active")
    feat = TenantFeature(tenant_id=tenant.id, feature_key="ai_agent", is_enabled=ai_enabled)
    customer = User(
        tenant_id=tenant.id,
        email=f"smoke-cust-{tag}@uniex.in",
        hashed_password=get_password_hash("Password123!"),
        full_name="Smoke Customer",
        phone=f"+9198{tag[:8]}",
        role="customer",
        is_active=True,
        is_verified=True,
    )
    staff = User(
        tenant_id=tenant.id,
        email=f"smoke-staff-{tag}@uniex.in",
        hashed_password=get_password_hash("Password123!"),
        full_name="Smoke Staff",
        phone=f"+9197{tag[:8]}",
        role="admin",
        is_active=True,
        is_verified=True,
    )
    db.add_all([sub, feat, customer, staff])
    db.commit()
    db.refresh(customer)
    db.refresh(staff)
    return tenant, plan, sub, feat, customer, staff


def _cleanup_smoke_tenant(db, tenant, plan, sub, feat, customer, staff):
    from app.models.ai_conversation import AIConversation, AIMessage
    from app.models.crm import CRMLead
    from app.models.notification import Notification
    from app.models.payment import Payment
    from app.models.shipment import Shipment
    from app.models.tracking import TrackingEvent

    conv_ids = [c.id for c in db.query(AIConversation).filter(AIConversation.tenant_id == tenant.id).all()]
    if conv_ids:
        db.query(AIMessage).filter(AIMessage.conversation_id.in_(conv_ids)).delete(synchronize_session=False)
        db.query(AIConversation).filter(AIConversation.id.in_(conv_ids)).delete(synchronize_session=False)

    ship_ids = [s.id for s in db.query(Shipment).filter(Shipment.tenant_id == tenant.id).all()]
    if ship_ids:
        db.query(Payment).filter(Payment.shipment_id.in_(ship_ids)).delete(synchronize_session=False)
        db.query(TrackingEvent).filter(TrackingEvent.shipment_id.in_(ship_ids)).delete(synchronize_session=False)
        db.query(Shipment).filter(Shipment.id.in_(ship_ids)).delete(synchronize_session=False)

    db.query(SupportTicket).filter(SupportTicket.tenant_id == tenant.id).delete()
    db.query(CRMLead).filter(CRMLead.tenant_id == tenant.id).delete()
    db.query(Notification).filter(Notification.user_id.in_([customer.id, staff.id])).delete(synchronize_session=False)
    db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant.id).delete()
    db.delete(customer)
    db.delete(staff)
    db.delete(sub)
    db.delete(tenant)
    db.delete(plan)
    db.commit()


def test_staging_smoke_suite_passes_all_six_checks(client, db, seeded_rates):
    """End-to-end B-5 smoke suite passes booking, payment, tracking, and 3 AI conversations."""
    tenant, plan, sub, feat, customer, staff = _setup_smoke_tenant(db, ai_enabled=True)
    try:
        cust_tok = login_token(client, customer.email, "Password123!", str(tenant.id))
        staff_tok = login_token(client, staff.email, "Password123!", str(tenant.id))
        cust_h = {"Authorization": f"Bearer {cust_tok}", "X-Tenant-ID": str(tenant.id)}
        staff_h = {"Authorization": f"Bearer {staff_tok}", "X-Tenant-ID": str(tenant.id)}
        tenant_h = {"X-Tenant-ID": str(tenant.id)}

        with patch("app.services.ai_concierge_service.handle_concierge_message", new_callable=AsyncMock) as mock_c, \
             patch("app.services.ai_ops_concierge_service.handle_ops_concierge_message", new_callable=AsyncMock) as mock_ops:
            from app.schemas.ai import ConciergeMessageResponse, OpsConciergeMessageResponse

            mock_c.side_effect = [
                ConciergeMessageResponse(
                    session_id="smoke-c1",
                    reply="Rates to United States start at ₹2,800 via DHL.",
                    intent="pricing",
                    agent="pricing_agent",
                    status="ok",
                ),
                ConciergeMessageResponse(
                    session_id="smoke-c2",
                    reply="Shipment status is booked and scheduled for pickup.",
                    intent="tracking",
                    agent="customer_support_agent",
                    status="ok",
                ),
            ]
            mock_ops.return_value = OpsConciergeMessageResponse(
                session_id="smoke-ops",
                reply="3 shipments awaiting pickup assignment.",
                intent="pickup_status",
                agent="pickup_agent",
                status="ok",
            )

            summary = run_smoke_suite(client, cust_h, staff_h, tenant_h)
            assert summary["total"] == 6
            assert summary["passed"] == 6, summary
            assert summary["failed"] == 0, summary
    finally:
        _cleanup_smoke_tenant(db, tenant, plan, sub, feat, customer, staff)


def test_staging_smoke_suite_logs_ticket_for_every_failure(client, db, seeded_rates):
    """When AI endpoints fail (e.g., ai_agent disabled -> 403), every failed check logs a SupportTicket."""
    tenant, plan, sub, feat, customer, staff = _setup_smoke_tenant(db, ai_enabled=False)
    try:
        cust_tok = login_token(client, customer.email, "Password123!", str(tenant.id))
        staff_tok = login_token(client, staff.email, "Password123!", str(tenant.id))
        cust_h = {"Authorization": f"Bearer {cust_tok}", "X-Tenant-ID": str(tenant.id)}
        staff_h = {"Authorization": f"Bearer {staff_tok}", "X-Tenant-ID": str(tenant.id)}
        tenant_h = {"X-Tenant-ID": str(tenant.id)}

        summary = run_smoke_suite(client, cust_h, staff_h, tenant_h)
        # Booking, payment, tracking pass (3); all 3 AI conversations fail with 403 (3)
        assert summary["total"] == 6
        assert summary["passed"] == 3, summary
        assert summary["failed"] == 3, summary

        failed_results = [r for r in summary["results"] if not r["passed"]]
        assert len(failed_results) == 3
        for item in failed_results:
            assert item["ticket_number"], f"Missing failure ticket for {item['name']}"

        tickets = db.query(SupportTicket).filter(SupportTicket.tenant_id == tenant.id).all()
        assert len(tickets) == 3
        assert all(t.source == "staging_smoke_test" for t in tickets)
    finally:
        _cleanup_smoke_tenant(db, tenant, plan, sub, feat, customer, staff)
