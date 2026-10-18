import datetime
import pytest
from app.models.cash import CashTransaction, Exception_
from app.models.shipment import Shipment


def test_cash_my_transactions_and_handover(client, make_user, db):
    driver = make_user(role="driver")
    ops = make_user(role="operations")

    # Create shipment & cash transaction assigned to driver
    shipment = Shipment(
        tenant_id=1,
        booking_number="ICMS-CASH-001",
        customer_id=driver["user_id"],
        sender_name="Sender One",
        receiver_name="Receiver One",
        receiver_country="USA",
        actual_weight=2.5,
        total_price=1500.0,
        payment_mode="cash_on_pickup",
        payment_status="cash_collected",
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    txn = CashTransaction(
        transaction_ref="CSH-TEST-001",
        shipment_id=shipment.id,
        booking_number=shipment.booking_number,
        awb_number="AWB-1001",
        customer_id=driver["user_id"],
        collector_id=driver["user_id"],
        amount=1500.0,
        is_otp_verified=True,
        collected_at=datetime.datetime.utcnow(),
    )
    db.add(txn)
    db.commit()
    db.refresh(txn)

    # 1. Driver queries GET /api/cash/my-transactions
    resp = client.get("/api/cash/my-transactions", headers=driver["headers"])
    assert resp.status_code == 200, resp.text
    txns = resp.json()
    assert len(txns) == 1
    assert txns[0]["id"] == txn.id
    assert txns[0]["awb_number"] == "AWB-1001"
    assert txns[0]["collector_id"] == driver["user_id"]

    hub_mgr = make_user(role="hub_manager")
    # 2. Driver performs POST /api/cash/handover
    handover_resp = client.post(
        "/api/cash/handover",
        json={
            "transaction_ids": [txn.id],
            "hub_manager_id": hub_mgr["user_id"],
            "hub_manager_name": "Hub Admin Rajesh",
            "note": "Shift end handover",
        },
        headers=driver["headers"],
    )
    assert handover_resp.status_code == 200, handover_resp.text
    res = handover_resp.json()
    assert res["handed_over"] == 1
    assert res["pending_reconciliation"] == 1


def test_measurements_and_weight_mismatch_exception(client, make_user, db):
    driver = make_user(role="driver")
    # Book shipment with 2.0 kg booked weight
    shipment = Shipment(
        tenant_id=1,
        booking_number="ICMS-WEIGHT-001",
        customer_id=driver["user_id"],
        sender_name="Sender Weight",
        sender_address="101 MG Road, Indiranagar",
        sender_city="Bangalore",
        sender_pincode="560038",
        receiver_name="Receiver Weight",
        receiver_address="10 Downing Street",
        receiver_city="London",
        receiver_pincode="SW1A 2AA",
        receiver_country="UK",
        actual_weight=2.0,
        volumetric_weight=2.0,
        chargeable_weight=2.0,
        status="booked",
        payment_status="paid",
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    # PATCH /api/shipments/{id}/measurements with 5.0 kg actual weight (>10% mismatch)
    resp = client.patch(
        f"/api/shipments/{shipment.id}/measurements",
        json={
            "actual_weight": 5.0,
            "boxes": [
                {"length": 40.0, "width": 30.0, "height": 20.0, "actual_weight": 5.0}
            ],
            "notes": "Verified on electronic scale",
        },
        headers=driver["headers"],
    )
    assert resp.status_code == 200, resp.text
    updated = resp.json()
    assert updated["actual_weight"] == 5.0
    assert updated["status"] == "weight_verified"

    # Check that Exception_ row was automatically generated for weight mismatch
    exc = db.query(Exception_).filter(Exception_.shipment_id == shipment.id).first()
    assert exc is not None
    assert exc.exception_type == "weight_mismatch"


def test_idempotency_key_replay(client, make_user, db):
    driver = make_user(role="driver")
    shipment = Shipment(
        tenant_id=1,
        booking_number="ICMS-IDEM-001",
        customer_id=driver["user_id"],
        sender_name="Sender Idem",
        receiver_name="Receiver Idem",
        receiver_country="UAE",
        actual_weight=1.0,
        status="out_for_delivery",
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    idempotency_key = "test-uuid-key-12345"
    ndr_payload = {
        "reason": "customer_unavailable",
        "action_taken": "reschedule",
        "location": "Doorstep",
        "rider_remarks": "Customer not at home",
    }

    # First request
    r1 = client.post(
        f"/api/shipments/{shipment.id}/ndr",
        json=ndr_payload,
        headers={**driver["headers"], "Idempotency-Key": idempotency_key},
    )
    assert r1.status_code == 201, r1.text
    data1 = r1.json()

    # Replay identical request with same key
    r2 = client.post(
        f"/api/shipments/{shipment.id}/ndr",
        json=ndr_payload,
        headers={**driver["headers"], "Idempotency-Key": idempotency_key},
    )
    assert r2.status_code == 201, r2.text
    data2 = r2.json()
    assert data1["id"] == data2["id"]

    # Replay key with DIFFERENT payload => expect 409 Conflict
    r3 = client.post(
        f"/api/shipments/{shipment.id}/ndr",
        json={**ndr_payload, "rider_remarks": "Different remarks"},
        headers={**driver["headers"], "Idempotency-Key": idempotency_key},
    )
    assert r3.status_code == 409


def test_multi_status_filtering_and_operations_lookup(client, make_user, db):
    ops = make_user(role="operations")

    s1 = Shipment(
        tenant_id=1,
        booking_number="ICMS-MULTI-001",
        awb_number="AWB-MULTI-001",
        customer_id=ops["user_id"],
        sender_name="S1",
        receiver_name="R1",
        receiver_country="USA",
        actual_weight=1.0,
        status="booked",
    )
    s2 = Shipment(
        tenant_id=1,
        booking_number="ICMS-MULTI-002",
        awb_number="AWB-MULTI-002",
        customer_id=ops["user_id"],
        sender_name="S2",
        receiver_name="R2",
        receiver_country="UK",
        actual_weight=1.0,
        status="pickup_assigned",
    )
    db.add_all([s1, s2])
    db.commit()

    # Query GET /api/operations/shipments?status=booked,pickup_assigned
    resp = client.get(
        "/api/operations/shipments?status=booked,pickup_assigned",
        headers=ops["headers"],
    )
    assert resp.status_code == 200, resp.text
    shipments = resp.json()
    statuses = {s["status"] for s in shipments}
    assert "booked" in statuses or "pickup_assigned" in statuses

    # Query GET /api/operations/shipments/lookup?awb=AWB-MULTI-001
    lookup_resp = client.get(
        "/api/operations/shipments/lookup?awb=AWB-MULTI-001",
        headers=ops["headers"],
    )
    assert lookup_resp.status_code == 200
    assert lookup_resp.json()["booking_number"] == "ICMS-MULTI-001"

    # Query GET /api/operations/shipments/{id}
    single_resp = client.get(
        f"/api/operations/shipments/{s1.id}",
        headers=ops["headers"],
    )
    assert single_resp.status_code == 200
    assert single_resp.json()["id"] == s1.id


def test_rider_assignment_and_my_shipments(client, make_user, db):
    ops = make_user(role="operations")
    driver = make_user(role="driver")

    shipment = Shipment(
        tenant_id=1,
        booking_number="ICMS-ASSIGN-001",
        customer_id=ops["user_id"],
        sender_name="S1",
        sender_address="101 MG Road, Indiranagar",
        sender_city="Bangalore",
        sender_pincode="560038",
        receiver_name="R1",
        receiver_address="10 Downing Street",
        receiver_city="Singapore",
        receiver_pincode="048624",
        receiver_country="Singapore",
        actual_weight=1.0,
        status="booked",
        payment_status="paid",
    )
    db.add(shipment)
    db.commit()

    # Assign pickup via admin endpoint
    assign_resp = client.patch(
        f"/api/admin/shipments/{shipment.id}/assign-pickup",
        json={"rider_id": driver["user_id"], "slot": "Morning"},
        headers=ops["headers"],
    )
    assert assign_resp.status_code == 200, assign_resp.text
    assigned_data = assign_resp.json()
    assert assigned_data["assigned_rider_id"] == driver["user_id"]
    assert assigned_data["status"] == "pickup_assigned"

    # Driver fetches GET /api/operations/my-shipments
    my_resp = client.get("/api/operations/my-shipments", headers=driver["headers"])
    assert my_resp.status_code == 200, my_resp.text
    my_jobs = my_resp.json()
    assert any(j["id"] == shipment.id for j in my_jobs)


def test_pod_asset_upload_and_delivery_otp(client, make_user, png_bytes, db):
    driver = make_user(role="driver")

    shipment = Shipment(
        tenant_id=1,
        booking_number="ICMS-POD-OTP-001",
        customer_id=driver["user_id"],
        sender_name="Sender POD",
        receiver_name="Receiver POD",
        receiver_country="Canada",
        actual_weight=1.5,
        status="out_for_delivery",
    )
    db.add(shipment)
    db.commit()

    # 1. Test POD asset upload
    asset_resp = client.post(
        f"/api/shipments/{shipment.id}/pod/assets",
        files={"file": ("signature.png", png_bytes, "image/png")},
        data={"kind": "signature"},
        headers=driver["headers"],
    )
    assert asset_resp.status_code == 200, asset_resp.text
    asset = asset_resp.json()
    assert "url" in asset

    # 2. Issue delivery OTP
    otp_issue_resp = client.post(
        f"/api/shipments/{shipment.id}/delivery-otp",
        headers=driver["headers"],
    )
    assert otp_issue_resp.status_code == 200, otp_issue_resp.text
    otp_data = otp_issue_resp.json()
    otp_code = otp_data["otp"]
    assert len(otp_code) == 4

    # 3. Record POD with correct delivery OTP
    pod_resp = client.post(
        f"/api/shipments/{shipment.id}/pod",
        json={
            "receiver_name": "Receiver POD",
            "signature_url": asset["url"],
            "delivery_otp": otp_code,
        },
        headers=driver["headers"],
    )
    assert pod_resp.status_code == 201, pod_resp.text
    pod_out = pod_resp.json()
    assert pod_out["receiver_name"] == "Receiver POD"
    assert pod_out["signature_url"] == asset["url"]
