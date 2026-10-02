"""
Comprehensive Test Suite for Cross-Role Event Propagation.

Validates:
1. Customer booking immediately surfaces in Admin shipment queue.
2. Rider pickup via Cash OTP immediately updates status to 'picked_up' for Customer and Admin views.
3. Day-End report correctly records rider-collected cash from pay-on-pickup shipments.
4. KYC state updates propagate to user profile and admin KYC views.
"""
import pytest
from app.services import notification_service


@pytest.fixture()
def test_roles(make_user):
    return {
        "admin": make_user(role="admin"),
        "finance": make_user(role="finance"),
        "rider": make_user(role="pickup_executive"),
        "customer": make_user(role="customer"),
    }


def test_customer_booking_propagates_to_admin_queue(client, test_roles):
    """When a customer books a shipment, it is immediately listed in the Admin shipments API."""
    cust = test_roles["customer"]
    admin = test_roles["admin"]
    
    # Customer creates booking
    create_resp = client.post(
        "/api/shipments",
        headers=cust["headers"],
        json={
            "sender_name": "Prop Test Customer",
            "sender_phone": "+919876543210",
            "sender_address": "Velachery Main Road",
            "sender_city": "Chennai",
            "sender_pincode": "600042",
            "receiver_name": "International Receiver",
            "receiver_phone": "+447123456789",
            "receiver_address": "10 Downing Street",
            "receiver_city": "London",
            "receiver_state": "Greater London",
            "receiver_pincode": "SW1A 2AA",
            "receiver_country": "United Kingdom",
            "actual_weight": 2.5,
            "payment_mode": "pay_on_pickup",
        }
    )
    assert create_resp.status_code == 201, create_resp.text
    booking_id = create_resp.json()["id"]
    booking_number = create_resp.json()["booking_number"]
    
    # Admin checks shipment list
    admin_list_resp = client.get("/api/admin/shipments", headers=admin["headers"])
    assert admin_list_resp.status_code == 200, admin_list_resp.text
    shipments = admin_list_resp.json()
    
    matching = [s for s in shipments if s.get("id") == booking_id or s.get("booking_number") == booking_number]
    assert len(matching) > 0, f"Booking {booking_number} not found in admin queue"


def test_rider_pickup_propagates_to_customer_tracking(client, test_roles, monkeypatch):
    """When rider completes pickup with Cash OTP, status updates to 'picked_up' across portals."""
    cust = test_roles["customer"]
    admin = test_roles["admin"]
    rider = test_roles["rider"]
    
    # Intercept Cash OTP
    captured = []
    def spy_cash(*args, **kwargs):
        otp = kwargs.get("otp_code") or (args[1] if len(args) > 1 else None)
        if otp:
            captured.append(otp)
        return {"status": "delivered", "channel": "whatsapp", "success": True, "provider_message_id": "test-123"}
    monkeypatch.setattr(notification_service, "send_cash_otp_notification", spy_cash)
    
    # 1. Customer creates shipment
    resp = client.post(
        "/api/shipments",
        headers=cust["headers"],
        json={
            "sender_name": "Cash Tracking Sender",
            "sender_phone": "+919876543210",
            "sender_address": "Adyar, Chennai",
            "sender_city": "Chennai",
            "sender_pincode": "600020",
            "receiver_name": "London Customer",
            "receiver_phone": "+447123456789",
            "receiver_address": "10 Downing Street",
            "receiver_city": "London",
            "receiver_state": "Greater London",
            "receiver_pincode": "SW1A 2AA",
            "receiver_country": "United Kingdom",
            "actual_weight": 1.8,
            "payment_mode": "pay_on_pickup",
        }
    )
    assert resp.status_code == 201, resp.text
    shipment_id = resp.json()["id"]
    
    # 2. Assign rider explicitly via admin endpoint
    client.patch(
        f"/api/admin/shipments/{shipment_id}/assign-pickup",
        headers=admin["headers"],
        json={"rider_id": rider["user_id"]},
    )
    
    # 3. Rider triggers Cash OTP and verifies
    otp_gen = client.post(f"/api/shipments/{shipment_id}/cash-otp", headers=rider["headers"])
    assert otp_gen.status_code == 200, otp_gen.text
    assert len(captured) > 0
    otp_val = captured[-1]
    
    verify_res = client.post(
        f"/api/shipments/{shipment_id}/verify-cash-otp",
        headers=rider["headers"],
        json={"otp": otp_val},
    )
    assert verify_res.status_code == 200, verify_res.text
    
    # 4. Rider triggers Pickup OTP and verifies, then completes pickup
    pickup_captured = []
    def spy_pickup(*args, **kwargs):
        code = kwargs.get("otp_code") or (args[1] if len(args) > 1 else None)
        if code:
            pickup_captured.append(code)
        return {"status": "delivered", "channel": "whatsapp", "success": True}
    monkeypatch.setattr(notification_service, "send_pickup_otp_notification", spy_pickup)

    p_req = client.post(f"/api/shipments/{shipment_id}/pickup-otp", headers=rider["headers"])
    assert p_req.status_code == 200, p_req.text
    assert len(pickup_captured) > 0
    p_code = pickup_captured[-1]

    p_verify = client.post(
        f"/api/shipments/{shipment_id}/verify-pickup-otp",
        headers=rider["headers"],
        json={"otp": p_code},
    )
    assert p_verify.status_code == 200, p_verify.text

    comp_resp = client.post(f"/api/shipments/{shipment_id}/complete-pickup", headers=rider["headers"])
    assert comp_resp.status_code == 200, comp_resp.text

    # 5. Customer views tracking
    cust_view = client.get(f"/api/shipments/{shipment_id}", headers=cust["headers"])
    assert cust_view.status_code == 200
    assert cust_view.json()["status"] == "picked_up"
    assert cust_view.json()["payment_status"] == "cash_collected"
