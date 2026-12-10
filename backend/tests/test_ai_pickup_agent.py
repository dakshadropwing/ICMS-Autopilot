"""Pickup Agent — status lookup, conversational rescheduling (valid/invalid/
stale-state), manual pickup-executive assignment (valid/unavailable/
idempotent), auto-assignment pass-through, tenant isolation, role rejection,
and provider/model failure handling.

Exercises the real `shipment_service`-adjacent tools in
app/ai/tools/pickup_tools.py and app/ai/tools/operations_tools.py through the
actual HTTP API — never a parallel pickup-management path.
"""
import json

from app.ai.llm_client import LLMProviderError, LLMResponse, llm_client
from app.models.ai_conversation import AIConversation
from app.models.audit_log import AuditLog
from app.models.hub import Hub
from app.models.kyc import KYCDocument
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
        "intent": "unclear", "reference": None, "new_date": None, "new_slot": None,
        "reason": None, "executive_reference": None, "confirmation_intent": None,
        "follow_up_question": None,
    }
    base.update(overrides)
    return json.dumps(base)


def _make_shipment(db, *, customer_id, tenant_id=1, booking_number, status="booked",
                    sender_pincode="600001", sender_address="1 Test St", sender_city="Chennai",
                    assigned_rider_id=None):
    s = Shipment(
        tenant_id=tenant_id, customer_id=customer_id, booking_number=booking_number,
        status=status, payment_status="pending",
        sender_name="S", sender_phone="9800000000", sender_address=sender_address,
        sender_city=sender_city, sender_pincode=sender_pincode, sender_lat=13.08, sender_lng=80.27,
        receiver_name="R", receiver_phone="1", receiver_address="A", receiver_country="GB",
        actual_weight=1.0, assigned_rider_id=assigned_rider_id,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def _approve_kyc(db, user_id):
    db.add(KYCDocument(user_id=user_id, doc_type="aadhaar", file_url="x", status="approved", is_superseded=False))
    db.commit()


def _ops_headers(make_user, role="operations"):
    u = make_user(role=role)
    return u["headers"], u["user_id"]


def test_unauthenticated_request_is_rejected(client, db):
    resp = client.post("/api/ai/pickup/message", json={"message": "status of BK-1"})
    assert resp.status_code in (401, 403)


def test_customer_role_cannot_access_pickup_agent(client, db, make_user):
    u = make_user(role="customer")
    resp = client.post("/api/ai/pickup/message", json={"message": "status of BK-1"}, headers=u["headers"])
    assert resp.status_code == 403


def test_pickup_status_returns_real_data(client, db, monkeypatch, make_user):
    headers, _ = _ops_headers(make_user)
    owner = make_user()["user_id"]
    _make_shipment(db, customer_id=owner, booking_number="BK-PU-0001", status="pickup_assigned")
    _mock_llm(monkeypatch, _extraction_json(intent="pickup_status", reference="BK-PU-0001"))
    resp = client.post("/api/ai/pickup/message", json={"message": "status of BK-PU-0001"}, headers=headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert "pickup_assigned" in body["reply"]


def test_reschedule_requires_reason_and_date_slot(client, db, monkeypatch, make_user):
    headers, _ = _ops_headers(make_user)
    owner = make_user()["user_id"]
    _make_shipment(db, customer_id=owner, booking_number="BK-PU-0002")
    _mock_llm(monkeypatch, _extraction_json(
        intent="reschedule_pickup", reference="BK-PU-0002", new_date="2030-01-01",
        follow_up_question="What's the reason for the reschedule?",
    ))
    resp = client.post("/api/ai/pickup/message", json={"message": "reschedule BK-PU-0002 to Jan 1"}, headers=headers)
    body = resp.json()
    assert body["status"] == "needs_more_info"
    assert "reason" in body["missing_fields"] or "new_slot" in body["missing_fields"]


def test_valid_reschedule_after_confirmation(client, db, monkeypatch, make_user):
    headers, actor_id = _ops_headers(make_user)
    owner = make_user()["user_id"]
    shipment = _make_shipment(db, customer_id=owner, booking_number="BK-PU-0003")

    _mock_llm(monkeypatch, _extraction_json(
        intent="reschedule_pickup", reference="BK-PU-0003",
        new_date="2030-06-15", new_slot="13:00 - 16:00", reason="Customer requested afternoon slot",
    ))
    r1 = client.post("/api/ai/pickup/message", json={"message": "reschedule it"}, headers=headers)
    body1 = r1.json()
    assert body1["status"] == "needs_confirmation"
    session_id = body1["session_id"]

    _mock_llm(monkeypatch, _extraction_json(confirmation_intent="confirm"))
    r2 = client.post(
        "/api/ai/pickup/message", json={"message": "yes confirm", "session_id": session_id}, headers=headers,
    )
    body2 = r2.json()
    assert body2["status"] == "action_taken", body2

    db.refresh(shipment)
    assert shipment.pickup_date == "2030-06-15"
    assert shipment.pickup_slot == "13:00 - 16:00"
    assert db.query(TrackingEvent).filter(
        TrackingEvent.shipment_id == shipment.id, TrackingEvent.status == "pickup_rescheduled",
    ).count() == 1
    assert db.query(AuditLog).filter(AuditLog.action == "ai.pickup_action").first() is not None


def test_invalid_reschedule_slot_is_rejected(client, db, monkeypatch, make_user):
    headers, _ = _ops_headers(make_user)
    owner = make_user()["user_id"]
    shipment = _make_shipment(db, customer_id=owner, booking_number="BK-PU-0004")

    _mock_llm(monkeypatch, _extraction_json(
        intent="reschedule_pickup", reference="BK-PU-0004",
        new_date="2030-06-15", new_slot="99:00 - 100:00", reason="Bad slot test",
    ))
    r1 = client.post("/api/ai/pickup/message", json={"message": "reschedule it"}, headers=headers)
    session_id = r1.json()["session_id"]

    _mock_llm(monkeypatch, _extraction_json(confirmation_intent="confirm"))
    r2 = client.post(
        "/api/ai/pickup/message", json={"message": "confirm", "session_id": session_id}, headers=headers,
    )
    body2 = r2.json()
    assert body2["status"] == "invalid_input"
    assert "slot" in body2["reply"].lower()
    db.refresh(shipment)
    assert shipment.pickup_date != "2030-06-15"


def test_reschedule_blocked_for_stale_state(client, db, monkeypatch, make_user):
    """A shipment already picked_up can no longer have its pickup
    rescheduled — the date/slot reschedule no longer means anything real."""
    headers, _ = _ops_headers(make_user)
    owner = make_user()["user_id"]
    shipment = _make_shipment(db, customer_id=owner, booking_number="BK-PU-0005", status="picked_up")

    _mock_llm(monkeypatch, _extraction_json(
        intent="reschedule_pickup", reference="BK-PU-0005",
        new_date="2030-06-15", new_slot="13:00 - 16:00", reason="Too late request",
    ))
    r1 = client.post("/api/ai/pickup/message", json={"message": "reschedule it"}, headers=headers)
    session_id = r1.json()["session_id"]

    _mock_llm(monkeypatch, _extraction_json(confirmation_intent="confirm"))
    r2 = client.post(
        "/api/ai/pickup/message", json={"message": "confirm", "session_id": session_id}, headers=headers,
    )
    body2 = r2.json()
    assert body2["status"] == "invalid_input"
    assert "already" in body2["reply"].lower() or "picked_up" in body2["reply"].lower()
    db.refresh(shipment)
    assert shipment.pickup_date != "2030-06-15"


def test_duplicate_reschedule_confirmation_is_idempotent(client, db, monkeypatch, make_user):
    headers, _ = _ops_headers(make_user)
    owner = make_user()["user_id"]
    shipment = _make_shipment(db, customer_id=owner, booking_number="BK-PU-0006")

    def _do_reschedule():
        _mock_llm(monkeypatch, _extraction_json(
            intent="reschedule_pickup", reference="BK-PU-0006",
            new_date="2030-07-01", new_slot="10:00 - 13:00", reason="Same reschedule twice",
        ))
        r1 = client.post("/api/ai/pickup/message", json={"message": "reschedule it"}, headers=headers)
        session_id = r1.json()["session_id"]
        _mock_llm(monkeypatch, _extraction_json(confirmation_intent="confirm"))
        return client.post(
            "/api/ai/pickup/message", json={"message": "confirm", "session_id": session_id}, headers=headers,
        )

    r1 = _do_reschedule()
    r2 = _do_reschedule()
    assert r1.json()["status"] == "action_taken"
    assert r2.json()["status"] == "action_taken"
    assert db.query(TrackingEvent).filter(
        TrackingEvent.shipment_id == shipment.id, TrackingEvent.status == "pickup_rescheduled",
    ).count() == 1


def test_assign_pickup_executive_valid_flow(client, db, monkeypatch, make_user):
    headers, _ = _ops_headers(make_user)
    owner = make_user()["user_id"]
    _approve_kyc(db, owner)
    shipment = _make_shipment(db, customer_id=owner, booking_number="BK-PU-0007")

    hub = Hub(tenant_id=1, name="Test Hub Assign", pincode="600001", is_active=True)
    db.add(hub)
    db.commit()
    db.refresh(hub)
    rider = User(email="rider-pu-assign@uniex.in", full_name="Assign Rider", role="pickup_executive",
                 tenant_id=1, hub_id=hub.id, is_active=True, is_on_duty=True,
                 hashed_password="x", is_verified=True)
    db.add(rider)
    db.commit()
    db.refresh(rider)

    _mock_llm(monkeypatch, _extraction_json(
        intent="assign_pickup_executive", reference="BK-PU-0007", executive_reference="Assign Rider",
    ))
    r1 = client.post("/api/ai/pickup/message", json={"message": "assign Assign Rider"}, headers=headers)
    assert r1.json()["status"] == "needs_confirmation"
    session_id = r1.json()["session_id"]

    _mock_llm(monkeypatch, _extraction_json(confirmation_intent="confirm"))
    r2 = client.post(
        "/api/ai/pickup/message", json={"message": "confirm", "session_id": session_id}, headers=headers,
    )
    body2 = r2.json()
    assert body2["status"] == "action_taken", body2

    db.refresh(shipment)
    assert shipment.assigned_rider_id == rider.id
    assert db.query(TrackingEvent).filter(
        TrackingEvent.shipment_id == shipment.id, TrackingEvent.status == "pickup_assigned",
    ).count() == 1

    # This test's own rider is left on-duty in the shared test DB otherwise —
    # take it off duty now so it can never become an unintended candidate in
    # a different test's unrelated auto_assign_pickup nearest-hub search.
    rider.is_on_duty = False
    db.commit()


def test_confirmation_survives_a_misclassified_intent_on_the_confirm_turn(client, db, monkeypatch, make_user):
    """A real model occasionally mis-classifies a terse confirmation reply's
    `intent` field as something other than the pending action (e.g. guesses
    "reschedule_pickup" for a bare "Yes, confirm." after an assignment was
    proposed) while still correctly setting `confirmation_intent: "confirm"`.
    The pending action must still execute — confirmation_intent, not a
    fresh per-turn intent guess, is what decides whether to act. Regression
    test for a real defect found via live manual testing against an actual
    OpenAI response, not merely a hypothetical."""
    headers, _ = _ops_headers(make_user)
    owner = make_user()["user_id"]
    _approve_kyc(db, owner)
    shipment = _make_shipment(db, customer_id=owner, booking_number="BK-PU-0007B")

    hub = Hub(tenant_id=1, name="Test Hub Misclassify", pincode="600001", is_active=True)
    db.add(hub)
    db.commit()
    db.refresh(hub)
    rider = User(email="rider-pu-misclassify@uniex.in", full_name="Misclassify Rider", role="pickup_executive",
                 tenant_id=1, hub_id=hub.id, is_active=True, is_on_duty=True,
                 hashed_password="x", is_verified=True)
    db.add(rider)
    db.commit()
    db.refresh(rider)

    _mock_llm(monkeypatch, _extraction_json(
        intent="assign_pickup_executive", reference="BK-PU-0007B", executive_reference="Misclassify Rider",
    ))
    r1 = client.post("/api/ai/pickup/message", json={"message": "assign Misclassify Rider"}, headers=headers)
    assert r1.json()["status"] == "needs_confirmation"
    session_id = r1.json()["session_id"]

    # The misclassification: intent says "reschedule_pickup" (wrong — the
    # pending action is assign_pickup_executive), but confirmation_intent
    # correctly says "confirm". Before the fix, this fell through past the
    # confirm/cancel dispatch entirely and asked for a reschedule reason
    # instead of ever assigning the rider.
    _mock_llm(monkeypatch, _extraction_json(intent="reschedule_pickup", confirmation_intent="confirm"))
    r2 = client.post(
        "/api/ai/pickup/message", json={"message": "Yes, confirm.", "session_id": session_id}, headers=headers,
    )
    body2 = r2.json()
    assert body2["status"] == "action_taken", body2
    assert "reason" not in body2["reply"].lower()

    db.refresh(shipment)
    assert shipment.assigned_rider_id == rider.id

    rider.is_on_duty = False
    db.commit()


def test_assign_pickup_executive_matches_partial_name_against_real_seed_style_data(client, db, monkeypatch, make_user):
    """Real seeded executive names commonly carry a descriptive suffix (e.g.
    "Zelenko Pashkov (Pickup Exec 1)", the actual dev-seed convention) that a
    staff member or the model would never type in full when referring to
    them by name. Regression test for a real defect found via live manual
    testing: `_find_executive`'s exact-only match made name-based assignment
    unusable against exactly this kind of data."""
    headers, _ = _ops_headers(make_user)
    owner = make_user()["user_id"]
    _approve_kyc(db, owner)
    shipment = _make_shipment(db, customer_id=owner, booking_number="BK-PU-0007C")

    hub = Hub(tenant_id=1, name="Test Hub Partial Name", pincode="600001", is_active=True)
    db.add(hub)
    db.commit()
    db.refresh(hub)
    rider = User(email="rider-pu-partial@uniex.in", full_name="Zelenko Pashkov (Pickup Exec 9)", role="pickup_executive",
                 tenant_id=1, hub_id=hub.id, is_active=True, is_on_duty=True,
                 hashed_password="x", is_verified=True)
    db.add(rider)
    db.commit()
    db.refresh(rider)

    _mock_llm(monkeypatch, _extraction_json(
        intent="assign_pickup_executive", reference="BK-PU-0007C", executive_reference="Zelenko Pashkov",
    ))
    r1 = client.post("/api/ai/pickup/message", json={"message": "assign Zelenko Pashkov"}, headers=headers)
    assert r1.json()["status"] == "needs_confirmation", r1.json()
    session_id = r1.json()["session_id"]

    _mock_llm(monkeypatch, _extraction_json(confirmation_intent="confirm"))
    r2 = client.post(
        "/api/ai/pickup/message", json={"message": "confirm", "session_id": session_id}, headers=headers,
    )
    body2 = r2.json()
    assert body2["status"] == "action_taken", body2

    db.refresh(shipment)
    assert shipment.assigned_rider_id == rider.id

    rider.is_on_duty = False
    db.commit()


def test_assign_pickup_executive_refuses_an_ambiguous_partial_name(client, db, monkeypatch, make_user):
    """Two eligible executives whose names both contain the staff member's
    typed reference must never be silently resolved by picking one — that
    would risk dispatching the wrong person. Confirms the partial-match
    fallback stays safe rather than merely convenient."""
    headers, _ = _ops_headers(make_user)
    owner = make_user()["user_id"]
    _approve_kyc(db, owner)
    _make_shipment(db, customer_id=owner, booking_number="BK-PU-0007D")

    hub = Hub(tenant_id=1, name="Test Hub Ambiguous Name", pincode="600001", is_active=True)
    db.add(hub)
    db.commit()
    db.refresh(hub)
    for suffix, email in ((1, "rider-pu-amb1@uniex.in"), (2, "rider-pu-amb2@uniex.in")):
        db.add(User(email=email, full_name=f"Zelenko Pashkov (Pickup Exec {suffix})", role="pickup_executive",
                     tenant_id=1, hub_id=hub.id, is_active=True, is_on_duty=True,
                     hashed_password="x", is_verified=True))
    db.commit()

    _mock_llm(monkeypatch, _extraction_json(
        intent="assign_pickup_executive", reference="BK-PU-0007D", executive_reference="Zelenko Pashkov",
    ))
    r1 = client.post("/api/ai/pickup/message", json={"message": "assign Zelenko Pashkov"}, headers=headers)
    session_id = r1.json()["session_id"]

    _mock_llm(monkeypatch, _extraction_json(confirmation_intent="confirm"))
    r2 = client.post(
        "/api/ai/pickup/message", json={"message": "confirm", "session_id": session_id}, headers=headers,
    )
    body2 = r2.json()
    assert body2["status"] == "invalid_input", body2

    db.query(User).filter(User.email.in_(["rider-pu-amb1@uniex.in", "rider-pu-amb2@uniex.in"])).update(
        {"is_on_duty": False}, synchronize_session=False,
    )
    db.commit()


def test_assign_pickup_executive_unavailable_is_rejected(client, db, monkeypatch, make_user):
    headers, _ = _ops_headers(make_user)
    owner = make_user()["user_id"]
    _approve_kyc(db, owner)
    shipment = _make_shipment(db, customer_id=owner, booking_number="BK-PU-0008")

    hub = Hub(tenant_id=1, name="Test Hub Offduty", pincode="600001", is_active=True)
    db.add(hub)
    db.commit()
    db.refresh(hub)
    rider = User(email="rider-pu-offduty@uniex.in", full_name="Offduty Rider", role="pickup_executive",
                 tenant_id=1, hub_id=hub.id, is_active=True, is_on_duty=False,
                 hashed_password="x", is_verified=True)
    db.add(rider)
    db.commit()

    _mock_llm(monkeypatch, _extraction_json(
        intent="assign_pickup_executive", reference="BK-PU-0008", executive_reference="Offduty Rider",
    ))
    r1 = client.post("/api/ai/pickup/message", json={"message": "assign Offduty Rider"}, headers=headers)
    session_id = r1.json()["session_id"]

    _mock_llm(monkeypatch, _extraction_json(confirmation_intent="confirm"))
    r2 = client.post(
        "/api/ai/pickup/message", json={"message": "confirm", "session_id": session_id}, headers=headers,
    )
    body2 = r2.json()
    assert body2["status"] == "invalid_input"
    assert "off duty" in body2["reply"].lower()
    db.refresh(shipment)
    assert shipment.assigned_rider_id is None


def test_assign_pickup_executive_idempotent_same_rider(client, db, monkeypatch, make_user):
    headers, _ = _ops_headers(make_user)
    owner = make_user()["user_id"]
    _approve_kyc(db, owner)

    hub = Hub(tenant_id=1, name="Test Hub Idem", pincode="600001", is_active=True)
    db.add(hub)
    db.commit()
    db.refresh(hub)
    rider = User(email="rider-pu-idem@uniex.in", full_name="Idem Rider", role="pickup_executive",
                 tenant_id=1, hub_id=hub.id, is_active=True, is_on_duty=True,
                 hashed_password="x", is_verified=True)
    db.add(rider)
    db.commit()
    db.refresh(rider)
    shipment = _make_shipment(db, customer_id=owner, booking_number="BK-PU-0009", assigned_rider_id=rider.id)

    def _do_assign():
        _mock_llm(monkeypatch, _extraction_json(
            intent="assign_pickup_executive", reference="BK-PU-0009", executive_reference="Idem Rider",
        ))
        r1 = client.post("/api/ai/pickup/message", json={"message": "assign Idem Rider"}, headers=headers)
        session_id = r1.json()["session_id"]
        _mock_llm(monkeypatch, _extraction_json(confirmation_intent="confirm"))
        return client.post(
            "/api/ai/pickup/message", json={"message": "confirm", "session_id": session_id}, headers=headers,
        )

    r1 = _do_assign()
    r2 = _do_assign()
    assert r1.json()["status"] == "action_taken"
    assert r2.json()["status"] == "action_taken"
    # Already assigned before either call — idempotent no-op both times,
    # never a duplicate pickup_assigned tracking event from this flow.
    assert db.query(TrackingEvent).filter(
        TrackingEvent.shipment_id == shipment.id, TrackingEvent.status == "pickup_assigned",
    ).count() == 0

    rider.is_on_duty = False
    db.commit()


def test_auto_assign_already_assigned_is_a_safe_no_op(client, db, monkeypatch, make_user):
    headers, _ = _ops_headers(make_user)
    owner = make_user()["user_id"]

    hub = Hub(tenant_id=1, name="Test Hub Auto", pincode="600001", is_active=True)
    db.add(hub)
    db.commit()
    db.refresh(hub)
    rider = User(email="rider-pu-auto@uniex.in", full_name="Auto Rider", role="pickup_executive",
                 tenant_id=1, hub_id=hub.id, is_active=True, is_on_duty=True,
                 hashed_password="x", is_verified=True)
    db.add(rider)
    db.commit()
    db.refresh(rider)
    _make_shipment(db, customer_id=owner, booking_number="BK-PU-0010", assigned_rider_id=rider.id)

    _mock_llm(monkeypatch, _extraction_json(intent="auto_assign", reference="BK-PU-0010"))
    resp = client.post("/api/ai/pickup/message", json={"message": "auto assign BK-PU-0010"}, headers=headers)
    body = resp.json()
    assert body["status"] == "action_taken"
    assert "already" in body["reply"].lower()

    rider.is_on_duty = False
    db.commit()


def test_tenant_isolation_same_session_id_creates_separate_conversations(client, db, make_user, monkeypatch):
    import asyncio
    from app.services import ai_pickup_service

    staff_a = make_user(role="operations", email="pickup-tenant-a@uniex.in")
    staff_b = make_user(role="operations", email="pickup-tenant-b@uniex.in")
    staff_a_row = db.query(User).filter(User.id == staff_a["user_id"]).first()
    staff_b_row = db.query(User).filter(User.id == staff_b["user_id"]).first()

    _mock_llm(monkeypatch, _extraction_json(intent="pickup_status", reference="BK-NONE"))
    session_id = "shared-session-pickup-tenant-test"

    asyncio.run(ai_pickup_service.handle_pickup_request(
        db, message="status BK-NONE", session_id=session_id, tenant_id=1, user=staff_a_row,
    ))
    asyncio.run(ai_pickup_service.handle_pickup_request(
        db, message="status BK-NONE", session_id=session_id, tenant_id=2, user=staff_b_row,
    ))

    convs = db.query(AIConversation).filter(
        AIConversation.session_id == session_id, AIConversation.agent_type == "pickup_agent",
    ).all()
    tenants = {c.tenant_id for c in convs}
    assert tenants == {1, 2}


def test_provider_failure_is_explicit_and_audited(client, db, monkeypatch, make_user):
    headers, _ = _ops_headers(make_user)
    _mock_llm(monkeypatch, raise_error=True)
    resp = client.post("/api/ai/pickup/message", json={"message": "status of BK-1"}, headers=headers)
    body = resp.json()
    assert body["status"] == "unavailable"
    assert db.query(AuditLog).filter(AuditLog.action == "ai.provider_failure").first() is not None


def test_invalid_model_output_is_rejected(client, db, monkeypatch, make_user):
    headers, _ = _ops_headers(make_user)
    _mock_llm(monkeypatch, "not json, the model misbehaved")
    resp = client.post("/api/ai/pickup/message", json={"message": "help"}, headers=headers)
    body = resp.json()
    assert body["status"] == "invalid_input"
