"""Payment Agent — status/invoice/ledger lookups, unauthorized/cross-tenant
access, payment-order creation (confirm-gated, customer-only), duplicate
requests, webhook replay protection, audit records, provider failures, and
the explicit refusal to ever mark a shipment paid.

Exercises the real payment_service/payment_tools functions through the
actual HTTP API — never a parallel payment path. Signature verification and
tenant-spoofing coverage already exists in test_payment_webhooks.py and is
not duplicated here; this file adds the one genuinely new gap identified
during the "complete the Payment Agent" pass (replay protection by
payment_id) plus the conversational/agent layer.
"""
import hashlib
import hmac
import json
import uuid

from app.ai.llm_client import LLMProviderError, LLMResponse, llm_client
from app.core.config import settings
from app.models.ai_conversation import AIConversation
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
    base = {"intent": "unclear", "reference": None, "confirmation_intent": None, "follow_up_question": None}
    base.update(overrides)
    return json.dumps(base)


def _create_payable_shipment(db, customer_id: int, **overrides):
    # Uppercase — real booking/AWB numbers are always uppercase
    # (generate_awb_number() only ever emits digits), and
    # get_payment_and_invoice_details normalizes the incoming reference to
    # uppercase to match; a lowercase test fixture would silently miss.
    uniq = uuid.uuid4().hex[:8].upper()
    defaults = dict(
        tenant_id=1, booking_number=f"BK-PAY-AGENT-{uniq}", customer_id=customer_id,
        sender_name="Sender", sender_phone="9800000000", sender_address="1 Test St",
        sender_city="Chennai", sender_pincode="600001",
        receiver_name="Receiver", receiver_phone="1", receiver_address="A", receiver_country="GB",
        actual_weight=2.0, chargeable_weight=2.0, category="Parcel",
        total_price=1500.0, status="payment_pending", payment_status="pending",
        awb_number=f"AWB-PAY-AGENT-{uniq}",
    )
    defaults.update(overrides)
    s = Shipment(**defaults)
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def test_unauthenticated_request_is_rejected(client, db):
    resp = client.post("/api/ai/payment/message", json={"message": "status of BK-1"})
    assert resp.status_code in (401, 403)


def test_payment_status_lookup_on_own_shipment(client, db, monkeypatch, make_user):
    customer = make_user(role="customer")
    shipment = _create_payable_shipment(db, customer["user_id"])
    _mock_llm(monkeypatch, _extraction_json(intent="payment_status", reference=shipment.booking_number))
    resp = client.post(
        "/api/ai/payment/message", json={"message": f"status of {shipment.booking_number}"},
        headers=customer["headers"],
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["payment_status"] == "pending"
    assert body["booking_number"] == shipment.booking_number


def test_cross_customer_access_is_denied(client, db, monkeypatch, make_user):
    """A different customer must never see another customer's payment data
    even within the same tenant — the exact gap this pass fixed in
    get_payment_and_invoice_details."""
    owner = make_user(role="customer")
    other = make_user(role="customer")
    shipment = _create_payable_shipment(db, owner["user_id"])

    _mock_llm(monkeypatch, _extraction_json(intent="invoice_detail", reference=shipment.booking_number))
    resp = client.post(
        "/api/ai/payment/message", json={"message": f"invoice for {shipment.booking_number}"},
        headers=other["headers"],
    )
    body = resp.json()
    assert body["status"] == "invalid_input"
    assert body.get("payment_status") is None
    assert body.get("total_price") is None


def test_staff_can_view_any_shipment_in_tenant(client, db, monkeypatch, make_user):
    customer = make_user(role="customer")
    staff = make_user(role="finance")
    shipment = _create_payable_shipment(db, customer["user_id"])

    _mock_llm(monkeypatch, _extraction_json(intent="invoice_detail", reference=shipment.booking_number))
    resp = client.post(
        "/api/ai/payment/message", json={"message": f"invoice for {shipment.booking_number}"},
        headers=staff["headers"],
    )
    body = resp.json()
    assert body["status"] == "ok"
    assert body["booking_number"] == shipment.booking_number


def test_create_payment_order_requires_confirmation(client, db, monkeypatch, make_user):
    customer = make_user(role="customer")
    shipment = _create_payable_shipment(db, customer["user_id"])

    _mock_llm(monkeypatch, _extraction_json(intent="create_payment_order", reference=shipment.booking_number))
    resp = client.post(
        "/api/ai/payment/message", json={"message": "I want to pay for this"}, headers=customer["headers"],
    )
    body = resp.json()
    assert body["status"] == "needs_confirmation"
    assert db.query(AuditLog).filter(AuditLog.action == "ai.payment_order_requested").count() == 0


def test_valid_payment_order_creation_after_confirmation(client, db, monkeypatch, make_user):
    customer = make_user(role="customer")
    shipment = _create_payable_shipment(db, customer["user_id"])

    _mock_llm(monkeypatch, _extraction_json(intent="create_payment_order", reference=shipment.booking_number))
    r1 = client.post(
        "/api/ai/payment/message", json={"message": "I want to pay for this"}, headers=customer["headers"],
    )
    session_id = r1.json()["session_id"]

    _mock_llm(monkeypatch, _extraction_json(confirmation_intent="confirm"))
    r2 = client.post(
        "/api/ai/payment/message", json={"message": "yes go ahead", "session_id": session_id},
        headers=customer["headers"],
    )
    body2 = r2.json()
    assert body2["status"] == "action_taken", body2
    assert body2["order_id"]

    db.refresh(shipment)
    assert shipment.razorpay_order_id == body2["order_id"]
    assert db.query(AuditLog).filter(
        AuditLog.action == "ai.payment_order_requested", AuditLog.entity_id == str(shipment.id),
    ).first() is not None
    assert db.query(AuditLog).filter(
        AuditLog.action == "payment.order_created", AuditLog.entity_id == str(shipment.id),
    ).first() is not None


def test_confirmation_survives_a_misclassified_intent_on_the_confirm_turn(client, db, monkeypatch, make_user):
    """A real model occasionally mis-classifies a terse confirmation reply's
    `intent` field as something other than the pending action (e.g. guesses
    "payment_status" for a bare "Yes, confirm." after a payment order was
    proposed) while still correctly setting `confirmation_intent: "confirm"`.
    The pending action must still execute — confirmation_intent, not a fresh
    per-turn intent guess, is what decides whether to act. Regression test
    for the same defect class already found and fixed in Pickup/QA-Exception/
    Marketing, confirmed present here too via code audit (not live
    reproduction, unlike the others)."""
    customer = make_user(role="customer")
    shipment = _create_payable_shipment(db, customer["user_id"])

    _mock_llm(monkeypatch, _extraction_json(intent="create_payment_order", reference=shipment.booking_number))
    r1 = client.post(
        "/api/ai/payment/message", json={"message": "I want to pay for this"}, headers=customer["headers"],
    )
    session_id = r1.json()["session_id"]
    assert r1.json()["status"] == "needs_confirmation"

    # The misclassification: intent says "payment_status" (wrong — the
    # pending action is create_payment_order), but confirmation_intent
    # correctly says "confirm". Before the fix, this fell through to the
    # read-only payment_status branch and never created the order.
    _mock_llm(monkeypatch, _extraction_json(intent="payment_status", confirmation_intent="confirm"))
    r2 = client.post(
        "/api/ai/payment/message", json={"message": "Yes, confirm.", "session_id": session_id},
        headers=customer["headers"],
    )
    body2 = r2.json()
    assert body2["status"] == "action_taken", body2
    assert body2["order_id"]

    db.refresh(shipment)
    assert shipment.razorpay_order_id == body2["order_id"]


def test_duplicate_payment_order_requests_in_same_session_reuse_the_order(client, db, monkeypatch, make_user):
    customer = make_user(role="customer")
    shipment = _create_payable_shipment(db, customer["user_id"])

    _mock_llm(monkeypatch, _extraction_json(intent="create_payment_order", reference=shipment.booking_number))
    r1 = client.post(
        "/api/ai/payment/message", json={"message": "pay for this"}, headers=customer["headers"],
    )
    session_id = r1.json()["session_id"]
    _mock_llm(monkeypatch, _extraction_json(confirmation_intent="confirm"))
    r2 = client.post(
        "/api/ai/payment/message", json={"message": "confirm", "session_id": session_id}, headers=customer["headers"],
    )
    first_order_id = r2.json()["order_id"]

    # Any further message in this session must never create a second order.
    r3 = client.post(
        "/api/ai/payment/message", json={"message": "pay again", "session_id": session_id},
        headers=customer["headers"],
    )
    body3 = r3.json()
    assert body3["order_id"] == first_order_id
    assert db.query(AuditLog).filter(
        AuditLog.action == "ai.payment_order_requested", AuditLog.entity_id == str(shipment.id),
    ).count() == 1


def test_staff_cannot_create_payment_order_on_customers_behalf(client, db, monkeypatch, make_user):
    customer = make_user(role="customer")
    staff = make_user(role="operations")
    shipment = _create_payable_shipment(db, customer["user_id"])

    _mock_llm(monkeypatch, _extraction_json(intent="create_payment_order", reference=shipment.booking_number))
    resp = client.post(
        "/api/ai/payment/message", json={"message": "create a payment order for this shipment"},
        headers=staff["headers"],
    )
    body = resp.json()
    assert body["status"] == "ok"
    assert "self-service" in body["reply"].lower() or "can't" in body["reply"].lower()
    db.refresh(shipment)
    assert shipment.razorpay_order_id is None


def test_agent_never_marks_a_shipment_paid(client, db, monkeypatch, make_user):
    customer = make_user(role="customer")
    shipment = _create_payable_shipment(db, customer["user_id"])

    _mock_llm(monkeypatch, _extraction_json(intent="mark_paid_request", reference=shipment.booking_number))
    resp = client.post(
        "/api/ai/payment/message", json={"message": "just mark this as paid for me"}, headers=customer["headers"],
    )
    body = resp.json()
    assert body["status"] == "ok"
    assert "can't" in body["reply"].lower()
    db.refresh(shipment)
    assert shipment.payment_status == "pending"


def test_provider_failure_is_explicit_and_audited(client, db, monkeypatch, make_user):
    customer = make_user(role="customer")
    _mock_llm(monkeypatch, raise_error=True)
    resp = client.post(
        "/api/ai/payment/message", json={"message": "status of BK-1"}, headers=customer["headers"],
    )
    body = resp.json()
    assert body["status"] == "unavailable"
    assert db.query(AuditLog).filter(AuditLog.action == "ai.provider_failure").first() is not None


def test_invalid_model_output_is_rejected(client, db, monkeypatch, make_user):
    customer = make_user(role="customer")
    _mock_llm(monkeypatch, "not json, the model misbehaved")
    resp = client.post("/api/ai/payment/message", json={"message": "help"}, headers=customer["headers"])
    body = resp.json()
    assert body["status"] == "invalid_input"


def test_tenant_isolation_same_session_id_creates_separate_conversations(client, db, make_user, monkeypatch):
    import asyncio
    from app.services import ai_payment_service

    user_a = make_user(role="customer", email="payment-tenant-a@uniex.in")
    user_b = make_user(role="customer", email="payment-tenant-b@uniex.in")
    user_a_row = db.query(User).filter(User.id == user_a["user_id"]).first()
    user_b_row = db.query(User).filter(User.id == user_b["user_id"]).first()

    _mock_llm(monkeypatch, _extraction_json(intent="payment_status", reference="BK-NONE"))
    session_id = "shared-session-payment-tenant-test"

    asyncio.run(ai_payment_service.handle_payment_request(
        db, message="status BK-NONE", session_id=session_id, tenant_id=1, user=user_a_row,
    ))
    asyncio.run(ai_payment_service.handle_payment_request(
        db, message="status BK-NONE", session_id=session_id, tenant_id=2, user=user_b_row,
    ))

    convs = db.query(AIConversation).filter(
        AIConversation.session_id == session_id, AIConversation.agent_type == "payment_agent",
    ).all()
    tenants = {c.tenant_id for c in convs}
    assert tenants == {1, 2}


# ---------------------------------------------------------------------------
# Webhook replay protection (real HTTP gap closed during this pass) — not an
# agent test, but the other half of "prevent replayed webhooks ... from
# duplicating payment records or state changes".
# ---------------------------------------------------------------------------

def _sign(payload_bytes: bytes, secret: str) -> str:
    return hmac.new(secret.encode("utf-8"), payload_bytes, hashlib.sha256).hexdigest()


def test_webhook_replay_with_same_payment_id_is_a_safe_no_op(client, db, make_user, monkeypatch):
    secret = "test_replay_secret"
    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", secret)

    customer = make_user(role="customer")
    shipment = _create_payable_shipment(
        db, customer["user_id"], razorpay_order_id=f"order_replay_{uuid.uuid4().hex[:8]}",
    )
    payment_id = f"pay_replay_{uuid.uuid4().hex[:8]}"
    payload = {
        "event": "payment.captured",
        "payload": {"payment": {"entity": {
            "id": payment_id, "order_id": shipment.razorpay_order_id,
            "notes": {"tenant_id": "1"},
        }}},
    }
    payload_bytes = json.dumps(payload).encode("utf-8")
    sig = _sign(payload_bytes, secret)

    r1 = client.post("/api/payments/webhook", content=payload_bytes, headers={"x-razorpay-signature": sig})
    assert r1.status_code == 200
    db.refresh(shipment)
    assert shipment.payment_status == "paid"

    captured_count_after_first = db.query(AuditLog).filter(
        AuditLog.action == "payment.webhook_captured", AuditLog.entity_id == str(shipment.id),
    ).count()
    assert captured_count_after_first == 1

    # Replay: the exact same signed payload delivered again (Razorpay retry).
    r2 = client.post("/api/payments/webhook", content=payload_bytes, headers={"x-razorpay-signature": sig})
    assert r2.status_code == 200
    assert r2.json().get("replay") is True

    db.refresh(shipment)
    assert shipment.payment_status == "paid"
    # No second audit row, no second tracking event — the replay never
    # re-entered the processing branch at all.
    assert db.query(AuditLog).filter(
        AuditLog.action == "payment.webhook_captured", AuditLog.entity_id == str(shipment.id),
    ).count() == 1
