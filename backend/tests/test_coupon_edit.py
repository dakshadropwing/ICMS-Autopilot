"""Promo codes can be edited after they are created; the code itself stays fixed."""


def _create(client, headers, code="EDITME10"):
    res = client.post("/api/coupons/admin", headers=headers, json={
        "code": code, "description": "Original", "discount_type": "percentage",
        "discount_value": 10, "min_order_amount": 100, "max_discount_amount": 50, "is_active": True,
    })
    assert res.status_code == 201, res.text
    return res.json()


def test_edit_changes_terms_and_keeps_code(client, make_user):
    admin = make_user(role="superadmin")
    coupon = _create(client, admin["headers"])

    res = client.patch(f"/api/coupons/admin/{coupon['id']}", headers=admin["headers"], json={
        "description": "Edited", "discount_type": "fixed", "discount_value": 75,
        "min_order_amount": 250,
    })
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["code"] == "EDITME10"
    assert body["description"] == "Edited"
    assert body["discount_type"] == "fixed"
    assert body["discount_value"] == 75
    assert body["min_order_amount"] == 250
    assert body["max_discount_amount"] == 50


def test_edit_can_clear_the_maximum_cap(client, make_user):
    admin = make_user(role="superadmin")
    coupon = _create(client, admin["headers"], code="NOCAP10")
    res = client.patch(f"/api/coupons/admin/{coupon['id']}", headers=admin["headers"],
                       json={"max_discount_amount": None})
    assert res.status_code == 200, res.text
    assert res.json()["max_discount_amount"] is None


def test_edit_rejects_zero_discount_and_unknown_coupon(client, make_user):
    admin = make_user(role="superadmin")
    coupon = _create(client, admin["headers"], code="ZEROCHK")
    assert client.patch(f"/api/coupons/admin/{coupon['id']}", headers=admin["headers"],
                        json={"discount_value": 0}).status_code == 422
    assert client.patch("/api/coupons/admin/999999", headers=admin["headers"],
                        json={"description": "x"}).status_code == 404


def test_coupon_valid_from_and_valid_until(client, make_user):
    import datetime
    admin = make_user(role="superadmin")
    now = datetime.datetime.utcnow()
    future = (now + datetime.timedelta(days=7)).isoformat()
    past = (now - datetime.timedelta(days=7)).isoformat()

    # Create coupon active only in the future
    res = client.post("/api/coupons/admin", headers=admin["headers"], json={
        "code": "FUTUREPROMO", "description": "Future Promo", "discount_type": "percentage",
        "discount_value": 15, "min_order_amount": 50, "valid_from": future, "is_active": True,
    })
    assert res.status_code == 201
    c = res.json()
    assert c["valid_from"] is not None

    # Validate before start date -> inactive yet
    v_res = client.post("/api/coupons/validate", json={"code": "FUTUREPROMO", "order_amount": 500})
    assert v_res.status_code == 200
    assert v_res.json()["valid"] is False
    assert "not active yet" in v_res.json()["message"]

    # Update valid_from to past and valid_until to past -> expired
    client.patch(f"/api/coupons/admin/{c['id']}", headers=admin["headers"], json={
        "valid_from": past,
        "valid_until": past,
    })
    v_res2 = client.post("/api/coupons/validate", json={"code": "FUTUREPROMO", "order_amount": 500})
    assert v_res2.status_code == 200
    assert v_res2.json()["valid"] is False
    assert "expired" in v_res2.json()["message"]


def test_coupon_max_uses_limit(client, make_user):
    admin = make_user(role="superadmin")
    res = client.post("/api/coupons/admin", headers=admin["headers"], json={
        "code": "CAPLIMIT", "discount_type": "fixed", "discount_value": 50,
        "min_order_amount": 100, "max_uses": 2, "max_uses_per_user": 1, "is_active": True,
    })
    assert res.status_code == 201
    c = res.json()
    assert c["max_uses"] == 2
    assert c["max_uses_per_user"] == 1
