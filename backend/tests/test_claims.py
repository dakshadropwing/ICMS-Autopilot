import pytest
from app.models.user import User
from app.models.shipment import Shipment
from app.models.wallet import WalletAccount, WalletTransaction
from app.models.claim import Claim


def _create_sample_shipment(client, auth_headers, customer_id, tenant_id=1):
    res = client.post("/api/shipments", json={
        "sender_name": "Test Sender",
        "sender_phone": "+919876543210",
        "sender_address": "101 High Street",
        "sender_city": "Mumbai",
        "sender_state": "MH",
        "sender_pincode": "400001",
        "receiver_name": "Test Receiver",
        "receiver_phone": "+12125550199",
        "receiver_address": "456 Broadway Ave",
        "receiver_city": "New York",
        "receiver_state": "NY",
        "receiver_pincode": "10001",
        "receiver_country": "US",
        "box_count": 1,
        "actual_weight": 2.0,
        "is_documents": False,
        "declared_value": 5000,
        "courier_name": "TestCarrier",
    }, headers=auth_headers)
    assert res.status_code == 201, res.text
    return res.json()["id"]


def test_claims_lifecycle_and_wallet_refund(client, make_user, db):
    # Setup Customer & Admin
    cust_auth = make_user(role="customer", email="claim_cust@tenant1.com")
    admin_auth = make_user(role="admin", email="claim_admin@tenant1.com")

    c_user = db.query(User).filter(User.id == cust_auth["user_id"]).first()
    c_user.tenant_id = 1
    a_user = db.query(User).filter(User.id == admin_auth["user_id"]).first()
    a_user.tenant_id = 1
    db.commit()

    # Create shipment
    shipment_id = _create_sample_shipment(client, cust_auth["headers"], c_user.id)

    # 1. Customer files claim
    claim_payload = {
        "shipment_id": shipment_id,
        "claim_type": "DAMAGED",
        "amount_claimed": 1250.0,
        "currency": "INR",
        "description": "Outer carton arrived crushed and perfume bottle inside shattered.",
        "evidence_urls": ["https://storage.uniex.com/photos/broken1.jpg"],
    }
    r_file = client.post("/api/claims", json=claim_payload, headers=cust_auth["headers"])
    assert r_file.status_code == 201, r_file.text
    claim_data = r_file.json()
    assert claim_data["claim_number"].startswith("CLM-")
    assert claim_data["status"] == "SUBMITTED"
    assert claim_data["amount_claimed"] == 1250.0
    claim_id = claim_data["id"]

    # 2. Duplicate active claim check
    r_dup = client.post("/api/claims", json=claim_payload, headers=cust_auth["headers"])
    assert r_dup.status_code == 400
    assert "already pending" in r_dup.json()["detail"]

    # 3. Customer views their claims
    r_my = client.get("/api/claims/my-claims", headers=cust_auth["headers"])
    assert r_my.status_code == 200
    assert len(r_my.json()) >= 1
    assert any(c["id"] == claim_id for c in r_my.json())

    # 4. Admin lists claims and verifies summary metrics
    r_admin_list = client.get("/api/admin/claims", headers=admin_auth["headers"])
    assert r_admin_list.status_code == 200
    summary = r_admin_list.json()
    assert summary["total_claims"] >= 1
    assert summary["open_pending"] >= 1

    # 5. Admin adjudicates with approval + WALLET_REFUND
    adj_payload = {
        "status": "APPROVED",
        "amount_approved": 1200.0,
        "resolution_notes": "Carrier inspection confirmed severe transit impact. Approving full merchandise cost.",
        "insurer_reference": "INS-POL-88392",
        "settlement_type": "WALLET_REFUND",
    }
    r_adj = client.post(f"/api/admin/claims/{claim_id}/adjudicate", json=adj_payload, headers=admin_auth["headers"])
    assert r_adj.status_code == 200, r_adj.text
    settled_data = r_adj.json()
    assert settled_data["status"] == "SETTLED"
    assert settled_data["amount_approved"] == 1200.0
    assert settled_data["refund_wallet_tx_id"] is not None

    # Verify wallet was credited
    wallet = db.query(WalletAccount).filter(WalletAccount.user_id == c_user.id).first()
    assert wallet is not None
    assert wallet.balance == 1200.0

    tx = db.query(WalletTransaction).filter(WalletTransaction.id == settled_data["refund_wallet_tx_id"]).first()
    assert tx is not None
    assert tx.amount == 1200.0
    assert tx.transaction_type == "refund"


def test_claims_tenant_isolation(client, make_user, db):
    # Customer 1 on Tenant 1
    c1_auth = make_user(role="customer", email="t1_cust@tenant1.com")
    db.query(User).filter(User.id == c1_auth["user_id"]).update({"tenant_id": 1})
    db.commit()

    # Customer 2 on Tenant 2
    c2_auth = make_user(role="customer", email="t2_cust@tenant2.com")
    db.query(User).filter(User.id == c2_auth["user_id"]).update({"tenant_id": 2})
    db.commit()

    # Admin 2 on Tenant 2
    a2_auth = make_user(role="admin", email="t2_admin@tenant2.com")
    db.query(User).filter(User.id == a2_auth["user_id"]).update({"tenant_id": 2})
    db.commit()

    s1_id = _create_sample_shipment(client, c1_auth["headers"], c1_auth["user_id"], tenant_id=1)

    # Customer 1 files claim
    r_file = client.post("/api/claims", json={
        "shipment_id": s1_id,
        "claim_type": "LOST",
        "amount_claimed": 500.0,
        "description": "Parcel lost during transit to USA.",
    }, headers=c1_auth["headers"])
    assert r_file.status_code == 201
    claim1_id = r_file.json()["id"]

    # Customer 2 cannot view Claim 1
    r_c2 = client.get(f"/api/claims/{claim1_id}", headers=c2_auth["headers"])
    assert r_c2.status_code in (403, 404)

    # Admin 2 on Tenant 2 cannot see Claim 1 in their claims list
    r_a2_list = client.get("/api/admin/claims", headers=a2_auth["headers"])
    assert r_a2_list.status_code == 200
    t2_claim_ids = [c["id"] for c in r_a2_list.json()["claims"]]
    assert claim1_id not in t2_claim_ids


def test_claim_rejects_non_http_evidence_urls(client, make_user, db):
    cust = make_user(role="customer", email="ev_cust@tenant1.com")
    db.query(User).filter(User.id == cust["user_id"]).update({"tenant_id": 1})
    db.commit()
    shipment_id = _create_sample_shipment(client, cust["headers"], cust["user_id"])

    r = client.post("/api/claims", json={
        "shipment_id": shipment_id,
        "claim_type": "DAMAGED",
        "amount_claimed": 100.0,
        "description": "Box crushed in transit, contents broken.",
        "evidence_urls": ["javascript:alert(1)"],
    }, headers=cust["headers"])
    assert r.status_code == 422


def test_finalised_claim_cannot_be_readjudicated(client, make_user, db):
    cust = make_user(role="customer", email="fin_cust@tenant1.com")
    admin = make_user(role="admin", email="fin_admin@tenant1.com")
    db.query(User).filter(User.id.in_([cust["user_id"], admin["user_id"]])).update(
        {"tenant_id": 1}, synchronize_session=False
    )
    db.commit()
    shipment_id = _create_sample_shipment(client, cust["headers"], cust["user_id"])
    claim_id = client.post("/api/claims", json={
        "shipment_id": shipment_id,
        "claim_type": "LOST",
        "amount_claimed": 300.0,
        "description": "Parcel never arrived at destination.",
    }, headers=cust["headers"]).json()["id"]

    first = client.post(f"/api/admin/claims/{claim_id}/adjudicate", json={
        "status": "APPROVED", "amount_approved": 300.0, "settlement_type": "WALLET_REFUND",
    }, headers=admin["headers"])
    assert first.status_code == 200
    assert first.json()["status"] == "SETTLED"

    again = client.post(f"/api/admin/claims/{claim_id}/adjudicate", json={"status": "REJECTED"}, headers=admin["headers"])
    assert again.status_code == 409

    wallet = db.query(WalletAccount).filter(WalletAccount.user_id == cust["user_id"]).first()
    assert wallet.balance == 300.0
