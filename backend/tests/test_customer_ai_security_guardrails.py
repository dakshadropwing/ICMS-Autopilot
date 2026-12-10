"""Phase 3 security, tenant isolation, confirmation snapshot hash, Redis lock & retry guardrail tests."""
import uuid

import pytest

from app.ai.monitoring.circuit_breaker import AICircuitBreaker
from app.core import redis_state
from app.core.security import get_password_hash
from app.models.customer_booking import CustomerBookingSession, Order
from app.models.shipment import Shipment
from app.models.tenant import Plan, Tenant, TenantFeature, TenantSubscription
from app.models.user import User


@pytest.fixture()
def _enable_tenant1_ai(db):
    prev = {}
    created = []
    for fk in ("ai_agent", "ai_customer_concierge"):
        row = db.query(TenantFeature).filter(TenantFeature.tenant_id == 1, TenantFeature.feature_key == fk).first()
        if row is None:
            row = TenantFeature(tenant_id=1, feature_key=fk, is_enabled=True)
            db.add(row)
            created.append(row)
        else:
            prev[row.id] = row.is_enabled
            row.is_enabled = True
    db.commit()
    try:
        yield
    finally:
        for row in created:
            db.delete(row)
        for rid, val in prev.items():
            row = db.query(TenantFeature).filter(TenantFeature.id == rid).first()
            if row:
                row.is_enabled = val
        db.commit()


def _create_second_tenant_user(client, db, *, ai_enabled: bool):
    tag = uuid.uuid4().hex[:8]
    plan = Plan(
        name=f"Sec Plan {tag}",
        code=f"sec-plan-{tag}",
        price_monthly=1000.0,
        price_annual=10000.0,
        features="{}",
        is_active=True,
    )
    db.add(plan)
    db.commit()
    db.refresh(plan)

    tenant = Tenant(
        slug=f"sec-{tag}",
        company_name=f"Sec Express {tag}",
        plan_id=plan.id,
        is_active=True,
        status="active",
    )
    db.add(tenant)
    db.commit()
    db.refresh(tenant)

    db.add(TenantSubscription(tenant_id=tenant.id, plan_id=plan.id, status="active"))
    db.add(TenantFeature(tenant_id=tenant.id, feature_key="ai_agent", is_enabled=ai_enabled))
    db.add(TenantFeature(tenant_id=tenant.id, feature_key="ai_customer_concierge", is_enabled=ai_enabled))

    email = f"sec-cust-{tag}@uniex.in"
    user = User(
        tenant_id=tenant.id,
        email=email,
        hashed_password=get_password_hash("Password123!"),
        full_name="Cross Tenant Customer",
        phone="+919876543211",
        role="customer",
        is_verified=True,
        is_active=True,
    )
    db.add(user)
    db.commit()

    login = client.post("/api/auth/login", json={"email": email, "password": "Password123!"})
    assert login.status_code == 200, login.text
    token = login.json()["access_token"]
    return tenant, {"Authorization": f"Bearer {token}"}


def _build_review_ready_session(client, headers):
    sid = client.post("/api/booking-assistant/session", json={"force_new": True}, headers=headers).json()["session_id"]
    client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={
            "message": "Sender: Aarav Mehta, phone +919876543210, email aarav@example.com, address 42 MG Road Pune 411001, state Maharashtra"
        },
        headers=headers,
    )
    client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={
            "message": "Receiver: Priya Nair, phone +447700900123, email priya@example.co.uk, address 221B Baker Street London, state Greater London, postal SW1A 2AA to United Kingdom"
        },
        headers=headers,
    )
    turn = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={
            "message": "Send 4 kg apparel clothes (40x30x20 cm, declared value 5000 INR) personal"
        },
        headers=headers,
    )
    assert turn.status_code == 200, turn.text
    data = turn.json()
    assert data["action_type"] == "review"
    assert data["session"]["state"] == "BOOKING_REVIEW"
    return sid, data


def test_cross_tenant_isolation_and_feature_flag_403(client, db, make_user, _enable_tenant1_ai):
    user_t1 = make_user()
    sid_t1 = client.post("/api/booking-assistant/session", json={"force_new": True}, headers=user_t1["headers"]).json()["session_id"]

    # Tenant 2 with AI enabled CANNOT read/patch/message/confirm Tenant 1 session
    _, headers_t2 = _create_second_tenant_user(client, db, ai_enabled=True)
    for method, path, kwargs in (
        ("get", f"/api/booking-assistant/session/{sid_t1}", {}),
        ("patch", f"/api/booking-assistant/session/{sid_t1}", {"json": {"package_data": {"actual_weight": 2.0}}}),
        ("post", f"/api/booking-assistant/session/{sid_t1}/message", {"json": {"message": "hello"}}),
        ("post", f"/api/booking-assistant/session/{sid_t1}/confirm", {"json": {"confirm": True}}),
    ):
        resp = getattr(client, method)(path, headers=headers_t2, **kwargs)
        assert resp.status_code in (403, 404), f"Expected cross-tenant block for {method} {path}, got {resp.status_code}"

    # Tenant 3 with ai_customer_concierge disabled gets 403 across all booking-assistant endpoints
    _, headers_off = _create_second_tenant_user(client, db, ai_enabled=False)
    for method, path, kwargs in (
        ("post", "/api/booking-assistant/session", {"json": {"force_new": True}}),
        ("get", "/api/booking-assistant/orders", {}),
    ):
        resp = getattr(client, method)(path, headers=headers_off, **kwargs)
        assert resp.status_code == 403


def test_confirmation_snapshot_hash_blocks_stale_tampered_confirm_and_enforces_idempotency(client, db, make_user, _enable_tenant1_ai):
    user = make_user()
    headers = user["headers"]
    sid, _ = _build_review_ready_session(client, headers)

    # Ambiguous replies in BOOKING_REVIEW must NEVER confirm/book
    for ambig in ("okay thanks", "ok", "fine", "sure sounds interesting"):
        res = client.post(
            f"/api/booking-assistant/session/{sid}/message",
            json={"message": ambig},
            headers=headers,
        )
        assert res.status_code == 200
        assert res.json()["action_type"] != "booked"
        assert res.json()["session"]["shipment_id"] is None

    # Tamper / mutate session pricing out-of-band without resetting reviewed snapshot hash -> confirm MUST 409!
    row = db.query(CustomerBookingSession).filter(CustomerBookingSession.session_id == sid).first()
    row.pending_confirmation_hash = "stale-outdated-hash-000"
    db.commit()

    stale_conf = client.post(
        f"/api/booking-assistant/session/{sid}/confirm",
        json={"confirm": True, "payment_mode": "CASH"},
        headers=headers,
    )
    assert stale_conf.status_code == 409
    assert db.query(Shipment).filter(Shipment.id == row.shipment_id).count() == 0 if row.shipment_id else True

    # Now pending_confirmation_hash has been refreshed to current snapshot; confirm with Idempotency-Key replays cleanly
    idem = f"idem-p3-{uuid.uuid4().hex[:8]}"
    c1 = client.post(
        f"/api/booking-assistant/session/{sid}/confirm",
        json={"confirm": True, "payment_mode": "CASH"},
        headers={**headers, "Idempotency-Key": idem},
    )
    c2 = client.post(
        f"/api/booking-assistant/session/{sid}/confirm",
        json={"confirm": True, "payment_mode": "CASH"},
        headers={**headers, "Idempotency-Key": idem},
    )
    assert c1.status_code == 200, c1.text
    assert c2.status_code == 200, c2.text
    assert c1.json()["shipment_id"] == c2.json()["shipment_id"]
    assert db.query(Order).filter(Order.booking_number == c1.json()["booking_number"]).count() == 1


def test_redis_lock_retry_cap_address_reject_and_circuit_breaker(client, db, make_user, _enable_tenant1_ai, monkeypatch):
    user = make_user()
    headers = user["headers"]
    sid = client.post("/api/booking-assistant/session", json={"force_new": True}, headers=headers).json()["session_id"]

    # 1. Confirm before fields complete is refused cleanly
    early_conf = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "Confirm booking"},
        headers=headers,
    )
    assert early_conf.status_code == 200
    assert early_conf.json()["session"]["shipment_id"] is None

    # 2. Redis session lock contention returns 409 safely without partial corruption
    redis_state.reset_redis_state()
    assert redis_state.acquire_lock(f"booking_session:lock:{sid}", ttl_seconds=10) is True
    try:
        busy = client.patch(
            f"/api/booking-assistant/session/{sid}",
            json={"package_data": {"destination_country": "United States"}},
            headers=headers,
        )
        assert busy.status_code == 409
    finally:
        redis_state.delete_key(f"booking_session:lock:{sid}")

    # 3. Consecutive invalid retry cap surfaces escalation/help tip on 3rd failure
    for idx in range(3):
        bad_turn = client.post(
            f"/api/booking-assistant/session/{sid}/message",
            json={"message": "phone 12345"},
            headers=headers,
        )
        assert bad_turn.status_code == 200
        assert bad_turn.json()["action_type"] == "validation_error"
    assert "talk to support" in bad_turn.json()["reply"].lower()

    # 4. Unverifiable street ("Nowhere Ave", "Nowhereville") rejected in chat without storing garbage
    client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "Sender: Aarav Mehta, phone +919876543210, email aarav@example.com, address 42 MG Road Pune 411001, state Maharashtra"},
        headers=headers,
    )
    client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "United States"},
        headers=headers,
    )
    bad_addr = client.post(
        f"/api/booking-assistant/session/{sid}/message",
        json={"message": "Receiver: Maya Lin, phone +14155550199, address Nowhere Ave, city Nowhereville, state New York, postal 10001"},
        headers=headers,
    )
    assert bad_addr.status_code == 200
    assert bad_addr.json()["action_type"] == "validation_error"
    assert bad_addr.json()["session"]["receiver_data"].get("address") != "Nowhere Ave"

    # 5. Circuit breaker open suppresses LLM calls without breaking deterministic validation
    AICircuitBreaker.trip_circuit("Phase 3 budget test", tenant_id=1)
    try:
        llm_called = []
        from app.ai.llm_client import llm_client
        async def _boom(*args, **kwargs):
            llm_called.append(True)
            raise AssertionError("LLM should not be called when AICircuitBreaker is open!")
        monkeypatch.setattr(llm_client, "generate_response", _boom)

        ok_turn = client.post(
            f"/api/booking-assistant/session/{sid}/message",
            json={"message": "Send 2 kg cotton shirts declared value 2000 personal to New York ZIP 10001"},
            headers=headers,
        )
        assert ok_turn.status_code == 200
        assert llm_called == []
        assert ok_turn.json()["session"]["package_data"]["actual_weight"] == 2.0
    finally:
        AICircuitBreaker.reset_circuit(tenant_id=1)
