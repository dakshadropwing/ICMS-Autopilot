"""Prompt 5 tests: Sales & CRM Analytics aggregations, date/employee/service/customer filters, margin metrics, Analytics Agent NL Q&A, RBAC & tenant isolation."""
import datetime
import json

from app.ai.llm_client import llm_client
from app.models.crm import CRMLead, CRMQuotation, CRMFollowUp, CRMActivity
from app.models.shipment import Shipment
from app.models.tenant import Tenant, TenantFeature
from app.models.user import User


def _setup_analytics_tenant(db, tenant_id: int) -> None:
    if not db.query(Tenant).filter(Tenant.id == tenant_id).first():
        db.add(Tenant(id=tenant_id, company_name=f"Tenant {tenant_id}", slug=f"t{tenant_id}", status="active", is_active=True))
    for key in ("ai_agent", "ai_growth_crm"):
        row = db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant_id, TenantFeature.feature_key == key).first()
        if not row:
            db.add(TenantFeature(tenant_id=tenant_id, feature_key=key, is_enabled=True))
        else:
            row.is_enabled = True
    db.commit()


def test_sales_crm_analytics_metrics_filters_rbac_and_tenant_isolation(client, make_user, db):
    _setup_analytics_tenant(db, 1)
    _setup_analytics_tenant(db, 2)

    crm1 = make_user(role="crm")
    crm2 = make_user(role="crm")
    pickup_exec = make_user(role="pickup_executive")
    t2_admin = make_user(role="admin")
    db.query(User).filter(User.id == t2_admin["user_id"]).update({"tenant_id": 2})
    db.commit()

    cust = User(
        tenant_id=1,
        email="analytics.cust@example.com",
        full_name="Meera Logistics",
        company_name="Meera Exports",
        hashed_password="!",
        role="customer",
        is_active=True,
    )
    db.add(cust)
    db.commit()
    db.refresh(cust)

    now = datetime.datetime.utcnow()
    l1 = CRMLead(
        tenant_id=1,
        full_name="Converted Lead",
        phone="+919800001001",
        country="India",
        source="Referral",
        preferred_service="DHL Express",
        assigned_user_id=crm1["user_id"],
        pipeline_stage="Won",
        status="converted",
        estimated_monthly_value=40000.0,
        converted_customer_id=cust.id,
        created_at=now - datetime.timedelta(days=5),
        converted_at=now - datetime.timedelta(days=2),
    )
    l2 = CRMLead(
        tenant_id=1,
        full_name="Lost Lead",
        phone="+919800001002",
        country="India",
        source="Website",
        preferred_service="FedEx",
        assigned_user_id=crm2["user_id"],
        pipeline_stage="Lost",
        status="lost",
        lost_reason="Rate too high",
        estimated_monthly_value=20000.0,
        created_at=now - datetime.timedelta(days=45),  # outside 30d window
    )
    db.add_all([l1, l2])
    db.commit()
    db.refresh(l1)
    db.refresh(l2)

    q1 = CRMQuotation(
        tenant_id=1,
        quote_number="QUO-ANA-01",
        lead_id=l1.id,
        customer_id=cust.id,
        destination_country="United States",
        actual_weight=5.0,
        chargeable_weight=5.0,
        courier_name="DHL Express",
        service_name="Express",
        estimated_days="3 Days",
        base_rate=3000.0,
        fuel_surcharge=500.0,
        gst_amount=900.0,
        final_total=5900.0,
        vendor_cost_estimate=3900.0,
        gross_margin_amount=1100.0,
        gross_margin_pct=22.0,
        requires_margin_approval=False,
        verification_status="verified",
        status="accepted",
        created_at=now - datetime.timedelta(days=4),
    )
    q2 = CRMQuotation(
        tenant_id=1,
        quote_number="QUO-ANA-02",
        lead_id=l1.id,
        customer_id=cust.id,
        destination_country="UAE",
        actual_weight=2.0,
        chargeable_weight=2.0,
        courier_name="FedEx",
        service_name="Priority",
        estimated_days="4 Days",
        base_rate=1800.0,
        fuel_surcharge=200.0,
        gst_amount=360.0,
        final_total=2360.0,
        vendor_cost_estimate=1950.0,
        gross_margin_amount=50.0,
        gross_margin_pct=2.5,
        requires_margin_approval=True,
        verification_status="pending_verification",
        status="pending_verification",
        created_at=now - datetime.timedelta(days=1),
    )
    db.add_all([q1, q2])
    db.add(CRMFollowUp(
        tenant_id=1,
        lead_id=l1.id,
        assigned_user_id=crm1["user_id"],
        title="Overdue check",
        due_date=now - datetime.timedelta(days=2),
        status="pending",
    ))
    db.add(CRMActivity(
        tenant_id=1,
        customer_id=cust.id,
        user_id=crm1["user_id"],
        activity_type="Call",
        notes="Customer review call",
    ))
    db.add(Shipment(
        tenant_id=1,
        booking_number="BK-ANA-01",
        customer_id=cust.id,
        sender_name="Meera",
        sender_phone="+919800001001",
        sender_address="Mumbai",
        sender_city="Mumbai",
        sender_state="MH",
        sender_pincode="400001",
        receiver_name="Alex",
        receiver_phone="+14155550101",
        receiver_address="NYC",
        receiver_city="NYC",
        receiver_country="United States",
        actual_weight=5.0,
        total_price=5900.0,
        courier_name="DHL Express",
        status="delivered",
        payment_status="paid",
    ))
    db.commit()

    # 1. 30d metrics include l1 (5d ago) and exclude l2 (45d ago)
    r30 = client.get("/api/crm/analytics/summary?period=30d", headers=crm1["headers"])
    assert r30.status_code == 200, r30.text
    d30 = r30.json()
    assert d30["total_leads"] == 1
    assert d30["won_leads"] == 1
    assert d30["lead_conversion_rate_pct"] == 100.0
    assert d30["avg_time_to_conversion_days"] >= 2.5
    assert d30["total_quotes"] == 2
    assert d30["margin_approval_flagged_quotes"] == 1
    assert d30["quotations_requiring_verification"] >= 1
    assert d30["total_estimated_quote_cost_inr"] == 5850.0
    assert d30["estimated_gross_profit_inr"] == 1150.0
    assert d30["realised_revenue_inr"] == 5900.0
    assert d30["overdue_followups"] >= 1
    assert len(d30["customer_quoted_business"]) >= 1
    assert len(d30["margin_by_service"]) >= 2

    # 2. All-time window includes lost lead + lost_reasons
    rall = client.get("/api/crm/analytics/summary?period=all", headers=crm1["headers"])
    assert rall.status_code == 200
    assert rall.json()["lost_leads"] == 1
    assert any(x["reason"] == "Rate too high" for x in rall.json()["lost_reasons"])

    # 3. Employee & Service filters scope accurately
    remp = client.get(f"/api/crm/analytics/summary?period=all&employee_id={crm2['user_id']}", headers=crm1["headers"])
    assert remp.status_code == 200
    assert remp.json()["total_leads"] == 1
    assert remp.json()["lost_leads"] == 1

    rsvc = client.get("/api/crm/analytics/summary?period=30d&service=DHL", headers=crm1["headers"])
    assert rsvc.status_code == 200
    assert rsvc.json()["total_quotes"] == 1
    assert rsvc.json()["total_quoted_value_inr"] == 5900.0

    # 4. Permissions & Tenant isolation
    assert client.get("/api/crm/analytics/summary?period=30d", headers=pickup_exec["headers"]).status_code == 403
    rt2 = client.get("/api/crm/analytics/summary?period=all", headers=t2_admin["headers"])
    assert rt2.status_code == 200
    assert rt2.json()["total_leads"] == 0
    assert rt2.json()["total_quotes"] == 0


def test_analytics_agent_nl_questions_recommendations_and_readonly_guard(client, make_user, db, monkeypatch):
    _setup_analytics_tenant(db, 1)
    crm_user = make_user(role="crm")

    now = datetime.datetime.utcnow()
    lead = CRMLead(
        tenant_id=1,
        full_name="Lost Case",
        phone="+919800002222",
        country="India",
        source="Website",
        assigned_user_id=crm_user["user_id"],
        pipeline_stage="Lost",
        status="lost",
        lost_reason="Delivery timeline too long",
        created_at=now - datetime.timedelta(days=3),
    )
    db.add(lead)
    db.commit()

    # 1. Lead & lost reason analytics Q&A
    async def mock_lead_q(messages, *args, **kwargs):
        return json.dumps({"intent": "lead_analytics", "period": "30d"})

    monkeypatch.setattr(llm_client, "generate_response", mock_lead_q)
    res1 = client.post(
        "/api/ai/sales-crm/message",
        headers=crm_user["headers"],
        json={"section": "analytics", "message": "What are the main reasons for lost leads this month?"},
    )
    assert res1.status_code == 200, res1.text
    assert "Delivery timeline too long" in res1.json()["reply"]
    assert res1.json()["pending_confirmation"] is False

    # 2. Quotation & period comparison analytics Q&A
    async def mock_comp(messages, *args, **kwargs):
        return json.dumps({"intent": "period_comparison", "period": "30d"})

    monkeypatch.setattr(llm_client, "generate_response", mock_comp)
    res2 = client.post(
        "/api/ai/sales-crm/message",
        headers=crm_user["headers"],
        json={"section": "analytics", "message": "Compare this month with the previous month"},
    )
    assert res2.status_code == 200
    assert "Period Comparison" in res2.json()["reply"]
