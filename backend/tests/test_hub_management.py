"""End-to-end coverage for the hub-management feature: admin hub CRUD,
hub_manager scoping (own hub only), and staff assign/create within a hub.
"""
from app.models.user import User


def test_admin_can_create_and_list_hub(client, make_user):
    admin = make_user(role="admin")
    resp = client.post(
        "/api/hubs",
        json={"name": "Chennai Central", "code": "CHN-01", "city": "Chennai"},
        headers=admin["headers"],
    )
    assert resp.status_code == 201, resp.text
    hub = resp.json()
    assert hub["name"] == "Chennai Central"
    assert hub["is_active"] is True

    listed = client.get("/api/hubs", headers=admin["headers"])
    assert listed.status_code == 200
    assert any(h["id"] == hub["id"] for h in listed.json())


def test_non_admin_cannot_create_hub(client, make_user):
    ops = make_user(role="operations")
    resp = client.post("/api/hubs", json={"name": "Should Fail"}, headers=ops["headers"])
    assert resp.status_code == 403, resp.text


def _create_hub(client, admin_headers, name="Bengaluru Hub"):
    resp = client.post("/api/hubs", json={"name": name}, headers=admin_headers)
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

    ok = client.post(
        f"/api/hubs/{hub['id']}/staff/create",
        json={"email": "rider1@example.com", "password": "StrongPass!123", "role": "pickup_executive"},
        headers=manager["headers"],
    )
    assert ok.status_code == 201, ok.text
    assert ok.json()["hub_id"] == hub["id"]

    rejected = client.post(
        f"/api/hubs/{hub['id']}/staff/create",
        json={"email": "ops1@example.com", "password": "StrongPass!123", "role": "operations"},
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
    """Regression: assign_staff_to_hub previously only rank-checked
    (can_manage_user), so a hub_manager could pull a peer hub_manager or a
    crm/finance/operations account into their hub roster by reassigning an
    EXISTING user — bypassing the same field-roster-only boundary
    create_hub_staff already enforced for brand-new accounts."""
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
    """Regression: two hub_manager accounts are equal rank, so
    can_manage_user alone let hub_manager A reassign hub_manager B's
    hub_id to A's own hub, leaving hub B with no manager at all."""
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
    """Regression: update_hub/deactivate_hub only checked require_permission
    (coarse: does this role hold hubs.manage at all), never
    require_hub_access (fine: is this THEIR hub) — harmless today since no
    seeded role but admin/superadmin holds hubs.manage, but role_permissions
    is an editable runtime mapping, so this is real defense-in-depth."""
    admin = make_user(role="admin")
    hub_a = _create_hub(client, admin["headers"], "Hub A")
    hub_b = _create_hub(client, admin["headers"], "Hub B")

    manager = make_user(role="hub_manager")
    manager_user = db.query(User).filter(User.id == manager["user_id"]).first()
    manager_user.hub_id = hub_a["id"]
    db.commit()

    # Grant hubs.manage to hub_manager at runtime, simulating an operator
    # customizing role permissions via the editable RBAC mapping.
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
