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
