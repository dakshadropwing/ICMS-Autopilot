import uuid


def _payload(**over):
    body = {
        "email": f"staff-{uuid.uuid4().hex[:8]}@example.com",
        "password": "StrongPass!123",
        "full_name": "Test Employee",
        "phone": "+919876543212",
        "role": "operations",
    }
    body.update(over)
    return body


def test_full_name_is_required(client, make_user):
    admin = make_user(role="admin")
    for blank in ("", "   "):
        r = client.post("/api/admin/users", json=_payload(full_name=blank), headers=admin["headers"])
        assert r.status_code == 422, r.text
    missing = _payload()
    del missing["full_name"]
    assert client.post("/api/admin/users", json=missing, headers=admin["headers"]).status_code == 422


def test_field_staff_need_a_phone_number(client, make_user):
    admin = make_user(role="admin")
    for role in ("pickup_executive", "driver"):
        r = client.post("/api/admin/users", json=_payload(role=role, phone=None), headers=admin["headers"])
        assert r.status_code == 422, r.text
        assert "phone" in r.json()["detail"].lower()
    ok = client.post("/api/admin/users", json=_payload(role="driver"), headers=admin["headers"])
    assert ok.status_code == 201, ok.text


def test_office_roles_do_not_need_a_phone(client, make_user):
    admin = make_user(role="admin")
    r = client.post("/api/admin/users", json=_payload(role="finance", phone=None), headers=admin["headers"])
    assert r.status_code == 201, r.text
    assert r.json()["full_name"] == "Test Employee"


def test_hub_manager_needs_a_hub(client, make_user):
    admin = make_user(role="admin")
    r = client.post("/api/admin/users", json=_payload(role="hub_manager"), headers=admin["headers"])
    assert r.status_code == 422, r.text
    assert "hub" in r.json()["detail"].lower()


def test_name_is_trimmed(client, make_user):
    admin = make_user(role="admin")
    r = client.post("/api/admin/users", json=_payload(full_name="  Ramesh Kumar  "), headers=admin["headers"])
    assert r.status_code == 201, r.text
    assert r.json()["full_name"] == "Ramesh Kumar"
