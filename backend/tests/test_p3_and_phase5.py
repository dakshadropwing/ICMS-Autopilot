"""Regression tests for Phase 4 (P3 concierge takeover sync, KB sync) & Phase 5 (LLM client resilience/monitoring)."""

import asyncio
import json
from pathlib import Path

import httpx
import pytest


def test_p3_03_concierge_status_ownership_and_staff_messages(client, db, make_user, monkeypatch):
    """P3-03: GET /api/ai/concierge/status enforces ownership and returns human takeover staff replies."""
    from app.ai.llm_client import LLMResponse, llm_client
    from app.models.ai_conversation import AIConversation, AIMessage

    async def fake_llm(*args, **kwargs):
        return LLMResponse(content="Hello! How can I help?", model="test-mock", provider="mock")

    monkeypatch.setattr(llm_client, "generate_response", fake_llm)

    owner = make_user(email="status_owner@example.com")
    attacker = make_user(email="status_attacker@example.com")

    # Seed concierge + child general conversation under owner
    r = client.post(
        "/api/ai/concierge/message",
        json={"message": "Hi there"},
        headers=owner["headers"],
    )
    assert r.status_code == 200
    sess_id = r.json()["session_id"]

    conc_conv = db.query(AIConversation).filter(
        AIConversation.session_id == sess_id,
        AIConversation.agent_type == "concierge",
    ).first()
    gen_sid = (conc_conv.agent_state or {}).get("child_sessions", {}).get("general")
    assert gen_sid
    child_conv = db.query(AIConversation).filter(
        AIConversation.session_id == gen_sid,
        AIConversation.agent_type == "website_assistant",
    ).first()
    child_conv.responder_status = "human_assigned"
    db.add(child_conv)
    db.add(AIMessage(conversation_id=child_conv.id, role="staff", content="Hello from senior specialist!"))
    db.commit()

    # Attacker or anonymous must receive not_found / zero staff messages
    r_anon = client.get(f"/api/ai/concierge/status?session_id={sess_id}")
    assert r_anon.status_code == 200
    assert r_anon.json()["status"] == "not_found"
    assert r_anon.json()["staff_messages"] == []

    r_att = client.get(f"/api/ai/concierge/status?session_id={sess_id}", headers=attacker["headers"])
    assert r_att.status_code == 200
    assert r_att.json()["status"] == "not_found"
    assert r_att.json()["staff_messages"] == []

    # Owner receives human_assigned status + staff reply
    r_own = client.get(f"/api/ai/concierge/status?session_id={sess_id}", headers=owner["headers"])
    assert r_own.status_code == 200
    assert r_own.json()["status"] == "human_assigned"
    assert len(r_own.json()["staff_messages"]) == 1
    assert r_own.json()["staff_messages"][0]["content"] == "Hello from senior specialist!"


def test_p3_04_knowledge_store_billing_rules_synchronized():
    """P3-04: knowledge_store.json volumetric billing chunk matches carrier_data.py rules."""
    kb_path = Path(__file__).resolve().parents[1] / "app" / "ai" / "rag" / "knowledge_store.json"
    data = json.loads(kb_path.read_text(encoding="utf-8"))
    chunk = data["chunks"]["pricing-volumetric-rules_chunk_2"]
    assert "0.5 kg steps up to 20.0 kg" in chunk["text"]
    assert "20.0 kg and 30.0 kg" in chunk["text"]
    assert "Atlantic" in chunk["text"]


def test_phase5_llm_429_retry_timeout_circuit_breaker_and_cost_tracker(monkeypatch):
    """PHASE5-01: LLMClient retries 429/timeouts with bounded backoff, tracks cost, and obeys AICircuitBreaker."""
    from app.ai.config import ai_settings
    from app.ai.llm_client import LLMClient, LLMProviderError
    from app.ai.monitoring.circuit_breaker import AICircuitBreaker
    from app.ai.monitoring.cost_tracker import CostTracker

    CostTracker.reset_daily_spend()
    AICircuitBreaker.reset_circuit()

    monkeypatch.setattr(ai_settings, "LLM_TIMEOUT_SECONDS", 5.0)
    monkeypatch.setattr(ai_settings, "LLM_MAX_RETRIES", 2)
    monkeypatch.setattr(ai_settings, "LLM_RETRY_BASE_SECONDS", 0.001)

    attempts = {"count": 0}
    recorded_timeouts = []

    class FakeResponse:
        def __init__(self, status_code, payload=None, headers=None):
            self.status_code = status_code
            self._payload = payload or {}
            self.headers = headers or {}
            self.request = httpx.Request("POST", "https://example.test/v1/chat/completions")

        def raise_for_status(self):
            if self.status_code >= 400:
                raise httpx.HTTPStatusError("err", request=self.request, response=self)

        def json(self):
            return self._payload

    class FakeAsyncClient:
        def __init__(self, timeout=None):
            recorded_timeouts.append(timeout)

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, json=None, headers=None):
            attempts["count"] += 1
            if attempts["count"] == 1:
                return FakeResponse(429, headers={"Retry-After": "0.001"})
            if attempts["count"] == 2:
                raise httpx.ReadTimeout("simulated read timeout")
            return FakeResponse(
                200,
                payload={
                    "choices": [{"message": {"content": "ok-after-retry"}}],
                    "usage": {"prompt_tokens": 1000, "completion_tokens": 500},
                },
            )

    monkeypatch.setattr(httpx, "AsyncClient", FakeAsyncClient)

    client_obj = LLMClient(provider="openai")
    client_obj.openai_key = "sk-test-dummy"
    resp = asyncio.run(client_obj.generate_response([{"role": "user", "content": "hello"}]))

    assert resp.content == "ok-after-retry"
    assert attempts["count"] == 3
    assert recorded_timeouts == [5.0]
    assert resp.usage == {"prompt_tokens": 1000, "completion_tokens": 500}
    assert resp.cost_inr > 0
    assert CostTracker.get_daily_spend_inr() > 0

    # Circuit breaker open blocks further outbound LLM calls immediately
    AICircuitBreaker.trip_circuit("test budget cap")
    with pytest.raises(LLMProviderError) as exc_info:
        asyncio.run(client_obj.generate_response([{"role": "user", "content": "hello again"}]))
    assert "circuit breaker" in str(exc_info.value).lower()

    AICircuitBreaker.reset_circuit()
    CostTracker.reset_daily_spend()
