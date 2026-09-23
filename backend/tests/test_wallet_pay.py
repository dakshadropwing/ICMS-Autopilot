"""Tests for POST /api/wallet/pay — customer-only wallet debit against a
shipment balance. Staff wallets hold incentive payouts, not funds meant to
be spent down against a customer's shipment, so the endpoint must reject
any non-customer role regardless of shipment ownership."""
from app.models.shipment import Shipment
from app.services import wallet_service


def _make_shipment(db, customer_id, tenant_id=1, total_price=1000.0, payment_status="pending"):
    s = Shipment(
        tenant_id=tenant_id,
        customer_id=customer_id,
        booking_number="BK-WALLETPAY-{0}".format(customer_id),
        sender_name="Sender", sender_city="Chennai",
        receiver_name="Receiver", receiver_city="London", receiver_country="United Kingdom",
        actual_weight=1.0, chargeable_weight=1.0,
        status="booked",
        total_price=total_price,
        payment_status=payment_status,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def test_customer_can_pay_own_shipment_from_wallet(client, make_user, db):
    customer = make_user(role="customer")
    wallet_service.credit_wallet(db, user_id=customer["user_id"], amount=1000.0, tenant_id=1)
    shipment = _make_shipment(db, customer["user_id"])

    resp = client.post("/api/wallet/pay", headers=customer["headers"],
                        json={"shipment_id": shipment.id, "amount": 1000.0})
    assert resp.status_code == 200, resp.text
    assert resp.json()["payment_status"] == "paid"


def test_customer_cannot_pay_another_customers_shipment(client, make_user, db):
    owner = make_user(role="customer")
    intruder = make_user(role="customer")
    wallet_service.credit_wallet(db, user_id=intruder["user_id"], amount=1000.0, tenant_id=1)
    shipment = _make_shipment(db, owner["user_id"])

    resp = client.post("/api/wallet/pay", headers=intruder["headers"],
                        json={"shipment_id": shipment.id, "amount": 1000.0})
    assert resp.status_code == 403


def test_staff_roles_are_rejected_regardless_of_ownership(client, make_user, db):
    owner = make_user(role="customer")
    shipment = _make_shipment(db, owner["user_id"])
    for role in ("pickup_executive", "driver", "operations", "finance", "hub_manager", "crm"):
        staff = make_user(role=role)
        wallet_service.credit_wallet(db, user_id=staff["user_id"], amount=1000.0, tenant_id=1)
        resp = client.post("/api/wallet/pay", headers=staff["headers"],
                            json={"shipment_id": shipment.id, "amount": 1000.0})
        assert resp.status_code == 403, "{0} should not be able to call /wallet/pay ({1})".format(role, resp.text)
