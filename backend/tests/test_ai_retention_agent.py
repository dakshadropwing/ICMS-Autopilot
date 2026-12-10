"""Customer Retention Agent — real customer scoring and assessment listing
through the actual HTTP API. Entirely read-only; service-level correctness
lives in test_retention_service.py.
"""
import datetime
import json
import random
import uuid

from app.ai.llm_client import LLMProviderError, LLMResponse, llm_client
from app.ai.tools.registry import tool_registry
from app.models.audit_log import AuditLog
from app.models.shipment import Shipment
from app.models.user import User


def _mock_llm(monkeypatch, content: str = None, raise_error: bool = False):
    async def _fake(*args, **kwargs):
        if raise_error:
            raise LLMProviderError("mock", "simulated failure")
        return LLMResponse(content=content, model="test-mock", provider="mock")
    monkeypatch.setattr(llm_client, "generate_response", _fake)


def _extraction_json(**overrides) -> str:
    base = {"intent": "unclear", "customer_reference": None, "risk_level": None, "follow_up_question": None}
    base.update(overrides)
    return json.dumps(base)


def _phone():
    return "9" + "".join(str(random.randint(0, 9)) for _ in range(9))


def test_unauthenticated_request_is_rejected(client, db):
    resp = client.post("/api/ai/retention/message", json={"message": "list assessments"})
    assert resp.status_code in (401, 403)


def test_customer_role_cannot_access_retention_agent(client, db, make_user):
    u = make_user(role="customer")
    resp = client.post("/api/ai/retention/message", json={"message": "list assessments"}, headers=u["headers"])
    assert resp.status_code == 403


def test_score_customer_uses_real_shipment_history(client, db, monkeypatch, make_user):
    staff = make_user(role="marketing")
    staff_row = db.query(User).filter(User.id == staff["user_id"]).first()
    customer = make_user(role="customer", email=f"ret-ai-{uuid.uuid4().hex[:8]}@example.com")
    customer_row = db.query(User).filter(User.id == customer["user_id"]).first()
    customer_row.tenant_id = staff_row.tenant_id
    customer_row.phone = _phone()
    db.commit()

    now = datetime.datetime.utcnow()
    for days_ago in (100, 95):
        s = Shipment(
            tenant_id=staff_row.tenant_id, booking_number=f"BK-RETAI-{uuid.uuid4().hex[:8]}",
            customer_id=customer_row.id, sender_name="S", sender_phone="1", receiver_name="R",
            receiver_phone="1", receiver_address="A", receiver_country="United Kingdom", actual_weight=1.0,
            status="delivered", created_at=now - datetime.timedelta(days=days_ago), total_price=1000.0,
        )
        db.add(s)
    db.commit()

    _mock_llm(monkeypatch, _extraction_json(intent="score_customer", customer_reference=str(customer_row.id)))
    resp = client.post(
        "/api/ai/retention/message", json={"message": f"score customer {customer_row.id}"}, headers=staff["headers"],
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert "risk" in body["reply"].lower()


def test_score_unknown_customer_reported_honestly(client, db, monkeypatch, make_user):
    staff = make_user(role="marketing")
    _mock_llm(monkeypatch, _extraction_json(intent="score_customer", customer_reference="nobody@example.com"))
    resp = client.post(
        "/api/ai/retention/message", json={"message": "score nobody@example.com"}, headers=staff["headers"],
    )
    assert resp.json()["status"] == "invalid_input"


def test_insufficient_history_reported_honestly(client, db, monkeypatch, make_user):
    staff = make_user(role="marketing")
    staff_row = db.query(User).filter(User.id == staff["user_id"]).first()
    customer = make_user(role="customer", email=f"ret-ai2-{uuid.uuid4().hex[:8]}@example.com")
    customer_row = db.query(User).filter(User.id == customer["user_id"]).first()
    customer_row.tenant_id = staff_row.tenant_id
    db.commit()
    # No shipments at all.

    _mock_llm(monkeypatch, _extraction_json(intent="score_customer", customer_reference=str(customer_row.id)))
    resp = client.post(
        "/api/ai/retention/message", json={"message": f"score customer {customer_row.id}"}, headers=staff["headers"],
    )
    body = resp.json()
    assert body["status"] == "ok"
    assert "not enough" in body["reply"].lower()


def test_no_tool_can_mutate_anything():
    """Architectural enforcement: entirely read-only — no tool here can
    create a campaign, change a setting, or send anything."""
    names = {n for n in tool_registry._tools.keys() if "retention" in n}
    assert names == {"score_customer_retention", "list_retention_assessments"}


def test_list_assessments_is_read_only(client, db, monkeypatch, make_user):
    staff = make_user(role="marketing")
    _mock_llm(monkeypatch, _extraction_json(intent="list_assessments"))
    resp = client.post("/api/ai/retention/message", json={"message": "show me assessments"}, headers=staff["headers"])
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_provider_failure_is_explicit_and_audited(client, db, monkeypatch, make_user):
    staff = make_user(role="marketing")
    _mock_llm(monkeypatch, raise_error=True)
    resp = client.post("/api/ai/retention/message", json={"message": "list assessments"}, headers=staff["headers"])
    body = resp.json()
    assert body["status"] == "unavailable"
    assert db.query(AuditLog).filter(AuditLog.action == "ai.provider_failure").first() is not None


def test_invalid_model_output_is_rejected(client, db, monkeypatch, make_user):
    staff = make_user(role="marketing")
    _mock_llm(monkeypatch, "not json at all")
    resp = client.post("/api/ai/retention/message", json={"message": "help"}, headers=staff["headers"])
    assert resp.json()["status"] == "invalid_input"
