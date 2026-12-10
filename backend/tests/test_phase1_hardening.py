"""Phase 1 Core AI Wiring, Auth, Multi-Tenant Isolation & Single-Leader Scheduler Tests."""
import asyncio
import base64
import hashlib
import hmac
import json
import os
import tempfile
import uuid

from app.ai.agents.sales_agent import sales_agent
from app.ai.governance.escalation import escalation_manager
from app.ai.tools.document_tools import validate_shipment_document
from app.core import redis_state
from app.core.celery_app import celery_app
from app.core.config import settings
from app.core.file_access import verify_file_token
from app.core.scheduler import _run_with_leader_lock, start_scheduler, stop_scheduler
from app.core.security import get_password_hash
from app.models.shipment import Shipment
from app.models.tenant import Plan, Tenant, TenantFeature, TenantSubscription
from app.models.user import User


def _make_tenant_admin(db, *, ai_enabled: bool):
    tag = uuid.uuid4().hex[:8]
    plan = Plan(
        name=f"P1 Plan {tag}",
        code=f"p1-plan-{tag}",
        price_monthly=1000.0,
        price_annual=10000.0,
        features="{}",
        is_active=True,
    )
    db.add(plan)
    db.commit()
    db.refresh(plan)

    tenant = Tenant(
        slug=f"p1-{tag}",
        company_name=f"P1 Express {tag}",
        phone="+914422223333",
        plan_id=plan.id,
        is_active=True,
        status="active",
    )
    db.add(tenant)
    db.commit()
    db.refresh(tenant)

    sub = TenantSubscription(tenant_id=tenant.id, plan_id=plan.id, status="active")
    feat = TenantFeature(tenant_id=tenant.id, feature_key="ai_agent", is_enabled=ai_enabled)
    db.add(sub)
    db.add(feat)

    admin = User(
        tenant_id=tenant.id,
        email=f"p1-admin-{tag}@uniex.in",
        hashed_password=get_password_hash("Password123!"),
        full_name="P1 Tenant Admin",
        role="admin",
        is_active=True,
        is_verified=True,
    )
    db.add(admin)
    db.commit()
    db.refresh(admin)
    return tenant, admin


def _auth_headers(client, email: str, tenant_id: int) -> dict:
    res = client.post("/api/auth/login", json={"email": email, "password": "Password123!"})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}", "X-Tenant-ID": str(tenant_id)}


def test_automations_router_gated_by_ai_agent_flag(client, db):
    t_off, a_off = _make_tenant_admin(db, ai_enabled=False)
    h_off = _auth_headers(client, a_off.email, t_off.id)

    r_sweep = client.post("/api/automations/sweep/payments", headers=h_off)
    assert r_sweep.status_code == 403, r_sweep.text
    assert "ai_agent" in r_sweep.text

    r_trig = client.post(
        "/api/automations/trigger",
        json={"event_type": "quote_created", "payload": {}},
        headers=h_off,
    )
    assert r_trig.status_code == 403, r_trig.text

    t_on, a_on = _make_tenant_admin(db, ai_enabled=True)
    h_on = _auth_headers(client, a_on.email, t_on.id)
    r_ok = client.post("/api/automations/sweep/payments", headers=h_on)
    assert r_ok.status_code == 200, r_ok.text


def test_voice_webhook_requires_valid_twilio_signature(client, db, monkeypatch):
    t, _ = _make_tenant_admin(db, ai_enabled=False)

    monkeypatch.setattr(settings, "TWILIO_AUTH_TOKEN", "")
    r_unconfigured = client.post("/api/webhooks/voice", data={"From": "+919800000001", "Digits": "0"})
    assert r_unconfigured.status_code == 503

    token = "twilio_test_secret_123"
    monkeypatch.setattr(settings, "TWILIO_AUTH_TOKEN", token)
    r_missing_sig = client.post("/api/webhooks/voice", data={"From": "+919800000001", "Digits": "0"})
    assert r_missing_sig.status_code == 403

    params = {"Digits": "0", "From": "+919800000001", "tenant_id": str(t.id)}
    url = "http://testserver/api/webhooks/voice"
    payload = url + "".join(f"{k}{params[k]}" for k in sorted(params.keys()))
    sig = base64.b64encode(hmac.new(token.encode("utf-8"), payload.encode("utf-8"), hashlib.sha1).digest()).decode("ascii")

    r_ok = client.post("/api/webhooks/voice", data=params, headers={"X-Twilio-Signature": sig})
    assert r_ok.status_code == 200, r_ok.text
    assert "+914422223333" in r_ok.text


def test_razorpay_webhook_rejects_mismatched_order_id(client, db, monkeypatch):
    t, u = _make_tenant_admin(db, ai_enabled=True)
    ship = Shipment(
        tenant_id=t.id,
        customer_id=u.id,
        booking_number=f"ICMS-RZP-{uuid.uuid4().hex[:6]}",
        status="booked",
        payment_status="pending",
        razorpay_order_id="order_expected_123",
        sender_name="Sender",
        sender_phone="+919800000001",
        receiver_name="Receiver",
        receiver_phone="+12125550199",
        receiver_address="1 Main St",
        receiver_country="United States",
        actual_weight=1.5,
    )
    db.add(ship)
    db.commit()

    secret = "rzp_secret_phase1"
    monkeypatch.setattr(settings, "RAZORPAY_WEBHOOK_SECRET", secret)
    body = json.dumps({
        "event": "payment.captured",
        "payload": {
            "payment": {
                "entity": {
                    "id": "pay_wrong_order",
                    "order_id": "order_wrong_999",
                    "amount": 50000,
                    "method": "upi",
                    "notes": {"booking_number": ship.booking_number},
                }
            }
        },
    }).encode("utf-8")
    sig = hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()

    res = client.post("/api/webhooks/razorpay", content=body, headers={"X-Razorpay-Signature": sig})
    assert res.status_code == 400
    assert "mismatch" in res.text.lower()


def test_scheduler_leader_lock_and_celery_tasks(monkeypatch):
    redis_state.reset_redis_state()
    monkeypatch.setattr(settings, "REDIS_URL", "redis://localhost:6379/0")

    calls = []
    assert _run_with_leader_lock("test_job_p1", 60, lambda: calls.append("worker1") or "ok") == "ok"
    assert _run_with_leader_lock("test_job_p1", 60, lambda: calls.append("worker2") or "ok") is None
    assert calls == ["worker1"]

    stop_scheduler()
    monkeypatch.setattr(settings, "ENABLE_IN_PROCESS_SCHEDULER", False)
    start_scheduler()
    from app.core import scheduler as sched_mod
    assert sched_mod._scheduler is None

    celery_app.loader.import_default_modules()
    for task_name in (
        "operations.unassigned_shipment_scan",
        "marketing.campaign_dispatch",
        "retention.daily_assessment",
        "ai.stale_conversation_reclaim",
    ):
        assert task_name in celery_app.tasks


def test_document_tool_tenant_isolation_and_signed_tokens(db, monkeypatch):
    t1, u1 = _make_tenant_admin(db, ai_enabled=True)
    t2, _ = _make_tenant_admin(db, ai_enabled=True)
    ship2 = Shipment(
        tenant_id=t2.id,
        customer_id=u1.id,
        booking_number=f"ICMS-DOC-{uuid.uuid4().hex[:6]}",
        status="booked",
        sender_name="T2 Sender",
        sender_phone="+919800000002",
        receiver_name="T2 Recv",
        receiver_phone="+12125550199",
        receiver_address="2 Main St",
        receiver_country="United States",
        actual_weight=2.0,
    )
    db.add(ship2)
    db.commit()

    denied = validate_shipment_document(
        file_bytes=b"%PDF-1.4 invoice",
        booking_number=ship2.booking_number,
        tenant_id=t1.id,
        db=db,
    )
    assert denied.success is False
    assert "cross-tenant" in (denied.error or "").lower()

    traversal = validate_shipment_document(
        stored_relative_path="../secret.pdf",
        tenant_id=t1.id,
    )
    assert traversal.success is False
    assert "unsafe" in (traversal.error or "").lower()

    with tempfile.TemporaryDirectory() as tmpdir:
        monkeypatch.setattr(settings, "UPLOAD_DIR", tmpdir)
        sub_dir = os.path.join(tmpdir, "shipments")
        os.makedirs(sub_dir, exist_ok=True)
        rel = "shipments/invoice.txt"
        with open(os.path.join(tmpdir, rel), "wb") as fh:
            fh.write(b"Commercial Invoice Value USD 100")

        ok = validate_shipment_document(
            stored_relative_path=rel,
            filename="invoice.txt",
            tenant_id=t1.id,
            user_id=u1.id,
        )
        assert ok.success is True
        token = ok.data.get("signed_file_token")
        assert token
        claims = verify_file_token(token)
        assert claims["tenant_id"] == t1.id
        assert claims["path"] == rel


def test_escalation_tenant_isolation_and_sales_agent_facade(client, db):
    t1, a1 = _make_tenant_admin(db, ai_enabled=True)
    t2, a2 = _make_tenant_admin(db, ai_enabled=True)
    h1 = _auth_headers(client, a1.email, t1.id)
    h2 = _auth_headers(client, a2.email, t2.id)

    t2_ticket = asyncio.run(
        escalation_manager.create_escalation_ticket(
            messages=[{"role": "user", "content": "Speak to manager about damaged package"}],
            tenant_id=t2.id,
        )
    )
    res1 = client.get("/api/ai/escalation/tickets", headers=h1)
    assert res1.status_code == 200
    assert not any(t["ticket_id"] == t2_ticket.ticket_id for t in res1.json()["tickets"])

    res2 = client.get("/api/ai/escalation/tickets", headers=h2)
    assert res2.status_code == 200
    assert any(t["ticket_id"] == t2_ticket.ticket_id for t in res2.json()["tickets"])

    cross_evt = client.post(
        "/api/ai/events",
        json={
            "event_id": "evt-cross-1",
            "event_type": "quote_calculated",
            "entity_id": "QT-1",
            "timestamp": "2026-12-08T12:00:00Z",
            "payload": {"tenant_id": t2.id},
        },
        headers=h1,
    )
    assert cross_evt.status_code == 403

    quote = sales_agent.create_quote_from_lead(
        customer_name="Sales Prospect",
        destination_country="United States",
        actual_weight=2.0,
        tenant_id=t1.id,
        db=db,
    )
    assert quote["success"] is True
