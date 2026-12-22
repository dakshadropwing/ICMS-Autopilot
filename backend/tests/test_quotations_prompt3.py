"""Prompt 3 tests: Quote Generation, Cost & Margin Verification, Versions, Approval/Override, PDF & Agent Isolation."""
import json

from app.ai.llm_client import llm_client
from app.models.audit_log import AuditLog
from app.models.crm import CRMLead
from app.models.tenant import Tenant, TenantFeature
from app.models.user import User


def _setup_quotes_tenant(db, tenant_id: int) -> None:
    if not db.query(Tenant).filter(Tenant.id == tenant_id).first():
        db.add(Tenant(id=tenant_id, company_name=f"Tenant {tenant_id}", slug=f"t{tenant_id}", status="active", is_active=True))
    for key in ("ai_agent", "ai_growth_crm"):
        row = db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant_id, TenantFeature.feature_key == key).first()
        if not row:
            db.add(TenantFeature(tenant_id=tenant_id, feature_key=key, is_enabled=True))
        else:
            row.is_enabled = True
    db.commit()


def test_quote_draft_revision_cost_verification_override_and_pdf(client, make_user, db):
    _setup_quotes_tenant(db, 1)
    _setup_quotes_tenant(db, 2)
    crm_user = make_user(role="crm")
    admin_user = make_user(role="admin")
    t2_user = make_user(role="crm")
    db.query(User).filter(User.id == t2_user["user_id"]).update({"tenant_id": 2})
    db.commit()

    lead = CRMLead(
        tenant_id=1,
        full_name="Aarav Traders",
        phone="+919822334455",
        email="aarav@traders.example",
        company_name="Aarav Traders Pvt Ltd",
        country="India",
    )
    db.add(lead)
    db.commit()
    db.refresh(lead)

    # 1. Create draft quotation with commercial terms & frequency
    q_res = client.post(
        "/api/crm/quotes",
        headers=crm_user["headers"],
        json={
            "lead_id": lead.id,
            "destination_country": "United States",
            "actual_weight": 5.0,
            "courier_name": "DHL",
            "status": "draft",
            "valid_days": 14,
            "commercial_terms": "Net 15 Days, DDU customs",
            "shipment_frequency": "Weekly",
            "expected_monthly_volume": 25,
        },
    )
    assert q_res.status_code == 201, q_res.text
    q1 = q_res.json()
    assert q1["status"] == "draft"
    assert q1["version"] == 1
    assert q1["commercial_terms"] == "Net 15 Days, DDU customs"

    # 2. Revise draft -> v2 linked to parent
    rev_res = client.post(
        f"/api/crm/quotes/{q1['id']}/revise",
        headers=crm_user["headers"],
        json={"actual_weight": 8.0, "notes": "Updated volume tier"},
    )
    assert rev_res.status_code == 201 or rev_res.status_code == 200, rev_res.text
    q2 = rev_res.json()
    assert q2["version"] == 2
    assert q2["parent_quote_id"] == q1["id"]

    vers_res = client.get(f"/api/crm/quotes/{q2['id']}/versions", headers=crm_user["headers"])
    assert vers_res.status_code == 200
    assert [v["version"] for v in vers_res.json()] == [1, 2]

    # 3. Itemized cost & margin verification with low-margin discount -> pending_approval
    low_discount = max(100.0, q2["final_total"] - 10.0)
    ver_res = client.post(
        f"/api/crm/quotes/{q2['id']}/verify-margin",
        headers=crm_user["headers"],
        json={
            "discount_amount": low_discount,
            "handling_cost": 150.0,
            "packaging_cost": 80.0,
            "action": "verify",
            "notes": "Low margin review needed",
        },
    )
    assert ver_res.status_code == 200, ver_res.text
    bd = ver_res.json()
    assert any(c["component"] == "Handling Cost" and c["source"] == "manual" for c in bd["itemized_costs"])
    assert bd["requires_ceo_approval"] is True
    assert bd["verification_status"] == "verified" or bd["verification_status"] == "requires_correction"
    assert bd["gross_margin_amount"] == round(bd["final_customer_price"] - bd["total_vendor_cost"], 2)

    # Non-admin blocked from approving/overriding
    non_admin_appr = client.post(
        f"/api/crm/quotes/{q2['id']}/approve",
        headers=crm_user["headers"],
        json={"decision": "override", "override_reason": "Trying to bypass"},
    )
    assert non_admin_appr.status_code == 403

    # Admin without explicit reason blocked with 400
    no_reason = client.post(
        f"/api/crm/quotes/{q2['id']}/approve",
        headers=admin_user["headers"],
        json={"decision": "override", "override_reason": "no"},
    )
    assert no_reason.status_code == 400

    # Admin explicit override succeeds & writes AuditLog
    ok_appr = client.post(
        f"/api/crm/quotes/{q2['id']}/approve",
        headers=admin_user["headers"],
        json={"decision": "override", "override_reason": "Key strategic enterprise contract Q1"},
    )
    assert ok_appr.status_code == 200, ok_appr.text
    assert ok_appr.json()["approval_status"] == "overridden"
    assert ok_appr.json()["status"] == "approved"
    assert db.query(AuditLog).filter(AuditLog.action == "crm.quotation_approved").count() >= 1

    # 4. Generate & download PDF + tenant isolation
    pdf_res = client.get(f"/api/crm/quotes/{q2['id']}/pdf", headers=crm_user["headers"])
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"].startswith("application/pdf")
    assert pdf_res.content[:4] == b"%PDF"

    t2_pdf = client.get(f"/api/crm/quotes/{q2['id']}/pdf", headers=t2_user["headers"])
    assert t2_pdf.status_code == 404


def test_quote_generation_and_verification_agents_remain_distinct(client, make_user, db, monkeypatch):
    _setup_quotes_tenant(db, 1)
    crm_user = make_user(role="crm")
    admin_user = make_user(role="admin")

    # Disallowed intent inside Quote Generation Agent -> unknown/rejected
    async def mock_wrong_section(messages, *args, **kwargs):
        return json.dumps({"intent": "approve_quote", "quote_reference": "1"})

    monkeypatch.setattr(llm_client, "generate_response", mock_wrong_section)
    r_sep = client.post(
        "/api/ai/sales-crm/message",
        headers=admin_user["headers"],
        json={"section": "quotations", "message": "Approve quote 1"},
    )
    assert r_sep.status_code == 200
    assert r_sep.json()["intent"] == "unknown"
    assert r_sep.json()["pending_confirmation"] is False

    # Valid multi-option draft quote generation in Quote Generation Agent
    async def mock_gen(messages, *args, **kwargs):
        return json.dumps({
            "intent": "generate_quote",
            "destination_country": "United States",
            "actual_weight": 5.0,
            "courier_name": "DHL",
            "create_as_draft": True,
            "commercial_terms": "Prepaid FCL",
        })

    monkeypatch.setattr(llm_client, "generate_response", mock_gen)
    g1 = client.post(
        "/api/ai/sales-crm/message",
        headers=crm_user["headers"],
        json={"section": "quotations", "session_id": "qg_1", "message": "Draft 5kg DHL quote to US"},
    )
    assert g1.status_code == 200
    gd = g1.json()
    assert gd["status"] == "needs_confirmation"
    assert len(gd["preview"]["carrier_options"]) >= 1
    assert gd["preview"]["status"] == "draft"

    g_conf = client.post(
        "/api/ai/sales-crm/confirm",
        headers=crm_user["headers"],
        json={"confirmation_token": gd["confirmation_token"], "section": "quotations"},
    )
    assert g_conf.status_code == 200
    qid = g_conf.json()["action_result"]["quote_id"]
    qnum = g_conf.json()["action_result"]["quote_number"]

    # Cost & Margin Verification Agent produces full verification report
    async def mock_verify(messages, *args, **kwargs):
        return json.dumps({
            "intent": "verification_report",
            "quote_reference": qnum,
            "handling_cost": 120.0,
        })

    monkeypatch.setattr(llm_client, "generate_response", mock_verify)
    v1 = client.post(
        "/api/ai/sales-crm/message",
        headers=crm_user["headers"],
        json={"section": "quotations_verify", "context_id": qid, "message": f"Generate verification report for {qnum}"},
    )
    assert v1.status_code == 200
    vd = v1.json()
    assert vd["preview"]["type"] == "verification_report"
    assert any(c["component"] == "Handling Cost" and c["amount"] == 120.0 for c in vd["preview"]["itemized_costs"])
