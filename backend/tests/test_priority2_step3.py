"""Priority 2 Step 3 verification suite: D-2, D-3, D-4, D-7."""
import asyncio
import json
import uuid
from unittest.mock import AsyncMock, patch

import pytest

from app.ai.governance.approvals import ApprovalManager
from app.ai.governance.confirmation import (
    issue_booking_approval_token,
    verify_and_consume_booking_approval_token,
)
from app.ai.governance.policy import GovernancePolicy
from app.ai.llm_client import LLMClient, LLMProviderError, LLMResponse, llm_client
from app.ai.monitoring.circuit_breaker import AICircuitBreaker
from app.ai.monitoring.cost_tracker import CostTracker
from app.ai.tools.booking_tools import create_shipment_booking
from app.ai.tools.quotation_tools import apply_quotation_discount
from app.core.config import Settings, settings
from app.models.audit_log import AuditLog
from app.models.crm import CRMQuotation
from app.models.lane_rate import DestinationLane, LaneCountry, LaneRate
from app.models.shipment import Shipment
from app.models.tenant import Tenant, TenantFeature
from app.schemas.ai import ActionType, AISeverityLevel
from app.services import coupon_service


def _ensure_ai_enabled(db, tenant_id: int = 1):
    t = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not t:
        t = Tenant(id=tenant_id, company_name=f"Tenant {tenant_id}", slug=f"t-{tenant_id}-{uuid.uuid4().hex[:4]}", is_active=True)
        db.add(t)
        db.flush()
    feat = db.query(TenantFeature).filter(
        TenantFeature.tenant_id == tenant_id, TenantFeature.feature_key == "ai_agent"
    ).first()
    if not feat:
        db.add(TenantFeature(tenant_id=tenant_id, feature_key="ai_agent", is_enabled=True))
    elif not feat.is_enabled:
        feat.is_enabled = True
    db.commit()


def _seed_uk_lane(db):
    if not db.query(LaneCountry).filter(LaneCountry.country_name == "united kingdom").first():
        if not db.query(DestinationLane).filter(DestinationLane.code == "S3-GB").first():
            db.add(DestinationLane(code="S3-GB", name="UK Express", carrier="DHL", is_active=True))
            db.add(LaneRate(lane_code="S3-GB", zone="DEFAULT", upto_weight_kg=50.0, rate_per_kg=800.0, is_active=True))
        db.add(LaneCountry(country_name="united kingdom", lane_code="S3-GB"))
        db.commit()


# ---------------------------------------------------------------------------
# D-2: Production LLM provider & grounded tracking responses
# ---------------------------------------------------------------------------

def test_d2_production_rejects_mock_or_missing_provider_keys(monkeypatch):
    prod_base = dict(
        ENV="production",
        JWT_SECRET="x" * 40,
        INTERNAL_SERVICE_SECRET="y" * 24,
        DATABASE_URL="postgresql://user:pass@db.example.com:5432/uniex",
        PAYMENT_MOCK_MODE=False,
        ALLOW_SQLITE_FALLBACK=False,
        ALLOW_DEV_OTP=False,
    )
    with pytest.raises(ValueError, match="LLM_PROVIDER cannot be 'mock'"):
        Settings(**prod_base, LLM_PROVIDER="mock")

    with pytest.raises(ValueError, match="GEMINI_API_KEY is required"):
        Settings(**prod_base, LLM_PROVIDER="gemini", GEMINI_API_KEY="")

    ok = Settings(**prod_base, LLM_PROVIDER="gemini", GEMINI_API_KEY="real-prod-secret")
    assert ok.LLM_PROVIDER == "gemini"

    # Runtime guard on LLMClient refuses mock when is_production is True
    monkeypatch.setattr(settings, "ENV", "production")
    client_mock = LLMClient(provider="mock")
    with pytest.raises(LLMProviderError, match="cannot be used in production"):
        asyncio.run(client_mock.generate_response([{"role": "user", "content": "hi"}]))


def test_d2_tracking_answers_come_strictly_from_tracking_tool(client, db, make_user, monkeypatch):
    _ensure_ai_enabled(db, 1)
    user = make_user(role="customer")
    bk = f"BK-D2-{uuid.uuid4().hex[:6].upper()}"
    db.add(Shipment(
        tenant_id=1,
        booking_number=bk,
        awb_number=bk,
        customer_id=user["user_id"],
        sender_name="Sender",
        sender_phone="+919840012345",
        sender_address="10 Anna Salai",
        sender_city="Chennai",
        sender_pincode="600032",
        receiver_name="Receiver",
        receiver_phone="+442079460958",
        receiver_address="221B Baker St",
        receiver_city="London",
        receiver_country="United Kingdom",
        receiver_pincode="NW1 6XE",
        actual_weight=2.0,
        chargeable_weight=2.0,
        courier_name="DHL",
        service_name="Express",
        payment_mode="prepaid_online",
        payment_status="paid",
        status="customs_cleared",
    ))
    db.commit()

    # Mock generator itself must never fabricate tracking status/hubs/tickets
    monkeypatch.setattr(llm_client, "provider", "mock")
    mock_resp = llm_client._generate_mock_response([{"role": "user", "content": f"Track {bk}"}], None, None)
    assert "In Transit (On Schedule)" not in mock_resp.content
    assert "Mumbai Hub" not in mock_resp.content

    # Real shipment via Website Assistant hits get_shipment_tracking and returns DB status
    res_real = client.post(
        "/api/ai/assistant/chat",
        json={"message": f"Where is my parcel {bk}?", "session_id": f"d2-real-{uuid.uuid4().hex[:6]}"},
        headers=user["headers"],
    )
    assert res_real.status_code == 200, res_real.text
    body_real = res_real.json()
    assert "customs_cleared" in body_real["response"]
    assert any(t["tool_name"] == "get_shipment_tracking" and t["success"] for t in body_real["tool_results"])

    # Unknown shipment returns honest not-found, never a fabricated status
    unknown = "BK-DOESNOTEXIST-999"
    res_miss = client.post(
        "/api/ai/assistant/chat",
        json={"message": f"Track shipment {unknown}", "session_id": f"d2-miss-{uuid.uuid4().hex[:6]}"},
        headers=user["headers"],
    )
    assert res_miss.status_code == 200, res_miss.text
    body_miss = res_miss.json()
    assert "couldn't find" in body_miss["response"].lower()
    assert "in transit" not in body_miss["response"].lower()
    assert any(t["tool_name"] == "get_shipment_tracking" for t in body_miss["tool_results"])


# ---------------------------------------------------------------------------
# D-3: Money action approval gate (refunds >1000, cancel, discounts >15%, credits)
# ---------------------------------------------------------------------------

def test_d3_money_policy_role_non_self_approval_and_audit(client, db, make_user):
    _ensure_ai_enabled(db, 1)
    ApprovalManager.clear()

    # Policy boundary checks
    req_ref, _, sev_ref = GovernancePolicy.requires_approval(ActionType.PROCESS_REFUND, {"amount": 1500.0})
    assert req_ref is True and sev_ref == AISeverityLevel.HIGH
    req_can, _, _ = GovernancePolicy.requires_approval(ActionType.CANCEL_SHIPMENT, {})
    assert req_can is True
    req_disc, _, _ = GovernancePolicy.requires_approval(ActionType.PRICE_OVERRIDE, {"discount_pct": 16.0})
    assert req_disc is True  # even when is_promotional=False!
    req_cred, _, _ = GovernancePolicy.requires_approval(ActionType.CREDIT_ADJUSTMENT, {"amount": 250.0})
    assert req_cred is True

    finance = make_user(role="finance")
    finance2 = make_user(role="finance")
    ops = make_user(role="operations")
    cust = make_user(role="customer")

    refund_req = ApprovalManager.create_approval_request(
        action_type=ActionType.PROCESS_REFUND,
        proposed_payload={"booking_number": "BK-R1", "amount": 2500.0},
        reason="Refund > 1000 INR",
        requester_agent="payment_agent",
        entity_id="BK-R1",
        severity=AISeverityLevel.HIGH,
        requester_user_id=finance["user_id"],
        tenant_id=1,
    )

    # AI agent self-approval blocked
    with pytest.raises(PermissionError):
        ApprovalManager.approve_request(refund_req.request_id, approver_id=1, approver_role="ai_agent", db=db)

    # Same human user self-approval blocked (403)
    self_res = client.post(f"/api/ai/governance/{refund_req.request_id}/approve", headers=finance["headers"])
    assert self_res.status_code == 403

    # Wrong role (operations/customer) blocked from approving finance refund (403)
    assert client.post(f"/api/ai/governance/{refund_req.request_id}/approve", headers=ops["headers"]).status_code == 403
    assert client.post(f"/api/ai/governance/{refund_req.request_id}/approve", headers=cust["headers"]).status_code == 403

    # Distinct finance user approves -> 200 + AuditLog written
    ok_res = client.post(f"/api/ai/governance/{refund_req.request_id}/approve", headers=finance2["headers"])
    assert ok_res.status_code == 200, ok_res.text
    assert ok_res.json()["status"] == "approved"
    assert db.query(AuditLog).filter(
        AuditLog.action == "ai.governance_approved",
        AuditLog.entity_id == refund_req.request_id,
    ).first() is not None

    # Wallet credit requires finance/admin, not operations
    credit_req = ApprovalManager.create_approval_request(
        action_type=ActionType.CREDIT_ADJUSTMENT,
        proposed_payload={"user_id": cust["user_id"], "amount": 500.0},
        reason="Service credit",
        requester_agent="accounts_agent",
        entity_id=str(cust["user_id"]),
        severity=AISeverityLevel.HIGH,
        requester_user_id=ops["user_id"],
        tenant_id=1,
    )
    assert client.post(f"/api/ai/governance/{credit_req.request_id}/approve", headers=ops["headers"]).status_code == 403
    assert client.post(f"/api/ai/governance/{credit_req.request_id}/approve", headers=finance["headers"]).status_code == 200

    # Cancellation requires operations/hub_manager/admin (finance denied)
    cancel_req = ApprovalManager.create_approval_request(
        action_type=ActionType.CANCEL_SHIPMENT,
        proposed_payload={"booking_number": "BK-C1"},
        reason="Customer requested cancellation",
        requester_agent="support_agent",
        entity_id="BK-C1",
        severity=AISeverityLevel.HIGH,
        requester_user_id=cust["user_id"],
        tenant_id=1,
    )
    assert client.post(f"/api/ai/governance/{cancel_req.request_id}/approve", headers=finance["headers"]).status_code == 403
    assert client.post(f"/api/ai/governance/{cancel_req.request_id}/approve", headers=ops["headers"]).status_code == 200

    # Discount >15% on coupon or quotation blocked without manager approval
    with pytest.raises(coupon_service.CouponValidationError) as exc_info:
        coupon_service.create_coupon_checked(
            db,
            tenant_id=1,
            actor_user_id=ops["user_id"],
            code=f"PROMO16{uuid.uuid4().hex[:4].upper()}",
            discount_type="percentage",
            discount_value=16.0,
            max_uses=5,
        )
    assert exc_info.value.status_code == 403

    from app.ai.tools.quotation_tools import generate_quotation
    _seed_uk_lane(db)
    q_res = generate_quotation(
        customer_name="Quote Co",
        customer_email="quote@example.com",
        customer_phone="+919840012345",
        destination_country="United Kingdom",
        actual_weight=2.0,
        db=db,
        tenant_id=1,
    )
    assert q_res["success"] is True, q_res
    quote_no = q_res["data"]["quote_number"]
    assert apply_quotation_discount(quote_no, 18.0, "FAKE-CODE", None, db, tenant_id=1)["success"] is False


# ---------------------------------------------------------------------------
# D-4: One-time signed approval token bound to quoted snapshot for AI bookings
# ---------------------------------------------------------------------------

_BOOKING_PAYLOAD = {
    "is_booking_request": True,
    "sender_name": "Rahul Sharma",
    "sender_phone": "+919840012345",
    "sender_address": "12 MG Road, Kothrud",
    "sender_city": "Pune",
    "sender_pincode": "411038",
    "receiver_name": "Jane Doe",
    "receiver_phone": "+442079460958",
    "receiver_address": "221B Baker Street",
    "receiver_city": "London",
    "receiver_pincode": "NW1 6XE",
    "receiver_country": "United Kingdom",
    "actual_weight": 3.0,
    "payment_mode": "cash_on_pickup",
}


def test_d4_booking_requires_signed_one_time_token_and_survives_10_ambiguous_replies(client, db, make_user, monkeypatch):
    _ensure_ai_enabled(db, 1)
    _seed_uk_lane(db)
    cust = make_user(role="customer")
    session_id = f"d4-{uuid.uuid4().hex[:8]}"

    async def fake_extract_init(*args, **kwargs):
        return LLMResponse(content=json.dumps(_BOOKING_PAYLOAD), model="test-mock", provider="mock")

    monkeypatch.setattr(llm_client, "generate_response", fake_extract_init)
    r1 = client.post(
        "/api/ai/booking/message",
        json={"message": "Book 3kg parcel from Pune to London", "session_id": session_id},
        headers=cust["headers"],
    )
    assert r1.status_code == 200, r1.text
    b1 = r1.json()
    assert b1["status"] == "needs_confirmation"
    tok = b1.get("approval_token")
    assert tok and "." in tok

    # Direct tool call without valid signed token MUST fail
    direct_fail = create_shipment_booking(
        {k: v for k, v in _BOOKING_PAYLOAD.items() if k != "is_booking_request"},
        customer_id=cust["user_id"],
        tenant_id=1,
        approval_token="tampered.token",
    )
    assert direct_fail["success"] is False
    assert "booking_approval_required" in direct_fail["error"]

    # 10 ambiguous replies in a row (even if classifier mistakenly marks hedging reply as "confirm")
    ambiguous_replies = [
        ("hmm maybe", None),
        ("let me think", None),
        ("maybe?", "confirm"),
        ("hold on wait a minute", "confirm"),
        ("possibly tomorrow?", "confirm"),
        ("not sure yet", None),
        ("depends on timing", None),
        ("ok wait hmm", "confirm"),
        ("could be good?", "confirm"),
        ("let me check with sender", None),
    ]
    for idx, (text, intent_val) in enumerate(ambiguous_replies):
        async def fake_ambig(*args, _iv=intent_val, **kwargs):
            return LLMResponse(
                content=json.dumps({"is_booking_request": True, "confirmation_intent": _iv}),
                model="test-mock",
                provider="mock",
            )
        monkeypatch.setattr(llm_client, "generate_response", fake_ambig)
        ra = client.post(
            "/api/ai/booking/message",
            json={"message": text, "session_id": session_id},
            headers=cust["headers"],
        )
        assert ra.status_code == 200, (idx, ra.text)
        assert ra.json()["status"] == "needs_confirmation"
    assert db.query(Shipment).filter(Shipment.customer_id == cust["user_id"]).count() == 0

    # Tampered token supplied on explicit confirmation MUST NOT book
    async def fake_confirm(*args, **kwargs):
        return LLMResponse(
            content=json.dumps({"is_booking_request": True, "confirmation_intent": "confirm"}),
            model="test-mock",
            provider="mock",
        )
    monkeypatch.setattr(llm_client, "generate_response", fake_confirm)
    bad_tok_res = client.post(
        "/api/ai/booking/message",
        json={"message": "yes book it", "session_id": session_id, "approval_token": tok + "X"},
        headers=cust["headers"],
    )
    assert bad_tok_res.json()["status"] == "needs_confirmation"
    assert db.query(Shipment).filter(Shipment.customer_id == cust["user_id"]).count() == 0
    fresh_tok = bad_tok_res.json()["approval_token"]

    # Explicit confirmation with the genuine fresh token succeeds
    ok_res = client.post(
        "/api/ai/booking/message",
        json={"message": "yes, confirm and book it", "session_id": session_id, "approval_token": fresh_tok},
        headers=cust["headers"],
    )
    assert ok_res.status_code == 200, ok_res.text
    assert ok_res.json()["status"] == "booked"
    assert db.query(Shipment).filter(Shipment.customer_id == cust["user_id"]).count() == 1

    # Token is single-use: replaying it directly against verification or tool fails
    reused, err = verify_and_consume_booking_approval_token(
        fresh_tok, user_id=cust["user_id"], tenant_id=1, session_id=session_id,
    )
    assert reused is False and "already been used" in (err or "")


# ---------------------------------------------------------------------------
# D-7: Tenant LLM cost controls (budget isolation + token caps)
# ---------------------------------------------------------------------------

def test_d7_tenant_llm_cost_tracking_and_budget_isolation(client, db, make_user, monkeypatch):
    _ensure_ai_enabled(db, 1)
    CostTracker.reset_daily_spend()
    AICircuitBreaker.reset_circuit()

    t1, t2 = 9101, 9102
    AICircuitBreaker.set_tenant_limits(t1, daily_budget_inr=0.05, daily_token_limit=5000)
    AICircuitBreaker.set_tenant_limits(t2, daily_budget_inr=500.0, daily_token_limit=100000)

    c = LLMClient(provider="openai")
    c.openai_key = "test-openai-key"
    monkeypatch.setattr(settings, "ENV", "development")

    async def fake_post(*args, **kwargs):
        return {
            "choices": [{"message": {"content": "ok"}}],
            "usage": {"prompt_tokens": 1000, "completion_tokens": 500},
        }
    c._post_with_retry = fake_post

    # Tenant t1 call consumes 0.03 + 0.045 = 0.075 INR -> exceeds 0.05 INR and trips t1 only
    r1 = asyncio.run(c.generate_response([{"role": "user", "content": "hi"}], tenant_id=t1))
    assert r1.cost_inr > 0.05
    assert AICircuitBreaker.is_open(tenant_id=t1) is True
    assert AICircuitBreaker.is_open(tenant_id=t2) is False
    assert CostTracker.get_daily_spend_inr(tenant_id=t2) == 0.0

    # Tenant t1 next call blocked
    with pytest.raises(LLMProviderError, match="budget limit exceeded"):
        asyncio.run(c.generate_response([{"role": "user", "content": "hi again"}], tenant_id=t1))

    # Tenant t2 continues unaffected
    r2 = asyncio.run(c.generate_response([{"role": "user", "content": "hi from t2"}], tenant_id=t2))
    assert r2.content == "ok"
    assert CostTracker.get_daily_tokens(tenant_id=t2) == 1500

    # Cost status & reset endpoint scoped cleanly
    admin = make_user(role="admin")
    st = client.get("/api/ai/monitoring/cost", headers=admin["headers"])
    assert st.status_code == 200
    assert "daily_tokens" in st.json()
    rst = client.post("/api/ai/monitoring/cost/reset", headers=admin["headers"])
    assert rst.status_code == 200
    assert db.query(AuditLog).filter(AuditLog.action == "ai.cost_budget_reset").first() is not None

    CostTracker.reset_daily_spend()
    AICircuitBreaker.reset_circuit()
