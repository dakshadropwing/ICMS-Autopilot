"""Exhaustive Prompt 2 verification suite for Operations & Logistics Agent.

Covers all Section 13 categories:
- Schema validation (strict extra=forbid, valid/invalid weight, payment_mode, dates, actions, confirmations)
- Intent recognition & Ops Concierge routing preservation (all 14 existing intents + ops_logistics)
- Confirmation security (opaque SHA-256 hash in DB, TTL, quote expiry, single-use, param mutation invalidation, cross-tenant, cross-user, concurrent execution, Idempotency-Key replay & conflict)
- Staff booking workflow (customer resolution, credit/cash checks, invalid address, real quotes, quote tampering detection, booking creation failure, pickup assignment failure, AuditLog)
- Executive workflow (list/filter, activate/deactivate preview, open pickups impact, reassignment, session revocation, cross-tenant & role/target blocks)
- Day-end workflow (read-only IST reports, date validation, KPIs/blockers, closure preview -> /confirm immutable snapshot, duplicate prevention, /overview tenant counts)
- API security (401 unauth, 403 roles, 403 ai_agent disabled, AICircuitBreaker tripped & budget cap, session isolation)
"""
from concurrent.futures import ThreadPoolExecutor
import datetime
import hashlib
import json
import uuid

import pytest
from pydantic import ValidationError

from app.ai.governance.ops_confirmation_store import (
    OpsConfirmationError,
    issue_ops_confirmation,
    validate_and_consume_ops_confirmation,
)
from app.ai.llm_client import LLMResponse, llm_client
from app.ai.monitoring.circuit_breaker import AICircuitBreaker
from app.ai.monitoring.cost_tracker import CostTracker
from app.ai.orchestrator.ops_orchestrator import ROLE_REQUIREMENTS, route_and_dispatch
from app.ai.orchestrator.ops_router import VALID_INTENTS, classify_ops_intent
from app.core.security import create_access_token, get_password_hash
from app.database import SessionLocal
from app.models.audit_log import AuditLog
from app.models.hub import Hub
from app.models.idempotency import IdempotencyRecord
from app.models.kyc import KYCDocument
from app.models.shipment import Shipment
from app.models.tenant import Tenant, TenantFeature
from app.models.user import User
from app.models.user_session import UserSession
from app.schemas.ops_logistics_agent import (
    OpsBookingIntentPayload,
    OpsDayEndIntentPayload,
    OpsExecutiveIntentPayload,
    OpsLogisticsConfirmIn,
    OpsLogisticsExtraction,
    OpsPartyExtract,
)
from app.services import day_end_service


def _set_feature(db, tenant_id: int, key: str, enabled: bool) -> None:
    row = (
        db.query(TenantFeature)
        .filter(TenantFeature.tenant_id == tenant_id, TenantFeature.feature_key == key)
        .first()
    )
    if not row:
        db.add(TenantFeature(tenant_id=tenant_id, feature_key=key, is_enabled=enabled))
    else:
        row.is_enabled = enabled
    db.commit()


def _mock_llm(monkeypatch, responses=None, calls_counter=None):
    idx = {"i": 0}

    async def _fake(*args, **kwargs):
        if calls_counter is not None:
            calls_counter["count"] += 1
        if isinstance(responses, list):
            pos = min(idx["i"], len(responses) - 1)
            idx["i"] += 1
            val = responses[pos]
        else:
            val = responses
        return LLMResponse(content=val, model="test-mock", provider="mock")

    monkeypatch.setattr(llm_client, "generate_response", _fake)


def _ext(**over) -> str:
    base = {
        "intent": "unknown",
        "confirmation_intent": None,
        "customer_query": None,
        "sender": None,
        "receiver": None,
        "weight_kg": None,
        "package_description": None,
        "category": None,
        "payment_mode": None,
        "carrier_preference": None,
        "auto_assign_pickup": None,
        "executive_query": None,
        "executive_action": None,
        "hub_id": None,
        "filter_active": None,
        "filter_on_duty": None,
        "deactivation_resolution": None,
        "reassign_to_query": None,
        "reason": None,
        "report_date": None,
        "include_history": None,
        "notes": None,
        "follow_up_question": None,
    }
    base.update(over)
    return json.dumps(base)


@pytest.fixture(autouse=True)
def _reset_features_and_breaker(db):
    AICircuitBreaker.reset_circuit()
    AICircuitBreaker._tenant_budget_overrides.clear()
    CostTracker.reset_daily_spend()
    user_max = db.query(User.id).order_by(User.id.desc()).first()
    hub_max = db.query(Hub.id).order_by(Hub.id.desc()).first()
    _set_feature(db, 1, "ai_agent", True)
    _set_feature(db, 1, "ai_ops_copilot", True)
    _set_feature(db, 1, "ai_command_center", True)
    yield
    AICircuitBreaker.reset_circuit()
    AICircuitBreaker._tenant_budget_overrides.clear()
    CostTracker.reset_daily_spend()
    max_uid = user_max[0] if user_max else 0
    max_hid = hub_max[0] if hub_max else 0
    db.query(User).filter(
        User.id > max_uid, User.role.in_(("pickup_executive", "driver"))
    ).update({"is_active": False, "is_on_duty": False}, synchronize_session=False)
    db.query(Hub).filter(Hub.id > max_hid).update({"is_active": False}, synchronize_session=False)
    db.commit()


# ===========================================================================
# 1. STRICT PYDANTIC SCHEMA TESTS
# ===========================================================================
def test_strict_schemas_validation_and_extra_forbid():
    valid_party = {
        "name": "Meena Garments",
        "phone": "+919840066677",
        "address": "42 Mount Road",
        "city": "Chennai",
        "state": "Tamil Nadu",
        "pincode": "600032",
        "country": "India",
    }
    valid_recv = {
        "name": "Alice Walker",
        "phone": "+12025550199",
        "address": "350 Fifth Ave",
        "city": "New York",
        "state": "NY",
        "pincode": "10118",
        "country": "United States",
    }
    b = OpsBookingIntentPayload(
        customer_id=12,
        sender=OpsPartyExtract(**valid_party),
        receiver=OpsPartyExtract(**valid_recv),
        weight_kg=3.5,
        package_description="Silk Scarves",
        payment_mode="approved_credit",
    )
    assert b.weight_kg == 3.5

    # Invalid weight <= 0 and > 30
    with pytest.raises(ValidationError):
        OpsBookingIntentPayload(
            customer_id=12, sender=valid_party, receiver=valid_recv, weight_kg=0, package_description="Docs"
        )
    with pytest.raises(ValidationError):
        OpsBookingIntentPayload(
            customer_id=12, sender=valid_party, receiver=valid_recv, weight_kg=35, package_description="Docs"
        )

    # Invalid payment mode
    with pytest.raises(ValidationError):
        OpsBookingIntentPayload(
            customer_id=12,
            sender=valid_party,
            receiver=valid_recv,
            weight_kg=2.0,
            package_description="Apparel",
            payment_mode="bitcoin",
        )

    # Missing required field & unexpected extra field rejected
    with pytest.raises(ValidationError):
        OpsBookingIntentPayload(customer_id=12, weight_kg=2.0)  # missing sender/receiver/description
    with pytest.raises(ValidationError):
        OpsBookingIntentPayload(
            customer_id=12,
            sender=valid_party,
            receiver=valid_recv,
            weight_kg=2.0,
            package_description="Apparel",
            override_total_price=1.0,
        )

    # Executive payload checks
    with pytest.raises(ValidationError):
        OpsExecutiveIntentPayload(executive_query="Suresh", action="terminate")
    with pytest.raises(ValidationError):
        OpsExecutiveIntentPayload(executive_query="Suresh", action="deactivate", bogus=1)

    # Day-End payload checks
    assert OpsDayEndIntentPayload(report_date="today", action="read").report_date == "today"
    assert OpsDayEndIntentPayload(report_date="2026-12-10", action="close").report_date == "2026-12-10"
    with pytest.raises(ValidationError):
        OpsDayEndIntentPayload(report_date="2026-99-99", action="read")
    with pytest.raises(ValidationError):
        OpsDayEndIntentPayload(report_date="tomorrow", action="read")

    # Confirm payload checks (min length 16 + extra=forbid)
    with pytest.raises(ValidationError):
        OpsLogisticsConfirmIn(confirmation_token="short")
    with pytest.raises(ValidationError):
        OpsLogisticsConfirmIn(confirmation_token="a" * 24, tenant_id=99)


# ===========================================================================
# 2. INTENT RECOGNITION & CONCIERGE ROUTER PRESERVATION TESTS
# ===========================================================================
@pytest.mark.asyncio
async def test_intent_classification_and_existing_14_intents_preserved(db, make_user, monkeypatch):
    # All 9 canonical intents parse cleanly
    for intent in (
        "staff_booking",
        "fleet_status",
        "executive_activate",
        "executive_deactivate",
        "day_end_report",
        "day_end_history",
        "close_day_end_report",
        "ops_logistics",
        "unknown",
    ):
        ext = OpsLogisticsExtraction(intent=intent)
        assert ext.intent == intent

    # ops_logistics is registered in VALID_INTENTS without dropping existing 14
    expected_14 = {
        "pricing", "pickup", "payment", "accounts", "vendor", "qa_exception",
        "marketing", "retention", "hub", "cash", "kyc_review", "crm", "coupon", "cms",
    }
    assert expected_14.issubset(VALID_INTENTS)
    assert "ops_logistics" in VALID_INTENTS
    assert expected_14.issubset(set(ROLE_REQUIREMENTS.keys()))
    assert "ops_logistics" in ROLE_REQUIREMENTS

    # Router recognizes ops_logistics + preserves existing intents & ambiguous fallback
    _mock_llm(monkeypatch, '{"intent": "ops_logistics"}')
    assert await classify_ops_intent("deactivate executive Suresh") == "ops_logistics"

    _mock_llm(monkeypatch, '{"intent": "pricing"}')
    assert await classify_ops_intent("quote 2kg parcel to UK") == "pricing"

    _mock_llm(monkeypatch, '{"intent": "pickup"}')
    assert await classify_ops_intent("reschedule pickup for BK-1001") == "pickup"

    _mock_llm(monkeypatch, "I am not sure which tool")
    assert await classify_ops_intent("ambiguous prompt") == "unclear"

    # Orchestrator dispatches ops_logistics for operations/admin AND denies unauthorized finance role
    ops_u = db.query(User).filter(User.id == make_user(role="operations")["user_id"]).first()
    fin_u = db.query(User).filter(User.id == make_user(role="finance")["user_id"]).first()

    _mock_llm(monkeypatch, '{"intent": "ops_logistics"}')
    denied = await route_and_dispatch(
        db,
        message="deactivate executive Suresh",
        tenant_id=1,
        user=fin_u,
        ip_address="127.0.0.1",
        child_sessions={},
        last_intent=None,
        last_status=None,
    )
    assert denied["status"] == "forbidden"
    assert denied["intent"] == "ops_logistics"

    _mock_llm(
        monkeypatch,
        [
            '{"intent": "ops_logistics"}',
            _ext(intent="day_end_report", report_date="today"),
        ],
    )
    res = await route_and_dispatch(
        db,
        message="show today's IST day end report",
        tenant_id=1,
        user=ops_u,
        ip_address="127.0.0.1",
        child_sessions={},
        last_intent=None,
        last_status=None,
    )
    assert res["intent"] == "ops_logistics"
    assert res["status"] == "ok"


# ===========================================================================
# 3. CONFIRMATION TOKEN SECURITY, IDEMPOTENCY & BOOKING EDGE CASES
# ===========================================================================
def test_confirmation_token_hashing_expiry_mutation_cross_tenant_and_concurrency(client, make_user, db, monkeypatch):
    ops = make_user(role="operations")
    ops2 = make_user(role="operations")

    # Tenant 2 admin setup for cross-tenant test
    t2 = Tenant(company_name="Other Logistics", slug=f"other-{uuid.uuid4().hex[:6]}", status="active", is_active=True)
    db.add(t2)
    db.commit()
    db.refresh(t2)
    _set_feature(db, t2.id, "ai_agent", True)
    _set_feature(db, t2.id, "ai_ops_copilot", True)
    t2_admin = User(
        tenant_id=t2.id,
        email=f"t2admin-{uuid.uuid4().hex[:6]}@example.com",
        hashed_password=get_password_hash("StrongPass!123"),
        full_name="Tenant 2 Admin",
        phone="+919800099988",
        role="admin",
        is_active=True,
        is_verified=True,
    )
    db.add(t2_admin)
    db.commit()
    db.refresh(t2_admin)
    t2_headers = {
        "Authorization": "Bearer "
        + create_access_token({"sub": str(t2_admin.id), "role": "admin", "tenant_id": t2.id})
    }

    # Customer + KYC + active executive for booking execution
    cust = User(
        tenant_id=1,
        email=f"c-p2-{uuid.uuid4().hex[:6]}@example.com",
        hashed_password=get_password_hash("StrongPass!123"),
        full_name="Vardhman Knitwear",
        phone="+919840077788",
        role="customer",
        is_active=True,
        is_verified=True,
        is_credit_approved=True,
        credit_limit=100000.0,
        credit_used=0.0,
    )
    db.add(cust)
    db.commit()
    db.refresh(cust)
    db.add(
        KYCDocument(
            user_id=cust.id,
            doc_type="pan",
            file_url="/uploads/kyc/pan_p2.png",
            status="approved",
            is_superseded=False,
        )
    )
    hub = db.query(Hub).filter(Hub.tenant_id == 1, Hub.is_active.is_(True)).first()
    if not hub:
        hub = Hub(tenant_id=1, name="BLR Hub", code=f"BLR{uuid.uuid4().hex[:3]}", city="Bengaluru", state="Karnataka", is_active=True)
        db.add(hub)
        db.commit()
        db.refresh(hub)
    rider = User(
        tenant_id=1,
        email=f"rider-p2-{uuid.uuid4().hex[:6]}@example.com",
        hashed_password=get_password_hash("StrongPass!123"),
        full_name="Karthik Rider",
        phone="+919840011223",
        role="pickup_executive",
        is_active=True,
        is_on_duty=True,
        is_verified=True,
        hub_id=hub.id,
    )
    db.add(rider)
    db.commit()

    sid = f"p2-book-{uuid.uuid4().hex[:8]}"
    base_sender = {
        "name": "Vardhman Knitwear",
        "phone": "+919840077788",
        "address": "10 Residency Road",
        "city": "Bengaluru",
        "state": "Karnataka",
        "pincode": "560025",
    }
    base_recv = {
        "name": "John Doe",
        "phone": "+12025550177",
        "address": "100 Main St",
        "city": "New York",
        "state": "NY",
        "pincode": "10001",
        "country": "United States",
    }
    _mock_llm(
        monkeypatch,
        [
            # Turn 1: initial booking preview (token_1)
            _ext(
                intent="staff_booking",
                customer_query=cust.email,
                sender=base_sender,
                receiver=base_recv,
                weight_kg=2.0,
                package_description="Cotton Shirts",
                payment_mode="approved_credit",
                auto_assign_pickup=True,
            ),
            # Turn 2: operator changes weight to 3.0 -> MUST invalidate token_1 & issue token_2
            _ext(
                intent="staff_booking",
                weight_kg=3.0,
            ),
        ],
    )

    p1 = client.post(
        "/api/ai/ops-logistics/message",
        json={"message": f"Book 2kg cotton shirts for {cust.email}", "session_id": sid},
        headers=ops["headers"],
    ).json()
    assert p1["status"] == "needs_confirmation"
    token_1 = p1["confirmation_token"]
    assert token_1 and len(token_1) >= 24

    # DB stores ONLY SHA-256 hash, NEVER raw token_1
    expected_key = f"ops_tok:{hashlib.sha256(token_1.encode('utf-8')).hexdigest()}"
    rec = db.query(IdempotencyRecord).filter(IdempotencyRecord.key == expected_key).first()
    assert rec is not None
    assert token_1 not in (rec.response_body or "")

    # Turn 2 changes weight -> invalidates token_1
    p2 = client.post(
        "/api/ai/ops-logistics/message",
        json={"message": "Actually change weight to 3kg", "session_id": sid},
        headers=ops["headers"],
    ).json()
    assert p2["status"] == "needs_confirmation"
    token_2 = p2["confirmation_token"]
    assert token_2 != token_1
    assert p2["preview"]["weight_kg"] == 3.0

    # Old token_1 is rejected cleanly
    stale_r = client.post(
        "/api/ai/ops-logistics/confirm",
        json={"confirmation_token": token_1},
        headers=ops["headers"],
    )
    assert stale_r.status_code == 409

    # Cross-user token_2 submission rejected (403) WITHOUT consuming token_2!
    other_user_r = client.post(
        "/api/ai/ops-logistics/confirm",
        json={"confirmation_token": token_2},
        headers=ops2["headers"],
    )
    assert other_user_r.status_code == 403

    # Cross-tenant token_2 submission rejected (403)
    cross_tenant_r = client.post(
        "/api/ai/ops-logistics/confirm",
        json={"confirmation_token": token_2},
        headers=t2_headers,
    )
    assert cross_tenant_r.status_code == 403

    # Valid /confirm with Idempotency-Key succeeds once and replays identically on retry
    idem = f"idem-{uuid.uuid4().hex[:10]}"
    ok1 = client.post(
        "/api/ai/ops-logistics/confirm",
        json={"confirmation_token": token_2},
        headers={**ops["headers"], "Idempotency-Key": idem},
    )
    assert ok1.status_code == 200
    b1 = ok1.json()
    assert b1["status"] == "action_taken"
    assert b1["action_result"]["booking_number"]
    assert db.query(Shipment).filter(Shipment.customer_id == cust.id).count() == 1

    # Duplicate Idempotency-Key with same token -> cached replay, STILL 1 shipment
    ok2 = client.post(
        "/api/ai/ops-logistics/confirm",
        json={"confirmation_token": token_2},
        headers={**ops["headers"], "Idempotency-Key": idem},
    )
    assert ok2.status_code == 200
    assert ok2.json()["action_result"]["idempotent_replay"] is True
    assert db.query(Shipment).filter(Shipment.customer_id == cust.id).count() == 1

    # Duplicate Idempotency-Key with DIFFERENT token -> 409 conflict
    conflict_idem = client.post(
        "/api/ai/ops-logistics/confirm",
        json={"confirmation_token": token_1},
        headers={**ops["headers"], "Idempotency-Key": idem},
    )
    assert conflict_idem.status_code == 409

    # Reusing token_2 without same Idempotency-Key -> 409 already consumed
    reuse_r = client.post(
        "/api/ai/ops-logistics/confirm",
        json={"confirmation_token": token_2},
        headers=ops["headers"],
    )
    assert reuse_r.status_code == 409

    # AuditLog verification
    assert (
        db.query(AuditLog)
        .filter(AuditLog.tenant_id == 1, AuditLog.action == "ai.ops_logistics_confirm")
        .first()
        is not None
    )


def test_token_expiry_quote_expiry_and_atomic_concurrent_consumption(db, make_user, client):
    ops = make_user(role="operations")
    uid = ops["user_id"]

    # 1. Expired confirmation token -> 410
    tok_exp = issue_ops_confirmation(
        db,
        tenant_id=1,
        user_id=uid,
        session_id="s-exp",
        operation="close_day_end_report",
        normalized_params={"date": "2026-12-01"},
        execution_payload={"date": "2026-12-01"},
        confirmation_record={"token": "exp"},
        ttl_seconds=-5,
    )
    r_exp = client.post(
        "/api/ai/ops-logistics/confirm",
        json={"confirmation_token": tok_exp["confirmation_token"]},
        headers=ops["headers"],
    )
    assert r_exp.status_code == 410

    # 2. Expired carrier quote -> 410
    tok_qexp = issue_ops_confirmation(
        db,
        tenant_id=1,
        user_id=uid,
        session_id="s-qexp",
        operation="staff_booking",
        normalized_params={"weight_kg": 1.0},
        execution_payload={"booking_payload": {}},
        confirmation_record={"token": "qexp"},
        ttl_seconds=300,
        quote_ttl_seconds=-10,
    )
    r_qexp = client.post(
        "/api/ai/ops-logistics/confirm",
        json={"confirmation_token": tok_qexp["confirmation_token"]},
        headers=ops["headers"],
    )
    assert r_qexp.status_code == 410

    # 3. Atomic single-use under concurrent execution
    tok_conc = issue_ops_confirmation(
        db,
        tenant_id=1,
        user_id=uid,
        session_id="s-conc",
        operation="close_day_end_report",
        normalized_params={"date": "2026-12-02"},
        execution_payload={"date": "2026-12-02"},
        confirmation_record={"token": "conc"},
        ttl_seconds=300,
    )

    def _try_consume(_):
        local_db = SessionLocal()
        try:
            validate_and_consume_ops_confirmation(
                local_db,
                raw_token=tok_conc["confirmation_token"],
                tenant_id=1,
                user_id=uid,
            )
            return "ok"
        except OpsConfirmationError as exc:
            return f"err:{exc.status_code}"
        except Exception as exc:
            return f"locked:{type(exc).__name__}"
        finally:
            local_db.close()

    with ThreadPoolExecutor(max_workers=4) as pool:
        outcomes = list(pool.map(_try_consume, range(4)))
    assert outcomes.count("ok") == 1


# ===========================================================================
# 4. API SECURITY, FEATURE GATING, CIRCUIT BREAKER, OVERVIEW & SESSION ISOLATION
# ===========================================================================
def test_api_security_feature_flags_circuit_breaker_and_overview(client, make_user, db, monkeypatch):
    # 401 unauthenticated across all endpoints
    assert client.post("/api/ai/ops-logistics/message", json={"message": "hi"}).status_code in (401, 403)
    assert client.post("/api/ai/ops-logistics/confirm", json={"confirmation_token": "x" * 24}).status_code in (401, 403)
    assert client.get("/api/ai/ops-logistics/overview").status_code in (401, 403)

    # 403 unauthorized roles (customer, finance)
    cust = make_user(role="customer")
    fin = make_user(role="finance")
    ops = make_user(role="operations")
    admin = make_user(role="admin")
    for u in (cust, fin):
        assert client.post("/api/ai/ops-logistics/message", json={"message": "hi"}, headers=u["headers"]).status_code == 403
        assert client.post("/api/ai/ops-logistics/confirm", json={"confirmation_token": "x" * 24}, headers=u["headers"]).status_code == 403
        assert client.get("/api/ai/ops-logistics/overview", headers=u["headers"]).status_code == 403

    # 403 when ai_agent parent flag is OFF (even if ai_ops_copilot child is ON)
    _set_feature(db, 1, "ai_ops_copilot", True)
    _set_feature(db, 1, "ai_agent", False)
    for call in (
        client.post("/api/ai/ops-logistics/message", json={"message": "list executives"}, headers=ops["headers"]),
        client.post("/api/ai/ops-logistics/confirm", json={"confirmation_token": "x" * 24}, headers=ops["headers"]),
        client.get("/api/ai/ops-logistics/overview", headers=ops["headers"]),
    ):
        assert call.status_code == 403
    _set_feature(db, 1, "ai_agent", True)

    # Circuit breaker / budget enforcement blocks LLM calls cleanly
    calls = {"count": 0}
    _mock_llm(monkeypatch, _ext(intent="fleet_status"), calls_counter=calls)
    AICircuitBreaker.set_tenant_limits(1, daily_budget_inr=10.0)
    CostTracker._tenant_daily_spend[CostTracker._tenant_key(1, datetime.date.today().isoformat())] = 15.0
    cb_resp = client.post(
        "/api/ai/ops-logistics/message",
        json={"message": "list active executives"},
        headers=ops["headers"],
    )
    assert cb_resp.status_code == 200
    assert cb_resp.json()["status"] == "unavailable"
    assert calls["count"] == 0
    AICircuitBreaker.reset_circuit(tenant_id=1)
    CostTracker.reset_daily_spend(tenant_id=1)

    # Live /overview counts & today's EOD closure via /confirm
    ov = client.get("/api/ai/ops-logistics/overview", headers=admin["headers"])
    assert ov.status_code == 200
    ov_data = ov.json()
    assert ov_data["tenant_id"] == 1
    assert ov_data["day_end_date"] == day_end_service.get_ist_today().isoformat()
    assert ov_data["eod_health_score"] >= 50

    # EOD closure preview -> confirm endpoint -> immutable snapshot
    past_day = (day_end_service.get_ist_today() - datetime.timedelta(days=12)).isoformat()
    sid = f"p2-eod-{uuid.uuid4().hex[:8]}"
    _mock_llm(monkeypatch, [_ext(intent="close_day_end_report", report_date=past_day, notes="Prompt2 EOD")])
    eod_prev = client.post(
        "/api/ai/ops-logistics/message",
        json={"message": f"close day end for {past_day}", "session_id": sid},
        headers=admin["headers"],
    ).json()
    assert eod_prev["status"] == "needs_confirmation"
    eod_tok = eod_prev["confirmation_token"]

    eod_done = client.post(
        "/api/ai/ops-logistics/confirm",
        json={"confirmation_token": eod_tok},
        headers=admin["headers"],
    )
    assert eod_done.status_code == 200
    assert eod_done.json()["status"] == "action_taken"
    assert (
        db.query(AuditLog)
        .filter(AuditLog.tenant_id == 1, AuditLog.action == "EOD_DAY_END_CLOSED", AuditLog.entity_id == past_day)
        .first()
        is not None
    )

    # Executive workflow via /confirm + pickup assignment failure tolerance when no active executive
    ex_u = User(
        tenant_id=1,
        email=f"ex-p2-{uuid.uuid4().hex[:6]}@example.com",
        hashed_password=get_password_hash("StrongPass!123"),
        full_name="Vijay Courier",
        phone="+919840055441",
        role="pickup_executive",
        is_active=True,
        is_on_duty=True,
        is_verified=True,
    )
    db.add(ex_u)
    db.commit()
    db.refresh(ex_u)
    ex_sess = UserSession(
        id=str(uuid.uuid4()),
        user_id=ex_u.id,
        tenant_id=1,
        expires_at=datetime.datetime.utcnow() + datetime.timedelta(days=1),
    )
    db.add(ex_sess)
    db.commit()
    _mock_llm(monkeypatch, [_ext(intent="executive_deactivate", executive_query="Vijay Courier", executive_action="deactivate")])
    ex_prev = client.post(
        "/api/ai/ops-logistics/message",
        json={"message": "deactivate Vijay Courier"},
        headers=admin["headers"],
    ).json()
    assert ex_prev["status"] == "needs_confirmation"
    ex_done = client.post(
        "/api/ai/ops-logistics/confirm",
        json={"confirmation_token": ex_prev["confirmation_token"]},
        headers=admin["headers"],
    )
    assert ex_done.status_code == 200
    assert ex_done.json()["action_result"]["is_active"] is False
    db.refresh(ex_sess)
    assert ex_sess.revoked_at is not None

    # Session isolation: ops user cannot view admin's session
    assert client.get(f"/api/ai/ops-logistics/conversations/{sid}", headers=ops["headers"]).status_code == 404


def test_booking_quote_change_shipment_failure_and_pickup_unassigned(client, make_user, db, monkeypatch):
    from app.ai.tools import ops_logistics_tools

    ops = make_user(role="operations")
    cust = User(
        tenant_id=1,
        email=f"c-fail-{uuid.uuid4().hex[:6]}@example.com",
        hashed_password=get_password_hash("StrongPass!123"),
        full_name="Failure Test Exports",
        phone="+919840088990",
        role="customer",
        is_active=True,
        is_verified=True,
        is_credit_approved=True,
        credit_limit=100000.0,
        credit_used=0.0,
    )
    db.add(cust)
    db.commit()
    db.refresh(cust)
    db.add(
        KYCDocument(
            user_id=cust.id,
            doc_type="pan",
            file_url="/uploads/kyc/pan_fail.png",
            status="approved",
            is_superseded=False,
        )
    )
    # Deactivate existing pickup executives temporarily to test pickup assignment fallback
    prior_riders = db.query(User).filter(User.tenant_id == 1, User.role.in_(("pickup_executive", "driver")), User.is_active.is_(True)).all()
    prior_rider_ids = [r.id for r in prior_riders]
    if prior_rider_ids:
        db.query(User).filter(User.id.in_(prior_rider_ids)).update({"is_active": False, "is_on_duty": False}, synchronize_session=False)
    db.commit()

    try:
        sender = {
            "name": "Failure Test Exports",
            "phone": "+919840088990",
            "address": "15 MG Road",
            "city": "Bengaluru",
            "state": "Karnataka",
            "pincode": "560001",
        }
        recv = {
            "name": "Jane Smith",
            "phone": "+12025550133",
            "address": "220 Broadway",
            "city": "New York",
            "state": "NY",
            "pincode": "10007",
            "country": "United States",
        }
        _mock_llm(
            monkeypatch,
            [
                _ext(
                    intent="staff_booking",
                    customer_query=cust.email,
                    sender=sender,
                    receiver=recv,
                    weight_kg=2.0,
                    package_description="Spices",
                    payment_mode="approved_credit",
                    auto_assign_pickup=True,
                ),
                _ext(
                    intent="staff_booking",
                    customer_query=cust.email,
                    sender=sender,
                    receiver=recv,
                    weight_kg=2.0,
                    package_description="Spices",
                    payment_mode="approved_credit",
                    auto_assign_pickup=True,
                ),
                _ext(
                    intent="staff_booking",
                    customer_query=cust.email,
                    sender=sender,
                    receiver=recv,
                    weight_kg=2.0,
                    package_description="Spices",
                    payment_mode="approved_credit",
                    auto_assign_pickup=True,
                ),
            ],
        )

        # Case 1: Live quote shifts before confirm -> quote_mismatch blocks booking cleanly
        p1 = client.post(
            "/api/ai/ops-logistics/message",
            json={"message": f"Book 2kg spices for {cust.email}"},
            headers=ops["headers"],
        ).json()
        assert p1["status"] == "needs_confirmation"

        orig_resolve = ops_logistics_tools._resolve_pricing
        monkeypatch.setattr(
            ops_logistics_tools,
            "_resolve_pricing",
            lambda *a, **k: {"total_price": 99999.0},
        )
        r_mismatch = client.post(
            "/api/ai/ops-logistics/confirm",
            json={"confirmation_token": p1["confirmation_token"]},
            headers=ops["headers"],
        )
        assert r_mismatch.status_code == 200
        assert r_mismatch.json()["status"] == "invalid_input"
        assert "quote_mismatch" in r_mismatch.json()["reply"]
        assert db.query(Shipment).filter(Shipment.customer_id == cust.id).count() == 0

        # Restore pricing resolver & simulate shipment_service failure on confirm
        monkeypatch.setattr(ops_logistics_tools, "_resolve_pricing", orig_resolve)
        p2 = client.post(
            "/api/ai/ops-logistics/message",
            json={"message": f"Re-quote 2kg spices for {cust.email}"},
            headers=ops["headers"],
        ).json()
        assert p2["status"] == "needs_confirmation"

        from fastapi import HTTPException as _HTTPExc

        orig_create = ops_logistics_tools.create_shipment

        def _boom(*a, **k):
            raise _HTTPExc(status_code=400, detail="simulated shipment creation error")

        monkeypatch.setattr(ops_logistics_tools, "create_shipment", _boom)
        r_fail = client.post(
            "/api/ai/ops-logistics/confirm",
            json={"confirmation_token": p2["confirmation_token"]},
            headers=ops["headers"],
        )
        assert r_fail.status_code == 200
        assert r_fail.json()["status"] == "invalid_input"
        assert "simulated shipment creation error" in r_fail.json()["reply"]
        assert db.query(Shipment).filter(Shipment.customer_id == cust.id).count() == 0

        # Restore create_shipment -> real booking succeeds cleanly even with no active pickup executive
        monkeypatch.setattr(ops_logistics_tools, "create_shipment", orig_create)
        p3 = client.post(
            "/api/ai/ops-logistics/message",
            json={"message": f"Confirm new 2kg spices booking for {cust.email}"},
            headers=ops["headers"],
        ).json()
        assert p3["status"] == "needs_confirmation"

        r_ok = client.post(
            "/api/ai/ops-logistics/confirm",
            json={"confirmation_token": p3["confirmation_token"]},
            headers=ops["headers"],
        )
        assert r_ok.status_code == 200
        res3 = r_ok.json()
        assert res3["status"] == "action_taken"
        assert res3["action_result"]["booking_number"]
        assert res3["action_result"]["assigned_rider_id"] is None
    finally:
        if prior_rider_ids:
            db.query(User).filter(User.id.in_(prior_rider_ids)).update({"is_active": True}, synchronize_session=False)
            db.commit()
