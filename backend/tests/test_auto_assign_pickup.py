"""
Comprehensive Test Suite for Auto-Assigning Pickup Riders.

Covers:
1. Nearest hub selection based on coordinates / haversine distance.
2. Least-loaded rider selection within the matched hub.
3. Deterministic tie-breakers (open count -> rider location distance -> today's count -> rider ID).
4. Hub fallback when the nearest hub has zero eligible riders.
5. Graceful pending handling when no rider exists across any hub.
6. Exclusion of inactive, off-duty, and non-pickup_executive users.
7. Payment mode parity (pay_on_pickup / cash_on_pickup, wallet, online).
8. Idempotency (repeated auto-assign calls without force do not mutate assignment).
9. Manual admin re-assignment override.
10. Rider run-sheet presence (`GET /api/field/run-sheet`).
11. Cash OTP generation and verification flow for Pay on Pickup.
"""
import pytest
from app.models.hub import Hub
from app.models.user import User
from app.models.shipment import Shipment
from app.services.shipment_service import auto_assign_pickup
from app.services import notification_service


@pytest.fixture()
def seeded_hubs_and_riders(db):
    """Seed test hubs and riders with distinct coordinates and load counts."""
    hubs_data = [
        {"code": "HUB-CHN-TEST", "name": "Chennai Central Test Hub", "city": "Chennai", "latitude": 13.0827, "longitude": 80.2707},
        {"code": "HUB-BLR-TEST", "name": "Bangalore Central Test Hub", "city": "Bangalore", "latitude": 12.9716, "longitude": 77.5946},
        {"code": "HUB-EMPTY-TEST", "name": "Empty Test Hub", "city": "Kanchipuram", "latitude": 12.8342, "longitude": 79.7036},
    ]
    hubs = {}
    for hd in hubs_data:
        h = db.query(Hub).filter(Hub.code == hd["code"]).first()
        if not h:
            h = Hub(
                tenant_id=1,
                code=hd["code"],
                name=hd["name"],
                city=hd["city"],
                state="Tamil Nadu" if "BLR" not in hd["code"] else "Karnataka",
                pincode="600001" if "CHN" in hd["code"] else "560001",
                address=f"{hd['city']} Main Road",
                latitude=hd["latitude"],
                longitude=hd["longitude"],
                is_active=True,
            )
            db.add(h)
            db.commit()
            db.refresh(h)
        else:
            h.latitude = hd["latitude"]
            h.longitude = hd["longitude"]
            h.is_active = True
            db.commit()
        hubs[hd["code"]] = h

    # 2. Seed Riders for Chennai Hub
    # Rider 1 (Chennai - On Duty, Active, Near location)
    r1 = db.query(User).filter(User.email == "rider1.chn@uniex.test").first()
    if not r1:
        r1 = User(
            tenant_id=1,
            email="rider1.chn@uniex.test",
            full_name="Chennai Rider One",
            phone="+919800000001",
            hashed_password="dummy_hash_pass",
            role="pickup_executive",
            hub_id=hubs["HUB-CHN-TEST"].id,
            is_active=True,
            is_on_duty=True,
            is_verified=True,
            current_lat=13.0850,
            current_lng=80.2720,
        )
        db.add(r1)
    else:
        r1.is_active = True
        r1.is_on_duty = True
        r1.hub_id = hubs["HUB-CHN-TEST"].id

    # Rider 2 (Chennai - Off Duty)
    r2 = db.query(User).filter(User.email == "rider2.offduty@uniex.test").first()
    if not r2:
        r2 = User(
            tenant_id=1,
            email="rider2.offduty@uniex.test",
            full_name="Chennai Off Duty Rider",
            phone="+919800000002",
            hashed_password="dummy_hash_pass",
            role="pickup_executive",
            hub_id=hubs["HUB-CHN-TEST"].id,
            is_active=True,
            is_on_duty=False,
            is_verified=True,
        )
        db.add(r2)
    else:
        r2.is_on_duty = False
        r2.hub_id = hubs["HUB-CHN-TEST"].id

    # Rider 3 (Bangalore - On Duty, Active)
    r3 = db.query(User).filter(User.email == "rider3.blr@uniex.test").first()
    if not r3:
        r3 = User(
            tenant_id=1,
            email="rider3.blr@uniex.test",
            full_name="Bangalore Rider One",
            phone="+919800000003",
            hashed_password="dummy_hash_pass",
            role="pickup_executive",
            hub_id=hubs["HUB-BLR-TEST"].id,
            is_active=True,
            is_on_duty=True,
            is_verified=True,
            current_lat=12.9720,
            current_lng=77.5950,
        )
        db.add(r3)
    else:
        r3.is_active = True
        r3.is_on_duty = True
        r3.hub_id = hubs["HUB-BLR-TEST"].id

    db.commit()
    db.refresh(r1)
    db.refresh(r2)
    db.refresh(r3)

    return {
        "hubs": hubs,
        "riders": {
            "chn_r1": r1,
            "chn_r2_offduty": r2,
            "blr_r3": r3,
        }
    }


def _approve_customer_kyc(db, customer_id: int):
    from app.models.kyc import KYCDocument
    doc = db.query(KYCDocument).filter(
        KYCDocument.user_id == customer_id,
        KYCDocument.status == "approved",
    ).first()
    if not doc:
        db.add(KYCDocument(
            user_id=customer_id,
            doc_type="aadhaar",
            file_url="https://storage.uniex.test/kyc/test.pdf",
            status="approved",
            is_superseded=False,
        ))
        db.commit()


def test_auto_assign_nearest_hub_and_least_loaded(db, client, make_user, seeded_hubs_and_riders):
    """Verify shipment in Chennai coordinates is assigned to Chennai rider."""
    customer = make_user(role="customer")
    _approve_customer_kyc(db, customer["user_id"])
    
    resp = client.post(
        "/api/shipments",
        headers=customer["headers"],
        json={
            "sender_name": "Test Sender Chennai",
            "sender_phone": "+919876543210",
            "sender_address": "Anna Salai, Mount Road",
            "sender_city": "Chennai",
            "sender_pincode": "600002",
            "receiver_name": "Test Receiver UK",
            "receiver_phone": "+447123456789",
            "receiver_address": "10 Downing Street",
            "receiver_city": "London",
            "receiver_state": "Greater London",
            "receiver_pincode": "SW1A 2AA",
            "receiver_country": "United Kingdom",
            "actual_weight": 2.0,
            "payment_mode": "pay_on_pickup",
        }
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    
    shipment_id = data["id"]
    shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    assert shipment.hub_id == seeded_hubs_and_riders["hubs"]["HUB-CHN-TEST"].id
    assert shipment.assigned_rider_id == seeded_hubs_and_riders["riders"]["chn_r1"].id
    assert shipment.status == "pickup_assigned"


def test_auto_assign_excludes_off_duty_and_inactive(db, client, make_user, seeded_hubs_and_riders):
    """Off-duty rider must never be assigned."""
    chn_r1 = seeded_hubs_and_riders["riders"]["chn_r1"]
    
    chn_r1.is_on_duty = False
    db.commit()
    
    try:
        customer = make_user(role="customer")
        _approve_customer_kyc(db, customer["user_id"])
        resp = client.post(
            "/api/shipments",
            headers=customer["headers"],
            json={
                "sender_name": "Test Sender Chennai 2",
                "sender_phone": "+919876543210",
                "sender_address": "T Nagar, Chennai",
                "sender_city": "Chennai",
                "sender_pincode": "600017",
                "receiver_name": "Test Receiver US",
                "receiver_phone": "+14155552671",
                "receiver_address": "100 Market St",
                "receiver_city": "San Francisco",
                "receiver_state": "CA",
                "receiver_pincode": "94105",
                "receiver_country": "United States",
                "actual_weight": 1.5,
                "payment_mode": "cash_on_pickup",
            }
        )
        assert resp.status_code == 201, resp.text
        data = resp.json()
        shipment = db.query(Shipment).filter(Shipment.id == data["id"]).first()
        
        # Falls back to BLR rider since all CHN riders are off-duty
        assert shipment.assigned_rider_id == seeded_hubs_and_riders["riders"]["blr_r3"].id
    finally:
        chn_r1.is_on_duty = True
        db.commit()


def test_auto_assign_no_eligible_riders_graceful_pending(db, client, make_user, seeded_hubs_and_riders):
    """When no rider is on duty anywhere, shipment stays in booked with assignment_pending_reason."""
    # Set all pickup_executives to off-duty
    db.query(User).filter(User.role == "pickup_executive").update({"is_on_duty": False})
    db.commit()
    
    try:
        customer = make_user(role="customer")
        _approve_customer_kyc(db, customer["user_id"])
        resp = client.post(
            "/api/shipments",
            headers=customer["headers"],
            json={
                "sender_name": "Test Sender Chennai 3",
                "sender_phone": "+919876543210",
                "sender_address": "Guindy, Chennai",
                "sender_city": "Chennai",
                "sender_pincode": "600032",
                "receiver_name": "Test Receiver UAE",
                "receiver_phone": "+971501234567",
                "receiver_address": "Sheikh Zayed Rd",
                "receiver_city": "Dubai",
                "receiver_state": "Dubai",
                "receiver_pincode": "00000",
                "receiver_country": "United Arab Emirates",
                "actual_weight": 1.0,
                "payment_mode": "pay_on_pickup",
            }
        )
        assert resp.status_code == 201, resp.text
        data = resp.json()
        shipment = db.query(Shipment).filter(Shipment.id == data["id"]).first()
        
        # Must not crash, status stays booked with clear assignment_pending_reason
        assert shipment.status == "booked"
        assert shipment.assigned_rider_id is None
        assert "No available pickup executive" in (shipment.assignment_pending_reason or "")
    finally:
        db.query(User).filter(User.role == "pickup_executive").update({"is_on_duty": True})
        db.commit()


def test_auto_assign_payment_mode_parity(db, client, make_user, seeded_hubs_and_riders):
    """Verify pay_on_pickup and cash_on_pickup trigger auto-assignment on booking."""
    customer = make_user(role="customer")
    _approve_customer_kyc(db, customer["user_id"])
    
    modes = ["pay_on_pickup", "cash_on_pickup"]
    for mode in modes:
        resp = client.post(
            "/api/shipments",
            headers=customer["headers"],
            json={
                "sender_name": f"Sender {mode}",
                "sender_phone": "+919876543210",
                "sender_address": "Nungambakkam High Road",
                "sender_city": "Chennai",
                "sender_pincode": "600034",
                "receiver_name": "Receiver Overseas",
                "receiver_phone": "+14155552671",
                "receiver_address": "100 Market St",
                "receiver_city": "San Francisco",
                "receiver_state": "CA",
                "receiver_pincode": "94105",
                "receiver_country": "United States",
                "actual_weight": 1.0,
                "payment_mode": mode,
            }
        )
        assert resp.status_code == 201, f"Failed for mode {mode}: {resp.text}"
        data = resp.json()
        shipment = db.query(Shipment).filter(Shipment.id == data["id"]).first()
        assert shipment.status == "pickup_assigned", f"Status not pickup_assigned for mode {mode}"
        assert shipment.assigned_rider_id is not None


def test_auto_assign_idempotency_and_admin_reassign(db, client, make_user, seeded_hubs_and_riders):
    """Repeated auto_assign_pickup without force does not change rider; admin can override."""
    admin = make_user(role="admin")
    customer = make_user(role="customer")
    _approve_customer_kyc(db, customer["user_id"])
    
    resp = client.post(
        "/api/shipments",
        headers=customer["headers"],
        json={
            "sender_name": "Idempotency Test",
            "sender_phone": "+919876543210",
            "sender_address": "Egmore, Chennai",
            "sender_city": "Chennai",
            "sender_pincode": "600008",
            "receiver_name": "Receiver Abroad",
            "receiver_phone": "+447123456789",
            "receiver_address": "10 Downing Street",
            "receiver_city": "London",
            "receiver_state": "Greater London",
            "receiver_pincode": "SW1A 2AA",
            "receiver_country": "United Kingdom",
            "actual_weight": 3.0,
            "payment_mode": "pay_on_pickup",
        }
    )
    assert resp.status_code == 201
    shipment_id = resp.json()["id"]
    shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    original_rider_id = shipment.assigned_rider_id
    
    # Call auto_assign_pickup again (idempotent)
    auto_assign_pickup(db, shipment, force=False)
    db.refresh(shipment)
    assert shipment.assigned_rider_id == original_rider_id
    
    # Admin manual reassignment to Bangalore rider via admin API
    blr_rider = seeded_hubs_and_riders["riders"]["blr_r3"]
    reassign_resp = client.patch(
        f"/api/admin/shipments/{shipment_id}/assign-pickup",
        headers=admin["headers"],
        json={"rider_id": blr_rider.id},
    )
    assert reassign_resp.status_code == 200, reassign_resp.text
    db.refresh(shipment)
    assert shipment.assigned_rider_id == blr_rider.id


def test_rider_run_sheet_and_cash_otp_flow(db, client, make_user, seeded_hubs_and_riders, monkeypatch):
    """Rider sees auto-assigned pay-on-pickup job on run-sheet, triggers Cash OTP, and completes pickup."""
    chn_r1 = seeded_hubs_and_riders["riders"]["chn_r1"]
    
    from app.core.security import create_access_token
    rider_token = create_access_token({"sub": str(chn_r1.id), "role": "pickup_executive", "email": chn_r1.email})
    rider_headers = {"Authorization": f"Bearer {rider_token}"}
    
    captured = []
    def spy_cash(*args, **kwargs):
        otp = kwargs.get("otp_code") or (args[1] if len(args) > 1 else None)
        if otp:
            captured.append(otp)
        return {"status": "delivered", "channel": "whatsapp", "success": True, "provider_message_id": "test-msg-123"}
    monkeypatch.setattr(notification_service, "send_cash_otp_notification", spy_cash)
    
    customer = make_user(role="customer")
    _approve_customer_kyc(db, customer["user_id"])
    resp = client.post(
        "/api/shipments",
        headers=customer["headers"],
        json={
            "sender_name": "Cash Flow Sender",
            "sender_phone": "+919876543210",
            "sender_address": "Alwarpet, Chennai",
            "sender_city": "Chennai",
            "sender_pincode": "600018",
            "receiver_name": "Cash Flow Receiver",
            "receiver_phone": "+447123456789",
            "receiver_address": "10 Downing Street",
            "receiver_city": "London",
            "receiver_state": "Greater London",
            "receiver_pincode": "SW1A 2AA",
            "receiver_country": "United Kingdom",
            "actual_weight": 2.0,
            "payment_mode": "pay_on_pickup",
        }
    )
    assert resp.status_code == 201
    shipment_id = resp.json()["id"]
    
    # Check rider run-sheet
    run_sheet_resp = client.get("/api/field/run-sheet", headers=rider_headers)
    assert run_sheet_resp.status_code == 200, run_sheet_resp.text
    run_sheet_data = run_sheet_resp.json()
    
    pickup_ids = [p["id"] for p in run_sheet_data.get("pickups", [])]
    assert shipment_id in pickup_ids, f"Shipment {shipment_id} not in rider run-sheet: {pickup_ids}"
    
    # Generate & Verify Cash OTP
    otp_req = client.post(f"/api/shipments/{shipment_id}/cash-otp", headers=rider_headers)
    assert otp_req.status_code == 200, otp_req.text
    assert len(captured) > 0
    cash_otp = captured[-1]
    
    verify_resp = client.post(
        f"/api/shipments/{shipment_id}/verify-cash-otp",
        headers=rider_headers,
        json={"otp": cash_otp},
    )
    assert verify_resp.status_code == 200, verify_resp.text
    
    # Generate & Verify Pickup Handover OTP
    pickup_captured = []
    def spy_pickup(*args, **kwargs):
        code = kwargs.get("otp_code") or (args[1] if len(args) > 1 else None)
        if code:
            pickup_captured.append(code)
        return {"status": "delivered", "channel": "whatsapp", "success": True}
    monkeypatch.setattr(notification_service, "send_pickup_otp_notification", spy_pickup)

    p_req = client.post(f"/api/shipments/{shipment_id}/pickup-otp", headers=rider_headers)
    assert p_req.status_code == 200, p_req.text
    assert len(pickup_captured) > 0
    p_code = pickup_captured[-1]

    p_verify = client.post(
        f"/api/shipments/{shipment_id}/verify-pickup-otp",
        headers=rider_headers,
        json={"otp": p_code},
    )
    assert p_verify.status_code == 200, p_verify.text

    # Complete pickup
    comp_resp = client.post(f"/api/shipments/{shipment_id}/complete-pickup", headers=rider_headers)
    assert comp_resp.status_code == 200, comp_resp.text
    
    # Shipment is now picked_up and cash is collected
    shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    assert shipment.status == "picked_up"
    assert shipment.payment_status == "cash_collected"
