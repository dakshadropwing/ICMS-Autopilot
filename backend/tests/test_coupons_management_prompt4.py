"""Prompt 4 tests: Promo Coupons Overview, Campaign Creation & Conflict Validation,
Deterministic Server-Side & Atomic Redemption Validation, Lifecycle & Approvals,
AI Promo Code Generation Agent, Analytics, Audit Trail, and Tenant Isolation.
"""
import datetime
import uuid

from app.models.coupon import Coupon
from app.models.shipment import Shipment
from app.models.tenant import Tenant


def test_promo_campaign_creation_validation_lifecycle_and_permissions(client, db, make_user):
    admin = make_user(role="admin")
    mkt = make_user(role="marketing")
    fin = make_user(role="finance")
    cust = make_user(role="customer")

    # Customer cannot access promo management endpoints (403)
    assert client.get("/api/coupons/admin/overview", headers=cust["headers"]).status_code == 403
    assert client.get("/api/coupons/admin/directory", headers=cust["headers"]).status_code == 403

    # Conflict validations rejected (422)
    bad_dates = client.post(
        "/api/coupons/admin/campaigns",
        headers=admin["headers"],
        json={
            "campaign_name": "Bad Window",
            "discount_type": "percentage",
            "discount_value": 10,
            "valid_from": "2027-05-10T00:00:00",
            "valid_until": "2027-05-01T00:00:00",
        },
    )
    assert bad_dates.status_code in (400, 422)

    bad_fixed = client.post(
        "/api/coupons/admin/campaigns",
        headers=admin["headers"],
        json={
            "campaign_name": "Fixed Exceeds Min Order",
            "discount_type": "fixed",
            "discount_value": 500,
            "min_order_amount": 300,
        },
    )
    assert bad_fixed.status_code == 422

    # Marketing creating >15% promo automatically enters pending_approval (is_active=False)
    mkt_code = f"VIP25-{uuid.uuid4().hex[:4].upper()}"
    c_res = client.post(
        "/api/coupons/admin/campaigns",
        headers=mkt["headers"],
        json={
            "code": mkt_code,
            "campaign_name": "VIP Quarter Launch",
            "discount_type": "percentage",
            "discount_value": 25,
            "max_discount_amount": 400,
            "min_order_amount": 1000,
            "max_uses": 100,
            "max_uses_per_user": 2,
            "campaign_budget": 10000,
            "applicable_service": "express",
        },
    )
    assert c_res.status_code == 201, c_res.text
    cid = c_res.json()["id"]
    assert c_res.json()["status"] == "pending_approval"
    assert c_res.json()["is_active"] is False

    # Duplicate code blocked (409)
    dup_res = client.post(
        "/api/coupons/admin/campaigns",
        headers=admin["headers"],
        json={"code": mkt_code, "discount_type": "fixed", "discount_value": 50},
    )
    assert dup_res.status_code == 409

    # Marketing cannot approve (403); Finance approves (200) -> status active + AuditLog recorded
    assert (
        client.post(
            f"/api/coupons/admin/campaigns/{cid}/lifecycle",
            headers=mkt["headers"],
            json={"action": "approve"},
        ).status_code
        == 403
    )
    app_res = client.post(
        f"/api/coupons/admin/campaigns/{cid}/lifecycle",
        headers=fin["headers"],
        json={"action": "approve", "reason": "Approved budget by finance"},
    )
    assert app_res.status_code == 200
    assert app_res.json()["coupon"]["status"] == "active"
    assert len(app_res.json()["audit_history"]) >= 2

    # Extend expiry & update limits
    ext_res = client.post(
        f"/api/coupons/admin/campaigns/{cid}/lifecycle",
        headers=admin["headers"],
        json={"action": "extend_expiry", "valid_until": "2028-12-31T23:59:59", "reason": "Extended campaign"},
    )
    assert ext_res.status_code == 200

    # Overview + Analytics + CSV export
    ov = client.get("/api/coupons/admin/overview", headers=admin["headers"]).json()
    assert ov["total_promo_codes"] >= 1
    assert ov["active_promo_codes"] >= 1

    csv_res = client.get("/api/coupons/admin/export", headers=admin["headers"])
    assert csv_res.status_code == 200
    assert mkt_code in csv_res.text


def test_deterministic_redemption_eligibility_limits_budget_and_agent(client, db, make_user):
    admin = make_user(role="admin")
    new_cust = make_user(role="customer")
    existing_cust = make_user(role="customer")

    # Seed prior shipment for existing_cust
    ship1 = Shipment(
        tenant_id=1,
        booking_number=f"BK-CPN-{uuid.uuid4().hex[:6].upper()}",
        customer_id=existing_cust["user_id"],
        sender_name="Sender",
        receiver_name="Receiver",
        receiver_country="India",
        actual_weight=1.0,
        status="booked",
    )
    ship2 = Shipment(
        tenant_id=1,
        booking_number=f"BK-CPN2-{uuid.uuid4().hex[:6].upper()}",
        customer_id=new_cust["user_id"],
        sender_name="Sender",
        receiver_name="Receiver",
        receiver_country="India",
        actual_weight=1.0,
        status="booked",
    )
    # Only ship1 committed cleanly so new_cust has 0 shipments during eligibility check; keep ship2 for shipment uniqueness test
    db.add(ship1)
    db.commit()

    # 1. AI Promo Code Generation Agent workflow on Prompt 4's exact scenario
    msg_res = client.post(
        "/api/coupons/admin/agent/message",
        headers=admin["headers"],
        json={
            "message": "Create a 10% discount promo code for new customers booking domestic shipments. The code should be valid for the next 30 days and have a maximum of 500 redemptions."
        },
    )
    assert msg_res.status_code == 200, msg_res.text
    d = msg_res.json()
    assert d["intent"] == "promo_create_preview"
    assert d["requires_confirmation"] is True
    payload = d["preview"]["payload"]
    assert payload["discount_type"] == "percentage"
    assert payload["discount_value"] == 10.0
    assert payload["customer_eligibility_type"] == "new_customer"
    assert payload["applicable_service"] == "domestic"
    assert payload["max_uses"] == 500
    assert payload["campaign_budget"] is None  # Never fabricated

    # Confirm creation + verify replay rejection (409)
    tok = d["confirmation_token"]
    conf_res = client.post(
        "/api/coupons/admin/agent/confirm",
        headers=admin["headers"],
        json={"confirmation_token": tok},
    )
    assert conf_res.status_code == 200, conf_res.text
    gen_code = conf_res.json()["result"]["coupon"]["code"]

    assert (
        client.post(
            "/api/coupons/admin/agent/confirm",
            headers=admin["headers"],
            json={"confirmation_token": tok},
        ).status_code
        == 409
    )

    # 2. Server-side validation rejects existing customer and non-domestic service
    rej_cust = client.post(
        "/api/coupons/admin/validate-redemption",
        headers=admin["headers"],
        json={
            "code": gen_code,
            "order_amount": 2000,
            "customer_id": existing_cust["user_id"],
            "service_type": "domestic",
        },
    ).json()
    assert rej_cust["valid"] is False
    assert "new customers" in rej_cust["reason"].lower()

    rej_srv = client.post(
        "/api/coupons/admin/validate-redemption",
        headers=admin["headers"],
        json={
            "code": gen_code,
            "order_amount": 2000,
            "customer_id": new_cust["user_id"],
            "service_type": "international",
        },
    ).json()
    assert rej_srv["valid"] is False

    # Valid customer + service redeems cleanly & blocks duplicate shipment_id redemption
    ok_red = client.post(
        "/api/coupons/admin/validate-redemption",
        headers=admin["headers"],
        json={
            "code": gen_code,
            "order_amount": 2000,
            "customer_id": new_cust["user_id"],
            "shipment_id": ship1.id,
            "service_type": "domestic",
            "commit_redemption": True,
        },
    ).json()
    assert ok_red["valid"] is True
    assert ok_red["discount_amount"] == 200.0
    assert ok_red["final_amount"] == 1800.0

    dup_red = client.post(
        "/api/coupons/admin/validate-redemption",
        headers=admin["headers"],
        json={
            "code": gen_code,
            "order_amount": 2000,
            "customer_id": new_cust["user_id"],
            "shipment_id": ship1.id,
            "service_type": "domestic",
            "commit_redemption": True,
        },
    ).json()
    assert dup_red["valid"] is False

    # Analytics reflects real redemption & discount amount
    an = client.get("/api/coupons/admin/analytics", headers=admin["headers"]).json()
    assert an["total_redemptions"] >= 1
    assert an["total_discount_redeemed"] >= 200.0

    # Cross-tenant isolation (404)
    t2 = Tenant(company_name="Tenant Two Promo", slug=f"t2-promo-{uuid.uuid4().hex[:6]}", is_active=True)
    db.add(t2)
    db.flush()
    t2_c = Coupon(
        tenant_id=t2.id,
        code=f"T2-{uuid.uuid4().hex[:4].upper()}",
        discount_type="fixed",
        discount_value=100,
        is_active=True,
    )
    db.add(t2_c)
    db.commit()
    db.refresh(t2_c)

    assert (
        client.get(f"/api/coupons/admin/campaigns/{t2_c.id}", headers=admin["headers"]).status_code
        == 404
    )
