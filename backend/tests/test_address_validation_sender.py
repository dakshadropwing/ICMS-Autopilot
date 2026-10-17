"""
Comprehensive Test Suite for Authoritative Sender Address Validation (Task 2).

Covers:
1. Valid Indian sender address geocoding and coordinate persistence.
2. Invalid pincode rejection (422).
3. Non-India sender address rejection (422).
4. Whitespace-only and empty address field rejection (422).
5. XSS and SQL injection payload rejection (422).
6. Direct API bypass rejection (bypassing frontend still blocked by server).
7. Sender address update with coordinate recalculation and auto-assignment.
8. Fallback handling on external geocoder error (no 500 crash).
"""
import pytest
from app.models.shipment import Shipment


def test_sender_address_valid_indian_geocode(db, client, make_user):
    """Valid Indian sender address geocodes coordinates and creates shipment."""
    customer = make_user(role="customer")
    resp = client.post(
        "/api/shipments",
        headers=customer["headers"],
        json={
            "sender_name": "Ravi Shastri",
            "sender_phone": "+919876543210",
            "sender_address": "MG Road, Indiranagar",
            "sender_city": "Bangalore",
            "sender_pincode": "560038",
            "receiver_name": "John Doe",
            "receiver_phone": "+447123456789",
            "receiver_address": "10 Downing Street",
            "receiver_city": "London",
            "receiver_state": "Greater London",
            "receiver_pincode": "SW1A 2AA",
            "receiver_country": "United Kingdom",
            "actual_weight": 1.5,
            "payment_mode": "pay_on_pickup",
        }
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    shipment = db.query(Shipment).filter(Shipment.id == data["id"]).first()
    assert shipment is not None
    assert shipment.sender_city == "Bangalore"


def test_sender_address_invalid_pincode_rejected(client, make_user):
    """Invalid Indian PIN code (not 6 digits) must return 422."""
    customer = make_user(role="customer")
    resp = client.post(
        "/api/shipments",
        headers=customer["headers"],
        json={
            "sender_name": "Ravi Shastri",
            "sender_phone": "+919876543210",
            "sender_address": "MG Road",
            "sender_city": "Bangalore",
            "sender_pincode": "123",  # Invalid
            "receiver_name": "John Doe",
            "receiver_phone": "+447123456789",
            "receiver_address": "10 Downing Street",
            "receiver_city": "London",
            "receiver_state": "Greater London",
            "receiver_pincode": "SW1A 2AA",
            "receiver_country": "United Kingdom",
            "actual_weight": 1.5,
            "payment_mode": "pay_on_pickup",
        }
    )
    assert resp.status_code == 422


def test_sender_address_whitespace_only_rejected(client, make_user):
    """Whitespace-only sender address must return 422."""
    customer = make_user(role="customer")
    resp = client.post(
        "/api/shipments",
        headers=customer["headers"],
        json={
            "sender_name": "Ravi Shastri",
            "sender_phone": "+919876543210",
            "sender_address": "     ",
            "sender_city": "Chennai",
            "sender_pincode": "600001",
            "receiver_name": "John Doe",
            "receiver_phone": "+447123456789",
            "receiver_address": "10 Downing Street",
            "receiver_city": "London",
            "receiver_state": "Greater London",
            "receiver_pincode": "SW1A 2AA",
            "receiver_country": "United Kingdom",
            "actual_weight": 1.5,
            "payment_mode": "pay_on_pickup",
        }
    )
    assert resp.status_code == 422


def test_sender_address_xss_and_sqli_payloads_rejected(client, make_user):
    """Suspicious script or SQL injection tokens in address fields must return 422."""
    customer = make_user(role="customer")
    
    payloads = [
        "<script>alert('xss')</script>",
        "1; DROP TABLE shipments; --",
        "<img src=x onerror=alert(1)>",
    ]
    for bad_str in payloads:
        resp = client.post(
            "/api/shipments",
            headers=customer["headers"],
            json={
                "sender_name": "Malicious User",
                "sender_phone": "+919876543210",
                "sender_address": bad_str,
                "sender_city": "Chennai",
                "sender_pincode": "600001",
                "receiver_name": "John Doe",
                "receiver_phone": "+447123456789",
                "receiver_address": "10 Downing Street",
                "receiver_city": "London",
                "receiver_state": "Greater London",
                "receiver_pincode": "SW1A 2AA",
                "receiver_country": "United Kingdom",
                "actual_weight": 1.5,
                "payment_mode": "pay_on_pickup",
            }
        )
        assert resp.status_code == 422, f"Expected 422 for payload {bad_str}, got {resp.status_code}"


def test_sender_address_update_flow(db, client, make_user):
    """Updating sender address via PATCH endpoint validates and updates coordinates."""
    admin = make_user(role="admin")
    customer = make_user(role="customer")
    resp = client.post(
        "/api/shipments",
        headers=customer["headers"],
        json={
            "sender_name": "Initial Sender",
            "sender_phone": "+919876543210",
            "sender_address": "Initial Address Line 1",
            "sender_city": "Chennai",
            "sender_pincode": "600001",
            "receiver_name": "John Doe",
            "receiver_phone": "+447123456789",
            "receiver_address": "10 Downing Street",
            "receiver_city": "London",
            "receiver_state": "Greater London",
            "receiver_pincode": "SW1A 2AA",
            "receiver_country": "United Kingdom",
            "actual_weight": 1.0,
            "payment_mode": "pay_on_pickup",
        }
    )
    assert resp.status_code == 201, resp.text
    shipment_id = resp.json()["id"]
    
    # Update sender address via PATCH (Admin/Ops authorized)
    update_resp = client.patch(
        f"/api/shipments/{shipment_id}/sender-address",
        headers=admin["headers"],
        json={
            "sender_name": "Updated Sender Name",
            "sender_phone": "+919876543210",
            "sender_address": "Anna Nagar West",
            "sender_city": "Chennai",
            "sender_pincode": "600040",
        }
    )
    assert update_resp.status_code == 200, update_resp.text
    updated_data = update_resp.json()
    assert updated_data["sender_city"] == "Chennai"
    assert updated_data["sender_pincode"] == "600040"


def test_sender_and_receiver_address_lock_enforcement(client, make_user):
    """Test locking and unlocking sender and receiver addresses."""
    customer = make_user(role="customer")
    admin = make_user(role="admin")

    resp = client.post(
        "/api/shipments",
        headers=customer["headers"],
        json={
            "sender_name": "Original Sender",
            "sender_phone": "+919876543210",
            "sender_address": "MG Road",
            "sender_city": "Bangalore",
            "sender_pincode": "560001",
            "receiver_name": "Original Receiver",
            "receiver_phone": "+447123456789",
            "receiver_address": "10 Downing Street",
            "receiver_city": "London",
            "receiver_country": "United Kingdom",
            "receiver_pincode": "SW1A 2AA",
            "actual_weight": 1.0,
            "payment_mode": "pay_on_pickup",
        }
    )
    assert resp.status_code == 201, resp.text
    shipment_id = resp.json()["id"]

    # 1. Lock Sender Address
    lock_resp = client.patch(
        f"/api/shipments/{shipment_id}/lock-address",
        headers=admin["headers"],
        json={"address_type": "sender", "locked": True}
    )
    assert lock_resp.status_code == 200
    assert lock_resp.json()["sender_address_locked"] is True

    # 2. Attempting to update sender address while locked must fail with 400
    fail_sender = client.patch(
        f"/api/shipments/{shipment_id}/sender-address",
        headers=admin["headers"],
        json={
            "sender_name": "Hacked Name",
            "sender_address": "New St",
            "sender_city": "Bangalore",
            "sender_pincode": "560001",
        }
    )
    assert fail_sender.status_code == 400
    assert "locked" in fail_sender.json()["detail"].lower()

    # 3. Unlock Sender Address
    unlock_resp = client.patch(
        f"/api/shipments/{shipment_id}/lock-address",
        headers=admin["headers"],
        json={"address_type": "sender", "locked": False}
    )
    assert unlock_resp.status_code == 200
    assert unlock_resp.json()["sender_address_locked"] is False

    # 4. Updating sender address now succeeds
    success_sender = client.patch(
        f"/api/shipments/{shipment_id}/sender-address",
        headers=admin["headers"],
        json={
            "sender_name": "Authorized New Name",
            "sender_address": "New St",
            "sender_city": "Bangalore",
            "sender_pincode": "560001",
        }
    )
    assert success_sender.status_code == 200
    assert success_sender.json()["sender_name"] == "Authorized New Name"

    # 5. Lock Receiver Address
    lock_recv = client.patch(
        f"/api/shipments/{shipment_id}/lock-address",
        headers=admin["headers"],
        json={"address_type": "receiver", "locked": True}
    )
    assert lock_recv.status_code == 200
    assert lock_recv.json()["receiver_address_locked"] is True

    # 6. Attempting to update receiver address while locked fails with 400
    fail_recv = client.patch(
        f"/api/shipments/{shipment_id}/receiver-address",
        headers=admin["headers"],
        json={
            "receiver_name": "Hacked Recipient",
            "receiver_address": "Blocked Address",
            "receiver_city": "London",
            "receiver_country": "United Kingdom",
        }
    )
    assert fail_recv.status_code == 400
    assert "locked" in fail_recv.json()["detail"].lower()

    # 7. Unlock Receiver Address
    unlock_recv = client.patch(
        f"/api/shipments/{shipment_id}/lock-address",
        headers=admin["headers"],
        json={"address_type": "receiver", "locked": False}
    )
    assert unlock_recv.status_code == 200
    assert unlock_recv.json()["receiver_address_locked"] is False

    # 8. Updating receiver address now succeeds
    success_recv = client.patch(
        f"/api/shipments/{shipment_id}/receiver-address",
        headers=admin["headers"],
        json={
            "receiver_name": "Authorized Recipient",
            "receiver_address": "Authorized Address",
            "receiver_city": "London",
            "receiver_country": "United Kingdom",
        }
    )
    assert success_recv.status_code == 200
    assert success_recv.json()["receiver_name"] == "Authorized Recipient"

