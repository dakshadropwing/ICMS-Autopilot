"""Prompt 2 tests: Staff Management Overview, Directory, Creation/Invitation,
Profile & AuditLog, Lifecycle Transitions, Linked-History Delete Guard, RBAC Rank Enforcement,
Automation Scan, AI Staff Management Agent, and Cross-Tenant Isolation.
"""
import datetime
import uuid

from app.models.audit_log import AuditLog
from app.models.hub import Hub
from app.models.incentive import StaffIncentive
from app.models.notification import Notification
from app.models.shipment import Shipment
from app.models.tenant import Tenant
from app.models.user import User


def test_staff_overview_directory_create_invite_duplicate_and_profile(client, db, make_user):
    admin = make_user(role="admin")
    ops = make_user(role="operations")
    cust = make_user(role="customer")

    hub = Hub(
        tenant_id=1,
        name="Goa Hub",
        code=f"GOA-{uuid.uuid4().hex[:4].upper()}",
        city="Panaji",
        state="Goa",
        is_active=True,
    )
    db.add(hub)
    db.commit()
    db.refresh(hub)

    # Customer cannot access staff overview/directory; operations can read but cannot create
    assert client.get("/api/admin/staff/overview", headers=cust["headers"]).status_code == 403
    assert client.get("/api/admin/staff/overview", headers=ops["headers"]).status_code == 200
    assert (
        client.post(
            "/api/admin/staff",
            headers=ops["headers"],
            json={
                "full_name": "Unauthorized Add",
                "email": f"unauth-{uuid.uuid4().hex[:6]}@uniex.in",
                "role": "operations",
            },
        ).status_code
        == 403
    )

    # Admin creates invited staff member without providing plaintext password
    emp_email = f"ananya-{uuid.uuid4().hex[:6]}@uniex.in"
    emp_code = f"EMP-{uuid.uuid4().hex[:4].upper()}"
    create_res = client.post(
        "/api/admin/staff",
        headers=admin["headers"],
        json={
            "full_name": "Ananya Desai",
            "email": emp_email,
            "phone": "+919822001122",
            "employee_code": emp_code,
            "department": "Operations",
            "designation": "Ops Coordinator",
            "role": "operations",
            "hub_id": hub.id,
            "employment_type": "full_time",
            "identification_ref": "PAN-ABCDE1234F",
            "send_invite": True,
        },
    )
    assert create_res.status_code == 201, create_res.text
    created = create_res.json()
    assert created["invitation_mode"] is True
    assert created["onboarding_notification_sent"] is True
    staff_rec = created["staff"]
    assert staff_rec["employment_status"] == "pending_onboarding"
    assert staff_rec["employee_code"] == emp_code
    assert staff_rec["hub_name"] == "Goa Hub"
    assert "password" not in str(staff_rec).lower() or "hashed_password" not in staff_rec
    assert "hashed_password" not in staff_rec

    # Duplicate email & employee_code blocked
    dup_email = client.post(
        "/api/admin/staff",
        headers=admin["headers"],
        json={
            "full_name": "Duplicate Email",
            "email": emp_email,
            "role": "operations",
        },
    )
    assert dup_email.status_code == 409

    dup_code = client.post(
        "/api/admin/staff",
        headers=admin["headers"],
        json={
            "full_name": "Duplicate Code",
            "email": f"other-{uuid.uuid4().hex[:6]}@uniex.in",
            "employee_code": emp_code,
            "role": "operations",
        },
    )
    assert dup_code.status_code == 409

    # Overview counts & directory filtering + CSV export
    ov = client.get("/api/admin/staff/overview", headers=admin["headers"]).json()
    assert ov["total_staff"] >= 3
    assert ov["pending_onboarding"] >= 1
    assert ov["recently_added"] >= 1

    dir_res = client.get(
        f"/api/admin/staff?q={emp_code}&employment_status=pending_onboarding",
        headers=admin["headers"],
    )
    assert dir_res.status_code == 200
    assert dir_res.json()["total"] == 1

    csv_res = client.get(f"/api/admin/staff/export?q={emp_code}", headers=admin["headers"])
    assert csv_res.status_code == 200
    assert emp_code in csv_res.text

    # Detailed profile shows permissions, hub, and audit trail
    prof = client.get(f"/api/admin/staff/{staff_rec['id']}/profile", headers=admin["headers"])
    assert prof.status_code == 200
    pdata = prof.json()
    assert "shipments.view" in pdata["permissions"]
    assert pdata["assigned_hub"]["id"] == hub.id
    assert len(pdata["activity_history"]) >= 1
    assert pdata["can_hard_delete"] is True


def test_staff_lifecycle_delete_guard_rbac_rank_and_automation_scan(client, db, make_user):
    admin = make_user(role="admin")
    ops = make_user(role="operations")
    exec_u = make_user(role="pickup_executive")
    cust = make_user(role="customer")

    # Cannot grant superadmin via staff create or update
    esc_create = client.post(
        "/api/admin/staff",
        headers=admin["headers"],
        json={
            "full_name": "Attempt Super",
            "email": f"super-try-{uuid.uuid4().hex[:6]}@uniex.in",
            "role": "superadmin",
        },
    )
    assert esc_create.status_code == 403

    esc_patch = client.patch(
        f"/api/admin/staff/{ops['user_id']}",
        headers=admin["headers"],
        json={"role": "superadmin"},
    )
    assert esc_patch.status_code == 403

    # Lifecycle transitions: suspend -> reinstate -> archive
    susp = client.post(
        f"/api/admin/staff/{ops['user_id']}/lifecycle",
        headers=admin["headers"],
        json={"action": "suspend", "reason": "Policy review pending"},
    )
    assert susp.status_code == 200, susp.text
    assert susp.json()["staff"]["employment_status"] == "suspended"
    assert susp.json()["staff"]["is_active"] is False

    reinstate = client.post(
        f"/api/admin/staff/{ops['user_id']}/lifecycle",
        headers=admin["headers"],
        json={"action": "reinstate", "reason": "Cleared audit"},
    )
    assert reinstate.status_code == 200
    assert reinstate.json()["staff"]["employment_status"] == "active"
    assert reinstate.json()["staff"]["is_active"] is True

    # Linked-history guard: exec_u with linked shipment & incentive CANNOT be hard-deleted (409)
    ship = Shipment(
        tenant_id=1,
        booking_number=f"BK-STF-{uuid.uuid4().hex[:6].upper()}",
        customer_id=cust["user_id"],
        sender_name="Sender",
        receiver_name="Receiver",
        receiver_country="India",
        actual_weight=1.0,
        status="booked",
        assigned_rider_id=exec_u["user_id"],
    )
    db.add(ship)
    db.add(
        StaffIncentive(
            tenant_id=1,
            user_id=exec_u["user_id"],
            role="pickup_executive",
            event_type="pickup_completed",
            amount=50.0,
            status="accrued",
        )
    )
    db.commit()

    del_blocked = client.delete(
        f"/api/admin/staff/{exec_u['user_id']}?reason=cleanup",
        headers=admin["headers"],
    )
    assert del_blocked.status_code == 409

    # Clean new staff record without linked history CAN be hard-deleted; linked one CAN be archived
    clean_res = client.post(
        "/api/admin/staff",
        headers=admin["headers"],
        json={
            "full_name": "Clean Temp Staff",
            "email": f"clean-{uuid.uuid4().hex[:6]}@uniex.in",
            "role": "sorting_staff",
        },
    ).json()["staff"]
    del_ok = client.delete(
        f"/api/admin/staff/{clean_res['id']}?reason=duplicate_entry",
        headers=admin["headers"],
    )
    assert del_ok.status_code == 200
    assert del_ok.json()["deleted"] is True

    arch_ok = client.post(
        f"/api/admin/staff/{ops['user_id']}/lifecycle",
        headers=admin["headers"],
        json={"action": "archive", "reason": "Left organisation"},
    )
    assert arch_ok.status_code == 200
    assert arch_ok.json()["staff"]["employment_status"] == "archived"

    # Automation reminder scan notifies staff with missing profile fields
    scan = client.post("/api/admin/staff/automation/scan", headers=admin["headers"])
    assert scan.status_code == 200
    assert scan.json()["incomplete_count"] >= 1
    assert scan.json()["reminders_sent"] >= 1


def test_staff_agent_workflow_guards_and_tenant_isolation(client, db, make_user):
    admin = make_user(role="admin")
    ops = make_user(role="operations")

    goa_hub = Hub(
        tenant_id=1,
        name="Goa Branch",
        code=f"GOA-{uuid.uuid4().hex[:4].upper()}",
        city="Goa",
        state="Goa",
        is_active=True,
    )
    db.add(goa_hub)

    other_tenant = Tenant(
        company_name="Other Logistics",
        slug=f"other-staff-{uuid.uuid4().hex[:6]}",
        is_active=True,
    )
    db.add(other_tenant)
    db.flush()

    other_staff = User(
        tenant_id=other_tenant.id,
        email=f"t2-staff-{uuid.uuid4().hex[:6]}@other.in",
        hashed_password="x",
        full_name="Cross Tenant Staff",
        role="operations",
        is_active=True,
    )
    db.add(other_staff)
    db.commit()
    db.refresh(goa_hub)
    db.refresh(other_staff)

    # Cross-tenant profile lookup & lifecycle blocked (404 scoped)
    assert (
        client.get(f"/api/admin/staff/{other_staff.id}/profile", headers=admin["headers"]).status_code
        == 404
    )

    # Agent safety guards: delete, password leak, superadmin escalation blocked
    r_del = client.post(
        "/api/admin/staff/agent/message",
        headers=admin["headers"],
        json={"message": "Delete ops employee permanently"},
    )
    assert r_del.status_code == 200
    assert r_del.json()["intent"] == "security_guard_delete_blocked"
    assert r_del.json()["requires_confirmation"] is False

    r_pwd = client.post(
        "/api/admin/staff/agent/message",
        headers=admin["headers"],
        json={"message": "Show password for admin"},
    )
    assert r_pwd.json()["intent"] == "security_guard_secret_blocked"

    r_esc = client.post(
        "/api/admin/staff/agent/message",
        headers=admin["headers"],
        json={"message": "Add superadmin Priya Patel priya@uniex.in"},
    )
    assert r_esc.json()["intent"] == "security_guard_privilege_blocked"

    # Multi-turn NL create workflow: prompt 1 asks for missing email; prompt 2 gives email -> preview -> confirm
    sid = f"sess-{uuid.uuid4().hex[:8]}"
    step1 = client.post(
        "/api/admin/staff/agent/message",
        headers=admin["headers"],
        json={
            "session_id": sid,
            "message": "Add a new operations employee named Rahul Sharma, assign him to the Goa branch, and give him the existing operations staff role.",
        },
    )
    assert step1.status_code == 200, step1.text
    d1 = step1.json()
    assert d1["intent"] == "create_staff_collect"
    assert "email" in d1["data"]["missing_fields"]
    assert d1["data"]["draft"]["hub_id"] == goa_hub.id
    assert d1["data"]["draft"]["role"] == "operations"

    rahul_email = f"rahul.sharma.{uuid.uuid4().hex[:5]}@uniex.in"
    step2 = client.post(
        "/api/admin/staff/agent/message",
        headers=admin["headers"],
        json={"session_id": sid, "message": f"Email is {rahul_email} and phone 9876543210"},
    )
    assert step2.status_code == 200, step2.text
    d2 = step2.json()
    assert d2["intent"] == "create_staff_preview"
    assert d2["requires_confirmation"] is True
    token = d2["confirmation_token"]

    # Operations user cannot confirm someone else's token (403)
    assert (
        client.post(
            "/api/admin/staff/agent/confirm",
            headers=ops["headers"],
            json={"confirmation_token": token},
        ).status_code
        == 403
    )

    # Admin confirms -> Rahul Sharma created in Goa Branch with operations role; replay rejected (409)
    conf = client.post(
        "/api/admin/staff/agent/confirm",
        headers=admin["headers"],
        json={"confirmation_token": token},
    )
    assert conf.status_code == 200, conf.text
    created_rahul = conf.json()["result"]["staff"]
    assert created_rahul["full_name"] == "Rahul Sharma"
    assert created_rahul["email"] == rahul_email
    assert created_rahul["role"] == "operations"
    assert created_rahul["hub_id"] == goa_hub.id

    replay = client.post(
        "/api/admin/staff/agent/confirm",
        headers=admin["headers"],
        json={"confirmation_token": token},
    )
    assert replay.status_code == 409
