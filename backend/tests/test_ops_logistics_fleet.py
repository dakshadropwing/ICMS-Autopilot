"""Comprehensive unit & integration tests for FleetService and executive tools."""
import datetime
import uuid
import pytest

from app.ai.tools.ops_logistics_tools import (
    list_pickup_executives_status,
    toggle_pickup_executive_status,
)
from app.models.audit_log import AuditLog
from app.models.hub import Hub
from app.models.refresh_token import RefreshToken
from app.models.shipment import Shipment
from app.models.tenant import Tenant
from app.models.user import User
from app.models.user_session import UserSession
from app.services import audit_service, fleet_service
from app.services.fleet_service import FleetServiceError
from app.core.security import get_password_hash


@pytest.fixture(autouse=True)
def _cleanup_ops_fleet_test_entities(db):
    created_before = {
        "user_max": db.query(User.id).order_by(User.id.desc()).first(),
        "hub_max": db.query(Hub.id).order_by(Hub.id.desc()).first(),
    }
    yield
    max_uid = created_before["user_max"][0] if created_before["user_max"] else 0
    max_hid = created_before["hub_max"][0] if created_before["hub_max"] else 0
    db.query(User).filter(
        User.id > max_uid, User.role.in_(("pickup_executive", "driver"))
    ).update({"is_active": False, "is_on_duty": False}, synchronize_session=False)
    db.query(Hub).filter(Hub.id > max_hid).update({"is_active": False}, synchronize_session=False)
    db.commit()


def _create_user(
    db,
    *,
    role: str,
    tenant_id: int = 1,
    is_active: bool = True,
    is_on_duty: bool = True,
    hub_id: int = None,
    full_name: str = None,
) -> User:
    u = User(
        tenant_id=tenant_id,
        email=f"{role}-{uuid.uuid4().hex[:8]}@example.com",
        hashed_password=get_password_hash("StrongPass!123"),
        full_name=full_name or f"User {role}",
        phone=f"+9198{uuid.uuid4().int % 100000000:08d}",
        role=role,
        is_active=is_active,
        is_on_duty=is_on_duty,
        is_verified=True,
        hub_id=hub_id,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


def _create_open_pickup(db, *, rider_id: int, customer_id: int, tenant_id: int = 1, hub_id: int = None) -> Shipment:
    s = Shipment(
        tenant_id=tenant_id,
        booking_number=f"BK-FLT-{uuid.uuid4().hex[:8]}",
        customer_id=customer_id,
        assigned_rider_id=rider_id,
        hub_id=hub_id,
        sender_name="Sender Co",
        sender_phone="+919876543210",
        sender_address="12 MG Road",
        sender_city="Chennai",
        sender_pincode="600001",
        receiver_name="John Smith",
        receiver_country="United States",
        actual_weight=2.0,
        total_price=2500.0,
        base_price=1500.0,
        status="pickup_assigned",
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def test_list_executives_filters_active_inactive_hub_and_on_duty(db, make_hub):
    hub_a = make_hub(name=f"Hub A {uuid.uuid4().hex[:4]}")
    hub_b = make_hub(name=f"Hub B {uuid.uuid4().hex[:4]}")

    ex_active_on = _create_user(db, role="pickup_executive", hub_id=hub_a.id, is_active=True, is_on_duty=True)
    ex_active_off = _create_user(db, role="driver", hub_id=hub_a.id, is_active=True, is_on_duty=False)
    ex_inactive = _create_user(db, role="pickup_executive", hub_id=hub_b.id, is_active=False, is_on_duty=False)
    ops_non_exec = _create_user(db, role="operations", hub_id=hub_a.id, is_active=True, is_on_duty=True)

    active_ids = {x["id"] for x in fleet_service.list_executives(db, tenant_id=1, is_active=True)}
    assert ex_active_on.id in active_ids
    assert ex_active_off.id in active_ids
    assert ex_inactive.id not in active_ids
    assert ops_non_exec.id not in active_ids

    inactive_ids = {x["id"] for x in fleet_service.list_executives(db, tenant_id=1, is_active=False)}
    assert ex_inactive.id in inactive_ids
    assert ex_active_on.id not in inactive_ids

    hub_a_ids = {x["id"] for x in fleet_service.list_executives(db, tenant_id=1, hub_id=hub_a.id)}
    assert {ex_active_on.id, ex_active_off.id}.issubset(hub_a_ids)
    assert ex_inactive.id not in hub_a_ids

    on_duty_ids = {x["id"] for x in fleet_service.list_executives(db, tenant_id=1, is_on_duty=True, hub_id=hub_a.id)}
    assert ex_active_on.id in on_duty_ids
    assert ex_active_off.id not in on_duty_ids

    # Ensure sensitive fields are never returned
    for row in fleet_service.list_executives(db, tenant_id=1):
        assert "hashed_password" not in row
        assert "mfa_secret" not in row


def test_activate_and_deactivate_eligible_executive_with_session_revocation_and_audit(db):
    admin = _create_user(db, role="admin")
    exec_user = _create_user(db, role="pickup_executive", is_active=False, is_on_duty=False)

    # 1. Activate via fleet_service
    act_res = fleet_service.set_executive_active_status(
        db,
        actor=admin,
        tenant_id=1,
        executive_id=exec_user.id,
        is_active=True,
        is_on_duty=True,
        reason="Shift start",
    )
    assert act_res["is_active"] is True
    assert act_res["is_on_duty"] is True

    # Seed active session & refresh token for the executive
    sid = str(uuid.uuid4())
    sess = UserSession(
        id=sid,
        user_id=exec_user.id,
        tenant_id=1,
        expires_at=datetime.datetime.utcnow() + datetime.timedelta(days=1),
    )
    rtok = RefreshToken(
        user_id=exec_user.id,
        token_hash=uuid.uuid4().hex,
        expires_at=datetime.datetime.utcnow() + datetime.timedelta(days=1),
        session_id=sid,
    )
    orphan_tok = RefreshToken(
        user_id=exec_user.id,
        token_hash=uuid.uuid4().hex,
        expires_at=datetime.datetime.utcnow() + datetime.timedelta(days=1),
        session_id=None,
    )
    db.add_all([sess, rtok, orphan_tok])
    db.commit()

    # 2. Deactivate via fleet_service
    deact_res = fleet_service.set_executive_active_status(
        db,
        actor=admin,
        tenant_id=1,
        executive_id=exec_user.id,
        is_active=False,
        reason="Shift end",
    )
    assert deact_res["is_active"] is False
    assert deact_res["is_on_duty"] is False
    assert deact_res["revoked_sessions_count"] >= 2

    db.refresh(sess)
    db.refresh(rtok)
    db.refresh(orphan_tok)
    assert sess.revoked_at is not None
    assert rtok.revoked_at is not None
    assert orphan_tok.revoked_at is not None

    audit = (
        db.query(AuditLog)
        .filter(
            AuditLog.entity_type == "user",
            AuditLog.entity_id == str(exec_user.id),
            AuditLog.action == "executive.deactivate",
        )
        .first()
    )
    assert audit is not None
    assert audit.actor_id == admin.id


def test_reject_modifying_non_executive_roles_and_unauthorized_callers(db):
    superadmin = _create_user(db, role="superadmin")
    admin_target = _create_user(db, role="admin")
    super_target = _create_user(db, role="superadmin")
    finance_target = _create_user(db, role="finance")
    exec_target = _create_user(db, role="pickup_executive")

    for protected in (admin_target, super_target, finance_target):
        with pytest.raises(FleetServiceError) as exc:
            fleet_service.set_executive_active_status(
                db,
                actor=superadmin,
                tenant_id=1,
                executive_id=protected.id,
                is_active=False,
            )
        assert exc.value.status_code == 403

    for unauth_role in ("customer", "finance", "crm", "pickup_executive", "driver"):
        caller = _create_user(db, role=unauth_role)
        with pytest.raises(FleetServiceError) as exc:
            fleet_service.set_executive_active_status(
                db,
                actor=caller,
                tenant_id=1,
                executive_id=exec_target.id,
                is_active=False,
            )
        assert exc.value.status_code == 403


def test_reject_cross_tenant_executive_id(db):
    other_tenant = Tenant(
        company_name="Other Express",
        slug=f"other-{uuid.uuid4().hex[:6]}",
        status="active",
        is_active=True,
    )
    db.add(other_tenant)
    db.commit()
    db.refresh(other_tenant)

    admin_t1 = _create_user(db, role="admin", tenant_id=1)
    exec_t2 = _create_user(db, role="pickup_executive", tenant_id=other_tenant.id)

    with pytest.raises(FleetServiceError) as exc:
        fleet_service.set_executive_active_status(
            db,
            actor=admin_t1,
            tenant_id=1,
            executive_id=exec_t2.id,
            is_active=False,
        )
    assert exc.value.status_code == 404


def test_open_pickup_detection_requires_resolution_and_supports_reassignment(db):
    admin = _create_user(db, role="admin")
    cust = _create_user(db, role="customer")
    exec_old = _create_user(db, role="pickup_executive", is_active=True, is_on_duty=True, full_name="Old Rider")
    exec_new = _create_user(db, role="pickup_executive", is_active=True, is_on_duty=True, full_name="New Rider")

    pickup_1 = _create_open_pickup(db, rider_id=exec_old.id, customer_id=cust.id)
    pickup_2 = _create_open_pickup(db, rider_id=exec_old.id, customer_id=cust.id)

    # Preview detects both jobs non-mutating
    preview = fleet_service.preview_executive_status_change(
        db, actor=admin, tenant_id=1, executive_id=exec_old.id, is_active=False
    )
    assert preview["open_pickups_count"] == 2
    assert preview["requires_impact_resolution"] is True
    assert "2 active pickup" in preview["impact_warning"]

    # Executing without resolution fails with 409
    with pytest.raises(FleetServiceError) as exc:
        fleet_service.set_executive_active_status(
            db, actor=admin, tenant_id=1, executive_id=exec_old.id, is_active=False
        )
    assert exc.value.status_code == 409
    db.refresh(exec_old)
    assert exec_old.is_active is True

    # Approved reassignment moves shipments atomically & deactivates exec_old
    res = fleet_service.set_executive_active_status(
        db,
        actor=admin,
        tenant_id=1,
        executive_id=exec_old.id,
        is_active=False,
        resolution="reassign",
        reassign_to_executive_id=exec_new.id,
        reason="Executive on medical leave",
    )
    assert res["is_active"] is False
    assert res["impact_summary"]["resolution"] == "reassign"
    assert res["impact_summary"]["affected_shipments"] == 2

    db.refresh(pickup_1)
    db.refresh(pickup_2)
    assert pickup_1.assigned_rider_id == exec_new.id
    assert pickup_2.assigned_rider_id == exec_new.id


def test_transaction_rollback_when_audit_recording_fails(db, monkeypatch):
    admin = _create_user(db, role="admin")
    cust = _create_user(db, role="customer")
    exec_user = _create_user(db, role="pickup_executive", is_active=True, is_on_duty=True)
    pickup = _create_open_pickup(db, rider_id=exec_user.id, customer_id=cust.id)

    def _boom(*args, **kwargs):
        raise RuntimeError("Simulated audit DB write failure")

    monkeypatch.setattr(audit_service, "record", _boom)

    with pytest.raises(RuntimeError, match="Simulated audit DB write failure"):
        fleet_service.set_executive_active_status(
            db,
            actor=admin,
            tenant_id=1,
            executive_id=exec_user.id,
            is_active=False,
            resolution="unassign",
        )

    db.expire_all()
    reloaded_exec = db.query(User).filter(User.id == exec_user.id).first()
    reloaded_pickup = db.query(Shipment).filter(Shipment.id == pickup.id).first()
    assert reloaded_exec.is_active is True
    assert reloaded_exec.is_on_duty is True
    assert reloaded_pickup.assigned_rider_id == exec_user.id


def test_fleet_ai_tools_and_admin_patch_regression(client, make_user, db):
    ops = _create_user(db, role="operations")
    admin = make_user(role="admin")
    exec_user = _create_user(db, role="pickup_executive", is_active=True, is_on_duty=True)

    # AI list tool
    listed = list_pickup_executives_status(tenant_id=1, actor_user_id=ops.id, is_active=True)
    assert listed["success"] is True
    assert any(e["id"] == exec_user.id for e in listed["executives"])

    # AI toggle preview -> confirmed execution
    prev = toggle_pickup_executive_status(
        executive_id=exec_user.id,
        is_active=False,
        tenant_id=1,
        actor_user_id=ops.id,
        confirm=False,
        session_id="sess-1",
    )
    assert prev["success"] is True
    assert prev["mode"] == "preview"

    # Without confirmation record must reject
    denied = toggle_pickup_executive_status(
        executive_id=exec_user.id,
        is_active=False,
        tenant_id=1,
        actor_user_id=ops.id,
        confirm=True,
        confirmation_record=None,
        session_id="sess-1",
    )
    assert denied["success"] is False

    done = toggle_pickup_executive_status(
        executive_id=exec_user.id,
        is_active=False,
        tenant_id=1,
        actor_user_id=ops.id,
        confirm=True,
        confirmation_record=prev["confirmation_record"],
        session_id="sess-1",
    )
    assert done["success"] is True
    assert done["is_active"] is False

    # Existing PATCH /api/admin/users/{user_id} reactivates smoothly via shared service
    patch_res = client.patch(
        f"/api/admin/users/{exec_user.id}",
        headers=admin["headers"],
        json={"is_active": True, "is_on_duty": True},
    )
    assert patch_res.status_code == 200, patch_res.text
    assert patch_res.json()["is_active"] is True
    assert patch_res.json()["is_on_duty"] is True
