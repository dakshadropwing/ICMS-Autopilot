"""End-to-end coverage for the hub-management feature: admin hub CRUD,
hub_manager scoping (own hub only), staff assign/create within a hub,
shipment assignment & inward write paths, operational stats, capacity & service areas,
bulk operations, and hub merge.
"""
import datetime
import uuid
from app.models.user import User
from app.models.shipment import Shipment


def test_admin_can_create_and_list_hub(client, make_user):
    admin = make_user(role="admin")
    resp = client.post(
        "/api/hubs",
        json={
            "name": "Chennai Central",
            "code": "CHN-01",
            "city": "Chennai",
            "serviceable_pincodes": "600001, 600002, 600003",
            "daily_capacity": 500,
            "operating_hours": "08:00 AM - 08:00 PM",
        },
        headers=admin["headers"],
    )
    assert resp.status_code == 201, resp.text
    hub = resp.json()
    assert hub["name"] == "Chennai Central"
    assert hub["code"] == "CHN-01"
    assert hub["daily_capacity"] == 500
    assert hub["serviceable_pincodes"] == "600001, 600002, 600003"
    assert hub["is_active"] is True

    listed = client.get("/api/hubs", headers=admin["headers"])
    assert listed.status_code == 200
    assert any(h["id"] == hub["id"] for h in listed.json())


def test_non_admin_cannot_create_hub(client, make_user):
    ops = make_user(role="operations")
    resp = client.post("/api/hubs", json={"name": "Should Fail"}, headers=ops["headers"])
    assert resp.status_code == 403, resp.text


def _create_hub(client, admin_headers, name="Bengaluru Hub"):
    resp = client.post("/api/hubs", json={"name": name, "daily_capacity": 200}, headers=admin_headers)
    assert resp.status_code == 201, resp.text
    return resp.json()


def test_hub_manager_sees_only_their_own_hub(client, make_user, db):
    admin = make_user(role="admin")
    hub_a = _create_hub(client, admin["headers"], "Hub A")
    hub_b = _create_hub(client, admin["headers"], "Hub B")

    manager = make_user(role="hub_manager")
    user = db.query(User).filter(User.id == manager["user_id"]).first()
    user.hub_id = hub_a["id"]
    db.commit()

    listed = client.get("/api/hubs", headers=manager["headers"])
    assert listed.status_code == 200
    ids = [h["id"] for h in listed.json()]
    assert ids == [hub_a["id"]]

    # Can view their own hub's detail...
    own = client.get(f"/api/hubs/{hub_a['id']}", headers=manager["headers"])
    assert own.status_code == 200
    assert "stats" in own.json()

    # ...but not another hub's.
    other = client.get(f"/api/hubs/{hub_b['id']}", headers=manager["headers"])
    assert other.status_code == 403


def test_hub_manager_without_hub_sees_empty_list(client, make_user):
    make_user(role="admin")
    manager = make_user(role="hub_manager")
    listed = client.get("/api/hubs", headers=manager["headers"])
    assert listed.status_code == 200
    assert listed.json() == []


def test_hub_manager_can_create_only_field_roles(client, make_user, db):
    admin = make_user(role="admin")
    hub = _create_hub(client, admin["headers"])
    manager = make_user(role="hub_manager")
    user = db.query(User).filter(User.id == manager["user_id"]).first()
    user.hub_id = hub["id"]
    db.commit()

    rider_email = f"rider-{uuid.uuid4().hex[:6]}@example.com"
    ok = client.post(
        f"/api/hubs/{hub['id']}/staff/create",
        json={"email": rider_email, "password": "StrongPass!123", "full_name": "Test Rider", "phone": "+919876543211", "role": "pickup_executive"},
        headers=manager["headers"],
    )
    assert ok.status_code == 201, ok.text
    assert ok.json()["hub_id"] == hub["id"]

    ops_email = f"ops-{uuid.uuid4().hex[:6]}@example.com"
    rejected = client.post(
        f"/api/hubs/{hub['id']}/staff/create",
        json={"email": ops_email, "password": "StrongPass!123", "full_name": "Test Ops", "role": "operations"},
        headers=manager["headers"],
    )
    assert rejected.status_code == 403, rejected.text


def test_hub_manager_can_assign_and_unassign_existing_staff(client, make_user, db):
    admin = make_user(role="admin")
    hub = _create_hub(client, admin["headers"])
    manager = make_user(role="hub_manager")
    user = db.query(User).filter(User.id == manager["user_id"]).first()
    user.hub_id = hub["id"]
    db.commit()

    rider = make_user(role="pickup_executive")

    assign = client.post(
        f"/api/hubs/{hub['id']}/staff",
        json={"user_id": rider["user_id"]},
        headers=manager["headers"],
    )
    assert assign.status_code == 200, assign.text
    assert assign.json()["hub_id"] == hub["id"]

    detail = client.get(f"/api/hubs/{hub['id']}", headers=manager["headers"])
    assert any(s["id"] == rider["user_id"] for s in detail.json()["staff"])

    unassign = client.delete(
        f"/api/hubs/{hub['id']}/staff/{rider['user_id']}",
        headers=manager["headers"],
    )
    assert unassign.status_code == 200, unassign.text
    assert unassign.json()["hub_id"] is None


def test_assignable_staff_excludes_current_roster_and_unmanageable_users(client, make_user, db):
    admin = make_user(role="admin")
    hub = _create_hub(client, admin["headers"])
    manager = make_user(role="hub_manager")
    manager_user = db.query(User).filter(User.id == manager["user_id"]).first()
    manager_user.hub_id = hub["id"]
    db.commit()

    already_in_hub = make_user(role="pickup_executive")
    db.query(User).filter(User.id == already_in_hub["user_id"]).update({"hub_id": hub["id"]})
    db.commit()
    eligible = make_user(role="driver")
    outranking = make_user(role="admin")

    resp = client.get(f"/api/hubs/{hub['id']}/assignable-staff", headers=manager["headers"])
    assert resp.status_code == 200, resp.text
    ids = [u["id"] for u in resp.json()]

    assert eligible["user_id"] in ids
    assert already_in_hub["user_id"] not in ids  # already on this hub's roster
    assert outranking["user_id"] not in ids  # outranks the hub_manager


def test_deactivate_hub_is_soft_delete(client, make_user):
    admin = make_user(role="admin")
    hub = _create_hub(client, admin["headers"])
    resp = client.delete(f"/api/hubs/{hub['id']}", headers=admin["headers"])
    assert resp.status_code == 204

    listed = client.get("/api/hubs", headers=admin["headers"]).json()
    match = next(h for h in listed if h["id"] == hub["id"])
    assert match["is_active"] is False


def test_hub_manager_cannot_assign_a_non_field_role_into_their_roster(client, make_user, db):
    admin = make_user(role="admin")
    hub = _create_hub(client, admin["headers"])
    manager = make_user(role="hub_manager")
    manager_user = db.query(User).filter(User.id == manager["user_id"]).first()
    manager_user.hub_id = hub["id"]
    db.commit()

    crm_user = make_user(role="crm")
    resp = client.post(
        f"/api/hubs/{hub['id']}/staff",
        json={"user_id": crm_user["user_id"]},
        headers=manager["headers"],
    )
    assert resp.status_code == 403, resp.text


def test_hub_manager_cannot_hijack_a_peer_hub_manager_into_their_hub(client, make_user, db):
    admin = make_user(role="admin")
    hub_a = _create_hub(client, admin["headers"], "Hub A")
    hub_b = _create_hub(client, admin["headers"], "Hub B")

    manager_a = make_user(role="hub_manager")
    a_user = db.query(User).filter(User.id == manager_a["user_id"]).first()
    a_user.hub_id = hub_a["id"]

    manager_b = make_user(role="hub_manager")
    b_user = db.query(User).filter(User.id == manager_b["user_id"]).first()
    b_user.hub_id = hub_b["id"]
    db.commit()

    resp = client.post(
        f"/api/hubs/{hub_a['id']}/staff",
        json={"user_id": manager_b["user_id"]},
        headers=manager_a["headers"],
    )
    assert resp.status_code == 403, resp.text


def test_assignable_staff_excludes_non_field_roles_for_hub_manager(client, make_user, db):
    admin = make_user(role="admin")
    hub = _create_hub(client, admin["headers"])
    manager = make_user(role="hub_manager")
    manager_user = db.query(User).filter(User.id == manager["user_id"]).first()
    manager_user.hub_id = hub["id"]
    db.commit()

    crm_user = make_user(role="crm")
    rider = make_user(role="pickup_executive")

    resp = client.get(f"/api/hubs/{hub['id']}/assignable-staff", headers=manager["headers"])
    assert resp.status_code == 200, resp.text
    ids = [u["id"] for u in resp.json()]
    assert rider["user_id"] in ids
    assert crm_user["user_id"] not in ids


def test_hub_manager_cannot_edit_or_deactivate_other_hubs(client, make_user, db):
    admin = make_user(role="admin")
    hub_a = _create_hub(client, admin["headers"], "Hub A")
    hub_b = _create_hub(client, admin["headers"], "Hub B")

    manager = make_user(role="hub_manager")
    manager_user = db.query(User).filter(User.id == manager["user_id"]).first()
    manager_user.hub_id = hub_a["id"]
    db.commit()

    from app.models.rbac import Role, Permission
    role_row = db.query(Role).filter(Role.name == "hub_manager").first()
    perm_row = db.query(Permission).filter(Permission.code == "hubs.manage").first()
    if role_row and perm_row and perm_row not in role_row.permissions:
        role_row.permissions.append(perm_row)
        db.commit()

    resp = client.patch(f"/api/hubs/{hub_b['id']}", json={"name": "Hijacked"}, headers=manager["headers"])
    assert resp.status_code == 403, resp.text

    resp2 = client.delete(f"/api/hubs/{hub_b['id']}", headers=manager["headers"])
    assert resp2.status_code == 403, resp2.text


# ─────────────────────────────────────────────────────────────────────────────
# NEW END-TO-END TESTS: Shipment Assignment, Hub Inward, Bulk Ops, Merge & Stats
# ─────────────────────────────────────────────────────────────────────────────

def _create_test_shipment(db, tenant_id, booking_number=None, status="booked", hub_id=None, customer_id=None):
    if customer_id is None:
        cust = db.query(User).filter(User.tenant_id == tenant_id).first()
        customer_id = cust.id if cust else 1
    b_num = booking_number or f"UNX-TEST-{uuid.uuid4().hex[:8].upper()}"
    if booking_number and not booking_number.endswith("-UID"):
        b_num = f"{booking_number}-{uuid.uuid4().hex[:6].upper()}"
    s = Shipment(
        tenant_id=tenant_id,
        booking_number=b_num,
        customer_id=customer_id,
        sender_name="Alice Sender",
        sender_phone="+919876543210",
        sender_address="123 Main St",
        sender_city="Chennai",
        sender_pincode="600001",
        receiver_name="Bob Receiver",
        receiver_phone="+1234567890",
        receiver_address="456 Elm St",
        receiver_city="London",
        receiver_country="United Kingdom",
        actual_weight=1.5,
        chargeable_weight=1.5,
        status=status,
        hub_id=hub_id,
        total_price=1500.0,
        payment_mode="cash",
        created_at=datetime.datetime.utcnow(),
        updated_at=datetime.datetime.utcnow(),
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def test_shipment_assignment_and_unassignment_to_hub(client, make_user, db):
    admin = make_user(role="admin")
    admin_u = db.query(User).filter(User.id == admin["user_id"]).first()
    hub = _create_hub(client, admin["headers"], "Shipment Hub")
    s = _create_test_shipment(db, admin_u.tenant_id, "UNX-ASSIGN-01")

    # Direct assign
    assign_resp = client.post(
        f"/api/hubs/{hub['id']}/shipments",
        json={"shipment_id": s.id},
        headers=admin["headers"],
    )
    assert assign_resp.status_code == 200, assign_resp.text
    assert assign_resp.json()["booking_number"] == s.booking_number

    # Verify hub detail lists the shipment
    detail = client.get(f"/api/hubs/{hub['id']}", headers=admin["headers"]).json()
    assert any(item["booking_number"] == s.booking_number for item in detail["shipments"])

    # Unassign
    unassign_resp = client.delete(
        f"/api/hubs/{hub['id']}/shipments/{s.id}",
        headers=admin["headers"],
    )
    assert unassign_resp.status_code == 200

    detail2 = client.get(f"/api/hubs/{hub['id']}", headers=admin["headers"]).json()
    assert not any(item["booking_number"] == s.booking_number for item in detail2["shipments"])


def test_bulk_shipment_and_staff_operations(client, make_user, db):
    admin = make_user(role="admin")
    admin_u = db.query(User).filter(User.id == admin["user_id"]).first()
    hub = _create_hub(client, admin["headers"], "Bulk Hub")

    # Create 2 shipments
    s1 = _create_test_shipment(db, admin_u.tenant_id, "UNX-BULK-01")
    s2 = _create_test_shipment(db, admin_u.tenant_id, "UNX-BULK-02")

    bulk_ship_resp = client.post(
        f"/api/hubs/{hub['id']}/shipments/bulk-assign",
        json={"shipment_ids": [s1.id, s2.id]},
        headers=admin["headers"],
    )
    assert bulk_ship_resp.status_code == 200
    assert len(bulk_ship_resp.json()) == 2

    # Create 2 riders
    r1 = make_user(role="pickup_executive")
    r2 = make_user(role="driver")

    bulk_staff_resp = client.post(
        f"/api/hubs/{hub['id']}/staff/bulk-assign",
        json={"user_ids": [r1["user_id"], r2["user_id"]]},
        headers=admin["headers"],
    )
    assert bulk_staff_resp.status_code == 200
    assert len(bulk_staff_resp.json()) == 2

    detail = client.get(f"/api/hubs/{hub['id']}", headers=admin["headers"]).json()
    assert len(detail["staff"]) == 2
    assert len(detail["shipments"]) == 2

    # Bulk unassign staff
    unassign_staff_resp = client.post(
        f"/api/hubs/{hub['id']}/staff/bulk-unassign",
        json={"user_ids": [r1["user_id"], r2["user_id"]]},
        headers=admin["headers"],
    )
    assert unassign_staff_resp.status_code == 200
    assert len(unassign_staff_resp.json()) == 2


def test_hub_inward_scan_stamps_hub_id(client, make_user, db):
    admin = make_user(role="admin")
    admin_u = db.query(User).filter(User.id == admin["user_id"]).first()
    hub = _create_hub(client, admin["headers"], "Inward Scan Hub")

    rider = make_user(role="pickup_executive")
    rider_u = db.query(User).filter(User.id == rider["user_id"]).first()
    rider_u.hub_id = hub["id"]
    db.commit()

    shipment = _create_test_shipment(db, admin_u.tenant_id, "UNX-INWARD-99", status="picked_up")
    assert shipment.hub_id is None

    inward_resp = client.post(
        "/api/field/hub-inward",
        json={
            "booking_number": shipment.booking_number,
            "actual_weight": 3.45,
            "seal_number": "SL-9999",
            "hub_notes": "Scale calibrated",
        },
        headers=rider["headers"],
    )
    assert inward_resp.status_code == 200, inward_resp.text

    # Re-query shipment: hub_id must now be stamped with the rider's hub!
    db.refresh(shipment)
    assert shipment.hub_id == hub["id"]
    assert shipment.status == "received_hub"
    assert shipment.actual_weight == 3.45


def test_hub_stats_calculation(client, make_user, db):
    admin = make_user(role="admin")
    admin_u = db.query(User).filter(User.id == admin["user_id"]).first()
    hub = _create_hub(client, admin["headers"], "Stats Hub")

    # Add 2 shipments assigned to this hub
    _create_test_shipment(db, admin_u.tenant_id, "UNX-STAT-01", status="received_hub", hub_id=hub["id"])
    _create_test_shipment(db, admin_u.tenant_id, "UNX-STAT-02", status="booked", hub_id=hub["id"])

    stats_resp = client.get(f"/api/hubs/{hub['id']}/stats", headers=admin["headers"])
    assert stats_resp.status_code == 200
    stats = stats_resp.json()
    assert stats["total_shipments"] == 2
    assert stats["in_hub_count"] == 1
    assert stats["pending_pickups"] == 1


def test_hub_merge_functionality(client, make_user, db):
    admin = make_user(role="admin")
    admin_u = db.query(User).filter(User.id == admin["user_id"]).first()
    hub_a = _create_hub(client, admin["headers"], "Old Hub A")
    hub_b = _create_hub(client, admin["headers"], "Target Hub B")

    rider = make_user(role="pickup_executive")
    rider_u = db.query(User).filter(User.id == rider["user_id"]).first()
    rider_u.hub_id = hub_a["id"]
    db.commit()

    shipment = _create_test_shipment(db, admin_u.tenant_id, "UNX-MERGE-01", hub_id=hub_a["id"])

    # Preview + Merge Hub A into Hub B with explicit confirmation token
    prev_resp = client.post(
        f"/api/hubs/{hub_a['id']}/merge/preview",
        json={"target_hub_id": hub_b["id"]},
        headers=admin["headers"],
    )
    assert prev_resp.status_code == 200, prev_resp.text
    conf_tok = prev_resp.json()["confirmation_token"]
    assert conf_tok

    merge_resp = client.post(
        f"/api/hubs/{hub_a['id']}/merge",
        json={"target_hub_id": hub_b["id"], "confirmation_token": conf_tok},
        headers=admin["headers"],
    )
    assert merge_resp.status_code == 200, merge_resp.text

    db.refresh(rider_u)
    db.refresh(shipment)
    assert rider_u.hub_id == hub_b["id"]
    assert shipment.hub_id == hub_b["id"]

    # Verify Hub A is soft-deactivated
    old_hub = client.get(f"/api/hubs/{hub_a['id']}", headers=admin["headers"]).json()
    assert old_hub["is_active"] is False
