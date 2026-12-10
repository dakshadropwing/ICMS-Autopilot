"""Booking Agent — multi-turn slot filling, invalid addresses, missing
fields, repricing-on-change, explicit confirmation, cancellation, ambiguous
non-execution, provider/service failure, duplicate-submission idempotency
(session-level and HTTP Idempotency-Key level), tenant isolation, and real
shipment persistence through the actual, unmodified booking pipeline.

Depends on the lane/rate-card fixture seeded by conftest.py's
`seed_default_lanes` (TEST-GB/etc.) so bookings actually price and persist
through the real `shipment_service.create_shipment` — this is not a parallel
booking path. Address geocoding falls back to a deterministic
"test_fallback" pass in app/services/address_validation_service.py whenever
PYTEST_CURRENT_TEST is set, the same real code path every other shipment
test in this suite already relies on.
"""
import json

from app.ai.llm_client import LLMProviderError, LLMResponse, llm_client
from app.models.ai_conversation import AIConversation
from app.models.audit_log import AuditLog
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.user import User


def _mock_llm(monkeypatch, content: str = None, raise_error: bool = False):
    async def _fake(*args, **kwargs):
        if raise_error:
            raise LLMProviderError("mock", "simulated failure")
        return LLMResponse(content=content, model="test-mock", provider="mock")
    monkeypatch.setattr(llm_client, "generate_response", _fake)


def _extraction_json(**overrides) -> str:
    base = {
        "is_booking_request": True,
        "sender_name": None, "sender_phone": None, "sender_address": None,
        "sender_city": None, "sender_state": None, "sender_pincode": None,
        "receiver_name": None, "receiver_phone": None, "receiver_address": None,
        "receiver_city": None, "receiver_state": None, "receiver_pincode": None,
        "receiver_country": None,
        "actual_weight": None, "length": None, "width": None, "height": None,
        "category": None, "declared_value": None, "special_instructions": None,
        "payment_mode": None, "pickup_date": None, "pickup_slot": None, "coupon_code": None,
        "confirmation_intent": None, "follow_up_question": None,
    }
    base.update(overrides)
    return json.dumps(base)


_FULL_BOOKING_FIELDS = dict(
    sender_name="Rajesh Kumar", sender_phone="9876543210",
    sender_address="45 Anna Salai, Guindy", sender_city="Chennai", sender_pincode="600032",
    receiver_name="John Smith", receiver_phone="447700900123",
    receiver_address="742 Evergreen Terrace", receiver_city="London", receiver_pincode="SW1A 1AA",
    receiver_country="United Kingdom", actual_weight=3.5,
)


def _book_to_confirmation(client, headers, monkeypatch, **field_overrides):
    """Drives one session through to the 'needs_confirmation' summary and
    returns (session_id, response_body)."""
    fields = dict(_FULL_BOOKING_FIELDS)
    fields.update(field_overrides)
    _mock_llm(monkeypatch, _extraction_json(**fields))
    resp = client.post(
        "/api/ai/booking/message", json={"message": "book this shipment"}, headers=headers,
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["status"] == "needs_confirmation", body
    return body["session_id"], body


def test_multi_turn_slot_filling_collects_fields_across_turns(client, db, make_user, monkeypatch):
    user = make_user(role="customer")
    _mock_llm(monkeypatch, _extraction_json(
        receiver_country="United Kingdom", actual_weight=2.0,
        follow_up_question="What's the sender's name and pickup address?",
    ))
    r1 = client.post(
        "/api/ai/booking/message", json={"message": "book 2kg to the UK"}, headers=user["headers"],
    )
    body1 = r1.json()
    assert body1["status"] == "needs_more_info"
    assert "sender_name" in body1["missing_fields"]
    session_id = body1["session_id"]

    _mock_llm(monkeypatch, _extraction_json(
        sender_name="Rajesh Kumar", sender_phone="9876543210",
        sender_address="45 Anna Salai, Guindy", sender_city="Chennai", sender_pincode="600032",
    ))
    r2 = client.post(
        "/api/ai/booking/message",
        json={"message": "I'm Rajesh Kumar, 9876543210, pickup from 45 Anna Salai Guindy Chennai 600032",
              "session_id": session_id},
        headers=user["headers"],
    )
    body2 = r2.json()
    assert "receiver_name" in body2["missing_fields"]
    assert "receiver_country" not in body2["missing_fields"]

    conv = db.query(AIConversation).filter(
        AIConversation.session_id == session_id, AIConversation.agent_type == "booking_agent",
    ).first()
    assert conv.agent_state["collected"]["sender_name"] == "Rajesh Kumar"
    assert conv.agent_state["collected"]["receiver_country"] == "United Kingdom"


def test_missing_fields_blocks_booking_until_complete(client, db, make_user, monkeypatch):
    user = make_user(role="customer")
    _mock_llm(monkeypatch, _extraction_json(receiver_country="Germany"))
    resp = client.post(
        "/api/ai/booking/message", json={"message": "ship to Germany"}, headers=user["headers"],
    )
    body = resp.json()
    assert body["status"] == "needs_more_info"
    assert body["missing_fields"]
    assert db.query(Shipment).filter(Shipment.receiver_country == "Germany").count() == 0


def test_invalid_address_is_rejected_not_silently_booked(client, db, make_user, monkeypatch):
    """sender_pincode fails PIN validation before confirmation summary (Release Gate #4) and
    never allows an invalid address to reach shipment creation."""
    user = make_user(role="customer")
    fields = dict(_FULL_BOOKING_FIELDS)
    fields["sender_pincode"] = "ABC123"
    _mock_llm(monkeypatch, _extraction_json(**fields))
    resp = client.post(
        "/api/ai/booking/message", json={"message": "please book"}, headers=user["headers"],
    )
    body = resp.json()
    assert body["status"] == "invalid_input"
    assert db.query(Shipment).filter(Shipment.receiver_name == "John Smith").count() == 0


def test_repricing_after_field_change_requires_fresh_confirmation(client, db, make_user, monkeypatch):
    user = make_user(role="customer")
    session_id, body1 = _book_to_confirmation(client, user["headers"], monkeypatch)
    assert "3.5kg" in body1["reply"]

    # Customer changes the weight AND says "yes" in the same message — the
    # change must invalidate the pending confirmation regardless; a stale
    # "yes" must never confirm details that have since changed.
    _mock_llm(monkeypatch, _extraction_json(actual_weight=9.0, confirmation_intent="confirm"))
    resp = client.post(
        "/api/ai/booking/message",
        json={"message": "actually make it 9kg, yes book it", "session_id": session_id},
        headers=user["headers"],
    )
    body2 = resp.json()
    assert body2["status"] == "needs_confirmation"
    assert "9.0kg" in body2["reply"] or "9kg" in body2["reply"]
    assert db.query(Shipment).filter(Shipment.receiver_name == "John Smith").count() == 0


def test_explicit_confirmation_books_a_real_shipment(client, db, make_user, monkeypatch):
    user = make_user(role="customer")
    session_id, _ = _book_to_confirmation(client, user["headers"], monkeypatch, receiver_name="Confirm Flow")

    _mock_llm(monkeypatch, _extraction_json(confirmation_intent="confirm"))
    resp = client.post(
        "/api/ai/booking/message", json={"message": "yes, go ahead", "session_id": session_id},
        headers=user["headers"],
    )
    body = resp.json()
    assert body["status"] == "booked", body
    assert body["booking_number"]
    # AWB is assigned later by operations (PATCH /shipments/{id}/awb), not at booking.
    assert body["total_price"] and body["total_price"] > 0

    shipment = db.query(Shipment).filter(Shipment.booking_number == body["booking_number"]).first()
    assert shipment is not None
    assert shipment.awb_number == body["awb_number"]
    assert shipment.customer_id == user["user_id"]
    assert shipment.receiver_name == "Confirm Flow"
    assert shipment.total_price == body["total_price"]

    # Real tracking-event + audit trail, never fabricated.
    assert db.query(TrackingEvent).filter(TrackingEvent.shipment_id == shipment.id).count() >= 1
    assert db.query(AuditLog).filter(
        AuditLog.action == "ai.shipment_booked", AuditLog.entity_id == str(shipment.id),
    ).first() is not None

    conv = db.query(AIConversation).filter(
        AIConversation.session_id == session_id, AIConversation.agent_type == "booking_agent",
    ).first()
    assert conv.linked_entity_type == "shipment"
    assert conv.linked_entity_id == shipment.id


def test_cancellation_resets_without_booking(client, db, make_user, monkeypatch):
    user = make_user(role="customer")
    session_id, _ = _book_to_confirmation(client, user["headers"], monkeypatch, receiver_name="Cancel Flow")

    _mock_llm(monkeypatch, _extraction_json(confirmation_intent="cancel"))
    resp = client.post(
        "/api/ai/booking/message", json={"message": "no, cancel that", "session_id": session_id},
        headers=user["headers"],
    )
    body = resp.json()
    assert body["status"] == "cancelled"
    assert db.query(Shipment).filter(Shipment.receiver_name == "Cancel Flow").count() == 0


def test_ambiguous_reply_does_not_book(client, db, make_user, monkeypatch):
    """An unclear reply after a summary must never be treated as a yes."""
    user = make_user(role="customer")
    session_id, _ = _book_to_confirmation(client, user["headers"], monkeypatch, receiver_name="Ambiguous Flow")

    _mock_llm(monkeypatch, _extraction_json(confirmation_intent=None))
    resp = client.post(
        "/api/ai/booking/message", json={"message": "hmm okay", "session_id": session_id},
        headers=user["headers"],
    )
    body = resp.json()
    assert body["status"] == "needs_confirmation"
    assert db.query(Shipment).filter(Shipment.receiver_name == "Ambiguous Flow").count() == 0


def test_provider_failure_is_explicit_and_audited(client, db, make_user, monkeypatch):
    user = make_user(role="customer")
    _mock_llm(monkeypatch, raise_error=True)
    resp = client.post(
        "/api/ai/booking/message", json={"message": "book a shipment"}, headers=user["headers"],
    )
    body = resp.json()
    assert body["status"] == "unavailable"
    assert db.query(AuditLog).filter(AuditLog.action == "ai.provider_failure").first() is not None


def test_service_failure_during_confirm_is_recoverable_not_fabricated(client, db, make_user, monkeypatch):
    """Simulates the real create_shipment pipeline rejecting the booking at
    confirm-time (e.g. no courier available) — the agent must report this
    honestly, create nothing, and keep the session recoverable."""
    import app.ai.tools.booking_tools as bt
    from fastapi import HTTPException

    user = make_user(role="customer")
    session_id, _ = _book_to_confirmation(client, user["headers"], monkeypatch, receiver_name="Service Failure Flow")

    def _raise(*args, **kwargs):
        raise HTTPException(status_code=422, detail="No courier service available for this destination/weight.")

    monkeypatch.setattr(bt, "create_shipment", _raise)
    _mock_llm(monkeypatch, _extraction_json(confirmation_intent="confirm"))
    resp = client.post(
        "/api/ai/booking/message", json={"message": "confirm it", "session_id": session_id},
        headers=user["headers"],
    )
    body = resp.json()
    assert body["status"] == "invalid_input"
    assert "courier" in body["reply"].lower()
    assert db.query(Shipment).filter(Shipment.receiver_name == "Service Failure Flow").count() == 0


def test_duplicate_confirmation_in_same_session_is_idempotent(client, db, make_user, monkeypatch):
    user = make_user(role="customer")
    session_id, _ = _book_to_confirmation(client, user["headers"], monkeypatch, receiver_name="Dup Session Flow")

    _mock_llm(monkeypatch, _extraction_json(confirmation_intent="confirm"))
    r1 = client.post(
        "/api/ai/booking/message", json={"message": "confirm", "session_id": session_id},
        headers=user["headers"],
    )
    booking_number = r1.json()["booking_number"]
    assert r1.json()["status"] == "booked"

    # Repeated "confirm" in the same session — must never create a second
    # shipment, regardless of what the (mocked) model extracts this time.
    _mock_llm(monkeypatch, _extraction_json(confirmation_intent="confirm"))
    r2 = client.post(
        "/api/ai/booking/message", json={"message": "confirm again please", "session_id": session_id},
        headers=user["headers"],
    )
    body2 = r2.json()
    assert body2["status"] == "already_booked"
    assert body2["booking_number"] == booking_number
    assert db.query(Shipment).filter(Shipment.receiver_name == "Dup Session Flow").count() == 1


def test_idempotency_key_prevents_duplicate_http_submission(client, db, make_user, monkeypatch):
    """A literal duplicate HTTP submission (double-click/network retry)
    carrying the same Idempotency-Key and the same body must hit the cached
    response rather than re-running the booking tool a second time."""
    user = make_user(role="customer")
    session_id, _ = _book_to_confirmation(client, user["headers"], monkeypatch, receiver_name="Idem Key Flow")

    _mock_llm(monkeypatch, _extraction_json(confirmation_intent="confirm"))
    payload = {"message": "confirm", "session_id": session_id}
    headers = {**user["headers"], "Idempotency-Key": "booking-confirm-key-001"}

    r1 = client.post("/api/ai/booking/message", json=payload, headers=headers)
    r2 = client.post("/api/ai/booking/message", json=payload, headers=headers)

    assert r1.json()["status"] == "booked"
    assert r2.json() == r1.json()
    assert db.query(Shipment).filter(Shipment.receiver_name == "Idem Key Flow").count() == 1


def test_tenant_isolation_same_session_id_creates_separate_conversations(client, db, make_user, monkeypatch):
    import asyncio
    from app.services import ai_booking_service

    user_a = make_user(role="customer", email="booking-tenant-a@uniex.in")
    user_b = make_user(role="customer", email="booking-tenant-b@uniex.in")
    user_a_row = db.query(User).filter(User.id == user_a["user_id"]).first()
    user_b_row = db.query(User).filter(User.id == user_b["user_id"]).first()

    _mock_llm(monkeypatch, _extraction_json(receiver_country="United Kingdom", actual_weight=1.0))
    session_id = "shared-session-booking-tenant-test"

    asyncio.run(ai_booking_service.handle_booking_request(
        db, message="1kg to UK", session_id=session_id, tenant_id=1, user=user_a_row,
    ))
    asyncio.run(ai_booking_service.handle_booking_request(
        db, message="1kg to UK", session_id=session_id, tenant_id=2, user=user_b_row,
    ))

    convs = db.query(AIConversation).filter(
        AIConversation.session_id == session_id, AIConversation.agent_type == "booking_agent",
    ).all()
    tenants = {c.tenant_id for c in convs}
    assert tenants == {1, 2}
    owners = {c.user_id for c in convs}
    assert owners == {user_a["user_id"], user_b["user_id"]}


def test_unauthenticated_request_is_rejected(client, db):
    resp = client.post("/api/ai/booking/message", json={"message": "book a shipment"})
    assert resp.status_code in (401, 403)


def test_phone_required_before_booking(client, db, make_user, monkeypatch):
    user = make_user(role="customer")
    db.query(User).filter(User.id == user["user_id"]).update({"phone": None})
    db.commit()

    _mock_llm(monkeypatch, _extraction_json(**_FULL_BOOKING_FIELDS))
    resp = client.post(
        "/api/ai/booking/message", json={"message": "book it"}, headers=user["headers"],
    )
    body = resp.json()
    assert body["status"] == "unavailable"
    assert "phone" in body["reply"].lower() or "mobile" in body["reply"].lower()
    assert db.query(Shipment).filter(Shipment.customer_id == user["user_id"]).count() == 0
