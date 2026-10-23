"""Wallet flows the customer and admin wallet screens rely on."""
from app.models.claim import Claim
from app.models.shipment import Shipment
from app.models.user import User
from app.models.wallet import WalletAccount


def _shipment(client, headers):
    res = client.post("/api/shipments", json={
        "sender_name": "Test Sender", "sender_phone": "+919876543210",
        "sender_address": "101 High Street", "sender_city": "Mumbai",
        "sender_state": "MH", "sender_pincode": "400001",
        "receiver_name": "Test Receiver", "receiver_phone": "+12125550199",
        "receiver_address": "456 Broadway Ave", "receiver_city": "New York",
        "receiver_state": "NY", "receiver_pincode": "10001", "receiver_country": "US",
        "box_count": 1, "actual_weight": 2.0, "is_documents": False,
        "declared_value": 5000, "courier_name": "TestCarrier",
    }, headers=headers)
    assert res.status_code == 201, res.text
    return res.json()["id"]


def _tenant(db, *user_ids, tenant_id=1):
    db.query(User).filter(User.id.in_(user_ids)).update({"tenant_id": tenant_id}, synchronize_session=False)
    db.commit()


def _file_claim(client, cust, amount=300.0):
    shipment_id = _shipment(client, cust["headers"])
    res = client.post("/api/claims", json={
        "shipment_id": shipment_id, "claim_type": "LOST", "amount_claimed": amount,
        "description": "Parcel never arrived at destination.",
    }, headers=cust["headers"])
    assert res.status_code == 201, res.text
    return res.json()["id"]


def test_claim_refund_shows_in_customer_wallet_ledger(client, make_user, db):
    cust = make_user(role="customer", email="wf_cust@tenant1.com")
    admin = make_user(role="admin", email="wf_admin@tenant1.com")
    _tenant(db, cust["user_id"], admin["user_id"])
    claim_id = _file_claim(client, cust)

    r = client.post(f"/api/admin/claims/{claim_id}/adjudicate", json={
        "status": "APPROVED", "amount_approved": 300.0, "settlement_type": "WALLET_REFUND",
    }, headers=admin["headers"])
    assert r.status_code == 200, r.text

    wallet = client.get("/api/wallet/balance", headers=cust["headers"]).json()
    assert wallet["balance"] == 300.0
    refund = wallet["transactions"][0]
    assert refund["transaction_type"] == "refund"
    assert refund["amount"] == 300.0
    assert refund["reference_id"].startswith("CLM-")


def test_suspended_wallet_blocks_claim_refund_without_settling(client, make_user, db):
    cust = make_user(role="customer", email="wf_susp_cust@tenant1.com")
    admin = make_user(role="admin", email="wf_susp_admin@tenant1.com")
    _tenant(db, cust["user_id"], admin["user_id"])
    claim_id = _file_claim(client, cust)
    client.get("/api/wallet/balance", headers=cust["headers"])  # creates the wallet row
    db.query(WalletAccount).filter(WalletAccount.user_id == cust["user_id"]).update({"is_active": False})
    db.commit()

    r = client.post(f"/api/admin/claims/{claim_id}/adjudicate", json={
        "status": "APPROVED", "amount_approved": 300.0, "settlement_type": "WALLET_REFUND",
    }, headers=admin["headers"])
    assert r.status_code == 400

    db.expire_all()
    claim = db.query(Claim).filter(Claim.id == claim_id).first()
    assert claim.status == "SUBMITTED"
    assert claim.refund_wallet_tx_id is None


def test_admin_wallet_lookup_is_tenant_scoped(client, make_user, db):
    cust = make_user(role="customer", email="wf_look_cust@tenant1.com")
    own_admin = make_user(role="finance", email="wf_look_fin@tenant1.com")
    other_admin = make_user(role="finance", email="wf_look_other@tenant2.com")
    _tenant(db, cust["user_id"], own_admin["user_id"], tenant_id=1)
    _tenant(db, other_admin["user_id"], tenant_id=2)

    ok = client.get("/api/wallet/admin/lookup", params={"q": "wf_look_cust@tenant1.com"}, headers=own_admin["headers"])
    assert ok.status_code == 200, ok.text
    assert ok.json()["user_id"] == cust["user_id"]

    denied = client.get("/api/wallet/admin/lookup", params={"q": "wf_look_cust@tenant1.com"}, headers=other_admin["headers"])
    assert denied.status_code == 404


def test_customer_cannot_use_admin_wallet_lookup(client, make_user):
    cust = make_user(role="customer", email="wf_nolook@tenant1.com")
    r = client.get("/api/wallet/admin/lookup", params={"q": "anyone"}, headers=cust["headers"])
    assert r.status_code == 403


def test_gateway_order_charges_only_the_remaining_balance(client, make_user, db):
    cust = make_user(role="customer", email="wf_partial@tenant1.com")
    _tenant(db, cust["user_id"])
    shipment_id = _shipment(client, cust["headers"])
    ship = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    total = ship.total_price
    assert total and total > 10
    ship.wallet_amount_used = 10.0
    db.commit()

    order = client.post("/api/payments/create-order", json={"shipment_id": shipment_id}, headers=cust["headers"])
    assert order.status_code == 200, order.text
    assert order.json()["amount"] == int(round((total - 10.0) * 100))


def test_cancelling_unpaid_shipment_releases_held_wallet_amount(client, make_user, db):
    cust = make_user(role="customer", email="wf_release@tenant1.com")
    admin = make_user(role="admin", email="wf_release_admin@tenant1.com")
    _tenant(db, cust["user_id"], admin["user_id"])
    shipment_id = _shipment(client, cust["headers"])
    # Fund the wallet, then hold part of the price against the shipment.
    from app.services import wallet_service
    wallet_service.credit_wallet(db, cust["user_id"], 500.0, tenant_id=1)
    paid = client.post("/api/wallet/pay", json={"shipment_id": shipment_id, "amount": 25.0}, headers=cust["headers"])
    assert paid.status_code == 200, paid.text
    assert paid.json()["payment_status"] != "paid"

    r = client.patch(f"/api/shipments/{shipment_id}/status", json={"status": "cancelled"}, headers=admin["headers"])
    assert r.status_code == 200, r.text

    wallet = client.get("/api/wallet/balance", headers=cust["headers"]).json()
    assert wallet["balance"] == 500.0
    assert wallet["transactions"][0]["transaction_type"] == "refund"


def test_topup_amount_has_an_upper_bound(client, make_user):
    cust = make_user(role="customer", email="wf_topup_cap@tenant1.com")
    r = client.post("/api/wallet/topup/create-order", json={"amount": 100001}, headers=cust["headers"])
    assert r.status_code == 400


def test_wallet_booking_paid_at_gateway_is_recorded_as_online(client, make_user, db):
    cust = make_user(role="customer", email="wf_fallback@tenant1.com")
    _tenant(db, cust["user_id"])
    shipment_id = _shipment(client, cust["headers"])
    ship = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    ship.payment_mode = "wallet"  # booked with the wallet, but the debit never happened
    db.commit()

    order = client.post("/api/payments/create-order", json={"shipment_id": shipment_id}, headers=cust["headers"]).json()
    paid = client.post("/api/payments/verify", json={
        "razorpay_order_id": order["order_id"], "razorpay_payment_id": "mock_pay_1", "razorpay_signature": "mock",
    }, headers=cust["headers"])
    assert paid.status_code == 200, paid.text

    db.expire_all()
    ship = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    assert ship.payment_status == "paid"
    assert ship.payment_mode == "prepaid_online"


def _ready_shipment(client, db, cust, payment_mode, status="pickup_assigned"):
    shipment_id = _shipment(client, cust["headers"])
    ship = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    ship.payment_mode, ship.status = payment_mode, status
    db.commit()
    return shipment_id


def test_cod_milestone_advances_shipment_status(client, make_user, db):
    cust = make_user(role="customer", email="ms_cod@tenant1.com")
    admin = make_user(role="admin", email="ms_cod_admin@tenant1.com")
    _tenant(db, cust["user_id"], admin["user_id"])
    sid = _ready_shipment(client, db, cust, "cash_on_pickup")

    r = client.post(f"/api/shipments/{sid}/tracking", json={"status": "picked_up", "location": "Chennai"}, headers=admin["headers"])
    assert r.status_code == 201, r.text
    assert r.json()["status_advanced"] is True
    assert r.json()["shipment_status"] == "picked_up"

    db.expire_all()
    ship = db.query(Shipment).filter(Shipment.id == sid).first()
    assert ship.status == "picked_up"
    assert ship.payment_status == "cash_collected"


def test_blocked_milestone_reports_why_status_did_not_change(client, make_user, db):
    cust = make_user(role="customer", email="ms_prepaid@tenant1.com")
    admin = make_user(role="admin", email="ms_prepaid_admin@tenant1.com")
    _tenant(db, cust["user_id"], admin["user_id"])
    sid = _ready_shipment(client, db, cust, "prepaid_online")  # unpaid prepaid booking

    r = client.post(f"/api/shipments/{sid}/tracking", json={"status": "picked_up"}, headers=admin["headers"])
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["status_advanced"] is False
    assert body["shipment_status"] == "pickup_assigned"
    assert "Payment is pending" in body["status_note"]

    db.expire_all()
    assert db.query(Shipment).filter(Shipment.id == sid).first().status == "pickup_assigned"


def test_failed_online_payment_can_switch_to_cash_on_pickup(client, make_user, db):
    cust = make_user(role="customer", email="cod_switch@tenant1.com")
    other = make_user(role="customer", email="cod_switch_other@tenant1.com")
    _tenant(db, cust["user_id"], other["user_id"])
    sid = _shipment(client, cust["headers"])

    assert client.post(f"/api/shipments/{sid}/switch-to-cod", headers=other["headers"]).status_code == 404

    r = client.post(f"/api/shipments/{sid}/switch-to-cod", headers=cust["headers"])
    assert r.status_code == 200, r.text
    assert r.json()["payment_mode"] == "cash_on_pickup"
    assert r.json()["status"] == "booked"
    assert r.json()["payment_status"] != "paid"

    again = client.post(f"/api/shipments/{sid}/switch-to-cod", headers=cust["headers"])
    assert again.status_code == 200  # idempotent


def test_paid_booking_cannot_switch_to_cod(client, make_user, db):
    cust = make_user(role="customer", email="cod_paid@tenant1.com")
    _tenant(db, cust["user_id"])
    sid = _shipment(client, cust["headers"])
    ship = db.query(Shipment).filter(Shipment.id == sid).first()
    ship.payment_status = "paid"
    db.commit()
    r = client.post(f"/api/shipments/{sid}/switch-to-cod", headers=cust["headers"])
    assert r.status_code == 400
