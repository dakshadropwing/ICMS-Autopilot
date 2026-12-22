"""Prompt 6 Final Audit: Complete End-to-End Business Workflows A-E, AI Agent Validation, RBAC & Tenant Isolation."""
import json

from app.ai.llm_client import llm_client
from app.models.audit_log import AuditLog
from app.models.tenant import Tenant, TenantFeature
from app.models.user import User


def _setup_tenant(db, tenant_id: int) -> None:
    if not db.query(Tenant).filter(Tenant.id == tenant_id).first():
        db.add(Tenant(id=tenant_id, company_name=f"Tenant {tenant_id}", slug=f"t{tenant_id}", status="active", is_active=True))
    for key in ("ai_agent", "ai_growth_crm"):
        row = db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant_id, TenantFeature.feature_key == key).first()
        if not row:
            db.add(TenantFeature(tenant_id=tenant_id, feature_key=key, is_enabled=True))
        else:
            row.is_enabled = True
    db.commit()


def test_complete_sales_crm_workflows_a_through_e_and_security(client, make_user, db, monkeypatch):
    _setup_tenant(db, 1)
    _setup_tenant(db, 2)

    crm_user = make_user(role="crm")
    admin_user = make_user(role="admin")
    finance_user = make_user(role="finance")
    pickup_exec = make_user(role="pickup_executive")
    cust_role = make_user(role="customer")
    t2_crm = make_user(role="crm")
    db.query(User).filter(User.id == t2_crm["user_id"]).update({"tenant_id": 2})
    db.commit()

    # ── Workflow A: Lead creation via Lead Agent -> Leads List -> Leads & Pipeline ──
    async def mock_lead_agent(messages, *args, **kwargs):
        return json.dumps({
            "intent": "create_lead",
            "full_name": "Karan Kapoor",
            "company_name": "Kapoor Textiles",
            "phone": "+919820099881",
            "email": "karan@kapoortextiles.example",
            "city": "Mumbai",
            "origin_country": "India",
            "destination_country": "United Arab Emirates",
            "preferred_service": "DHL Express",
            "expected_monthly_shipments": 20,
            "estimated_monthly_value": 55000.0,
            "source": "Referral",
        })

    monkeypatch.setattr(llm_client, "generate_response", mock_lead_agent)
    lead_msg = client.post(
        "/api/ai/sales-crm/message",
        headers=crm_user["headers"],
        json={"section": "leads", "message": "Add Karan Kapoor at Kapoor Textiles Mumbai shipping 20/mo to UAE"},
    )
    assert lead_msg.status_code == 200, lead_msg.text
    assert lead_msg.json()["pending_confirmation"] is True
    lead_tok = lead_msg.json()["confirmation_token"]

    lead_conf = client.post(
        "/api/ai/sales-crm/confirm",
        headers=crm_user["headers"],
        json={"section": "leads", "confirmation_token": lead_tok, "idempotency_key": "wf-a-lead-1"},
    )
    assert lead_conf.status_code == 200, lead_conf.text
    lead_id = lead_conf.json()["action_result"]["lead_id"]

    # Verify appears in Leads List and Pipeline
    leads_list = client.get("/api/crm/leads", headers=crm_user["headers"]).json()
    assert any(l["id"] == lead_id and l["company_name"] == "Kapoor Textiles" for l in leads_list)
    pipeline = client.get("/api/crm/pipeline", headers=crm_user["headers"]).json()
    assert any(item["id"] == lead_id for stg in pipeline.values() for item in stg.get("leads", []))

    # ── Workflow B: Quote generation via Quote Generation Agent ──
    async def mock_quote_agent(messages, *args, **kwargs):
        return json.dumps({
            "intent": "generate_quote",
            "lead_reference": str(lead_id),
            "destination_country": "United Arab Emirates",
            "actual_weight": 5.0,
            "courier_name": "DHL Express",
            "create_as_draft": True,
            "commercial_terms": "Net 15 Days",
        })

    monkeypatch.setattr(llm_client, "generate_response", mock_quote_agent)
    q_msg = client.post(
        "/api/ai/sales-crm/message",
        headers=crm_user["headers"],
        json={"section": "quotations", "message": f"Generate draft 5kg UAE DHL quote for lead {lead_id}"},
    )
    assert q_msg.status_code == 200, q_msg.text
    assert q_msg.json()["pending_confirmation"] is True
    q_tok = q_msg.json()["confirmation_token"]

    q_conf = client.post(
        "/api/ai/sales-crm/confirm",
        headers=crm_user["headers"],
        json={"section": "quotations", "confirmation_token": q_tok, "idempotency_key": "wf-b-quote-1"},
    )
    assert q_conf.status_code == 200, q_conf.text
    quote_id = q_conf.json()["action_result"]["quote_id"]
    quote_num = q_conf.json()["action_result"]["quote_number"]
    assert q_conf.json()["action_result"]["status"] == "draft"

    quotes_list = client.get("/api/crm/quotes", headers=crm_user["headers"]).json()
    assert any(q["id"] == quote_id and q["quote_number"] == quote_num for q in quotes_list)

    # ── Workflow C: Cost & margin verification via independent Cost & Margin Verification Agent ──
    async def mock_verify_agent(messages, *args, **kwargs):
        return json.dumps({
            "intent": "verify_margin",
            "quote_reference": quote_num,
            "handling_cost": 120.0,
            "packaging_cost": 80.0,
            "decision": "verify",
        })

    monkeypatch.setattr(llm_client, "generate_response", mock_verify_agent)
    v_msg = client.post(
        "/api/ai/sales-crm/message",
        headers=crm_user["headers"],
        json={"section": "quotations_verify", "message": f"Verify cost and margin for {quote_num} with handling 120 packaging 80"},
    )
    assert v_msg.status_code == 200, v_msg.text
    v_tok = v_msg.json()["confirmation_token"]

    v_conf = client.post(
        "/api/ai/sales-crm/confirm",
        headers=crm_user["headers"],
        json={"section": "quotations_verify", "confirmation_token": v_tok, "idempotency_key": "wf-c-verify-1"},
    )
    assert v_conf.status_code == 200, v_conf.text
    assert v_conf.json()["action_result"]["verification_status"] in ("verified", "requires_correction")

    bd_res = client.get(f"/api/crm/quotes/{quote_id}/breakdown", headers=crm_user["headers"])
    assert bd_res.status_code == 200
    assert any(item["component"] == "Handling Cost" and item["amount"] == 120.0 for item in bd_res.json()["itemized_costs"])
    pdf_res = client.get(f"/api/crm/quotes/{quote_id}/pdf", headers=crm_user["headers"])
    assert pdf_res.status_code == 200 and pdf_res.content.startswith(b"%PDF")

    # ── Workflow D: Customer conversion -> duplicate check -> preserve history -> Customer Management Agent ──
    conv_res = client.post(
        f"/api/crm/leads/{lead_id}/convert",
        headers=crm_user["headers"],
        json={"create_new_customer": True, "reuse_existing_if_matched": True},
    )
    assert conv_res.status_code == 200, conv_res.text
    cust_id = conv_res.json()["customer_id"]

    # Duplicate check detects created customer
    dup_chk = client.post(
        "/api/crm/customers/check-duplicates",
        headers=crm_user["headers"],
        json={"email": "karan@kapoortextiles.example"},
    )
    assert dup_chk.status_code == 200 and dup_chk.json()["has_duplicates"] is True

    cust_list = client.get("/api/crm/customers", headers=crm_user["headers"]).json()
    assert any(c["id"] == cust_id and c["company_name"] == "Kapoor Textiles" for c in cust_list)

    c360 = client.get(f"/api/crm/customers/{cust_id}/360", headers=crm_user["headers"]).json()
    assert any(l["id"] == lead_id for l in c360["linked_leads"])
    assert any(q["id"] == quote_id for q in c360["quotes"])

    async def mock_cust_agent(messages, *args, **kwargs):
        return json.dumps({"intent": "summarize_customer", "customer_reference": "Kapoor Textiles"})

    monkeypatch.setattr(llm_client, "generate_response", mock_cust_agent)
    ca_res = client.post(
        "/api/ai/sales-crm/message",
        headers=crm_user["headers"],
        json={"section": "customers", "message": "Summarise Kapoor Textiles"},
    )
    assert ca_res.status_code == 200 and "Kapoor Textiles" in ca_res.json()["reply"]

    # ── Workflow E: Analytics & Analytics Agent reflect Workflows A-D + Read-Only Guard ──
    ana_res = client.get("/api/crm/analytics/summary?period=30d", headers=crm_user["headers"])
    assert ana_res.status_code == 200
    ana = ana_res.json()
    assert ana["total_leads"] >= 1
    assert ana["won_leads"] >= 1
    assert ana["total_quotes"] >= 1
    assert any(c["customer_id"] == cust_id for c in ana["customer_quoted_business"])

    async def mock_ana_agent(messages, *args, **kwargs):
        return json.dumps({"intent": "quotation_analytics", "period": "30d"})

    monkeypatch.setattr(llm_client, "generate_response", mock_ana_agent)
    aa_res = client.post(
        "/api/ai/sales-crm/message",
        headers=crm_user["headers"],
        json={"section": "analytics", "message": "How many quotations are generated and awaiting verification?"},
    )
    assert aa_res.status_code == 200 and aa_res.json()["pending_confirmation"] is False

    # ── Security & Tenant Isolation Checks ──
    assert client.get("/api/crm/leads", headers=pickup_exec["headers"]).status_code == 403
    assert client.get("/api/crm/leads", headers=cust_role["headers"]).status_code == 403
    assert client.get("/api/crm/analytics/summary?period=30d", headers=finance_user["headers"]).status_code == 200
    assert client.post("/api/crm/customers", headers=finance_user["headers"], json={"full_name": "X", "email": "x@x.com"}).status_code == 403
    assert client.patch(f"/api/crm/customers/{cust_id}/status", headers=crm_user["headers"], json={"customer_status": "archived"}).status_code == 403
    assert client.patch(f"/api/crm/customers/{cust_id}/status", headers=admin_user["headers"], json={"customer_status": "inactive"}).status_code == 200

    # Tenant 2 isolation
    assert client.get(f"/api/crm/customers/{cust_id}/360", headers=t2_crm["headers"]).status_code == 404
    assert client.get(f"/api/crm/quotes/{quote_id}/breakdown", headers=t2_crm["headers"]).status_code == 404
    assert db.query(AuditLog).filter(AuditLog.tenant_id == 1).count() >= 4

    # Clean up test-created CRM rows so downstream summary count assertions remain isolated
    from app.models.crm import CRMLead, CRMQuotation
    db.query(CRMQuotation).filter(CRMQuotation.id == quote_id).delete(synchronize_session=False)
    db.query(CRMLead).filter(CRMLead.id == lead_id).delete(synchronize_session=False)
    db.commit()
