"""QA / Exception Agent — real conversational list/detail/triage/assign/
escalate/resolve over the real Exception_ lifecycle, exercised through the
actual HTTP API. Service-level permission/idempotency/release-gate coverage
lives in test_exception_service.py and is not duplicated here.
"""
import json
import uuid

from app.ai.llm_client import LLMProviderError, LLMResponse, llm_client
from app.models.audit_log import AuditLog
from app.models.ai_conversation import AIConversation
from app.models.cash import Exception_
from app.models.shipment import Shipment
from app.models.user import User


def _mock_llm(monkeypatch, content: str = None, raise_error: bool = False):
    async def _fake(*args, **kwargs):
        if raise_error:
            raise LLMProviderError("mock", "simulated failure")
        return LLMResponse(content=content, model="test-mock", provider="mock")
    monkeypatch.setattr(llm_client, "generate_response", _fake)


def _extraction_json(**overrides) -> str:
    base = {
        "intent": "unclear", "reference": None, "severity_filter": None,
        "target_staff_reference": None, "reason": None, "resolution_note": None,
        "confirmation_intent": None, "follow_up_question": None,
    }
    base.update(overrides)
    return json.dumps(base)


def _make_shipment(db, *, tenant_id=1, **overrides):
    uniq = uuid.uuid4().hex[:8]
    defaults = dict(
        tenant_id=tenant_id, booking_number=f"BK-AEX-{uniq}", customer_id=1,
        sender_name="S", sender_phone="1", receiver_name="R", receiver_phone="1",
        receiver_address="A", receiver_country="United Kingdom", actual_weight=5.0,
        status="booked",
    )
    defaults.update(overrides)
    s = Shipment(**defaults)
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def _make_exception(db, shipment, *, severity="medium", exception_type="ndr"):
    exc = Exception_(
        exception_type=exception_type, severity=severity, status="open",
        shipment_id=shipment.id, title=f"{exception_type} on {shipment.booking_number}",
    )
    db.add(exc)
    db.commit()
    db.refresh(exc)
    return exc


def test_unauthenticated_request_is_rejected(client, db):
    resp = client.post("/api/ai/exceptions/message", json={"message": "list open exceptions"})
    assert resp.status_code in (401, 403)


def test_customer_role_cannot_access_exception_agent(client, db, make_user):
    u = make_user(role="customer")
    resp = client.post("/api/ai/exceptions/message", json={"message": "list open exceptions"}, headers=u["headers"])
    assert resp.status_code == 403


def test_list_exceptions_via_chat(client, db, make_user, monkeypatch):
    staff = make_user(role="operations")
    shipment = _make_shipment(db, tenant_id=1)
    _make_exception(db, shipment, severity="high")

    _mock_llm(monkeypatch, _extraction_json(intent="list_exceptions"))
    resp = client.post("/api/ai/exceptions/message", json={"message": "what's open?"}, headers=staff["headers"])
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert "open exception" in body["reply"].lower()


def test_assign_requires_confirmation_then_acts(client, db, make_user, monkeypatch):
    staff = make_user(role="operations")
    staff_row = db.query(User).filter(User.id == staff["user_id"]).first()
    senior = make_user(role="hub_manager")
    shipment = _make_shipment(db, tenant_id=1)
    exc = _make_exception(db, shipment, severity="low")

    _mock_llm(monkeypatch, _extraction_json(
        intent="assign_exception", reference=str(exc.id), target_staff_reference=str(senior["user_id"]),
    ))
    first = client.post("/api/ai/exceptions/message", json={"message": f"assign exception {exc.id} to {senior['user_id']}"}, headers=staff["headers"])
    assert first.status_code == 200
    first_body = first.json()
    assert first_body["status"] == "needs_confirmation"
    session_id = first_body["session_id"]

    _mock_llm(monkeypatch, _extraction_json(intent="assign_exception", confirmation_intent="confirm"))
    second = client.post(
        "/api/ai/exceptions/message",
        json={"message": "yes go ahead", "session_id": session_id},
        headers=staff["headers"],
    )
    assert second.status_code == 200
    second_body = second.json()
    assert second_body["status"] == "action_taken"

    db.refresh(exc)
    assert exc.assigned_to_id == senior["user_id"]

    audit_row = db.query(AuditLog).filter(AuditLog.action == "ai.exception_action", AuditLog.actor_id == staff_row.id).first()
    assert audit_row is not None


def test_cancel_confirmation_makes_no_change(client, db, make_user, monkeypatch):
    staff = make_user(role="operations")
    shipment = _make_shipment(db, tenant_id=1)
    exc = _make_exception(db, shipment, severity="low")

    _mock_llm(monkeypatch, _extraction_json(intent="resolve_exception", reference=str(exc.id), resolution_note="Fixed it."))
    first = client.post("/api/ai/exceptions/message", json={"message": f"resolve {exc.id}, fixed it"}, headers=staff["headers"])
    session_id = first.json()["session_id"]
    assert first.json()["status"] == "needs_confirmation"

    _mock_llm(monkeypatch, _extraction_json(intent="resolve_exception", confirmation_intent="cancel"))
    second = client.post("/api/ai/exceptions/message", json={"message": "no wait", "session_id": session_id}, headers=staff["headers"])
    assert second.json()["status"] == "cancelled"

    db.refresh(exc)
    assert exc.status == "open"


def test_resolve_high_severity_blocked_for_operations_via_chat(client, db, make_user, monkeypatch):
    staff = make_user(role="operations")
    shipment = _make_shipment(db, tenant_id=1)
    exc = _make_exception(db, shipment, severity="critical")

    _mock_llm(monkeypatch, _extraction_json(intent="resolve_exception", reference=str(exc.id), resolution_note="Done."))
    first = client.post("/api/ai/exceptions/message", json={"message": f"resolve {exc.id}, done"}, headers=staff["headers"])
    session_id = first.json()["session_id"]

    _mock_llm(monkeypatch, _extraction_json(intent="resolve_exception", confirmation_intent="confirm"))
    second = client.post("/api/ai/exceptions/message", json={"message": "confirm", "session_id": session_id}, headers=staff["headers"])
    body = second.json()
    assert body["status"] == "invalid_input"
    assert "senior" in body["reply"].lower() or "hub manager" in body["reply"].lower() or "requires" in body["reply"].lower()

    db.refresh(exc)
    assert exc.status == "open"


def test_triage_summary_is_read_only(client, db, make_user, monkeypatch):
    staff = make_user(role="operations")
    shipment = _make_shipment(db, tenant_id=1)
    exc = _make_exception(db, shipment, severity="high")

    _mock_llm(monkeypatch, _extraction_json(intent="triage_summary"))
    resp = client.post("/api/ai/exceptions/message", json={"message": "triage open exceptions"}, headers=staff["headers"])
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"

    db.refresh(exc)
    assert exc.status == "open"  # triage never mutates
    assert exc.assigned_to_id is None


def test_provider_failure_is_explicit_and_audited(client, db, make_user, monkeypatch):
    staff = make_user(role="operations")
    _mock_llm(monkeypatch, raise_error=True)
    resp = client.post("/api/ai/exceptions/message", json={"message": "list exceptions"}, headers=staff["headers"])
    body = resp.json()
    assert body["status"] == "unavailable"
    assert db.query(AuditLog).filter(AuditLog.action == "ai.provider_failure").first() is not None


def test_invalid_model_output_is_rejected(client, db, make_user, monkeypatch):
    staff = make_user(role="operations")
    _mock_llm(monkeypatch, "not json at all")
    resp = client.post("/api/ai/exceptions/message", json={"message": "help"}, headers=staff["headers"])
    assert resp.json()["status"] == "invalid_input"


def test_confirmation_survives_a_misclassified_intent_on_the_confirm_turn(client, db, make_user, monkeypatch):
    """A real model occasionally mis-classifies a terse confirmation reply's
    `intent` field as something other than the pending action (e.g. guesses
    "resolve_exception" for a bare "Yes, confirm." after an assignment was
    proposed, likely biased by an earlier resolve in the same session) while
    still correctly setting `confirmation_intent: "confirm"`. The pending
    action must still execute — confirmation_intent, not a fresh per-turn
    intent guess, is what decides whether to act. Regression test for a real
    defect found via live manual testing against an actual OpenAI response
    (reproduced by resolving one exception, then proposing to assign a
    second one in the same session before confirming), not merely a
    hypothetical."""
    staff = make_user(role="operations")
    senior = make_user(role="hub_manager")
    shipment = _make_shipment(db, tenant_id=1)
    exc = _make_exception(db, shipment, severity="low")

    _mock_llm(monkeypatch, _extraction_json(
        intent="assign_exception", reference=str(exc.id), target_staff_reference=str(senior["user_id"]),
    ))
    first = client.post(
        "/api/ai/exceptions/message", json={"message": f"assign exception {exc.id} to {senior['user_id']}"},
        headers=staff["headers"],
    )
    assert first.json()["status"] == "needs_confirmation"
    session_id = first.json()["session_id"]

    # The misclassification: intent says "resolve_exception" (wrong — the
    # pending action is assign_exception), but confirmation_intent correctly
    # says "confirm". Before the fix, this fell through to the
    # resolve_exception branch's missing-fields check (which wants
    # resolution_note, a field assign never collected) and asked for a
    # resolution note instead of ever assigning the exception.
    _mock_llm(monkeypatch, _extraction_json(intent="resolve_exception", confirmation_intent="confirm"))
    second = client.post(
        "/api/ai/exceptions/message", json={"message": "Yes, confirm.", "session_id": session_id},
        headers=staff["headers"],
    )
    body = second.json()
    assert body["status"] == "action_taken"

    db.refresh(exc)
    assert exc.assigned_to_id == senior["user_id"]
    assert exc.status == "open"  # assignment never resolves on its own


def test_tenant_isolation_same_session_id_creates_separate_conversations(client, db, make_user, monkeypatch):
    import asyncio
    from app.services import ai_exception_service

    staff_a = make_user(role="operations", email=f"exc-tenant-a-{uuid.uuid4().hex[:8]}@uniex.in")
    staff_b = make_user(role="operations", email=f"exc-tenant-b-{uuid.uuid4().hex[:8]}@uniex.in")
    staff_a_row = db.query(User).filter(User.id == staff_a["user_id"]).first()
    staff_b_row = db.query(User).filter(User.id == staff_b["user_id"]).first()

    _mock_llm(monkeypatch, _extraction_json(intent="list_exceptions"))
    session_id = "shared-session-exception-tenant-test"

    asyncio.run(ai_exception_service.handle_exception_request(
        db, message="list", session_id=session_id, tenant_id=1, user=staff_a_row,
    ))
    asyncio.run(ai_exception_service.handle_exception_request(
        db, message="list", session_id=session_id, tenant_id=2, user=staff_b_row,
    ))

    convs = db.query(AIConversation).filter(
        AIConversation.session_id == session_id, AIConversation.agent_type == "qa_exception_agent",
    ).all()
    tenants = {c.tenant_id for c in convs}
    assert tenants == {1, 2}
