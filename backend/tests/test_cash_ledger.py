from app.models.cash import CashTransaction
from app.models.shipment import Shipment
from app.models.tenant import Tenant, TenantFeature
from app.models.user import User


def _shipment(client, headers):
    res = client.post("/api/shipments", json={
        "sender_name": "Test Sender", "sender_phone": "+919876543210",
        "sender_address": "101 High Street", "sender_city": "Mumbai",
        "sender_state": "MH", "sender_pincode": "400001",
        "receiver_name": "Test Receiver", "receiver_phone": "+12125550199",
        "receiver_address": "456 Broadway Ave", "receiver_city": "New York",
        "receiver_state": "NY", "receiver_pincode": "10001", "receiver_country": "US",
        "box_count": 1, "actual_weight": 2.0, "is_documents": False,
        "declared_value": 5000,
    }, headers=headers)
    assert res.status_code == 201, res.text
    return res.json()["id"]


def _users(make_user, db, tag, tenant_id=1):
    if not db.query(Tenant).filter(Tenant.id == tenant_id).first():
        db.add(Tenant(id=tenant_id, company_name=f"Cash Tenant {tenant_id}", slug=f"cash-t-{tenant_id}", is_active=True, status="active"))
        db.commit()
    cust = make_user(role="customer", email=f"cl_{tag}_c@tenant{tenant_id}.com")
    fin = make_user(role="finance", email=f"cl_{tag}_f@tenant{tenant_id}.com")
    db.query(User).filter(User.id.in_([cust["user_id"], fin["user_id"]])).update({"tenant_id": tenant_id}, synchronize_session=False)
    feat = db.query(TenantFeature).filter(
        TenantFeature.tenant_id == tenant_id,
        TenantFeature.feature_key == "branch_cod_reconciliation",
    ).first()
    if feat is None:
        db.add(TenantFeature(tenant_id=tenant_id, feature_key="branch_cod_reconciliation", is_enabled=True))
    else:
        feat.is_enabled = True
    db.commit()
    return cust, fin


def test_cod_settled_by_staff_lands_in_the_ledger(client, make_user, db):
    cust, fin = _users(make_user, db, "staff")
    sid = _shipment(client, cust["headers"])
    db.query(Shipment).filter(Shipment.id == sid).update({"payment_mode": "cash_on_pickup", "status": "pickup_assigned"})
    db.commit()

    r = client.patch(f"/api/shipments/{sid}/status", json={"status": "picked_up"}, headers=fin["headers"])
    # finance cannot drive status; use the manual mark-paid path instead
    paid = client.post(f"/api/payments/{sid}/mark-paid", json={"payment_mode": "cash"}, headers=fin["headers"])
    assert paid.status_code == 200, paid.text

    rows = client.get("/api/cash/transactions", headers=fin["headers"]).json()
    assert [t["shipment_id"] for t in rows] == [sid]
    assert rows[0]["is_reconciled"] is False


def test_summary_and_backfill_expose_unledgered_cod(client, make_user, db):
    cust, fin = _users(make_user, db, "bf")
    settled = _shipment(client, cust["headers"])
    outstanding = _shipment(client, cust["headers"])
    db.query(Shipment).filter(Shipment.id == settled).update({"payment_mode": "cod", "payment_status": "paid"})
    db.query(Shipment).filter(Shipment.id == outstanding).update({"payment_mode": "cash_on_pickup", "payment_status": "pending"})
    db.commit()

    s = client.get("/api/cash/summary", headers=fin["headers"]).json()
    assert s["unledgered_count"] >= 1 and s["unledgered_amount"] > 0
    assert s["outstanding_count"] >= 1 and s["outstanding_amount"] > 0
    before_ids = {t["shipment_id"] for t in client.get("/api/cash/transactions", headers=fin["headers"]).json()}
    assert settled not in before_ids

    made = client.post("/api/cash/backfill", headers=fin["headers"])
    assert made.status_code == 200, made.text
    assert made.json()["created"] >= 1
    assert client.post("/api/cash/backfill", headers=fin["headers"]).json()["created"] == 0  # idempotent

    after_ids = {t["shipment_id"] for t in client.get("/api/cash/transactions", headers=fin["headers"]).json()}
    assert settled in after_ids
    assert outstanding not in after_ids  # still unpaid: nothing to ledger yet
    assert client.get("/api/cash/summary", headers=fin["headers"]).json()["unledgered_count"] == 0


def test_reconcile_is_tenant_scoped(client, make_user, db):
    cust, fin = _users(make_user, db, "t1", tenant_id=1)
    _c2, fin2 = _users(make_user, db, "t2", tenant_id=2)
    sid = _shipment(client, cust["headers"])
    db.query(Shipment).filter(Shipment.id == sid).update({"payment_mode": "cod", "payment_status": "paid"})
    db.commit()
    client.post("/api/cash/backfill", headers=fin["headers"])
    txn = db.query(CashTransaction).filter(CashTransaction.shipment_id == sid).first()

    other = client.post("/api/cash/reconcile", json={"transaction_ids": [txn.id]}, headers=fin2["headers"])
    assert other.status_code == 200 and other.json()["reconciled"] == 0
    db.expire_all()
    assert db.query(CashTransaction).filter(CashTransaction.id == txn.id).first().is_reconciled is False

    own = client.post("/api/cash/reconcile", json={"transaction_ids": [txn.id]}, headers=fin["headers"])
    assert own.json()["reconciled"] == 1
