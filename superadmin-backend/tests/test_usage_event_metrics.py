"""Regression checks for displaying monolith usage event metrics."""
from unittest.mock import patch
import uuid


def test_usage_report_includes_tenant_scoped_event_metrics(db):
    from app.api.usage import list_tenant_usage
    from app.models.tenant import Plan, Tenant

    plan = Plan(name="Usage report", code=f"usage-report-{uuid.uuid4().hex[:8]}")
    db.add(plan)
    db.flush()
    tenant = Tenant(
        company_name="Usage report tenant",
        slug=f"usage-report-{uuid.uuid4().hex[:8]}",
        status="active",
        is_active=True,
        plan_id=plan.id,
    )
    db.add(tenant)
    db.commit()

    with patch(
        "app.services.monolith_client.get_monthly_usage",
        return_value={str(tenant.id): {
            "api_requests": 12,
            "tracking_queries": 3,
            "sms_notifications": 2,
            "whatsapp_notifications": 1,
        }},
    ):
        rows = list_tenant_usage(month_key="2026-11", claims={}, db=db)

    row = next(item for item in rows if item["tenant_id"] == tenant.id)
    assert row["api_requests_used"] == 12
    assert row["tracking_queries_used"] == 3
    assert row["sms_notifications_used"] == 2
    assert row["whatsapp_notifications_used"] == 1
