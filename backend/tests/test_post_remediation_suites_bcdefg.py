"""Permanent regression tests covering Post-Remediation Suites B, C, D, E, F, G & H."""

import asyncio
import json
import time
import httpx
import pytest


def test_suite_b_cash_on_pickup_and_cod_not_prohibited(client, db, make_user, monkeypatch):
    from app.ai.llm_client import LLMResponse, llm_client

    user = make_user(email="suite_b_cash@example.com")

    async def fake_llm(messages, *args, **kwargs):
        return LLMResponse(
            content=json.dumps({
                "is_booking_request": True,
                "sender_name": "Rajesh Kumar",
                "sender_phone": "+919112233445",
                "sender_address": "12 MG Road, Andheri East",
                "sender_city": "Mumbai",
                "sender_pincode": "400069",
                "receiver_name": "John Smith",
                "receiver_phone": "+447700900123",
                "receiver_address": "221B Baker Street",
                "receiver_city": "London",
                "receiver_pincode": "NW1 6XE",
                "receiver_country": "United Kingdom",
                "actual_weight": 2.0,
                "payment_mode": "cash_on_pickup",
            }),
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", fake_llm)
    for phrase in ("cash on pickup", "COD payment"):
        r = client.post(
            "/api/ai/booking/message",
            json={"message": f"Book a 2 kg parcel from Rajesh Kumar, +919112233445, 12 MG Road, Mumbai 400069 to John Smith, +447700900123, 221B Baker St, London NW1 6XE, United Kingdom, {phrase}"},
            headers=user["headers"],
        )
        assert r.status_code == 200
        body = r.json()
        assert body["status"] == "needs_confirmation", f"Unexpected status for {phrase}: {body}"
        assert "prohibited" not in body["reply"].lower()


def test_suite_b_negative_weight_sign_flip_phone_and_postal_rejected(client, db, make_user, monkeypatch):
    from app.ai.llm_client import LLMResponse, llm_client

    user = make_user(email="suite_b_val@example.com")

    # Even if LLM flips -3 kg to +3.0, pre-check must block raw negative text
    async def fake_llm(messages, *args, **kwargs):
        return LLMResponse(
            content=json.dumps({
                "is_booking_request": True,
                "sender_name": "Rajesh",
                "sender_phone": "123",
                "sender_address": "12 MG Road",
                "sender_city": "Mumbai",
                "sender_pincode": "00000",
                "receiver_name": "John",
                "receiver_phone": "+447700900123",
                "receiver_address": "221B Baker St",
                "receiver_city": "London",
                "receiver_pincode": "ABCDE",
                "receiver_country": "United Kingdom",
                "actual_weight": 3.0,
            }),
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", fake_llm)

    r_neg = client.post(
        "/api/ai/booking/message",
        json={"message": "Book a -3 kg parcel to London"},
        headers=user["headers"],
    )
    assert r_neg.json()["status"] == "invalid_input"

    # Phone 123 & invalid pincode 00000 rejected before confirmation
    r_bad_contact = client.post(
        "/api/ai/booking/message",
        json={"message": "Book a 3 kg parcel from Rajesh, phone 123, 12 MG Road, Mumbai 00000 to John, +447700900123, 221B Baker St, London ABCDE, UK"},
        headers=user["headers"],
    )
    assert r_bad_contact.json()["status"] == "invalid_input"
    assert "phone" in r_bad_contact.json()["reply"].lower()


def test_suite_c_cylinder_missing_height_and_rounding_policy(client, monkeypatch):
    from app.ai.llm_client import LLMResponse, llm_client

    async def fake_llm(messages, *args, **kwargs):
        content = messages[-1]["content"] if messages else ""
        if "routing classifier" in content:
            return LLMResponse(content='{"intent": "general"}', model="test-mock", provider="mock")
        return LLMResponse(content="OK", model="test-mock", provider="mock")

    monkeypatch.setattr(llm_client, "generate_response", fake_llm)

    r_cyl = client.post(
        "/api/ai/concierge/message",
        json={"message": "Calculate volumetric weight for a cylindrical tube 100 cm long and 15 cm diameter"},
    )
    assert r_cyl.status_code == 200
    assert "17,671.46" in r_cyl.json()["reply"]
    assert "3.534" in r_cyl.json()["reply"]

    r_miss = client.post(
        "/api/ai/concierge/message",
        json={"message": "What is the volumetric weight of a 30 x 20 cm box?"},
    )
    assert r_miss.status_code == 200
    assert "height" in r_miss.json()["reply"].lower()
    assert "2.4" not in r_miss.json()["reply"]

    r_round = client.post(
        "/api/ai/concierge/message",
        json={"message": "If volumetric weight is 3.12 kg or 31.2 kg, how does UniEx round the chargeable weight?"},
    )
    assert r_round.status_code == 200
    assert "0.5 kg" in r_round.json()["reply"]
    assert "31.2 kg" in r_round.json()["reply"]


def test_suite_d_booking_cancel_and_pricing_interrupt(client, db, make_user, monkeypatch):
    from app.ai.llm_client import LLMResponse, llm_client

    user = make_user(email="suite_d_cancel@example.com")

    async def fake_llm(messages, *args, **kwargs):
        content = messages[-1]["content"] if messages else ""
        if "routing classifier" in content:
            if "rate for 5 kg" in content.lower():
                return LLMResponse(content='{"intent": "pricing"}', model="test-mock", provider="mock")
            return LLMResponse(content='{"intent": "booking"}', model="test-mock", provider="mock")
        if "pricing agent" in content.lower():
            return LLMResponse(
                content=json.dumps({"is_pricing_request": True, "destination_country": "Singapore", "actual_weight": 5.0}),
                model="test-mock",
                provider="mock",
            )
        return LLMResponse(
            content=json.dumps({"is_booking_request": True, "actual_weight": 2.0, "follow_up_question": "What is the sender name?"}),
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", fake_llm)

    r1 = client.post(
        "/api/ai/concierge/message",
        json={"message": "I want to book a 2 kg shipment"},
        headers=user["headers"],
    )
    assert r1.json()["status"] == "needs_more_info"
    sid = r1.json()["session_id"]

    # Pricing interrupt mid-booking pauses booking cleanly
    r_price = client.post(
        "/api/ai/concierge/message",
        json={"message": "Wait, first tell me the rate for 5 kg to Singapore", "session_id": sid},
        headers=user["headers"],
    )
    assert r_price.json()["intent"] == "pricing"
    assert r_price.json()["status"] == "quoted"

    # Restart booking and cancel explicitly before summary
    r2 = client.post(
        "/api/ai/concierge/message",
        json={"message": "I want to book a 2 kg shipment"},
        headers=user["headers"],
    )
    sid2 = r2.json()["session_id"]
    r_cancel = client.post(
        "/api/ai/concierge/message",
        json={"message": "Cancel", "session_id": sid2},
        headers=user["headers"],
    )
    assert r_cancel.json()["status"] == "cancelled"


def test_suite_e_402_failover_and_bounded_timeout(monkeypatch):
    from app.ai.llm_client import LLMClient, LLMProviderError, LLMResponse
    from app.ai.config import ai_settings

    client_obj = LLMClient(provider="openai")
    client_obj.openai_key = "sk-test-primary"
    client_obj.gemini_key = "gem-test-backup"
    monkeypatch.setattr(ai_settings, "LLM_FALLBACK_PROVIDER", "gemini")

    req = httpx.Request("POST", "https://openrouter.ai/api/v1/chat/completions")
    resp_402 = httpx.Response(402, request=req)

    async def fail_openai(*args, **kwargs):
        raise httpx.HTTPStatusError("402 Payment Required", request=req, response=resp_402)

    async def succeed_gemini(*args, **kwargs):
        return LLMResponse(content="Fallback ok", model="gemini-1.5-flash", provider="gemini", raw={})

    monkeypatch.setattr(client_obj, "_call_openai", fail_openai)
    monkeypatch.setattr(client_obj, "_call_gemini", succeed_gemini)

    res = asyncio.run(client_obj.generate_response([{"role": "user", "content": "hi"}]))
    assert res.provider == "gemini"
    assert res.content == "Fallback ok"

    # Also fail loudly with LLMProviderError when backup absent
    monkeypatch.setattr(ai_settings, "LLM_FALLBACK_PROVIDER", None)
    with pytest.raises(LLMProviderError):
        asyncio.run(client_obj.generate_response([{"role": "user", "content": "hi"}]))

    # Verify wall-clock retry budget stops cleanly <= max_total
    monkeypatch.setattr(ai_settings, "LLM_MAX_TOTAL_SECONDS", 0.3)
    monkeypatch.setattr(ai_settings, "LLM_TIMEOUT_SECONDS", 0.15)
    monkeypatch.setattr(ai_settings, "LLM_RETRY_BASE_SECONDS", 0.1)
    monkeypatch.setattr(ai_settings, "LLM_MAX_RETRIES", 5)

    class AlwaysTimeoutClient:
        def __init__(self, *args, **kwargs):
            pass
        async def __aenter__(self):
            return self
        async def __aexit__(self, *args):
            return False
        async def post(self, *args, **kwargs):
            raise httpx.ConnectTimeout("simulated timeout")

    monkeypatch.setattr(httpx, "AsyncClient", AlwaysTimeoutClient)
    t0 = time.monotonic()
    with pytest.raises(httpx.TimeoutException):
        asyncio.run(client_obj._post_with_retry("https://example.com", json_payload={}))
    assert (time.monotonic() - t0) < 1.5


def test_booking_bracketed_format_hints_and_no_blind_loop(client, db, make_user, monkeypatch):
    from app.ai.llm_client import LLMResponse, llm_client

    user = make_user(email="ux_loop_fix@example.com")
    turn = {"n": 0}

    async def fake_llm(messages, *args, **kwargs):
        turn["n"] += 1
        if turn["n"] == 1:
            return LLMResponse(
                content=json.dumps({
                    "is_booking_request": True,
                    "sender_name": "Pranav",
                    "sender_phone": "8208809956",
                    "follow_up_question": None,
                }),
                model="test-mock",
                provider="mock",
            )
        if turn["n"] == 2:
            # User typed just "pune" when asked for sender_address
            return LLMResponse(
                content=json.dumps({
                    "is_booking_request": True,
                    "sender_city": "Pune",
                    "follow_up_question": None,
                }),
                model="test-mock",
                provider="mock",
            )
        if turn["n"] == 3:
            # User provides full street address, now asks sender_pincode with brackets
            return LLMResponse(
                content=json.dumps({
                    "is_booking_request": True,
                    "sender_address": "12 MG Road, Kothrud",
                    "follow_up_question": None,
                }),
                model="test-mock",
                provider="mock",
            )
        # Turn 4: user types 7-digit 4035043 (LLM leaves sender_pincode null or returns it)
        return LLMResponse(
            content=json.dumps({
                "is_booking_request": True,
                "sender_pincode": None,
            }),
            model="test-mock",
            provider="mock",
        )

    monkeypatch.setattr(llm_client, "generate_response", fake_llm)

    r1 = client.post("/api/ai/booking/message", json={"message": "I want to ship"}, headers=user["headers"])
    assert "(" in r1.json()["reply"] and ")" in r1.json()["reply"]
    sid = r1.json()["session_id"]

    r2 = client.post("/api/ai/booking/message", json={"message": "pune", "session_id": sid}, headers=user["headers"])
    assert "Pune" in r2.json()["reply"]
    assert "(" in r2.json()["reply"] and "street" in r2.json()["reply"].lower()

    r3 = client.post("/api/ai/booking/message", json={"message": "12 MG Road, Kothrud", "session_id": sid}, headers=user["headers"])
    assert "411038" in r3.json()["reply"] or "(" in r3.json()["reply"]

    r4 = client.post("/api/ai/booking/message", json={"message": "4035043", "session_id": sid}, headers=user["headers"])
    assert r4.json()["status"] == "invalid_input"
    assert "4035043" in r4.json()["reply"]
    assert "(" in r4.json()["reply"]
