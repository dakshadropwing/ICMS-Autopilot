"""Vendor/Carrier Performance Agent — real scorecard retrieval, permission
checks, insufficient-evidence honesty, audit events, and provider failures.

Exercises the real carrier_performance_service through the actual HTTP API —
never a parallel computation path. Service-level metric correctness/tenant
isolation/duplicate-aggregation coverage lives in
test_carrier_performance_service.py and is not duplicated here.
"""
import datetime
import json
import uuid

from app.ai.llm_client import LLMProviderError, LLMResponse, llm_client
from app.models.audit_log import AuditLog
from app.models.ai_conversation import AIConversation
from app.models.delivery import ProofOfDelivery
from app.models.delivery_partner import DeliveryPartner
from app.models.shipment import Shipment
from app.models.user import User


def _mock_llm(monkeypatch, content: str = None, raise_error: bool = False):
    async def _fake(*args, **kwargs):
        if raise_error:
            raise LLMProviderError("mock", "simulated failure")
        return LLMResponse(content=content, model="test-mock", provider="mock")
    monkeypatch.setattr(llm_client, "generate_response", _fake)


def _extraction_json(**overrides) -> str:
    base = {"intent": "unclear", "vendor_reference": None, "period_days": None, "follow_up_question": None}
    base.update(overrides)
    return json.dumps(base)


def _ensure_partner(db, code="DHL", name="DHL Express"):
    p = db.query(DeliveryPartner).filter(DeliveryPartner.code == code).first()
    if p:
        return p
    p = DeliveryPartner(code=code, name=name, is_active=True)
    db.add(p)
    db.commit()
    db.refresh(p)
    return p


def _staff_headers(make_user, role="operations"):
    u = make_user(role=role)
    return u["headers"], u["user_id"]


def test_unauthenticated_request_is_rejected(client, db):
    resp = client.post("/api/ai/vendor/message", json={"message": "DHL performance"})
    assert resp.status_code in (401, 403)


def test_customer_role_cannot_access_vendor_agent(client, db, make_user):
    u = make_user(role="customer")
    resp = client.post("/api/ai/vendor/message", json={"message": "DHL performance"}, headers=u["headers"])
    assert resp.status_code == 403


def test_performance_scorecard_real_data(client, db, monkeypatch, make_user):
    staff_headers, _ = _staff_headers(make_user)
    # A guaranteed-unique carrier code — not a real carrier name like "DHL"/
    # "BlueDart". Dozens of unrelated pre-existing tests across the full
    # suite default to real carrier names for tenant_id=1 shipment fixtures
    # created in real time, which would silently inflate an exact-count
    # assertion scoped to any well-known carrier when this runs as part of
    # the full suite (not just alongside this file's own sibling tests).
    code = f"TC{uuid.uuid4().hex[:6].upper()}"
    _ensure_partner(db, code=code, name=code)

    today = datetime.date.today()
    base_created = datetime.datetime.combine(today - datetime.timedelta(days=3), datetime.time(9, 0))
    s = Shipment(
        tenant_id=1, booking_number=f"BK-VA-{uuid.uuid4().hex[:8]}", customer_id=1,
        sender_name="S", sender_phone="1", receiver_name="R", receiver_phone="1",
        receiver_address="A", receiver_country="GB", actual_weight=1.0,
        courier_name=code, status="delivered",
        estimated_delivery_date=today, created_at=base_created,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    db.add(ProofOfDelivery(shipment_id=s.id, receiver_name="R", delivered_at=base_created + datetime.timedelta(days=1)))
    db.commit()

    _mock_llm(monkeypatch, _extraction_json(intent="performance_scorecard", vendor_reference=code))
    resp = client.post("/api/ai/vendor/message", json={"message": f"{code} performance"}, headers=staff_headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["vendor_code"] == code
    assert body["sla_on_time_rate"] == 100.0
    assert body["sample_count"] == 1
    assert body["scorecard_grade"] is not None


def test_unknown_vendor_reported_honestly(client, db, monkeypatch, make_user):
    staff_headers, _ = _staff_headers(make_user)
    _mock_llm(monkeypatch, _extraction_json(intent="performance_scorecard", vendor_reference="NotACarrier"))
    resp = client.post("/api/ai/vendor/message", json={"message": "NotACarrier performance"}, headers=staff_headers)
    body = resp.json()
    assert body["status"] == "invalid_input"


def test_insufficient_evidence_reported_honestly(client, db, monkeypatch, make_user):
    staff_headers, _ = _staff_headers(make_user)
    # Unique code — a well-known real carrier (FedEx/DHL/etc.) could have a
    # genuinely eligible shipment created by some unrelated test elsewhere in
    # the full suite, which would break the "no eligible samples" assertion
    # below for reasons that have nothing to do with this test.
    code = f"TC{uuid.uuid4().hex[:6].upper()}"
    _ensure_partner(db, code=code, name=code)
    # No shipments at all for this vendor in this tenant/window.
    _mock_llm(monkeypatch, _extraction_json(intent="performance_scorecard", vendor_reference=code))
    resp = client.post("/api/ai/vendor/message", json={"message": f"{code} performance"}, headers=staff_headers)
    body = resp.json()
    assert body["status"] == "ok"
    assert "insufficient evidence" in body["reply"].lower()
    assert body["sla_on_time_rate"] is None


def test_audit_event_recorded_on_scorecard_view(client, db, monkeypatch, make_user):
    staff_headers, staff_id = _staff_headers(make_user)
    _ensure_partner(db, code="ARAMEX", name="Aramex")

    _mock_llm(monkeypatch, _extraction_json(intent="performance_scorecard", vendor_reference="ARAMEX"))
    client.post("/api/ai/vendor/message", json={"message": "Aramex performance"}, headers=staff_headers)

    audit_row = (
        db.query(AuditLog)
        .filter(AuditLog.action == "ai.carrier_performance_viewed", AuditLog.actor_id == staff_id)
        .order_by(AuditLog.id.desc())
        .first()
    )
    assert audit_row is not None


def test_provider_failure_is_explicit_and_audited(client, db, monkeypatch, make_user):
    staff_headers, _ = _staff_headers(make_user)
    _mock_llm(monkeypatch, raise_error=True)
    resp = client.post("/api/ai/vendor/message", json={"message": "DHL performance"}, headers=staff_headers)
    body = resp.json()
    assert body["status"] == "unavailable"
    assert db.query(AuditLog).filter(AuditLog.action == "ai.provider_failure").first() is not None


def test_invalid_model_output_is_rejected(client, db, monkeypatch, make_user):
    staff_headers, _ = _staff_headers(make_user)
    _mock_llm(monkeypatch, "not json, the model misbehaved")
    resp = client.post("/api/ai/vendor/message", json={"message": "help"}, headers=staff_headers)
    body = resp.json()
    assert body["status"] == "invalid_input"


def test_tenant_isolation_same_session_id_creates_separate_conversations(client, db, make_user, monkeypatch):
    import asyncio
    from app.services import ai_vendor_service

    staff_a = make_user(role="operations", email="vendor-tenant-a@uniex.in")
    staff_b = make_user(role="operations", email="vendor-tenant-b@uniex.in")
    staff_a_row = db.query(User).filter(User.id == staff_a["user_id"]).first()
    staff_b_row = db.query(User).filter(User.id == staff_b["user_id"]).first()

    _mock_llm(monkeypatch, _extraction_json(intent="performance_scorecard", vendor_reference="NOVENDOR"))
    session_id = "shared-session-vendor-tenant-test"

    asyncio.run(ai_vendor_service.handle_vendor_request(
        db, message="perf", session_id=session_id, tenant_id=1, user=staff_a_row,
    ))
    asyncio.run(ai_vendor_service.handle_vendor_request(
        db, message="perf", session_id=session_id, tenant_id=2, user=staff_b_row,
    ))

    convs = db.query(AIConversation).filter(
        AIConversation.session_id == session_id, AIConversation.agent_type == "vendor_agent",
    ).all()
    tenants = {c.tenant_id for c in convs}
    assert tenants == {1, 2}
