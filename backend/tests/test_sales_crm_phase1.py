"""Phase 1 tests: Sales & CRM DB extensions, bug fixes, margin verification, and analytics."""
import datetime
import uuid

from app.ai.tools.customer_tools import customer_profile_tenant_lookup
from app.core.security import get_password_hash
from app.models.audit_log import AuditLog
from app.models.crm import CRMLead
from app.models.tenant import Tenant, TenantFeature
from app.models.user import User


def _ensure_tenant(db, tid: int, slug: str) -> Tenant:
    t = db.query(Tenant).filter(Tenant.id == tid).first()
    if not t:
        t = Tenant(id=tid, company_name=f"Tenant {tid}", slug=slug, status="active", is_active=True)
        db.add(t)
        db.commit()
    return t


def test_pipeline_health_and_real_conversion_trend(client, make_user, db):
    _ensure_tenant(db, 1, "t1")
    crm_user = make_user(role="crm")

    now = datetime.datetime.utcnow()
    stale = CRMLead(
        tenant_id=1,
        full_name="Stuck Prospect",
        phone="+919800112233",
        company_name="Stuck Exports",
        country="India",
        pipeline_stage="Negotiation",
        estimated_monthly_value=40000.0,
        lead_score=75,
        stage_changed_at=now - datetime.timedelta(days=12),
    )
    fresh = CRMLead(
        tenant_id=1,
        full_name="Fresh Prospect",
        phone="+919800112244",
        country="India",
        pipeline_stage="New",
        estimated_monthly_value=10000.0,
        lead_score=40,
        stage_changed_at=now,
    )
    db.add_all([stale, fresh])
    db.commit()

    h_res = client.get("/api/crm/pipeline/health?stuck_days=7", headers=crm_user["headers"])
    assert h_res.status_code == 200, h_res.text
    health = h_res.json()
    assert health["stuck_leads_count"] >= 1
    assert any(item["full_name"] == "Stuck Prospect" for item in health["stuck_leads"])
    assert health["open_pipeline_value_inr"] >= 50000.0

    # Real 6-month trend replaces old hardcoded Jul/Aug mock
    d_res = client.get("/api/crm/dashboard", headers=crm_user["headers"])
    assert d_res.status_code == 200, d_res.text
    trend = d_res.json()["conversion_trend"]
    assert len(trend) == 6
    assert any(pt["leads"] >= 2 for pt in trend)


def test_quotation_margin_verification_and_lead_email_fix(client, make_user, db):
    _ensure_tenant(db, 1, "t1")
    crm_user = make_user(role="crm")
    admin = make_user(role="admin")

    lead = CRMLead(
        tenant_id=1,
        full_name="Priya Garments",
        phone="+919811223344",
        email="priya@garments.example",
        country="India",
        pipeline_stage="Qualified",
    )
    db.add(lead)
    db.commit()
    db.refresh(lead)

    q_res = client.post(
        "/api/crm/quotes",
        headers=crm_user["headers"],
        json={
            "lead_id": lead.id,
            "destination_country": "United States",
            "actual_weight": 5.0,
            "courier_name": "DHL",
            "category": "Document & Parcels",
        },
    )
    assert q_res.status_code == 201, q_res.text
    quote = q_res.json()
    assert quote["vendor_cost_estimate"] is not None
    assert quote["gross_margin_pct"] is not None
    quote_id = quote["id"]

    # Verify margin explicitly
    v_res = client.post(
        f"/api/crm/quotes/{quote_id}/verify-margin",
        headers=crm_user["headers"],
        json={"notes": "Verified margin pre-send"},
    )
    assert v_res.status_code == 200, v_res.text
    bd = v_res.json()
    audit_row = (
        db.query(AuditLog)
        .filter(AuditLog.action == "crm.quotation_margin_verified", AuditLog.entity_id == str(quote_id))
        .first()
    )
    assert audit_row is not None

    # Massive discount below floor -> CRM user blocked from sending, Admin allowed
    huge_discount = max(100.0, bd["subtotal_before_discount"] - 10.0)
    block_res = client.patch(
        f"/api/crm/quotes/{quote_id}/status",
        headers=crm_user["headers"],
        json={"status": "sent", "discount_amount": huge_discount},
    )
    assert block_res.status_code == 403

    # Also verifies lead.full_name email bug fix (previously crashed with AttributeError: first_name)
    ok_res = client.patch(
        f"/api/crm/quotes/{quote_id}/status",
        headers=admin["headers"],
        json={"status": "sent", "discount_amount": huge_discount},
    )
    assert ok_res.status_code == 200, ok_res.text
    assert ok_res.json()["requires_margin_approval"] is True


def test_crm_customers_directory_and_cross_tenant_tool_isolation(client, make_user, db):
    _ensure_tenant(db, 1, "t1")
    _ensure_tenant(db, 2, f"t2-{uuid.uuid4().hex[:5]}")
    crm_user = make_user(role="crm")
    cust1 = make_user(role="customer")
    cust1_row = db.query(User).filter(User.id == cust1["user_id"]).first()
    cust1_row.full_name = "Tenant1 Customer"
    cust2_row = User(
        tenant_id=2,
        email=f"t2cust-{uuid.uuid4().hex[:6]}@uniex.in",
        hashed_password=get_password_hash("Password123!"),
        full_name="Tenant2 Customer",
        phone="+919900001122",
        role="customer",
        is_active=True,
        is_verified=True,
    )
    db.add(cust2_row)
    db.commit()
    db.refresh(cust2_row)

    # CRM role can fetch tenant customers (and never sees staff or tenant 2)
    r = client.get("/api/crm/customers?query=Customer", headers=crm_user["headers"])
    assert r.status_code == 200, r.text
    rows = r.json()
    emails = {row["email"] for row in rows}
    assert cust1["email"] in emails
    assert cust2_row.email not in emails
    assert crm_user["email"] not in emails

    # Hardened AI tool refuses cross-tenant customer access by ID
    res_own = customer_profile_tenant_lookup(tenant_id=1, customer_id=cust1["user_id"])
    assert res_own["found"] is True
    res_cross = customer_profile_tenant_lookup(tenant_id=1, customer_id=cust2_row.id)
    assert res_cross["found"] is False


def test_sales_crm_analytics_summary_and_feature_gates(client, make_user, db):
    _ensure_tenant(db, 1, "t1")
    crm_user = make_user(role="crm")

    r = client.get("/api/crm/analytics/summary?period=30d", headers=crm_user["headers"])
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["period"] == "30d"
    assert "lead_conversion_rate_pct" in body
    assert "quote_win_rate_pct" in body
    assert "avg_gross_margin_pct" in body

    # Disable crm_quotes flag -> /api/crm/quotes returns 403 while /api/crm/customers stays 200
    tf = TenantFeature(tenant_id=1, feature_key="crm_quotes", is_enabled=False)
    db.add(tf)
    db.commit()
    try:
        blocked = client.get("/api/crm/quotes", headers=crm_user["headers"])
        assert blocked.status_code == 403
        still_ok = client.get("/api/crm/customers", headers=crm_user["headers"])
        assert still_ok.status_code == 200
    finally:
        db.delete(tf)
        db.commit()
