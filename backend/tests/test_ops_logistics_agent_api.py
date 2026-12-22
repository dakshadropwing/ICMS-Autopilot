"""End-to-end API & orchestrator tests for Operations & Logistics Agent (Phase 2)."""
import datetime
import json
import uuid
import pytest

from app.ai.llm_client import LLMProviderError, LLMResponse, llm_client
from app.core.security import get_password_hash
from app.models.audit_log import AuditLog
from app.models.hub import Hub
from app.models.kyc import KYCDocument
from app.models.shipment import Shipment
from app.models.tenant import TenantFeature
from app.models.user import User
from app.models.user_session import UserSession
from app.services import day_end_service


def _set_feature(db, key: str, enabled: bool) -> None:
    row = (
        db.query(TenantFeature)
        .filter(TenantFeature.tenant_id == 1, TenantFeature.feature_key == key)
        .first()
    )
    if not row:
        db.add(TenantFeature(tenant_id=1, feature_key=key, is_enabled=enabled))
    else:
        row.is_enabled = enabled
    db.commit()


def _mock_llm(monkeypatch, responses=None, raise_error: bool = False):
    idx = {"i": 0}

    async def _fake(*args, **kwargs):
        if raise_error:
            raise LLMProviderError("openrouter", "simulated outage")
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
        "intent": "unclear",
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
def _enable_ai_ops_and_cleanup(db):
    user_max = db.query(User.id).order_by(User.id.desc()).first()
    hub_max = db.query(Hub.id).order_by(Hub.id.desc()).first()
    _set_feature(db, "ai_agent", True)
    _set_feature(db, "ai_ops_copilot", True)
    _set_feature(db, "ai_command_center", True)
    yield
    max_uid = user_max[0] if user_max else 0
    max_hid = hub_max[0] if hub_max else 0
    db.query(User).filter(
        User.id > max_uid, User.role.in_(("pickup_executive", "driver"))
    ).update({"is_active": False, "is_on_duty": False}, synchronize_session=False)
    db.query(Hub).filter(Hub.id > max_hid).update({"is_active": False}, synchronize_session=False)
    db.commit()


def test_auth_rbac_and_plugin_gating(client, make_user, db, monkeypatch):
    # Unauthenticated rejected
    assert client.post("/api/ai/ops-logistics/message", json={"message": "hello"}).status_code in (401, 403)
    assert client.get("/api/ai/ops-logistics/capabilities").status_code in (401, 403)

    # Disallowed roles rejected
    for denied_role in ("customer", "pickup_executive", "driver", "finance", "crm", "marketing"):
        u = make_user(role=denied_role)
        r = client.post(
            "/api/ai/ops-logistics/message",
            json={"message": "list executives"},
            headers=u["headers"],
        )
        assert r.status_code == 403, f"Role {denied_role} unexpectedly allowed"

    # Allowed roles succeed
    _mock_llm(monkeypatch, _ext(intent="help"))
    for ok_role in ("operations", "hub_manager", "admin", "superadmin"):
        u = make_user(role=ok_role)
        cap = client.get("/api/ai/ops-logistics/capabilities", headers=u["headers"])
        assert cap.status_code == 200
        assert cap.json()["booking_enabled"] is True
        res = client.post(
            "/api/ai/ops-logistics/message",
            json={"message": "what can you do?"},
            headers=u["headers"],
        )
        assert res.status_code == 200

    # Plugin gate OFF blocks endpoints cleanly
    ops = make_user(role="operations")
    _set_feature(db, "ai_ops_copilot", False)
    blocked = client.post(
        "/api/ai/ops-logistics/message",
        json={"message": "list executives"},
        headers=ops["headers"],
    )
    assert blocked.status_code == 403

    _set_feature(db, "ai_ops_copilot", True)
    _set_feature(db, "ai_agent", False)
    blocked_parent = client.post(
        "/api/ai/ops-logistics/message",
        json={"message": "list executives"},
        headers=ops["headers"],
    )
    assert blocked_parent.status_code == 403


def test_staff_booking_multiturn_confirmation_and_ambiguous_guard(client, make_user, make_hub, db, monkeypatch):
    ops = make_user(role="operations")
    hub = make_hub(name=f"Hub API {uuid.uuid4().hex[:4]}")
    hub.pincode = "600032"
    db.commit()

    rider = User(
        tenant_id=1,
        email=f"rider-api-{uuid.uuid4().hex[:6]}@example.com",
        hashed_password=get_password_hash("StrongPass!123"),
        full_name="Aravind Rider",
        phone="+919840077788",
        role="pickup_executive",
        hub_id=hub.id,
        is_active=True,
        is_on_duty=True,
        is_verified=True,
    )
    cust = User(
        tenant_id=1,
        email=f"cust-bk-{uuid.uuid4().hex[:6]}@example.com",
        hashed_password=get_password_hash("StrongPass!123"),
        full_name="Meena Garments",
        phone="+919840066677",
        role="customer",
        is_active=True,
        is_verified=True,
        is_credit_approved=True,
        credit_limit=100000.0,
        credit_used=0.0,
    )
    db.add_all([rider, cust])
    db.commit()
    db.refresh(cust)
    db.add(KYCDocument(user_id=cust.id, doc_type="pan", file_url="/uploads/k.png", status="approved"))
    db.commit()

    sid = f"ops-bk-{uuid.uuid4().hex[:8]}"
    _mock_llm(
        monkeypatch,
        [
            # Turn 1: partial booking -> missing receiver + package
            _ext(
                intent="ops_booking",
                customer_query=cust.email,
                sender={
                    "name": "Meena Garments",
                    "phone": "+919840066677",
                    "address": "42 Mount Road, Guindy",
                    "city": "Chennai",
                    "state": "Tamil Nadu",
                    "pincode": "600032",
                },
            ),
            # Turn 2: complete missing details -> triggers quote & needs_confirmation preview
            _ext(
                intent="ops_booking",
                receiver={
                    "name": "Alice Walker",
                    "phone": "+12025550199",
                    "address": "350 Fifth Ave",
                    "city": "New York",
                    "state": "NY",
                    "pincode": "10118",
                    "country": "United States",
                },
                weight_kg=2.0,
                package_description="Silk Scarves",
                payment_mode="approved_credit",
                auto_assign_pickup=True,
            ),
            # Turn 3: ambiguous reply must NOT create shipment
            _ext(intent="ops_booking", confirmation_intent="confirm"),
            # Turn 4: explicit confirm executes real booking
            _ext(intent="ops_booking", confirmation_intent="confirm"),
        ],
    )

    r1 = client.post(
        "/api/ai/ops-logistics/message",
        json={"message": f"Book for {cust.email} from 42 Mount Road Chennai 600032", "session_id": sid},
        headers=ops["headers"],
    )
    assert r1.status_code == 200
    assert r1.json()["status"] == "needs_more_info"
    assert "receiver.country" in r1.json()["missing_fields"]

    r2 = client.post(
        "/api/ai/ops-logistics/message",
        json={"message": "Send 2kg Silk Scarves to Alice Walker NY 10118 USA on credit", "session_id": sid},
        headers=ops["headers"],
    )
    assert r2.status_code == 200
    b2 = r2.json()
    assert b2["status"] == "needs_confirmation"
    assert b2["pending_confirmation"] is True
    assert b2["preview"]["quote"]["total_price"] > 0

    # Ambiguous reply keeps confirmation pending
    r3 = client.post(
        "/api/ai/ops-logistics/message",
        json={"message": "maybe wait let me think?", "session_id": sid},
        headers=ops["headers"],
    )
    assert r3.status_code == 200
    assert r3.json()["status"] == "needs_confirmation"
    assert db.query(Shipment).filter(Shipment.customer_id == cust.id).count() == 0

    # Explicit confirmation books real shipment & assigns rider
    r4 = client.post(
        "/api/ai/ops-logistics/message",
        json={"message": "Yes, confirm", "session_id": sid},
        headers=ops["headers"],
    )
    assert r4.status_code == 200
    b4 = r4.json()
    assert b4["status"] == "action_taken"
    assert b4["action_result"]["booking_number"]
    assert b4["action_result"]["assigned_rider_id"] == rider.id
    assert db.query(Shipment).filter(Shipment.customer_id == cust.id).count() == 1


def test_executive_management_impact_reassignment_and_session_revocation(client, make_user, db, monkeypatch):
    hub_mgr = make_user(role="hub_manager")
    ex_old = User(
        tenant_id=1,
        email=f"ex-old-{uuid.uuid4().hex[:6]}@example.com",
        hashed_password=get_password_hash("StrongPass!123"),
        full_name="Suresh Rider",
        phone="+919840033311",
        role="pickup_executive",
        is_active=True,
        is_on_duty=True,
        is_verified=True,
    )
    ex_new = User(
        tenant_id=1,
        email=f"ex-new-{uuid.uuid4().hex[:6]}@example.com",
        hashed_password=get_password_hash("StrongPass!123"),
        full_name="Deepak Rider",
        phone="+919840033322",
        role="pickup_executive",
        is_active=True,
        is_on_duty=True,
        is_verified=True,
    )
    cust = make_user(role="customer")
    db.add_all([ex_old, ex_new])
    db.commit()
    db.refresh(ex_old)
    db.refresh(ex_new)

    sess = UserSession(
        id=str(uuid.uuid4()),
        user_id=ex_old.id,
        tenant_id=1,
        expires_at=datetime.datetime.utcnow() + datetime.timedelta(days=1),
    )
    job = Shipment(
        tenant_id=1,
        booking_number=f"BK-EX-{uuid.uuid4().hex[:6]}",
        customer_id=cust["user_id"],
        assigned_rider_id=ex_old.id,
        sender_name="S",
        receiver_name="R",
        receiver_country="United States",
        actual_weight=1.0,
        status="pickup_assigned",
    )
    db.add_all([sess, job])
    db.commit()

    sid = f"ops-flt-{uuid.uuid4().hex[:8]}"
    _mock_llm(
        monkeypatch,
        [
            _ext(intent="toggle_executive", executive_query="Suresh Rider", executive_action="deactivate"),
            _ext(intent="toggle_executive", deactivation_resolution="reassign", reassign_to_query=str(ex_new.id)),
            _ext(intent="toggle_executive", confirmation_intent="confirm"),
        ],
    )

    r1 = client.post(
        "/api/ai/ops-logistics/message",
        json={"message": "deactivate Suresh Rider", "session_id": sid},
        headers=hub_mgr["headers"],
    )
    assert r1.status_code == 200
    assert r1.json()["status"] == "needs_more_info"
    assert r1.json()["preview"]["open_pickups_count"] == 1

    r2 = client.post(
        "/api/ai/ops-logistics/message",
        json={"message": f"reassign to {ex_new.id}", "session_id": sid},
        headers=hub_mgr["headers"],
    )
    assert r2.status_code == 200
    assert r2.json()["status"] == "needs_confirmation"

    r3 = client.post(
        "/api/ai/ops-logistics/message",
        json={"message": "Yes, confirm", "session_id": sid},
        headers=hub_mgr["headers"],
    )
    assert r3.status_code == 200
    assert r3.json()["status"] == "action_taken"
    assert r3.json()["action_result"]["is_active"] is False

    db.refresh(ex_old)
    db.refresh(sess)
    db.refresh(job)
    assert ex_old.is_active is False
    assert ex_old.is_on_duty is False
    assert sess.revoked_at is not None
    assert job.assigned_rider_id == ex_new.id


def test_day_end_report_closure_admin_ai_bridge_and_history_isolation(client, make_user, db, monkeypatch):
    admin = make_user(role="admin")
    ops = make_user(role="operations")
    fin = make_user(role="finance")

    target_day = (day_end_service.get_ist_today() - datetime.timedelta(days=6)).isoformat()
    sid = f"ops-eod-{uuid.uuid4().hex[:8]}"
    _mock_llm(
        monkeypatch,
        [
            _ext(intent="day_end_report", report_date=target_day, include_history=True),
            _ext(intent="close_day_end", report_date=target_day, notes="Ops agent close"),
            _ext(intent="close_day_end", confirmation_intent="confirm"),
        ],
    )

    # Admin AI bridge check: unauthorized finance role denied, ops allowed
    denied_bridge = client.post(
        "/api/admin-ai/chat",
        json={"message": f"day end report for {target_day}", "agent_mode": "ops_logistics"},
        headers=fin["headers"],
    )
    assert denied_bridge.status_code == 200
    assert denied_bridge.json()["status"] == "forbidden"

    r1 = client.post(
        "/api/admin-ai/chat",
        json={"message": f"show day-end report for {target_day}", "session_id": sid, "agent_mode": "ops_logistics"},
        headers=admin["headers"],
    )
    assert r1.status_code == 200
    assert r1.json()["status"] == "ok"
    assert target_day in r1.json()["reply"]

    # Close EOD preview + confirm via direct /api/ai/ops-logistics/message
    r2 = client.post(
        "/api/ai/ops-logistics/message",
        json={"message": f"close day end for {target_day}", "session_id": sid},
        headers=admin["headers"],
    )
    assert r2.status_code == 200
    assert r2.json()["status"] == "needs_confirmation"

    r3 = client.post(
        "/api/ai/ops-logistics/message",
        json={"message": "Yes, confirm", "session_id": sid},
        headers=admin["headers"],
    )
    assert r3.status_code == 200
    assert r3.json()["status"] == "action_taken"
    assert (
        db.query(AuditLog)
        .filter(
            AuditLog.tenant_id == 1,
            AuditLog.action == "EOD_DAY_END_CLOSED",
            AuditLog.entity_id == target_day,
        )
        .first()
        is not None
    )

    # Conversation history owner-isolated
    hist_admin = client.get("/api/ai/ops-logistics/history", headers=admin["headers"])
    assert hist_admin.status_code == 200
    assert any(c["session_id"] == sid for c in hist_admin.json())

    # Ops user cannot view Admin's conversation
    stolen = client.get(f"/api/ai/ops-logistics/conversations/{sid}", headers=ops["headers"])
    assert stolen.status_code == 404

    # Provider outage surfaces clean unavailable response without mock fallback
    _mock_llm(monkeypatch, raise_error=True)
    down = client.post(
        "/api/ai/ops-logistics/message",
        json={"message": "list executives"},
        headers=ops["headers"],
    )
    assert down.status_code == 200
    assert down.json()["status"] == "unavailable"
