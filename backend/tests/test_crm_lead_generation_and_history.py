"""Regression tests for multi-turn conversation history extraction and CRM lead creation."""

import json


def test_booking_passes_recent_history_and_captures_crm_lead(client, db, make_user, monkeypatch):
    """BookingAgent includes recent conversation history for slot context and records a prospective CRMLead."""
    from app.ai.llm_client import LLMResponse, llm_client
    from app.models.crm import CRMLead

    user = make_user(email="daksha_booking_lead@example.com")
    seen_prompts = []
    turn = {"n": 0}
    unique_phone = "9988776655"
    unique_phone_e164 = "+919988776655"

    async def fake_llm(messages, *args, **kwargs):
        prompt_text = messages[-1]["content"] if messages else ""
        seen_prompts.append(prompt_text)
        turn["n"] += 1
        if turn["n"] == 1:
            return LLMResponse(
                content=json.dumps({
                    "is_booking_request": True,
                    "sender_name": "Daksha",
                    "follow_up_question": "What is the sender's phone number?",
                }),
                model="test-mock",
                provider="mock",
            )
        return LLMResponse(
            content=json.dumps({
                "is_booking_request": True,
                "sender_phone": unique_phone,
                "follow_up_question": "What is the pickup address?",
            }),
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", fake_llm)

    r1 = client.post(
        "/api/ai/booking/message",
        json={"message": "Hey I am Daksha, I wanna do a shipment"},
        headers=user["headers"],
    )
    assert r1.status_code == 200
    assert r1.json()["status"] == "needs_more_info"
    sess_id = r1.json()["session_id"]

    r2 = client.post(
        "/api/ai/booking/message",
        json={"message": unique_phone, "session_id": sess_id},
        headers=user["headers"],
    )
    assert r2.status_code == 200
    # Second turn's prompt must contain the previous assistant question for disambiguation
    assert "What is the sender's phone number?" in seen_prompts[-1]

    # A prospective CRM lead must now exist in crm_leads for Daksha
    lead = db.query(CRMLead).filter(CRMLead.phone == unique_phone_e164).first()
    assert lead is not None
    assert lead.full_name == "Daksha"


def test_ops_crm_agent_generates_crm_lead_across_turns(client, db, make_user, monkeypatch):
    """Staff CRM agent supports multi-turn 'create_lead' and persists real scored CRMLead."""
    from app.ai.llm_client import LLMResponse, llm_client
    from app.models.crm import CRMLead

    admin = make_user(email="crm_staff_creator@example.com", role="admin")
    turn = {"n": 0}

    async def fake_llm(messages, *args, **kwargs):
        text = messages[-1]["content"] if messages else ""
        if "routing classifier" in text:
            return LLMResponse(content='{"intent": "crm"}', model="test-mock", provider="mock")
        turn["n"] += 1
        if turn["n"] == 1:
            return LLMResponse(
                content=json.dumps({
                    "intent": "create_lead",
                    "follow_up_question": "What is the new lead's full name and phone number?",
                }),
                model="test-mock",
                provider="mock",
            )
        if turn["n"] == 2:
            return LLMResponse(
                content=json.dumps({
                    "intent": "create_lead",
                    "full_name": "Rohan Mehta",
                    "phone": "9820112233",
                    "company_name": "Mehta Exports",
                }),
                model="test-mock",
                provider="mock",
            )
        return LLMResponse(
            content=json.dumps({
                "intent": "create_lead",
                "confirmation_intent": "confirm",
            }),
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", fake_llm)

    r1 = client.post(
        "/api/ai/ops-concierge/message",
        json={"message": "generate lead"},
        headers=admin["headers"],
    )
    assert r1.status_code == 200
    assert r1.json()["intent"] == "crm"
    assert r1.json()["status"] == "needs_more_info"
    sess_id = r1.json()["session_id"]

    r2 = client.post(
        "/api/ai/ops-concierge/message",
        json={"message": "Rohan Mehta from Mehta Exports, phone 9820112233", "session_id": sess_id},
        headers=admin["headers"],
    )
    assert r2.status_code == 200
    assert r2.json()["status"] == "needs_confirmation"

    r3 = client.post(
        "/api/ai/ops-concierge/message",
        json={"message": "Yes, confirm.", "session_id": sess_id},
        headers=admin["headers"],
    )
    assert r3.status_code == 200
    assert r3.json()["status"] == "action_taken"
    assert "Created CRM lead" in r3.json()["reply"]

    lead = db.query(CRMLead).filter(CRMLead.phone == "+919820112233").first()
    assert lead is not None
    assert lead.full_name == "Rohan Mehta"
    assert lead.company_name == "Mehta Exports"
