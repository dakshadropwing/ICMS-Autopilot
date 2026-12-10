"""Phase 2 Verification: Tool Execution Guardrails, Coupon Bounds, Mock Block, and Honest Channels."""
import asyncio
import uuid

import pytest

from app.ai.channels.email import email_channel
from app.ai.channels.whatsapp import whatsapp_channel
from app.ai.llm_client import LLMClient, LLMProviderError
from app.core.config import settings
from app.core.security import get_password_hash
from app.models.coupon import Coupon
from app.models.shipment import Shipment
from app.models.tenant import Plan, Tenant, TenantFeature, TenantSubscription
from app.models.user import User


def _setup_tenant_user(db, *, role: str = "admin", ai_enabled: bool = True):
    tag = uuid.uuid4().hex[:8]
    plan = Plan(
        name=f"P2 Plan {tag}",
        code=f"p2-plan-{tag}",
        price_monthly=1000.0,
        price_annual=10000.0,
        features="{}",
        is_active=True,
    )
    db.add(plan)
    db.commit()
    db.refresh(plan)

    tenant = Tenant(
        slug=f"p2-{tag}",
        company_name=f"P2 Express {tag}",
        plan_id=plan.id,
        is_active=True,
        status="active",
    )
    db.add(tenant)
    db.commit()
    db.refresh(tenant)

    db.add(TenantSubscription(tenant_id=tenant.id, plan_id=plan.id, status="active"))
    db.add(TenantFeature(tenant_id=tenant.id, feature_key="ai_agent", is_enabled=ai_enabled))
    user = User(
        tenant_id=tenant.id,
        email=f"p2-{role}-{tag}@uniex.in",
        hashed_password=get_password_hash("Password123!"),
        full_name="P2 User",
        role=role,
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return tenant, user


def _login(client, email: str, tenant_id: int) -> dict:
    r = client.post("/api/auth/login", json={"email": email, "password": "Password123!"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}", "X-Tenant-ID": str(tenant_id)}


def test_coupon_validate_rejects_out_of_range_percentage_and_negative_fixed(client, db):
    db.add_all([
        Coupon(tenant_id=1, code="P2BAD150", discount_type="percentage", discount_value=150.0, is_active=True),
        Coupon(tenant_id=1, code="P2BADNEG", discount_type="fixed", discount_value=-50.0, is_active=True),
    ])
    db.commit()

    r1 = client.post("/api/coupons/validate", json={"code": "P2BAD150", "order_amount": 1000})
    assert r1.status_code == 200
    assert r1.json()["valid"] is False
    assert r1.json()["final_amount"] == 1000.0

    r2 = client.post("/api/coupons/validate", json={"code": "P2BADNEG", "order_amount": 1000})
    assert r2.status_code == 200
    assert r2.json()["valid"] is False
    assert r2.json()["final_amount"] == 1000.0


def test_direct_tool_execute_blocks_cross_tenant_booking_and_enforces_confirmation(client, db):
    t1, a1 = _setup_tenant_user(db, role="admin", ai_enabled=True)
    t2, u2 = _setup_tenant_user(db, role="admin", ai_enabled=True)
    ops1 = User(
        tenant_id=t1.id,
        email=f"p2-ops-{uuid.uuid4().hex[:6]}@uniex.in",
        hashed_password=get_password_hash("Password123!"),
        full_name="P2 Ops",
        role="operations",
        is_active=True,
        is_verified=True,
    )
    db.add(ops1)
    ship2 = Shipment(
        tenant_id=t2.id,
        customer_id=u2.id,
        booking_number=f"ICMS-P2-{uuid.uuid4().hex[:6]}",
        status="booked",
        sender_name="T2",
        sender_phone="+919800000001",
        receiver_name="R2",
        receiver_phone="+12125550199",
        receiver_address="1 Main St",
        receiver_country="United States",
        actual_weight=2.0,
    )
    db.add(ship2)
    db.commit()

    h1 = _login(client, a1.email, t1.id)
    cross = client.post(
        "/api/ai/tools/execute",
        json={"tool_name": "create_operational_flag", "arguments": {"reference": ship2.booking_number, "note": "cross tenant probe", "tenant_id": t1.id}},
        headers=h1,
    )
    assert cross.status_code == 403
    assert "another tenant" in cross.text.lower()

    ship1 = Shipment(
        tenant_id=t1.id,
        customer_id=a1.id,
        booking_number=f"ICMS-P2OK-{uuid.uuid4().hex[:6]}",
        status="booked",
        sender_name="T1",
        sender_phone="+919800000002",
        receiver_name="R1",
        receiver_phone="+12125550199",
        receiver_address="2 Main St",
        receiver_country="United States",
        actual_weight=2.0,
    )
    db.add(ship1)
    db.commit()

    args = {"reference": ship1.booking_number, "note": "Verify customs paperwork", "tenant_id": t1.id}
    preview = client.post(
        "/api/ai/tools/execute",
        json={"tool_name": "create_operational_flag", "arguments": args},
        headers=h1,
    )
    assert preview.status_code == 200
    pdata = preview.json()
    assert pdata["requires_confirmation"] is True
    assert pdata["confirmation_token"]

    confirmed = client.post(
        "/api/ai/tools/execute",
        json={"tool_name": "create_operational_flag", "arguments": args, "confirmation_token": pdata["confirmation_token"]},
        headers=h1,
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["status"] == "executed"

    replay = client.post(
        "/api/ai/tools/execute",
        json={"tool_name": "create_operational_flag", "arguments": args, "confirmation_token": pdata["confirmation_token"]},
        headers=h1,
    )
    assert replay.status_code == 403


def test_mock_llm_blocked_in_staging_and_when_flag_disabled(monkeypatch):
    llm = LLMClient(provider="mock")

    monkeypatch.setattr(settings, "ENV", "staging")
    with pytest.raises(LLMProviderError):
        asyncio.run(llm.generate_response([{"role": "user", "content": "hi"}]))

    monkeypatch.setattr(settings, "ENV", "development")
    monkeypatch.setattr(settings, "AI_ALLOW_MOCK_PROVIDER", False)
    with pytest.raises(LLMProviderError):
        asyncio.run(llm.generate_response([{"role": "user", "content": "hi"}]))


def test_unconfigured_email_and_whatsapp_report_simulated_failure(monkeypatch):
    monkeypatch.setattr(email_channel, "enabled", False)
    e_res = asyncio.run(email_channel.send_email_async("test@example.com", "Test"))
    assert e_res["success"] is False
    assert e_res["status"] == "simulated"
    assert e_res["is_mock"] is True
    assert e_res["message_id"] is None

    monkeypatch.setattr(whatsapp_channel, "token", "")
    w_res = asyncio.run(whatsapp_channel.send_text("+919800000001", "Hello"))
    assert w_res["success"] is False
    assert w_res["status"] == "simulated"
    assert w_res["is_mock"] is True
    assert w_res["message_id"] is None
