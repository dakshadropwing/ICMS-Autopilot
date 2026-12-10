"""Sales & Quotation Agent (Agent 3) — valid/invalid input, missing info,
real pricing-engine integration, provider/CRM failure, margin-floor
visibility, quote persistence, tenant isolation, and the deliberate
quote-to-booking scope boundary.

Depends on the lane/rate-card fixture seeded by conftest.py's
`seed_default_lanes` (TEST-GB/TEST-US/etc.) so quotes actually price through
the real `calculate_pricing` — this is not a parallel pricing path.
"""
import json

import pytest

from app.ai.agents.quotation_agent import sales_quotation_agent
from app.ai.llm_client import LLMProviderError, LLMResponse, llm_client
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.audit_log import AuditLog
from app.models.crm import CRMQuotation
from app.models.shipment import Shipment


def _mock_llm(monkeypatch, content: str = None, raise_error: bool = False):
    async def _fake(*args, **kwargs):
        if raise_error:
            raise LLMProviderError("mock", "simulated failure")
        return LLMResponse(content=content, model="test-mock", provider="mock")
    monkeypatch.setattr(llm_client, "generate_response", _fake)


def _extraction_json(**overrides) -> str:
    base = {
        "is_shipping_quote_request": True,
        "customer_name": None, "customer_phone": None, "customer_email": None,
        "origin_country": None, "origin_pincode": None, "destination_country": None,
        "actual_weight": None, "length": None, "width": None, "height": None,
        "category": None, "courier_name": None, "notes": None,
        "follow_up_question": None,
    }
    base.update(overrides)
    return json.dumps(base)


def test_incomplete_enquiry_asks_for_missing_fields_and_creates_no_quote(client, db, monkeypatch):
    before = db.query(CRMQuotation).count()
    _mock_llm(monkeypatch, _extraction_json(
        destination_country="United Kingdom", actual_weight=3.0,
        follow_up_question="What's your name and phone number?",
    ))
    resp = client.post("/api/ai/quotations/request", json={"message": "quote to the UK for 3kg"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "needs_more_info"
    assert set(body["missing_fields"]) == {"customer_name", "customer_phone"}
    assert body["quote_id"] is None
    assert db.query(CRMQuotation).count() == before


def test_valid_quote_created_through_real_pricing_engine(client, db, monkeypatch):
    _mock_llm(monkeypatch, _extraction_json(
        customer_name="Test Customer", customer_phone="9876501111",
        destination_country="United Kingdom", actual_weight=2.0,
    ))
    resp = client.post("/api/ai/quotations/request", json={
        "message": "2kg parcel to the UK, I'm Test Customer, 9876501111",
    })
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "recorded"
    assert body["quote_number"] and body["quote_number"].startswith("QUO-")
    assert body["final_total"] is not None and body["final_total"] > 0
    assert body["currency"] == "INR"
    # Never expose internal cost/margin signals to the caller.
    assert "base_rate" not in body
    assert "gross_margin_percentage" not in body
    assert "requires_ceo_approval" not in body

    quote = db.query(CRMQuotation).filter(CRMQuotation.id == body["quote_id"]).first()
    assert quote is not None
    assert quote.destination_country == "United Kingdom"
    assert quote.actual_weight == 2.0
    assert quote.final_total == body["final_total"]

    audit_row = db.query(AuditLog).filter(
        AuditLog.action == "ai.quotation_created", AuditLog.entity_id == str(quote.id),
    ).first()
    assert audit_row is not None


def test_invalid_model_output_creates_no_quote(client, db, monkeypatch):
    _mock_llm(monkeypatch, "not json, the model misbehaved")
    resp = client.post("/api/ai/quotations/request", json={"message": "quote please"})
    body = resp.json()
    assert body["status"] == "invalid_input"
    assert body["quote_id"] is None


def test_provider_failure_is_explicit_and_creates_no_quote(client, db, monkeypatch):
    _mock_llm(monkeypatch, raise_error=True)
    resp = client.post("/api/ai/quotations/request", json={"message": "quote to Germany, 1kg"})
    body = resp.json()
    assert body["status"] == "unavailable"
    assert body["quote_id"] is None
    assert db.query(AuditLog).filter(AuditLog.action == "ai.provider_failure").first() is not None


def test_unserviceable_destination_reports_unavailable_not_a_fake_quote(client, db, monkeypatch):
    """No lane/partner exists for this destination in the test fixture —
    crm_service.create_customer_quote_request will find zero pricing options.
    The agent must say so, never fabricate a price."""
    _mock_llm(monkeypatch, _extraction_json(
        customer_name="No Route", customer_phone="9876502222",
        destination_country="Antarctica", actual_weight=1.0,
    ))
    resp = client.post("/api/ai/quotations/request", json={"message": "1kg to Antarctica, No Route, 9876502222"})
    body = resp.json()
    # Either a genuine zero-cost/empty-options quote or an explicit failure —
    # never a plausible-looking fabricated price for an unserviceable lane.
    if body["status"] == "recorded":
        assert body["final_total"] in (None, 0, 0.0)
    else:
        assert body["status"] == "unavailable"


def test_margin_floor_flag_is_surfaced_without_exposing_numbers(client, db, monkeypatch):
    """Forces the real pricing engine's own margin-floor check to trip, by
    monkeypatching calculate_pricing's result just enough to simulate a
    RED_MARGIN_RISK option — proves the agent reads and reacts to the real
    flag rather than inventing approval language unconditionally."""
    import app.ai.tools.quotation_tools as qt

    class _FakeOption:
        courier_name = "DHL"
        service_name = "Express Worldwide"
        requires_ceo_approval = True

    class _FakeResult:
        options = [_FakeOption()]

    original = qt.calculate_pricing
    monkeypatch.setattr(qt, "calculate_pricing", lambda req, db: _FakeResult())

    _mock_llm(monkeypatch, _extraction_json(
        customer_name="Margin Case", customer_phone="9876503333",
        destination_country="United Kingdom", actual_weight=1.0,
    ))
    resp = client.post("/api/ai/quotations/request", json={"message": "1kg to UK, Margin Case, 9876503333"})
    body = resp.json()
    assert body["status"] == "recorded"
    assert "review" in body["reply"].lower()
    # Still no raw margin numbers or the flag itself in the customer-facing payload.
    assert "requires_ceo_approval" not in body
    assert "gross_margin" not in json.dumps(body)

    monkeypatch.setattr(qt, "calculate_pricing", original)


def test_crm_quotation_failure_reports_unavailable_not_false_success(client, db, monkeypatch):
    """A negative actual_weight is truthy (so it passes the agent's own
    missing-field check) but fails QuotationRequestCreate's own validator —
    the tool's try/except must catch it, and the agent must never claim
    success. (Zero would be caught earlier, as "missing", by the same
    falsy-value check Agent 2's lead_agent.py uses — this test specifically
    targets the later, real-validator failure path instead.)"""
    _mock_llm(monkeypatch, _extraction_json(
        customer_name="Bad Weight", customer_phone="9876504444",
        destination_country="United Kingdom", actual_weight=-5,
    ))
    resp = client.post("/api/ai/quotations/request", json={"message": "-5kg to UK, Bad Weight, 9876504444"})
    body = resp.json()
    assert body["status"] == "unavailable"
    assert db.query(CRMQuotation).filter(CRMQuotation.destination_country == "United Kingdom", CRMQuotation.actual_weight == -5).count() == 0


def test_duplicate_requests_create_separate_quotes_not_silently_merged(client, db, monkeypatch):
    """Unlike leads, quotations have no dedup-by-contact in the existing CRM
    service — each request is a distinct quote. Documents actual behavior."""
    _mock_llm(monkeypatch, _extraction_json(
        customer_name="Repeat Customer", customer_phone="9876505555",
        destination_country="United Kingdom", actual_weight=1.0,
    ))
    r1 = client.post("/api/ai/quotations/request", json={"message": "1kg to UK, Repeat Customer, 9876505555"})
    r2 = client.post("/api/ai/quotations/request", json={"message": "1kg to UK, Repeat Customer, 9876505555"})
    assert r1.json()["quote_number"] != r2.json()["quote_number"]
    assert db.query(CRMQuotation).filter(CRMQuotation.customer_id == None, CRMQuotation.destination_country == "United Kingdom").count() >= 2


def test_agent_never_converts_a_quote_to_a_booking(client, db, monkeypatch):
    """accept_quotation_and_book is staff-only (require_role) at the API
    layer — this agent must never call it. No Shipment should ever appear
    as a side effect of an AI quotation request."""
    before = db.query(Shipment).count()
    _mock_llm(monkeypatch, _extraction_json(
        customer_name="No Booking", customer_phone="9876506666",
        destination_country="United Kingdom", actual_weight=1.0,
    ))
    client.post("/api/ai/quotations/request", json={"message": "1kg to UK, No Booking, 9876506666"})
    assert db.query(Shipment).count() == before


def test_cross_tenant_quote_lookup_is_isolated(client, db, monkeypatch):
    _mock_llm(monkeypatch, _extraction_json(
        customer_name="Tenant One", customer_phone="9876507777",
        destination_country="United Kingdom", actual_weight=1.0,
    ))
    r1 = client.post(
        "/api/ai/quotations/request",
        json={"message": "1kg to UK, Tenant One, 9876507777"},
        headers={"X-Tenant-ID": "1"},
    )
    quote_number = r1.json()["quote_number"]

    from app.ai.tools.quotation_tools import find_crm_quotation_by_number
    other_tenant = find_crm_quotation_by_number(tenant_id=999, quote_number=quote_number)
    assert other_tenant["found"] is False

    same_tenant = find_crm_quotation_by_number(tenant_id=1, quote_number=quote_number)
    assert same_tenant["found"] is True


def test_conversation_state_persists_across_turns(client, db, monkeypatch):
    _mock_llm(monkeypatch, _extraction_json(destination_country="Germany", actual_weight=4.0,
                                              follow_up_question="What's your name and phone?"))
    r1 = client.post("/api/ai/quotations/request", json={"message": "4kg to Germany"})
    session_id = r1.json()["session_id"]

    conv = db.query(AIConversation).filter(AIConversation.session_id == session_id).first()
    assert conv.agent_state.get("destination_country") == "Germany"
    assert conv.agent_state.get("actual_weight") == 4.0

    msgs = db.query(AIMessage).filter(AIMessage.conversation_id == conv.id).all()
    assert len(msgs) == 2


def test_mismatched_authenticated_identity_gets_a_fresh_conversation(client, db, monkeypatch, make_user):
    """A shared browser where a second, different logged-in user reuses the
    same session_id must get a fresh conversation, never continue the first
    user's thread (which could otherwise leak quote/pricing context)."""
    from app.models.ai_conversation import AIConversation

    user_a = make_user()
    user_b = make_user()

    _mock_llm(monkeypatch, _extraction_json(
        customer_name="User A", customer_phone="9876588801",
        destination_country="United Kingdom", actual_weight=1.0,
    ))
    r1 = client.post(
        "/api/ai/quotations/request",
        json={"message": "1kg to UK, User A, 9876588801"},
        headers=user_a["headers"],
    )
    session_id = r1.json()["session_id"]
    conv = db.query(AIConversation).filter(
        AIConversation.session_id == session_id, AIConversation.agent_type == "quotation_agent",
    ).first()
    assert conv.user_id == user_a["user_id"]

    _mock_llm(monkeypatch, _extraction_json(
        customer_name="User B", customer_phone="9876588802",
        destination_country="United Kingdom", actual_weight=1.0,
    ))
    client.post(
        "/api/ai/quotations/request",
        json={"message": "1kg to UK, User B, 9876588802", "session_id": session_id},
        headers=user_b["headers"],
    )
    convs_for_session = db.query(AIConversation).filter(
        AIConversation.session_id == session_id, AIConversation.agent_type == "quotation_agent",
    ).all()
    assert len(convs_for_session) == 2
    owners = {c.user_id for c in convs_for_session}
    assert owners == {user_a["user_id"], user_b["user_id"]}
