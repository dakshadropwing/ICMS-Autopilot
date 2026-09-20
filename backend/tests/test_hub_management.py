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
