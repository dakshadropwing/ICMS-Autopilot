"""Comprehensive Post-Remediation Regression & Security Verification Suite
for UniEx Staff Tools Assistant (P0 Coupon Security, P1 RBAC/Session/Tools/CRM,
P2/P3 Router/CMS/Slugs/Guardrails/Concurrency).
"""
import asyncio
import datetime
import json
import math
import uuid
from concurrent.futures import ThreadPoolExecutor

import pytest

from app.ai.governance.confirmation import (
    issue_pending_confirmation,
    mark_confirmation_consumed,
    validate_pending_confirmation,
)
from app.ai.governance.guardrails import guardrail_engine
from app.ai.llm_client import LLMResponse, llm_client
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.audit_log import AuditLog
from app.models.blog import BlogPost
from app.models.cms import CmsPage, CmsSection
from app.models.coupon import Coupon, CouponApproval
from app.models.crm import CRMLead
from app.models.hub import Hub
from app.models.shipment import Shipment
from app.models.tenant import Tenant


def _mock_concierge(monkeypatch, router_intent, agent_payloads):
    """Deterministic LLM mock routing OPS_CONCIERGE_INTENT_PROMPT & agent extraction calls."""
    idx = {"i": 0}

    async def _fake(messages, *args, **kwargs):
        txt = str(messages[-1]["content"]) if messages else ""
        if "fourteen internal tools" in txt or "routing classifier" in txt:
            val = router_intent() if callable(router_intent) else router_intent
            content = val if (val.startswith("{") or val == "GARBAGE") else json.dumps({"intent": val})
            return LLMResponse(content=content, model="test-mock", provider="mock")
        if callable(agent_payloads):
            content = agent_payloads(txt)
        elif isinstance(agent_payloads, list):
            pos = min(idx["i"], len(agent_payloads) - 1)
            idx["i"] += 1
            content = agent_payloads[pos]
        else:
            content = agent_payloads
        if not isinstance(content, str):
            content = json.dumps(content)
        return LLMResponse(content=content, model="test-mock", provider="mock")

    monkeypatch.setattr(llm_client, "generate_response", _fake)


def _ensure_tenant(db, tid, name="Test Tenant", slug=None):
    t = db.query(Tenant).filter(Tenant.id == tid).first()
    if not t:
        t = Tenant(id=tid, company_name=name, slug=slug or f"tenant-{tid}")
        db.add(t)
        db.commit()
    return t


# ---------------------------------------------------------------------------
# P0: COUPON VALIDATION, REAL MANAGER APPROVAL, CONFIRMATION & CHECKOUT
# ---------------------------------------------------------------------------

def test_p0_coupon_numeric_bounds_rejected(client, db, make_user, monkeypatch):
    admin = make_user(role="admin")
    marketing = make_user(role="marketing")

    # Test invalid bounds via AI concierge (Phase 1 rejects immediately)
    invalid_cases = [
        {"intent": "create_coupon", "code": "OVER150", "discount_type": "percentage", "discount_value": 150.0, "max_uses": 5},
        {"intent": "create_coupon", "code": "OVER101", "discount_type": "percentage", "discount_value": 101.0, "max_uses": 5},
        {"intent": "create_coupon", "code": "ZERO0", "discount_type": "percentage", "discount_value": 0.0, "max_uses": 5},
        {"intent": "create_coupon", "code": "NEG10", "discount_type": "percentage", "discount_value": -10.0, "max_uses": 5},
        {"intent": "create_coupon", "code": "NEGFIX", "discount_type": "fixed", "discount_value": -500.0, "max_uses": 5},
        {"intent": "create_coupon", "code": "ZEROFIX", "discount_type": "fixed", "discount_value": 0.0, "max_uses": 5},
        {"intent": "create_coupon", "code": "BADUSE", "discount_type": "percentage", "discount_value": 10.0, "max_uses": 0},
        {"intent": "create_coupon", "code": "BADDAY", "discount_type": "percentage", "discount_value": 10.0, "max_uses": 5, "valid_days": 500},
    ]
    for case in invalid_cases:
        _mock_concierge(monkeypatch, "coupon", json.dumps(case))
        resp = client.post("/api/ai/ops-concierge/message", json={"message": f"create {case['code']}"}, headers=marketing["headers"])
        assert resp.status_code == 200
        assert resp.json()["status"] == "invalid_input", f"Case {case['code']} was not rejected: {resp.json()}"
        assert db.query(Coupon).filter(Coupon.code == case["code"]).first() is None

    # Direct Python tool checks for NaN and +/-Infinity
    from app.ai.tools.coupon_tools import create_coupon
    for bad_num in (float("nan"), float("inf"), float("-inf")):
        res = create_coupon(
            tenant_id=1, actor_user_id=admin["user_id"], code="NANINF",
            discount_type="percentage", discount_value=bad_num, max_uses=5,
        )
        assert res["success"] is False

    # Direct REST /api/coupons/admin validation rejects invalid bounds too
    for payload in (
        {"code": "REST150", "discount_type": "percentage", "discount_value": 150, "max_uses": 5},
        {"code": "RESTNEG", "discount_type": "fixed", "discount_value": -500, "max_uses": 5},
        {"code": "RESTZERO", "discount_type": "percentage", "discount_value": 0, "max_uses": 5},
    ):
        r = client.post("/api/coupons/admin", json=payload, headers=admin["headers"])
        assert r.status_code == 400


def test_p0_fake_approval_rejected_and_real_approval_single_use_two_phase(client, db, make_user, monkeypatch):
    _ensure_tenant(db, 1)
    marketing = make_user(role="marketing")
    other_marketing = make_user(role="marketing")
    finance = make_user(role="finance")

    # 1. Fake approval code "BOGUS123" MUST be rejected
    _mock_concierge(
        monkeypatch, "coupon",
        json.dumps({
            "intent": "create_coupon", "code": "MEGA50", "discount_type": "percentage",
            "discount_value": 50.0, "max_uses": 10, "approval_code": "BOGUS123",
        }),
    )
    r_bogus = client.post("/api/ai/ops-concierge/message", json={"message": "create 50% MEGA50 approval BOGUS123"}, headers=marketing["headers"])
    assert r_bogus.status_code == 200
    assert r_bogus.json()["status"] == "invalid_input"
    assert db.query(Coupon).filter(Coupon.code == "MEGA50").first() is None

    # 2. Unauthorized user (marketing) cannot issue persisted approval record
    r_unauth_app = client.post(
        "/api/coupons/admin/approvals",
        json={"requested_by_user_id": marketing["user_id"], "code": "MEGA50", "discount_type": "percentage", "discount_value": 50, "max_uses": 10},
        headers=marketing["headers"],
    )
    assert r_unauth_app.status_code == 403

    # 3. Authorized finance manager issues real persisted approval bound to marketing user + exact payload
    r_app = client.post(
        "/api/coupons/admin/approvals",
        json={"requested_by_user_id": marketing["user_id"], "code": "MEGA50", "discount_type": "percentage", "discount_value": 50, "max_uses": 10},
        headers=finance["headers"],
    )
    assert r_app.status_code == 201
    approval_code = r_app.json()["approval_code"]

    # 4. Different employee cannot use marketing's approval_code
    _mock_concierge(
        monkeypatch, "coupon",
        json.dumps({
            "intent": "create_coupon", "code": "MEGA50", "discount_type": "percentage",
            "discount_value": 50.0, "max_uses": 10, "approval_code": approval_code,
        }),
    )
    r_other = client.post("/api/ai/ops-concierge/message", json={"message": "create MEGA50"}, headers=other_marketing["headers"])
    assert r_other.json()["status"] == "invalid_input"

    # 5. Tampered payload (trying 60% instead of approved 50%) is rejected
    _mock_concierge(
        monkeypatch, "coupon",
        json.dumps({
            "intent": "create_coupon", "code": "MEGA50", "discount_type": "percentage",
            "discount_value": 60.0, "max_uses": 10, "approval_code": approval_code,
        }),
    )
    r_tamper = client.post("/api/ai/ops-concierge/message", json={"message": "create MEGA50 60%"}, headers=marketing["headers"])
    assert r_tamper.json()["status"] == "invalid_input"

    # 6. Genuine two-phase creation: Phase 1 returns needs_confirmation (0 DB writes), Phase 2 executes
    _mock_concierge(
        monkeypatch, "coupon",
        [
            json.dumps({
                "intent": "create_coupon", "code": "MEGA50", "discount_type": "percentage",
                "discount_value": 50.0, "max_uses": 10, "approval_code": approval_code,
            }),
            json.dumps({"intent": "create_coupon", "confirmation_intent": "confirm"}),
        ],
    )
    r1 = client.post("/api/ai/ops-concierge/message", json={"message": "create 50% MEGA50"}, headers=marketing["headers"])
    assert r1.status_code == 200
    assert r1.json()["status"] == "needs_confirmation"
    assert db.query(Coupon).filter(Coupon.code == "MEGA50").first() is None
    sess_id = r1.json()["session_id"]

    # Cross-user confirmation hijack attempt on same session_id fails cleanly (isolated new session)
    r_cross = client.post("/api/ai/ops-concierge/message", json={"message": "Yes, confirm.", "session_id": sess_id}, headers=other_marketing["headers"])
    assert r_cross.json()["session_id"] != sess_id
    assert db.query(Coupon).filter(Coupon.code == "MEGA50").first() is None

    # Legitimate user confirms
    r2 = client.post("/api/ai/ops-concierge/message", json={"message": "Yes, confirm.", "session_id": sess_id}, headers=marketing["headers"])
    assert r2.status_code == 200
    assert r2.json()["status"] == "action_taken"
    cpn = db.query(Coupon).filter(Coupon.code == "MEGA50", Coupon.tenant_id == 1).first()
    assert cpn is not None and cpn.is_active is True

    # 7. Consumed approval_code cannot be reused for a new coupon
    _mock_concierge(
        monkeypatch, "coupon",
        json.dumps({
            "intent": "create_coupon", "code": "MEGA50_DUP", "discount_type": "percentage",
            "discount_value": 50.0, "max_uses": 10, "approval_code": approval_code,
        }),
    )
    r_reuse = client.post("/api/ai/ops-concierge/message", json={"message": "create MEGA50_DUP"}, headers=marketing["headers"])
    assert r_reuse.json()["status"] == "invalid_input"


def test_p0_coupon_checkout_arithmetic_protected(client, db):
    _ensure_tenant(db, 1)
    db.add_all([
        Coupon(tenant_id=1, code="PCT10", discount_type="percentage", discount_value=10.0, is_active=True),
        Coupon(tenant_id=1, code="PCT50", discount_type="percentage", discount_value=50.0, is_active=True),
        Coupon(tenant_id=1, code="PCT100", discount_type="percentage", discount_value=100.0, is_active=True),
        Coupon(tenant_id=1, code="FIX100", discount_type="fixed", discount_value=100.0, is_active=True),
        Coupon(tenant_id=1, code="BAD150", discount_type="percentage", discount_value=150.0, is_active=True),
        Coupon(tenant_id=1, code="BADNEG", discount_type="fixed", discount_value=-500.0, is_active=True),
    ])
    db.commit()

    assert client.post("/api/coupons/validate", json={"code": "PCT10", "order_amount": 1000}).json()["final_amount"] == 900.0
    assert client.post("/api/coupons/validate", json={"code": "PCT50", "order_amount": 1000}).json()["final_amount"] == 500.0
    assert client.post("/api/coupons/validate", json={"code": "PCT100", "order_amount": 1000}).json()["final_amount"] == 0.0
    assert client.post("/api/coupons/validate", json={"code": "FIX100", "order_amount": 1000}).json()["final_amount"] == 900.0

    r_bad150 = client.post("/api/coupons/validate", json={"code": "BAD150", "order_amount": 1000}).json()
    assert r_bad150["valid"] is False and r_bad150["final_amount"] == 1000.0

    r_badneg = client.post("/api/coupons/validate", json={"code": "BADNEG", "order_amount": 1000}).json()
    assert r_badneg["valid"] is False and r_badneg["final_amount"] == 1000.0


# ---------------------------------------------------------------------------
# P1: RBAC, PAYMENT & MARGIN PROTECTION, SESSION ISOLATION, TOOLS & CRM
# ---------------------------------------------------------------------------

def test_p1_rbac_payment_and_pricing_margin_locked_down(client, db, make_user, monkeypatch):
    _ensure_tenant(db, 1)
    customer = make_user(role="customer")
    s = Shipment(
        tenant_id=1, booking_number="BK-SEC-99", customer_id=customer["user_id"],
        sender_name="C", receiver_name="R", receiver_country="US",
        actual_weight=2.0, chargeable_weight=2.0, total_price=3245.0,
        status="booked", payment_status="paid",
    )
    db.add(s)
    db.commit()

    # Unauthorized roles blocked from payment lookup on concierge
    for role in ("marketing", "crm", "hub_manager", "staff"):
        u = make_user(role=role)
        _mock_concierge(monkeypatch, "payment", json.dumps({"intent": "payment_status", "reference": "BK-SEC-99"}))
        r = client.post("/api/ai/ops-concierge/message", json={"message": "payment BK-SEC-99"}, headers=u["headers"])
        assert r.json()["status"] == "forbidden"
        assert "3245" not in r.json()["reply"]

        # Direct /api/ai/payment/message ALSO cannot inspect another customer's shipment
        monkeypatch.setattr(
            llm_client, "generate_response",
            lambda *a, **k: asyncio.sleep(0, result=LLMResponse(content=json.dumps({"intent": "payment_status", "reference": "BK-SEC-99"}), model="m", provider="m")),
        )
        rd = client.post("/api/ai/payment/message", json={"message": "payment BK-SEC-99"}, headers=u["headers"])
        assert "3245" not in rd.json()["reply"]

    # Finance & Admin remain authorized for payment
    for role in ("finance", "admin"):
        u = make_user(role=role)
        _mock_concierge(monkeypatch, "payment", json.dumps({"intent": "payment_status", "reference": "BK-SEC-99"}))
        r = client.post("/api/ai/ops-concierge/message", json={"message": "payment BK-SEC-99"}, headers=u["headers"])
        assert r.json()["status"] == "ok" and "paid" in r.json()["reply"].lower()

    # Generic 'staff' cannot access pricing margins (forbidden at orchestrator and empty breakdown)
    staff_u = make_user(role="staff")
    _mock_concierge(monkeypatch, "pricing", json.dumps({"is_pricing_request": True, "destination_country": "United Kingdom", "actual_weight": 2.0}))
    rp = client.post("/api/ai/ops-concierge/message", json={"message": "price 2kg UK"}, headers=staff_u["headers"])
    assert rp.json()["status"] == "forbidden"
    assert rp.json()["staff_breakdown"] == []


def test_p1_cross_employee_session_isolation(client, db, make_user, monkeypatch):
    _ensure_tenant(db, 1)
    admin = make_user(role="admin")
    marketing = make_user(role="marketing")
    shared_sess = f"shared-{uuid.uuid4().hex[:8]}"

    _mock_concierge(monkeypatch, "pickup", json.dumps({"intent": "reschedule_pickup"}))
    r1 = client.post("/api/ai/ops-concierge/message", json={"message": "reschedule pickup", "session_id": shared_sess}, headers=admin["headers"])
    assert r1.json()["session_id"] == shared_sess

    # Marketing reusing admin's session_id gets isolated onto a new session_id and routes to coupon cleanly
    _mock_concierge(monkeypatch, "coupon", json.dumps({"intent": "list_coupons"}))
    r2 = client.post("/api/ai/ops-concierge/message", json={"message": "list active coupons", "session_id": shared_sess}, headers=marketing["headers"])
    assert r2.status_code == 200
    assert r2.json()["session_id"] != shared_sess
    assert r2.json()["intent"] == "coupon"
    assert r2.json()["status"] == "ok"


def test_p1_direct_tool_execute_rejects_spoofing_and_writes_audit(client, db, make_user):
    _ensure_tenant(db, 1)
    _ensure_tenant(db, 2, name="T2", slug="t2")
    admin = make_user(role="admin")
    superadmin = make_user(role="superadmin")
    ops = make_user(role="operations")

    # operations catalog excludes coupon/cms/marketing tools
    cat = client.get("/api/ai/tools", headers=ops["headers"]).json()
    tool_names = {t["name"] for t in cat["tools"]}
    assert "create_coupon" not in tool_names
    assert "draft_blog_post" not in tool_names

    # operations still 403 on /execute
    assert client.post("/api/ai/tools/execute", json={"tool_name": "list_active_coupons", "arguments": {}}, headers=ops["headers"]).status_code == 403

    # admin spoofing actor_user_id=superadmin is rejected with 403 and audited
    r_spoof = client.post(
        "/api/ai/tools/execute",
        json={"tool_name": "trigger_pickup_auto_assignment", "arguments": {"reference": "BK-X", "actor_user_id": superadmin["user_id"]}},
        headers=admin["headers"],
    )
    assert r_spoof.status_code == 403
    assert db.query(AuditLog).filter(AuditLog.action == "ai.tool_execute_denied").count() >= 1

    # admin valid execution writes durable AuditLog(action="ai.tool_executed")
    r_ok = client.post(
        "/api/ai/tools/execute",
        json={"tool_name": "list_active_coupons", "arguments": {}},
        headers=admin["headers"],
    )
    assert r_ok.status_code == 200
    log = db.query(AuditLog).filter(AuditLog.action == "ai.tool_executed").order_by(AuditLog.id.desc()).first()
    assert log is not None and log.actor_id == admin["user_id"]


def test_p1_crm_ambiguity_ownership_confirmation_and_audit(client, db, make_user, monkeypatch):
    _ensure_tenant(db, 1)
    crm_rep = make_user(role="crm")
    ops = make_user(role="operations")
    admin = make_user(role="admin")

    l1 = CRMLead(tenant_id=1, full_name="John Alpha", phone="+919811111111", pipeline_stage="Qualified", assigned_user_id=crm_rep["user_id"])
    l2 = CRMLead(tenant_id=1, full_name="John Beta", phone="+919822222222", pipeline_stage="New", assigned_user_id=admin["user_id"])
    db.add_all([l1, l2])
    db.commit()

    # 1. Ambiguous "John" forces disambiguation, never mutates
    _mock_concierge(monkeypatch, "crm", json.dumps({"intent": "move_stage", "lead_reference": "John", "new_stage": "Won"}))
    r_amb = client.post("/api/ai/ops-concierge/message", json={"message": "move John to Won"}, headers=admin["headers"])
    assert r_amb.json()["status"] == "needs_more_info"
    assert "John Alpha" in r_amb.json()["reply"] and "John Beta" in r_amb.json()["reply"]
    db.refresh(l1)
    assert l1.pipeline_stage == "Qualified"

    # 2. Operations cannot move crm_rep's lead
    _mock_concierge(monkeypatch, "crm", json.dumps({"intent": "move_stage", "lead_reference": str(l1.id), "new_stage": "Won"}))
    r_own = client.post("/api/ai/ops-concierge/message", json={"message": f"move lead {l1.id} to Won"}, headers=ops["headers"])
    assert r_own.json()["status"] == "invalid_input"

    # 3. Assigned crm_rep confirms stage move -> audited accurately
    _mock_concierge(
        monkeypatch, "crm",
        [
            json.dumps({"intent": "move_stage", "lead_reference": str(l1.id), "new_stage": "Won"}),
            json.dumps({"intent": "move_stage", "confirmation_intent": "confirm"}),
        ],
    )
    r1 = client.post("/api/ai/ops-concierge/message", json={"message": f"move {l1.id} to Won"}, headers=crm_rep["headers"])
    assert r1.json()["status"] == "needs_confirmation"
    r2 = client.post("/api/ai/ops-concierge/message", json={"message": "Yes, confirm.", "session_id": r1.json()["session_id"]}, headers=crm_rep["headers"])
    assert r2.json()["status"] == "action_taken", f"Unexpected r2: {r2.json()}"
    db.refresh(l1)
    assert l1.pipeline_stage == "Won"


# ---------------------------------------------------------------------------
# P2/P3: ROUTER GENERAL FALLBACK, STICKY CANCEL/SWITCH, CMS XSS & SLUGS, PII
# ---------------------------------------------------------------------------

def test_p2_router_general_fallback_and_sticky_cancel_switch(client, db, make_user, monkeypatch):
    _ensure_tenant(db, 1)
    marketing = make_user(role="marketing")

    # Unclassifiable output -> 'unclear' (never 'pricing')
    _mock_concierge(monkeypatch, "GARBAGE", "{}")
    rg = client.post("/api/ai/ops-concierge/message", json={"message": "how is the weather?"}, headers=marketing["headers"])
    assert rg.json()["intent"] in ("general", "unclear")
    assert rg.json()["intent"] != "pricing"

    # Sticky cancel + topic switch
    admin = make_user(role="admin")
    _mock_concierge(monkeypatch, "pickup", json.dumps({"intent": "pickup_status"}))
    r1 = client.post("/api/ai/ops-concierge/message", json={"message": "check pickup"}, headers=admin["headers"])
    assert r1.json()["status"] == "needs_more_info"
    sess = r1.json()["session_id"]

    r_cancel = client.post("/api/ai/ops-concierge/message", json={"message": "Cancel", "session_id": sess}, headers=admin["headers"])
    assert r_cancel.json()["status"] == "cancelled"

    _mock_concierge(monkeypatch, "coupon", json.dumps({"intent": "list_coupons"}))
    r_switch = client.post("/api/ai/ops-concierge/message", json={"message": "list active coupons", "session_id": sess}, headers=admin["headers"])
    assert r_switch.json()["intent"] == "coupon"


def test_p2_cms_xss_sanitization_confirmation_and_tenant_slugs(client, db, make_user, monkeypatch):
    _ensure_tenant(db, 1)
    _ensure_tenant(db, 2, name="T2", slug="t2")
    marketing = make_user(role="marketing")
    admin2 = make_user(role="admin")
    from app.models.user import User as _U
    db.query(_U).filter(_U.id == admin2["user_id"]).update({"tenant_id": 2})
    db.commit()

    adversarial_html = (
        '<p>Hello</p><script>alert(1)</script><scr<script>ipt>evil()</script>'
        '<img src="x" onerror="alert(2)"><svg onload="alert(3)">'
        '<a href="javascript:alert(4)">Click</a>'
        '<a href="java\nscript:alert(5)">Split</a>&lt;script&gt;bad&lt;/script&gt;'
    )
    _mock_concierge(
        monkeypatch, "cms",
        [
            json.dumps({"intent": "draft_blog_post", "title": "Export Guide", "content_text": adversarial_html}),
            json.dumps({"intent": "draft_blog_post", "confirmation_intent": "confirm"}),
        ],
    )
    r1 = client.post("/api/ai/ops-concierge/message", json={"message": "draft blog"}, headers=marketing["headers"])
    assert r1.json()["status"] == "needs_confirmation"
    r2 = client.post("/api/ai/ops-concierge/message", json={"message": "Yes, confirm.", "session_id": r1.json()["session_id"]}, headers=marketing["headers"])
    assert r2.json()["status"] == "action_taken"

    post1 = db.query(BlogPost).filter(BlogPost.id == r2.json()["post_id"]).first()
    assert post1.is_published is False
    assert "<script" not in post1.content.lower()
    assert "onerror" not in post1.content.lower()
    assert "onload" not in post1.content.lower()
    assert "javascript:" not in post1.content.lower()
    assert "<svg" not in post1.content.lower()
    assert post1.slug == "export-guide"

    # Tenant 2 independently gets slug "export-guide"
    _mock_concierge(
        monkeypatch, "cms",
        [
            json.dumps({"intent": "draft_blog_post", "title": "Export Guide", "content_text": "<p>Safe Tenant 2 guide</p>"}),
            json.dumps({"intent": "draft_blog_post", "confirmation_intent": "confirm"}),
        ],
    )
    t2_1 = client.post("/api/ai/ops-concierge/message", json={"message": "draft blog"}, headers=admin2["headers"])
    t2_2 = client.post("/api/ai/ops-concierge/message", json={"message": "Yes, confirm.", "session_id": t2_1.json()["session_id"]}, headers=admin2["headers"])
    post2 = db.query(BlogPost).filter(BlogPost.id == t2_2.json()["post_id"]).first()
    assert post2.slug == "export-guide"


def test_p2_guardrails_pii_and_confirmation_expiry():
    # Output PII protection across Indian, international, obfuscated phones, emails, API keys, payment IDs
    raw = (
        "Contact +91 98765-43210 or +1 (415) 555-2671, email test.user@uniex.in, "
        "pay_ABC123456789, key rzp_live_SecretKey999"
    )
    sanitized = guardrail_engine.sanitize_output(raw)
    assert "98765" not in sanitized
    assert "555-2671" not in sanitized
    assert "test.user@uniex.in" not in sanitized
    assert "pay_ABC123456789" not in sanitized
    assert "rzp_live_SecretKey999" not in sanitized

    # Confirmation expiration & single-use binding
    rec = issue_pending_confirmation(
        user_id=5, tenant_id=1, session_id="s1", agent_type="coupon_agent",
        action="create_coupon", payload={"code": "A"}, ttl_seconds=60,
    )
    assert validate_pending_confirmation(
        rec, user_id=6, tenant_id=1, session_id="s1", agent_type="coupon_agent", action="create_coupon", payload={"code": "A"},
    )[0] is False
    consumed = mark_confirmation_consumed(rec)
    assert validate_pending_confirmation(
        consumed, user_id=5, tenant_id=1, session_id="s1", agent_type="coupon_agent", action="create_coupon", payload={"code": "A"},
    )[0] is False
