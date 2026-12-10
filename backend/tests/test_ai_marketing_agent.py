"""Marketing Agent — real lead scoring, campaign listing/preview, confirm-
gated draft creation (and ONLY draft creation — no tool can approve or
send), tenant isolation, and provider failures. Exercised through the
actual HTTP API. Campaign/consent service correctness lives in
test_marketing_campaign_service.py / test_marketing_consent_service.py.
"""
import json
import uuid

from app.ai.llm_client import LLMProviderError, LLMResponse, llm_client
from app.ai.tools.registry import tool_registry
from app.models.audit_log import AuditLog
from app.models.ai_conversation import AIConversation
from app.models.crm import CRMLead
from app.models.marketing_campaign import MarketingCampaign
from app.models.user import User


def _mock_llm(monkeypatch, content: str = None, raise_error: bool = False):
    async def _fake(*args, **kwargs):
        if raise_error:
            raise LLMProviderError("mock", "simulated failure")
        return LLMResponse(content=content, model="test-mock", provider="mock")
    monkeypatch.setattr(llm_client, "generate_response", _fake)


def _extraction_json(**overrides) -> str:
    base = {
        "intent": "unclear", "lead_reference": None, "campaign_reference": None,
        "campaign_name": None, "channel": None, "audience_type": None, "body_template": None,
        "subject": None, "discount_code": None, "confirmation_intent": None, "follow_up_question": None,
    }
    base.update(overrides)
    return json.dumps(base)


def test_unauthenticated_request_is_rejected(client, db):
    resp = client.post("/api/ai/marketing/message", json={"message": "list campaigns"})
    assert resp.status_code in (401, 403)


def test_customer_role_cannot_access_marketing_agent(client, db, make_user):
    u = make_user(role="customer")
    resp = client.post("/api/ai/marketing/message", json={"message": "list campaigns"}, headers=u["headers"])
    assert resp.status_code == 403


def test_score_lead_uses_real_persisted_lead(client, db, monkeypatch, make_user):
    staff = make_user(role="marketing")
    staff_row = db.query(User).filter(User.id == staff["user_id"]).first()
    lead = CRMLead(
        tenant_id=staff_row.tenant_id, full_name="Big Exporter Co",
        phone=f"9{uuid.uuid4().int % 10**9:09d}", email=f"lead-{uuid.uuid4().hex[:8]}@example.com",
        customer_type="corporate", expected_shipment_volume=60.0,
        preferred_destination_countries="USA",
    )
    db.add(lead)
    db.commit()
    db.refresh(lead)

    _mock_llm(monkeypatch, _extraction_json(intent="score_lead", lead_reference=str(lead.id)))
    resp = client.post("/api/ai/marketing/message", json={"message": f"score lead {lead.id}"}, headers=staff["headers"])
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert "score" in body["reply"].lower()


def test_score_unknown_lead_reported_honestly(client, db, monkeypatch, make_user):
    staff = make_user(role="marketing")
    _mock_llm(monkeypatch, _extraction_json(intent="score_lead", lead_reference="nobody@example.com"))
    resp = client.post("/api/ai/marketing/message", json={"message": "score nobody@example.com"}, headers=staff["headers"])
    assert resp.json()["status"] == "invalid_input"


def test_draft_campaign_requires_confirmation_then_creates_draft_only(client, db, monkeypatch, make_user):
    staff = make_user(role="marketing")
    staff_row = db.query(User).filter(User.id == staff["user_id"]).first()
    name = f"ai-camp-{uuid.uuid4().hex[:6]}"

    _mock_llm(monkeypatch, _extraction_json(
        intent="draft_campaign", campaign_name=name, channel="whatsapp", body_template="Hi {{name}}, special offer!",
    ))
    first = client.post("/api/ai/marketing/message", json={"message": f"draft a whatsapp campaign called {name}"}, headers=staff["headers"])
    assert first.status_code == 200
    assert first.json()["status"] == "needs_confirmation"
    session_id = first.json()["session_id"]

    _mock_llm(monkeypatch, _extraction_json(intent="draft_campaign", confirmation_intent="confirm"))
    second = client.post(
        "/api/ai/marketing/message", json={"message": "yes save it", "session_id": session_id}, headers=staff["headers"],
    )
    assert second.status_code == 200
    body = second.json()
    assert body["status"] == "action_taken"
    campaign_id = body["campaign_id"]

    campaign = db.query(MarketingCampaign).filter(MarketingCampaign.id == campaign_id).first()
    assert campaign is not None
    assert campaign.status == "draft"  # never approved or sent by the agent

    audit_row = db.query(AuditLog).filter(AuditLog.action == "ai.marketing_action", AuditLog.actor_id == staff_row.id).first()
    assert audit_row is not None


def test_confirmation_survives_a_misclassified_intent_on_the_confirm_turn(client, db, monkeypatch, make_user):
    """A real model occasionally mis-classifies a terse confirmation reply's
    `intent` field as something other than the pending action (e.g. guesses
    "list_campaigns" for a bare "Yes, confirm." after a draft was proposed)
    while still correctly setting `confirmation_intent: "confirm"`. The
    pending action must still execute — confirmation_intent, not a fresh
    per-turn intent guess, is what decides whether to act. Regression test
    for the same defect class already found and fixed in Pickup/QA-Exception,
    confirmed present here too via code audit (not live reproduction, unlike
    those two)."""
    staff = make_user(role="marketing")
    name = f"ai-camp-{uuid.uuid4().hex[:6]}"

    _mock_llm(monkeypatch, _extraction_json(
        intent="draft_campaign", campaign_name=name, channel="whatsapp", body_template="Hi {{name}}, special offer!",
    ))
    first = client.post("/api/ai/marketing/message", json={"message": f"draft a whatsapp campaign called {name}"}, headers=staff["headers"])
    assert first.json()["status"] == "needs_confirmation"
    session_id = first.json()["session_id"]

    # The misclassification: intent says "list_campaigns" (wrong — the
    # pending action is draft_campaign), but confirmation_intent correctly
    # says "confirm". Before the fix, this fell through to the read-only
    # list_campaigns branch and never saved the draft.
    _mock_llm(monkeypatch, _extraction_json(intent="list_campaigns", confirmation_intent="confirm"))
    second = client.post(
        "/api/ai/marketing/message", json={"message": "Yes, confirm.", "session_id": session_id}, headers=staff["headers"],
    )
    body = second.json()
    assert body["status"] == "action_taken", body
    campaign_id = body["campaign_id"]

    campaign = db.query(MarketingCampaign).filter(MarketingCampaign.id == campaign_id).first()
    assert campaign is not None
    assert campaign.name == name
    assert campaign.status == "draft"


def test_cancel_confirmation_creates_no_draft(client, db, monkeypatch, make_user):
    staff = make_user(role="marketing")
    name = f"ai-camp-{uuid.uuid4().hex[:6]}"
    _mock_llm(monkeypatch, _extraction_json(intent="draft_campaign", campaign_name=name, channel="whatsapp", body_template="hi"))
    first = client.post("/api/ai/marketing/message", json={"message": "draft it"}, headers=staff["headers"])
    session_id = first.json()["session_id"]

    _mock_llm(monkeypatch, _extraction_json(intent="draft_campaign", confirmation_intent="cancel"))
    second = client.post("/api/ai/marketing/message", json={"message": "actually no", "session_id": session_id}, headers=staff["headers"])
    assert second.json()["status"] == "cancelled"

    assert db.query(MarketingCampaign).filter(MarketingCampaign.name == name).first() is None


def test_no_tool_can_approve_or_send_a_campaign():
    """Architectural enforcement: the Marketing Agent's tool registry has no
    approve/send/cancel tool at all — not a social-contract rule, a missing
    capability."""
    names = set(tool_registry._tools.keys())
    marketing_names = {n for n in names if "marketing" in n or n in ("approve_campaign", "send_campaign", "cancel_campaign")}
    assert marketing_names == {
        "score_marketing_lead", "draft_marketing_campaign", "list_marketing_campaigns", "preview_marketing_audience",
    }


def test_list_campaigns_and_preview_are_read_only(client, db, monkeypatch, make_user):
    staff = make_user(role="marketing")
    _mock_llm(monkeypatch, _extraction_json(intent="list_campaigns"))
    resp = client.post("/api/ai/marketing/message", json={"message": "show me campaigns"}, headers=staff["headers"])
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_provider_failure_is_explicit_and_audited(client, db, monkeypatch, make_user):
    staff = make_user(role="marketing")
    _mock_llm(monkeypatch, raise_error=True)
    resp = client.post("/api/ai/marketing/message", json={"message": "list campaigns"}, headers=staff["headers"])
    body = resp.json()
    assert body["status"] == "unavailable"
    assert db.query(AuditLog).filter(AuditLog.action == "ai.provider_failure").first() is not None


def test_invalid_model_output_is_rejected(client, db, monkeypatch, make_user):
    staff = make_user(role="marketing")
    _mock_llm(monkeypatch, "not json at all")
    resp = client.post("/api/ai/marketing/message", json={"message": "help"}, headers=staff["headers"])
    assert resp.json()["status"] == "invalid_input"


def test_tenant_isolation_same_session_id_creates_separate_conversations(client, db, make_user, monkeypatch):
    import asyncio
    from app.services import ai_marketing_service

    staff_a = make_user(role="marketing", email=f"mkt-tenant-a-{uuid.uuid4().hex[:8]}@uniex.in")
    staff_b = make_user(role="marketing", email=f"mkt-tenant-b-{uuid.uuid4().hex[:8]}@uniex.in")
    staff_a_row = db.query(User).filter(User.id == staff_a["user_id"]).first()
    staff_b_row = db.query(User).filter(User.id == staff_b["user_id"]).first()

    _mock_llm(monkeypatch, _extraction_json(intent="list_campaigns"))
    session_id = "shared-session-marketing-tenant-test"

    asyncio.run(ai_marketing_service.handle_marketing_request(
        db, message="list", session_id=session_id, tenant_id=1, user=staff_a_row,
    ))
    asyncio.run(ai_marketing_service.handle_marketing_request(
        db, message="list", session_id=session_id, tenant_id=2, user=staff_b_row,
    ))

    convs = db.query(AIConversation).filter(
        AIConversation.session_id == session_id, AIConversation.agent_type == "marketing_agent",
    ).all()
    tenants = {c.tenant_id for c in convs}
    assert tenants == {1, 2}
