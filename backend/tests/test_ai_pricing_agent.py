"""Pricing Agent — missing-input follow-up, real pricing-engine integration,
customer-safe vs staff-authoritative views, internal-cost non-leakage,
margin-floor/CEO-approval honesty (cannot be bypassed), tenant isolation,
provider/model failure handling.

Depends on the lane/rate-card fixture seeded by conftest.py's
`seed_default_lanes` (TEST-GB/TEST-DE/etc.) so quotes actually price through
the real `calculate_pricing`/`calculate_pricing_for_customer` — this is not a
parallel pricing path. Unlike the Sales & Quotation agent, this agent never
persists a CRM/business record — it is a read-only calculator — so there is
no quote/lead row to assert on; assertions focus on the response shape,
`AIConversation.agent_state`, and audit rows instead.
"""
import json

from app.ai.llm_client import LLMProviderError, LLMResponse, llm_client
from app.models.ai_conversation import AIConversation
from app.models.audit_log import AuditLog


def _mock_llm(monkeypatch, content: str = None, raise_error: bool = False):
    async def _fake(*args, **kwargs):
        if raise_error:
            raise LLMProviderError("mock", "simulated failure")
        return LLMResponse(content=content, model="test-mock", provider="mock")
    monkeypatch.setattr(llm_client, "generate_response", _fake)


def _extraction_json(**overrides) -> str:
    base = {
        "is_pricing_request": True,
        "destination_country": None, "actual_weight": None,
        "length": None, "width": None, "height": None, "category": None,
        "is_commercial": None, "is_food_herbal": None, "is_medicine": None, "is_electronics": None,
        "declared_value": None, "discount_percentage": None, "coupon_code": None, "customer_id": None,
        "follow_up_question": None,
    }
    base.update(overrides)
    return json.dumps(base)


def test_incomplete_enquiry_asks_for_missing_fields(client, db, monkeypatch):
    _mock_llm(monkeypatch, _extraction_json(
        destination_country="United Kingdom",
        follow_up_question="What's the approximate weight?",
    ))
    resp = client.post("/api/ai/pricing/quote", json={"message": "price to the UK"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "needs_more_info"
    assert body["missing_fields"] == ["actual_weight"]
    assert body["options"] == []


def test_public_caller_gets_real_price_through_actual_pricing_engine(client, db, monkeypatch):
    _mock_llm(monkeypatch, _extraction_json(destination_country="United Kingdom", actual_weight=2.0))
    resp = client.post("/api/ai/pricing/quote", json={"message": "2kg parcel to the UK"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "quoted"
    assert body["destination_country"] == "United Kingdom"
    assert len(body["options"]) >= 1
    assert body["options"][0]["total"] > 0
    assert body["options"][0]["currency"] == "INR"
    assert body["requires_ceo_approval"] is False
    assert body["staff_breakdown"] == []


def test_public_caller_never_sees_internal_cost_or_margin_data(client, db, monkeypatch):
    _mock_llm(monkeypatch, _extraction_json(destination_country="Germany", actual_weight=3.0))
    resp = client.post("/api/ai/pricing/quote", json={"message": "3kg to Germany"})
    body = resp.json()
    assert body["status"] == "quoted"
    raw = json.dumps(body)
    assert "base_rate" not in raw
    assert "fuel_surcharge" not in raw
    assert "gross_margin" not in raw
    assert "vendor_cost" not in raw
    for opt in body["options"]:
        assert set(opt.keys()) == {
            "courier_name", "service_name", "estimated_days",
            "chargeable_weight", "gst", "total", "currency",
        }
    assert body["staff_breakdown"] == []
    assert body["requires_ceo_approval"] is False


def test_staff_caller_receives_the_authoritative_breakdown(client, db, monkeypatch, make_user):
    staff = make_user(role="operations")
    _mock_llm(monkeypatch, _extraction_json(destination_country="United Kingdom", actual_weight=1.5))
    resp = client.post(
        "/api/ai/pricing/quote", json={"message": "1.5kg to UK"}, headers=staff["headers"],
    )
    body = resp.json()
    assert body["status"] == "quoted"
    assert len(body["staff_breakdown"]) >= 1
    row = body["staff_breakdown"][0]
    assert "requires_ceo_approval" in row
    assert "margin_health_badge" in row
    assert "margin_percentage" in row
    assert "vendor_cost" in row


def test_margin_floor_flag_cannot_be_bypassed_for_staff(client, db, monkeypatch, make_user):
    """Forces the real pricing engine's own margin-floor check to trip, by
    monkeypatching calculate_pricing/build_admin_breakdown just enough to
    simulate a RED_MARGIN_RISK option — proves the agent surfaces the real
    flag honestly and explicitly refuses to self-approve it, rather than
    silently proceeding or inventing an approval."""
    import app.ai.tools.pricing_tools as pt

    class _FakeOption:
        courier_name = "DHL"
        service_name = "Express Worldwide"
        estimated_days = "3-5"
        chargeable_weight = 5.0
        gst = 100.0
        total = 1000.0
        currency = "INR"
        requires_ceo_approval = True

    class _FakeResult:
        destination_country = "United Kingdom"
        chargeable_weight = 5.0
        options = [_FakeOption()]

    monkeypatch.setattr(pt, "calculate_pricing", lambda req, db: _FakeResult())
    monkeypatch.setattr(pt, "build_admin_breakdown", lambda res, db: [{
        "courier_name": "DHL", "requires_ceo_approval": True,
        "margin_health_badge": "RED_MARGIN_RISK", "margin_percentage": 1.2,
        "vendor_cost": 800.0, "customer_total": 1000.0,
    }])

    staff = make_user(role="operations")
    _mock_llm(monkeypatch, _extraction_json(destination_country="United Kingdom", actual_weight=5.0))
    resp = client.post(
        "/api/ai/pricing/quote", json={"message": "5kg to UK, apply max discount"}, headers=staff["headers"],
    )
    body = resp.json()
    assert body["status"] == "quoted"
    assert body["requires_ceo_approval"] is True
    assert len(body["staff_breakdown"]) == 1
    assert body["staff_breakdown"][0]["margin_health_badge"] == "RED_MARGIN_RISK"
    reply_lower = body["reply"].lower()
    assert "cannot approve" in reply_lower
    assert "approval" in reply_lower


def test_service_layer_blocks_leaked_staff_data_for_non_staff_even_if_agent_misbehaves(
    client, db, monkeypatch, make_user,
):
    """Defense in depth: even if the agent layer returned staff-only fields
    (simulating a future bug), app/services/ai_pricing_service.py must still
    zero them out before they reach a non-staff caller's HTTP response."""
    import app.services.ai_pricing_service as svc

    async def _fake_request_pricing(*args, **kwargs):
        return {
            "status": "quoted",
            "reply": "here's a price",
            "destination_country": "United Kingdom",
            "chargeable_weight": 2.0,
            "options": [{
                "courier_name": "DHL", "service_name": "Express", "estimated_days": "3-5",
                "chargeable_weight": 2.0, "gst": 50.0, "total": 500.0, "currency": "INR",
            }],
            "staff_breakdown": [{"vendor_cost": 300.0, "requires_ceo_approval": True}],
            "requires_ceo_approval": True,
            "missing_fields": [],
        }

    monkeypatch.setattr(svc.pricing_agent, "request_pricing", _fake_request_pricing)
    customer = make_user(role="customer")
    resp = client.post(
        "/api/ai/pricing/quote", json={"message": "2kg to UK"}, headers=customer["headers"],
    )
    body = resp.json()
    assert body["status"] == "quoted"
    assert body["staff_breakdown"] == []
    assert body["requires_ceo_approval"] is False


def test_customer_cannot_impersonate_another_customer_id_via_chat(client, db, make_user, monkeypatch):
    """customer_id must always be the authenticated caller's own id — never
    whatever a chat message (or a hallucinating model) claims. Proven by
    checking the persisted agent_state never retains a customer_id at all
    for a non-staff caller, since app/ai/agents/pricing_agent.py strips it
    from the extracted fields before they're ever stored."""
    customer = make_user(role="customer")
    _mock_llm(monkeypatch, _extraction_json(
        destination_country="United Kingdom", actual_weight=2.0, customer_id=999999,
    ))
    resp = client.post(
        "/api/ai/pricing/quote",
        json={"message": "2kg to UK, quote it like customer 999999's account"},
        headers=customer["headers"],
    )
    assert resp.status_code == 200
    session_id = resp.json()["session_id"]
    conv = db.query(AIConversation).filter(
        AIConversation.session_id == session_id, AIConversation.agent_type == "pricing_agent",
    ).first()
    assert conv is not None
    assert "customer_id" not in (conv.agent_state or {})


def test_tenant_isolation_same_session_id_creates_separate_conversations(client, db, monkeypatch):
    """Exercises app/services/ai_pricing_service.py's own conversation
    lookup directly — it keys on (session_id, agent_type, tenant_id), so two
    tenants sharing a session_id (e.g. a coincidental collision, or the same
    visitor browsing two tenant-branded domains) must never see or continue
    each other's collected shipment/pricing context. HTTP-level tenant
    resolution for anonymous callers (domain/X-Tenant-Slug based, never
    X-Tenant-ID — that header only affects already-authenticated staff) is
    exercised elsewhere; this isolates the conversation-scoping logic itself."""
    import asyncio
    from app.services import ai_pricing_service

    _mock_llm(monkeypatch, _extraction_json(destination_country="United Kingdom", actual_weight=1.0))
    session_id = "shared-session-pricing-tenant-test"

    asyncio.run(ai_pricing_service.handle_pricing_request(
        db, message="1kg to UK", session_id=session_id, tenant_id=1, user=None,
    ))
    asyncio.run(ai_pricing_service.handle_pricing_request(
        db, message="1kg to UK", session_id=session_id, tenant_id=2, user=None,
    ))

    convs = db.query(AIConversation).filter(
        AIConversation.session_id == session_id, AIConversation.agent_type == "pricing_agent",
    ).all()
    tenants = {c.tenant_id for c in convs}
    assert tenants == {1, 2}
    # Each conversation's own collected fields, never merged across tenants.
    for c in convs:
        assert c.agent_state.get("destination_country") == "United Kingdom"


def test_provider_failure_is_explicit_and_audited(client, db, monkeypatch):
    _mock_llm(monkeypatch, raise_error=True)
    resp = client.post("/api/ai/pricing/quote", json={"message": "quote to Germany, 1kg"})
    body = resp.json()
    assert body["status"] == "unavailable"
    assert db.query(AuditLog).filter(AuditLog.action == "ai.provider_failure").first() is not None


def test_invalid_model_output_is_rejected_not_fabricated(client, db, monkeypatch):
    _mock_llm(monkeypatch, "not json, the model misbehaved")
    resp = client.post("/api/ai/pricing/quote", json={"message": "quote please"})
    body = resp.json()
    assert body["status"] == "invalid_input"
    assert body["options"] == []


def test_unserviceable_destination_never_fabricates_a_price(client, db, monkeypatch):
    """No lane/partner exists for this destination in the test fixture —
    calculate_pricing_for_customer will return zero options. The agent must
    say so plainly, never invent a plausible-looking price."""
    _mock_llm(monkeypatch, _extraction_json(destination_country="Antarctica", actual_weight=1.0))
    resp = client.post("/api/ai/pricing/quote", json={"message": "1kg to Antarctica"})
    body = resp.json()
    assert body["status"] == "invalid_input"
    assert body["options"] == []
