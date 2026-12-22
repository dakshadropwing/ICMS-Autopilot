"""Phase 2 tests: Section-scoped Sales & CRM AI Agents, RBAC, confirmation, and tenant isolation."""
import json
import uuid

from app.ai.llm_client import LLMProviderError, LLMResponse, llm_client
from app.core.security import get_password_hash
from app.models.audit_log import AuditLog
from app.models.crm import CRMLead
from app.models.tenant import Tenant, TenantFeature
from app.models.user import User


def _enable_ai(db, tenant_id: int, key: str = "ai_agent", enabled: bool = True) -> None:
    if not db.query(Tenant).filter(Tenant.id == tenant_id).first():
        db.add(Tenant(id=tenant_id, company_name=f"T{tenant_id}", slug=f"t{tenant_id}-{uuid.uuid4().hex[:5]}", status="active", is_active=True))
        db.flush()
    row = db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant_id, TenantFeature.feature_key == key).first()
    if row:
        row.is_enabled = enabled
    else:
        db.add(TenantFeature(tenant_id=tenant_id, feature_key=key, is_enabled=enabled))
    db.commit()


def test_pipeline_leads_quotations_preview_and_confirm_flow(client, make_user, db, monkeypatch):
    _enable_ai(db, 1, "ai_agent", True)
    crm = make_user(role="crm")
    admin = make_user(role="admin")

    # 1. Lead Agent: preview create -> confirm -> DB persisted once -> replay rejected
    async def mock_create_lead(messages, *args, **kwargs):
        return LLMResponse(
            content=json.dumps({
                "intent": "create_lead",
                "full_name": "Kiran Polymers",
                "phone": "+919822334455",
                "email": "kiran@polymers.in",
                "company_name": "Kiran Polymers Pvt Ltd",
                "expected_monthly_shipments": 20,
                "estimated_monthly_value": 45000,
            }),
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", mock_create_lead)
    prev = client.post(
        "/api/ai/sales-crm/message",
        headers=crm["headers"],
        json={"section": "leads", "message": "Add Kiran Polymers +919822334455 45k/mo"},
    )
    assert prev.status_code == 200, prev.text
    pbody = prev.json()
    assert pbody["status"] == "needs_confirmation"
    assert pbody["pending_confirmation"] is True
    token = pbody["confirmation_token"]

    # Token bound to 'leads' cannot be confirmed against 'pipeline'
    wrong_sec = client.post(
        "/api/ai/sales-crm/confirm",
        headers=crm["headers"],
        json={"section": "pipeline", "confirmation_token": token},
    )
    assert wrong_sec.status_code == 403

    # Fresh preview & confirm in 'leads'
    prev2 = client.post(
        "/api/ai/sales-crm/message",
        headers=crm["headers"],
        json={"section": "leads", "message": "Add Kiran Polymers +919822334455 45k/mo"},
    )
    tok2 = prev2.json()["confirmation_token"]
    conf = client.post(
        "/api/ai/sales-crm/confirm",
        headers=crm["headers"],
        json={"section": "leads", "confirmation_token": tok2},
    )
    assert conf.status_code == 200, conf.text
    cbody = conf.json()
    assert cbody["status"] == "action_taken"
    lead_id = cbody["action_result"]["lead_id"]

    # Replay rejected
    replay = client.post(
        "/api/ai/sales-crm/confirm",
        headers=crm["headers"],
        json={"section": "leads", "confirmation_token": tok2},
    )
    assert replay.status_code >= 400

    # 2. Pipeline Agent: move_stage preview + confirm
    async def mock_move(messages, *args, **kwargs):
        return LLMResponse(
            content=json.dumps({
                "intent": "move_stage",
                "lead_reference": str(lead_id),
                "new_stage": "Qualified",
                "notes": "Confirmed requirements",
            }),
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", mock_move)
    mp = client.post(
        "/api/ai/sales-crm/message",
        headers=crm["headers"],
        json={"section": "pipeline", "message": f"Move lead {lead_id} to Qualified"},
    )
    assert mp.status_code == 200, mp.text
    mc = client.post(
        "/api/ai/sales-crm/confirm",
        headers=crm["headers"],
        json={"section": "pipeline", "confirmation_token": mp.json()["confirmation_token"]},
    )
    assert mc.status_code == 200, mc.text
    assert mc.json()["action_result"]["pipeline_stage"] == "Qualified"

    # 3. Quotations Agent: generate_quote preview + confirm + margin check
    async def mock_quote(messages, *args, **kwargs):
        return LLMResponse(
            content=json.dumps({
                "intent": "generate_quote",
                "lead_reference": str(lead_id),
                "destination_country": "United States",
                "actual_weight": 4.0,
                "courier_name": "DHL",
            }),
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", mock_quote)
    qp = client.post(
        "/api/ai/sales-crm/message",
        headers=crm["headers"],
        json={"section": "quotations", "message": "Generate 4kg US DHL quote"},
    )
    assert qp.status_code == 200, qp.text
    q_preview = qp.json()["preview"]
    assert q_preview["vendor_cost_estimate"] > 0
    assert "gross_margin_pct" in q_preview
    qc = client.post(
        "/api/ai/sales-crm/confirm",
        headers=crm["headers"],
        json={"section": "quotations", "confirmation_token": qp.json()["confirmation_token"]},
    )
    assert qc.status_code == 200, qc.text
    assert qc.json()["action_result"]["quote_number"].startswith("QUO-")
    assert db.query(CRMLead).filter(CRMLead.id == lead_id).first() is not None
    assert admin["headers"]


def test_customers_rbac_analytics_readonly_and_provider_failure(client, make_user, db, monkeypatch):
    _enable_ai(db, 1, "ai_agent", True)
    _enable_ai(db, 2, "ai_agent", True)

    crm = make_user(role="crm")
    admin = make_user(role="admin")
    cust_role = make_user(role="customer")
    driver = make_user(role="driver")
    target_cust = make_user(role="customer")

    t2_cust = User(
        tenant_id=2,
        email=f"t2c-{uuid.uuid4().hex[:5]}@uniex.in",
        hashed_password=get_password_hash("Password123!"),
        full_name="Tenant2 Cust",
        phone="+919700112233",
        role="customer",
        is_active=True,
        is_verified=True,
    )
    db.add(t2_cust)
    db.commit()

    # Unauthorized roles blocked at router
    assert client.post(
        "/api/ai/sales-crm/message",
        headers=cust_role["headers"],
        json={"section": "leads", "message": "hi"},
    ).status_code == 403
    assert client.post(
        "/api/ai/sales-crm/message",
        headers=driver["headers"],
        json={"section": "customers", "message": "hi"},
    ).status_code == 403

    # Customers section: CRM user cannot modify credit facility (admin-only), while admin can
    async def mock_credit(messages, *args, **kwargs):
        return LLMResponse(
            content=json.dumps({
                "intent": "update_credit_facility",
                "customer_reference": str(target_cust["user_id"]),
                "credit_limit": 75000.0,
                "is_credit_approved": True,
            }),
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", mock_credit)
    crm_credit = client.post(
        "/api/ai/sales-crm/message",
        headers=crm["headers"],
        json={"section": "customers", "message": "Set credit 75000"},
    )
    assert crm_credit.status_code == 200
    assert crm_credit.json()["status"] == "forbidden"

    adm_credit = client.post(
        "/api/ai/sales-crm/message",
        headers=admin["headers"],
        json={"section": "customers", "message": "Set credit 75000"},
    )
    assert adm_credit.status_code == 200
    assert adm_credit.json()["pending_confirmation"] is True
    conf_credit = client.post(
        "/api/ai/sales-crm/confirm",
        headers=admin["headers"],
        json={"section": "customers", "confirmation_token": adm_credit.json()["confirmation_token"]},
    )
    assert conf_credit.status_code == 200
    assert conf_credit.json()["action_result"]["credit_limit"] == 75000.0

    # Cross-tenant customer lookup returns not-found
    async def mock_cross_lookup(messages, *args, **kwargs):
        return LLMResponse(
            content=json.dumps({"intent": "lookup_customer", "customer_reference": str(t2_cust.id)}),
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", mock_cross_lookup)
    cross = client.post(
        "/api/ai/sales-crm/message",
        headers=crm["headers"],
        json={"section": "customers", "message": f"lookup {t2_cust.id}"},
    )
    assert cross.status_code == 200
    assert cross.json()["status"] == "needs_more_info"

    # Analytics section returns real summary & overview telemetry
    async def mock_analytics(messages, *args, **kwargs):
        return LLMResponse(
            content=json.dumps({"intent": "crm_funnel", "period": "30d"}),
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", mock_analytics)
    ana = client.post(
        "/api/ai/sales-crm/message",
        headers=crm["headers"],
        json={"section": "analytics", "message": "show CRM funnel 30d"},
    )
    assert ana.status_code == 200
    assert ana.json()["pending_confirmation"] is False
    assert ana.json()["preview"]["type"] == "analytics_snapshot"

    # Provider failure -> explicit unavailable + AuditLog
    async def mock_fail(*args, **kwargs):
        raise LLMProviderError("test_provider", "timeout")

    monkeypatch.setattr(llm_client, "generate_response", mock_fail)
    fail_res = client.post(
        "/api/ai/sales-crm/message",
        headers=crm["headers"],
        json={"section": "analytics", "message": "summary"},
    )
    assert fail_res.status_code == 200
    assert fail_res.json()["status"] == "unavailable"
    assert db.query(AuditLog).filter(AuditLog.action == "ai.provider_failure", AuditLog.entity_id == "analytics").first() is not None

    # Disable ai_growth_crm -> 403
    _enable_ai(db, 1, "ai_growth_crm", False)
    try:
        gated = client.get("/api/ai/sales-crm/overview?section=leads", headers=crm["headers"])
        assert gated.status_code == 403
    finally:
        _enable_ai(db, 1, "ai_growth_crm", True)
