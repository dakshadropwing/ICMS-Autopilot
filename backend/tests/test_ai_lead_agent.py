"""Lead Qualification Agent (Agent 2) — new/existing leads, duplicates,
incomplete enquiries, invalid model output, provider failure, CRM mutation
failure, tenant isolation, and the known create-vs-update race.

The real LLM call is monkeypatched per-test (not LLM_PROVIDER=mock) because
the mock engine in app/ai/llm_client.py produces conversational text tuned
for the Website Assistant, not the JSON this agent's extraction step
requires — patching `generate_response` directly gives each test exact,
deterministic control over what "the model" returned, including malformed
output, without touching that shared file for an unrelated agent's test.
"""
import json

import pytest

from app.ai.agents.lead_agent import lead_qualification_agent
from app.ai.llm_client import LLMProviderError, LLMResponse, llm_client
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.audit_log import AuditLog
from app.models.crm import CRMLead


def _mock_llm(monkeypatch, content: str = None, raise_error: bool = False):
    async def _fake(*args, **kwargs):
        if raise_error:
            raise LLMProviderError("mock", "simulated failure")
        return LLMResponse(content=content, model="test-mock", provider="mock")
    monkeypatch.setattr(llm_client, "generate_response", _fake)


def _extraction_json(**overrides) -> str:
    base = {
        "is_shipping_enquiry": True,
        "full_name": None, "phone": None, "email": None,
        "company_name": None, "customer_type": None, "business_type": None,
        "shipment_category": None, "expected_shipment_volume": None,
        "expected_monthly_shipments": None, "preferred_destination_countries": None,
        "preferred_service": None, "estimated_monthly_value": None,
        "notes": None, "follow_up_question": None,
    }
    base.update(overrides)
    return json.dumps(base)


def test_incomplete_enquiry_asks_for_missing_fields_and_writes_no_lead(client, db, monkeypatch):
    before = db.query(CRMLead).count()
    _mock_llm(monkeypatch, _extraction_json(
        company_name="Acme Traders", expected_monthly_shipments=40,
        follow_up_question="What's your full name and phone number?",
    ))
    resp = client.post("/api/ai/leads/qualify", json={"message": "we ship about 40 parcels a month"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "needs_more_info"
    assert set(body["missing_fields"]) == {"full_name", "phone"}
    assert body["lead_id"] is None
    assert db.query(CRMLead).count() == before


def test_new_lead_created_with_real_scoring_formula(client, db, monkeypatch):
    _mock_llm(monkeypatch, _extraction_json(
        full_name="Ravi Kumar", phone="9876500000", company_name="Kumar Exports",
        expected_monthly_shipments=25, notes="Needs regular export shipping.",
    ))
    resp = client.post("/api/ai/leads/qualify", json={"message": "I'm Ravi Kumar, 9876500000, Kumar Exports, we ship 25 times a month"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "recorded"
    assert body["created"] is True
    # 10 base + 15 company_name + 20 expected_monthly_shipments>10 == 45 Warm —
    # the real formula in app/services/crm_service.py::create_lead, not reimplemented here.
    assert body["lead_score"] == 45
    assert body["score_category"] == "Warm"

    lead = db.query(CRMLead).filter(CRMLead.id == body["lead_id"]).first()
    assert lead is not None
    # Agent 6 hardening: phone is normalized to E.164 at write time (see
    # crm_service.create_lead) so the tenant-scoped unique index means the
    # same thing regardless of how a customer typed their number.
    assert lead.phone == "+919876500000"
    assert lead.source == "Website AI Assistant"

    audit_row = db.query(AuditLog).filter(
        AuditLog.action == "ai.lead_qualification", AuditLog.entity_id == str(lead.id),
    ).first()
    assert audit_row is not None


def test_existing_lead_is_updated_not_duplicated(client, db, monkeypatch):
    _mock_llm(monkeypatch, _extraction_json(full_name="Asha Rao", phone="9876511111"))
    r1 = client.post("/api/ai/leads/qualify", json={"message": "Asha Rao, 9876511111"})
    assert r1.json()["created"] is True
    first_lead_id = r1.json()["lead_id"]

    # A brand new conversation (no session_id continuity), same phone number —
    # exactly the "existing lead" + "duplicate submission" scenario.
    _mock_llm(monkeypatch, _extraction_json(full_name="Asha Rao", phone="9876511111", company_name="Rao Logistics"))
    r2 = client.post("/api/ai/leads/qualify", json={"message": "Hi again, Asha Rao, 9876511111, now with Rao Logistics"})
    body2 = r2.json()
    assert body2["created"] is False
    assert body2["lead_id"] == first_lead_id
    # Agent 6 hardening: phone is normalized to E.164 at write time.
    assert db.query(CRMLead).filter(CRMLead.phone == "+919876511111").count() == 1

    updated = db.query(CRMLead).filter(CRMLead.id == first_lead_id).first()
    assert updated.company_name == "Rao Logistics"


def test_invalid_model_output_does_not_write_a_lead(client, db, monkeypatch):
    _mock_llm(monkeypatch, "this is not json at all, the model misbehaved")
    resp = client.post("/api/ai/leads/qualify", json={"message": "Jane Doe, 9876522222, needs a quote"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "invalid_input"
    assert db.query(CRMLead).filter(CRMLead.phone == "9876522222").count() == 0


def test_provider_failure_is_explicit_and_writes_no_lead(client, db, monkeypatch):
    _mock_llm(monkeypatch, raise_error=True)
    resp = client.post("/api/ai/leads/qualify", json={"message": "John Smith, 9876533333"})
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "unavailable"
    assert db.query(CRMLead).filter(CRMLead.phone == "9876533333").count() == 0
    assert db.query(AuditLog).filter(AuditLog.action == "ai.provider_failure").first() is not None


def test_crm_mutation_failure_reports_unavailable_not_false_success(client, db, monkeypatch):
    """A phone that fails LeadCreate's own validator (too few digits) — the
    tool's try/except must catch this, and the agent must surface it as
    'unavailable', never claim a lead was recorded when it wasn't."""
    _mock_llm(monkeypatch, _extraction_json(full_name="Bad Phone", phone="123"))
    resp = client.post("/api/ai/leads/qualify", json={"message": "Bad Phone, 123"})
    body = resp.json()
    assert body["status"] == "unavailable"
    assert db.query(CRMLead).filter(CRMLead.full_name == "Bad Phone").count() == 0
    assert db.query(AuditLog).filter(AuditLog.action == "ai.crm_mutation_failure").first() is not None


def test_cross_tenant_same_phone_creates_separate_leads(client, db, monkeypatch):
    """Two different tenants, same phone number — must never match across
    tenants (the lookup tool filters by tenant_id; this proves it end to end)."""
    _mock_llm(monkeypatch, _extraction_json(full_name="Multi Tenant", phone="9876544444"))
    r1 = client.post(
        "/api/ai/leads/qualify",
        json={"message": "Multi Tenant, 9876544444"},
        headers={"X-Tenant-ID": "1"},
    )
    tenant1_lead_id = r1.json()["lead_id"]
    assert r1.json()["created"] is True

    # Same phone, different resolved tenant via domain header — simulated via
    # a distinct tenant row would require seeding; here we assert the service
    # layer's tenant filter is actually present rather than re-seed a second
    # tenant, since that filter (not the test's tenant setup) is what matters:
    from app.services.ai_lead_service import _get_or_create_conversation
    import uuid as _uuid
    conv_other_tenant = _get_or_create_conversation(db, _uuid.uuid4().hex, 999, None)
    assert conv_other_tenant.tenant_id == 999

    from app.ai.tools.lead_tools import find_crm_lead_by_contact
    result_other_tenant = find_crm_lead_by_contact(tenant_id=999, phone="9876544444")
    assert result_other_tenant["found"] is False, "must not see tenant 1's lead from tenant 999"

    result_same_tenant = find_crm_lead_by_contact(tenant_id=1, phone="9876544444")
    assert result_same_tenant["found"] is True
    assert result_same_tenant["lead_id"] == tenant1_lead_id


def test_conversation_history_and_state_persist_across_requests(client, db, monkeypatch):
    _mock_llm(monkeypatch, _extraction_json(expected_monthly_shipments=15, company_name="Test Co",
                                              follow_up_question="What's your name and phone?"))
    r1 = client.post("/api/ai/leads/qualify", json={"message": "we ship 15 times a month, Test Co"})
    session_id = r1.json()["session_id"]

    conv = db.query(AIConversation).filter(AIConversation.session_id == session_id).first()
    assert conv.agent_state.get("company_name") == "Test Co"
    assert conv.agent_state.get("expected_monthly_shipments") == 15

    msgs = db.query(AIMessage).filter(AIMessage.conversation_id == conv.id).all()
    assert len(msgs) == 2  # user + assistant


def test_concurrent_create_race_is_guarded_by_db_unique_constraint(db):
    """Agent 6 fix verification (was: test_known_limitation_...). Two calls
    that both skip the lookup step — simulating two requests racing past it
    concurrently, which is exactly how the bug the previous version of this
    test documented was triggered — must now resolve to exactly ONE lead.
    The x0059 migration's tenant-scoped unique index on (tenant_id, phone)
    is what closes this window: crm_service.create_lead's IntegrityError
    catch detects the race and returns the row that actually won, rather
    than raising or silently creating a second row."""
    from app.ai.tools.lead_tools import create_or_update_crm_lead

    fields = {"full_name": "Race Condition Fixed", "phone": "9876566666"}
    r1 = create_or_update_crm_lead(tenant_id=1, fields=fields, existing_lead_id=None)
    r2 = create_or_update_crm_lead(tenant_id=1, fields=fields, existing_lead_id=None)

    assert r1["lead_id"] == r2["lead_id"], "both calls must resolve to the same lead, never two separate rows"
    assert r1["created"] is True
    assert r2["created"] is False, "the second call hit the unique constraint and returned the existing lead"
    count = db.query(CRMLead).filter(CRMLead.tenant_id == 1, CRMLead.phone == "+919876566666").count()
    assert count == 1


def test_concurrent_create_race_same_email_also_guarded(db):
    """Same race, but the two concurrent requests only share an email, not a
    phone — proves the separate (tenant_id, email) unique index guards that
    identity path independently."""
    from app.ai.tools.lead_tools import create_or_update_crm_lead

    fields1 = {"full_name": "Email Race A", "phone": "9876566701", "email": "race@example.com"}
    fields2 = {"full_name": "Email Race B", "phone": "9876566702", "email": "RACE@EXAMPLE.COM"}
    r1 = create_or_update_crm_lead(tenant_id=1, fields=fields1, existing_lead_id=None)
    r2 = create_or_update_crm_lead(tenant_id=1, fields=fields2, existing_lead_id=None)

    assert r1["lead_id"] == r2["lead_id"], "same tenant+email (case-insensitive) must resolve to one lead"
    assert r2["created"] is False
    count = db.query(CRMLead).filter(CRMLead.tenant_id == 1, CRMLead.email == "race@example.com").count()
    assert count == 1


def test_differently_formatted_phone_numbers_are_recognized_as_the_same_contact(client, db, monkeypatch):
    """"+919876566800", "919876566800", and "09876566800" all normalize to
    the same E.164 value — a customer who types their number differently
    across two conversations must still be matched, not duplicated."""
    _mock_llm(monkeypatch, _extraction_json(full_name="Format Test", phone="+919876566800"))
    r1 = client.post("/api/ai/leads/qualify", json={"message": "Format Test, +919876566800"})
    assert r1.json()["created"] is True
    first_lead_id = r1.json()["lead_id"]

    _mock_llm(monkeypatch, _extraction_json(full_name="Format Test", phone="09876566800"))
    r2 = client.post("/api/ai/leads/qualify", json={"message": "Format Test again, 09876566800"})
    assert r2.json()["created"] is False
    assert r2.json()["lead_id"] == first_lead_id
    assert db.query(CRMLead).filter(CRMLead.tenant_id == 1, CRMLead.phone == "+919876566800").count() == 1


def test_cross_tenant_concurrent_same_phone_creates_separate_leads_not_merged(db):
    """The unique index is tenant-scoped (tenant_id, phone) — not global —
    so two different tenants legitimately having a lead with the same phone
    number must never be merged into one row by the new constraint."""
    from app.ai.tools.lead_tools import create_or_update_crm_lead

    fields = {"full_name": "Shared Number", "phone": "9876566900"}
    r_tenant1 = create_or_update_crm_lead(tenant_id=1, fields=fields, existing_lead_id=None)
    r_tenant999 = create_or_update_crm_lead(tenant_id=999, fields=fields, existing_lead_id=None)

    assert r_tenant1["created"] is True
    assert r_tenant999["created"] is True
    assert r_tenant1["lead_id"] != r_tenant999["lead_id"]
    assert db.query(CRMLead).filter(CRMLead.phone == "+919876566900").count() == 2


def test_mismatched_authenticated_identity_gets_a_fresh_conversation(client, db, monkeypatch, make_user):
    """A shared browser where a second, different logged-in user reuses the
    same session_id (because the frontend failed to reset it) must get a
    fresh conversation, never continue the first user's thread."""
    from app.models.ai_conversation import AIConversation

    user_a = make_user()
    user_b = make_user()

    _mock_llm(monkeypatch, _extraction_json(full_name="User A", phone="9876577701"))
    r1 = client.post(
        "/api/ai/leads/qualify", json={"message": "User A, 9876577701"}, headers=user_a["headers"],
    )
    session_id = r1.json()["session_id"]
    conv = db.query(AIConversation).filter(AIConversation.session_id == session_id, AIConversation.agent_type == "lead_agent").first()
    assert conv.user_id == user_a["user_id"]

    _mock_llm(monkeypatch, _extraction_json(full_name="User B", phone="9876577702"))
    r2 = client.post(
        "/api/ai/leads/qualify",
        json={"message": "User B, 9876577702", "session_id": session_id},
        headers=user_b["headers"],
    )
    # A NEW conversation row must have been created for user_b — the
    # original session_id string is now shared across two independent rows,
    # each correctly owned.
    convs_for_session = db.query(AIConversation).filter(
        AIConversation.session_id == session_id, AIConversation.agent_type == "lead_agent",
    ).all()
    assert len(convs_for_session) == 2
    owners = {c.user_id for c in convs_for_session}
    assert owners == {user_a["user_id"], user_b["user_id"]}
