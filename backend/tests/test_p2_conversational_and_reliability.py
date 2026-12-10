"""Regression tests for Phase 3 P2 conversational, routing, state reset, and formatting fixes."""

import datetime
import json


def test_p2_01_sticky_routing_escape_on_topic_switch_and_preserve_human_takeover(client, db, make_user, monkeypatch):
    """P2-01: Mid-flow booking/pricing allows escaping on explicit cancel/topic switch; human takeover stays sticky."""
    from app.ai.llm_client import LLMResponse, llm_client
    from app.ai.orchestrator.orchestrator import _should_break_sticky

    assert _should_break_sticky("nevermind, start over", "booking", "needs_more_info") is True
    assert _should_break_sticky("Track BK-999 instead", "booking", "needs_more_info") is True
    assert _should_break_sticky("What are your prohibited items?", "booking", "needs_more_info") is True
    # Normal short slot fill answers must remain sticky inside the active flow
    assert _should_break_sticky("5 kg to London NW1 6XE", "booking", "needs_more_info") is False
    assert _should_break_sticky("yes confirm", "booking", "needs_confirmation") is False
    # Human takeover must remain strictly sticky regardless of text
    assert _should_break_sticky("nevermind, track BK-1", "support", "human_assigned") is False
    assert _should_break_sticky("forget it", "support", "pending_human") is False

    user = make_user(email="sticky_switch@example.com")
    prompts_seen = []

    async def fake_llm(messages, *args, **kwargs):
        text = messages[-1]["content"] if messages else ""
        prompts_seen.append(text)
        if "routing classifier" in text:
            user_segment = text.split("Customer's latest message:")[-1].split("Output strictly")[0].lower()
            if "prohibited" in user_segment:
                return LLMResponse(content='{"intent": "general"}', model="test-mock", provider="mock")
            return LLMResponse(content='{"intent": "booking"}', model="test-mock", provider="mock")
        if "sender_name" in text:
            return LLMResponse(
                content='{"is_booking_request": true, "receiver_country": "Germany", "follow_up_question": "Pickup address?"}',
                model="test-mock",
                provider="mock",
            )
        return LLMResponse(content="Perfumes and loose lithium batteries are prohibited.", model="test-mock", provider="mock")

    monkeypatch.setattr(llm_client, "generate_response", fake_llm)

    r1 = client.post(
        "/api/ai/concierge/message",
        json={"message": "I want to book a shipment to Germany"},
        headers=user["headers"],
    )
    assert r1.status_code == 200
    assert r1.json()["intent"] == "booking"
    assert r1.json()["status"] == "needs_more_info"
    sess_id = r1.json()["session_id"]

    # Switch topic while booking is in needs_more_info
    r2 = client.post(
        "/api/ai/concierge/message",
        json={"message": "Forget it, what items are prohibited?", "session_id": sess_id},
        headers=user["headers"],
    )
    assert r2.status_code == 200
    assert r2.json()["intent"] == "general"


def test_p2_02_pricing_agent_resets_stale_fields_on_new_shipment_quote(client, monkeypatch):
    """P2-02: Switching to a distinct shipment quote clears stale box dims and category surcharges."""
    from app.ai.llm_client import LLMResponse, llm_client

    turn = {"n": 0}

    async def fake_quotes(*args, **kwargs):
        turn["n"] += 1
        if turn["n"] == 1:
            return LLMResponse(
                content=json.dumps({
                    "is_pricing_request": True,
                    "destination_country": "United Kingdom",
                    "actual_weight": 2.0,
                    "length": 60, "width": 50, "height": 40,
                    "category": "food",
                    "is_food_herbal": True,
                }),
                model="test-mock",
                provider="mock",
            )
        return LLMResponse(
            content=json.dumps({
                "is_pricing_request": True,
                "destination_country": "Germany",
                "actual_weight": 2.0,
            }),
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", fake_quotes)

    r1 = client.post(
        "/api/ai/pricing/quote",
        json={"message": "Rate for 2 kg food box 60x50x40 cm to UK"},
    )
    assert r1.status_code == 200
    b1 = r1.json()
    assert b1["chargeable_weight"] == 24.0
    sess_id = b1["session_id"]

    # Distinct new quote for 2 kg to Germany must NOT inherit 24 kg volumetric box or food category
    r2 = client.post(
        "/api/ai/pricing/quote",
        json={"message": "Actually give me a quote for 2 kg parcel to Germany", "session_id": sess_id},
    )
    assert r2.status_code == 200
    b2 = r2.json()
    assert b2["destination_country"] == "Germany"
    assert b2["chargeable_weight"] == 2.0


def test_p2_03_cross_agent_last_reference_harvest_and_pronoun_handoff(client, db, make_user, monkeypatch):
    """P2-03: Orchestrator harvests last_reference from support and forwards it on pronoun follow-ups."""
    from app.ai.llm_client import LLMResponse, llm_client
    from app.models.ai_conversation import AIConversation
    from app.models.shipment import Shipment

    owner = make_user(email="pronoun_owner@example.com")
    s = Shipment(
        tenant_id=1,
        customer_id=owner["user_id"],
        booking_number="BK-PRON-777",
        status="in_transit",
        sender_name="A", sender_phone="9876543210", sender_city="Mumbai",
        receiver_name="B", receiver_phone="+442079460958", receiver_address="221B Baker St",
        receiver_city="London", receiver_country="United Kingdom",
        actual_weight=3.0, chargeable_weight=3.0, total_price=4200.0, payment_status="pending",
    )
    db.add(s)
    db.commit()

    seen_payment_inputs = []

    async def fake_llm(messages, *args, **kwargs):
        text = messages[-1]["content"] if messages else ""
        if "routing classifier" in text:
            user_segment = text.split("Customer's latest message:")[-1].split("Output strictly")[0].lower()
            if "pay" in user_segment or "payment" in user_segment:
                return LLMResponse(content='{"intent": "payment"}', model="test-mock", provider="mock")
            return LLMResponse(content='{"intent": "support"}', model="test-mock", provider="mock")
        if "wallet_balance" in text or "create_payment_order" in text:
            seen_payment_inputs.append(text)
            m = "BK-PRON-777" if "BK-PRON-777" in text else ""
            return LLMResponse(
                content=json.dumps({"intent": "payment_status", "reference": m or None}),
                model="test-mock",
                provider="mock",
            )
        return LLMResponse(
            content=json.dumps({"intent": "track_shipment", "reference": "BK-PRON-777"}),
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", fake_llm)

    r1 = client.post(
        "/api/ai/concierge/message",
        json={"message": "Track BK-PRON-777"},
        headers=owner["headers"],
    )
    assert r1.status_code == 200
    assert "in_transit" in r1.json()["reply"]
    sess_id = r1.json()["session_id"]

    db.expire_all()
    conv = db.query(AIConversation).filter(AIConversation.session_id == sess_id).first()
    assert conv.agent_state["known_fields"].get("last_reference") == "BK-PRON-777"

    # Follow-up in a different agent using pronoun "it"
    r2 = client.post(
        "/api/ai/concierge/message",
        json={"message": "Check payment status for it", "session_id": sess_id},
        headers=owner["headers"],
    )
    assert r2.status_code == 200
    assert any("BK-PRON-777" in inp for inp in seen_payment_inputs)


def test_p2_04_website_assistant_preserves_multi_question_answer(client, monkeypatch):
    """P2-04: WebsiteAssistantAgent appends/prepends rates without discarding secondary policy answers."""
    from app.ai.llm_client import LLMResponse, llm_client

    async def fake_llm(*args, **kwargs):
        return LLMResponse(
            content="For medicines, attach a doctor prescription, pharmacy tax invoice, and patient ID copy.",
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", fake_llm)
    resp = client.post(
        "/api/ai/assistant/chat",
        json={"message": "What is the rate for 2 kg to USA and what documents are needed for medicine?"},
    )
    assert resp.status_code == 200
    body_text = resp.json()["response"]
    assert "Live Shipping Rates for United States" in body_text
    assert "doctor prescription" in body_text.lower()


def test_p2_05_support_tracking_displays_latest_checkpoint_and_ndr_reason(client, db, make_user, monkeypatch):
    """P2-05: Support tracking response surfaces latest TrackingEvent location and NDR reason/action."""
    from app.ai.llm_client import LLMResponse, llm_client
    from app.models.delivery import NonDeliveryReport
    from app.models.shipment import Shipment
    from app.models.tracking import TrackingEvent

    owner = make_user(email="ndr_track@example.com")
    s = Shipment(
        tenant_id=1,
        customer_id=owner["user_id"],
        booking_number="BK-NDR-555",
        status="ndr",
        courier_name="DHL",
        sender_name="A", sender_phone="9876543210", sender_city="Mumbai",
        receiver_name="B", receiver_phone="+442079460958", receiver_address="221B Baker St",
        receiver_city="London", receiver_country="United Kingdom",
        actual_weight=4.0, chargeable_weight=4.0,
    )
    db.add(s)
    db.commit()
    db.refresh(s)

    now = datetime.datetime.utcnow()
    db.add(TrackingEvent(
        shipment_id=s.id, status="in_transit", location="Mumbai Hub",
        description="Departed origin", timestamp=now - datetime.timedelta(hours=12),
    ))
    db.add(TrackingEvent(
        shipment_id=s.id, status="out_for_delivery", location="London Heathrow Depot",
        description="Out for delivery", timestamp=now,
    ))
    db.add(NonDeliveryReport(
        shipment_id=s.id, attempt_number=2,
        reason="Receiver unavailable at premises", action_taken="Rescheduled next business day",
        logged_at=now,
    ))
    db.commit()

    async def fake_extract(*args, **kwargs):
        return LLMResponse(
            content='{"intent": "track_shipment", "reference": "BK-NDR-555"}',
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", fake_extract)
    resp = client.post(
        "/api/ai/support/request",
        json={"message": "Track BK-NDR-555"},
        headers=owner["headers"],
    )
    assert resp.status_code == 200
    reply = resp.json()["reply"]
    assert "London Heathrow Depot" in reply
    assert "Receiver unavailable at premises" in reply
    assert "Attempt 2" in reply


def test_p2_06_whitespace_rejection_and_escalation_personal_word_boundary(client):
    """P2-06: Whitespace messages return 422; 'personal gift' does not false-trigger escalation."""
    from app.ai.governance.escalation import escalation_manager

    r_blank = client.post("/api/ai/concierge/message", json={"message": "   \n\t  "})
    assert r_blank.status_code == 422

    # Substring 'person' inside 'personal' must NOT trigger human escalation
    safe = escalation_manager.analyze_sentiment_and_triggers(
        [{"role": "user", "content": "What is the shipping rate for a personal gift parcel to Germany?"}]
    )
    assert safe["should_escalate"] is False

    # Genuine human request DOES trigger escalation
    real_esc = escalation_manager.analyze_sentiment_and_triggers(
        [{"role": "user", "content": "Please let me speak to a real person now."}]
    )
    assert real_esc["should_escalate"] is True
