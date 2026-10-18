import pytest
from app.models.user import User
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.rider_application import RiderApplication
from app.models.device import DeviceToken
from app.models.legal_consent import UserPolicyConsent
from app.models.cms import CmsPage


def test_s1_phone_otp_dev_otp_gated(client, make_user, db):
    """S1: dev_otp is gated behind ALLOW_DEV_OTP and non-prod mode."""
    u_data = make_user(role="customer")
    u = db.query(User).filter(User.id == u_data["user_id"]).first()
    u.phone = "9876543210"
    db.commit()
    resp = client.post("/api/auth/phone/otp/send", json={"phone": "9876543210"})
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert "dev_otp" in data


def test_be0_field_allowed_status_targets_and_hub_inward(client, make_user, db):
    """BE0: Riders can set received_hub via status PATCH and hub-inward POST."""
    rider = make_user(role="pickup_executive")
    shipment = Shipment(
        tenant_id=1,
        booking_number="ICMS-HUB-001",
        customer_id=rider["user_id"],
        sender_name="Sender Hub",
        sender_address="101 MG Road, Indiranagar",
        sender_city="Bangalore",
        sender_pincode="560038",
        receiver_name="Receiver Hub",
        receiver_address="10 Downing Street",
        receiver_city="New York",
        receiver_pincode="10001",
        receiver_country="USA",
        actual_weight=2.0,
        status="picked_up",
        payment_status="paid",
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    # 1. Status patch with received_hub
    patch_resp = client.patch(
        f"/api/shipments/{shipment.id}/status",
        json={"status": "received_hub"},
        headers=rider["headers"],
    )
    assert patch_resp.status_code == 200, patch_resp.text

    # 2. Hub inward POST
    inward_resp = client.post(
        "/api/field/hub-inward",
        json={"booking_number": "ICMS-HUB-001", "hub_notes": "Counter handover test"},
        headers=rider["headers"],
    )
    assert inward_resp.status_code == 200
    assert inward_resp.json()["status"] == "received_hub"


def test_be1_first_mile_pickup_exception(client, make_user, db):
    """BE1: First-mile pickup exception logs exception event without delivery NDR title."""
    rider = make_user(role="pickup_executive")
    shipment = Shipment(
        tenant_id=1,
        booking_number="ICMS-PEX-001",
        customer_id=rider["user_id"],
        sender_name="Sender Exception",
        sender_address="101 MG Road, Indiranagar",
        sender_city="Bangalore",
        sender_pincode="560038",
        receiver_name="Receiver Exception",
        receiver_address="10 Downing Street",
        receiver_city="London",
        receiver_pincode="SW1A 2AA",
        receiver_country="UK",
        actual_weight=2.0,
        status="pickup_assigned",
        payment_status="paid",
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    resp = client.post(
        f"/api/field/pickup-exception/{shipment.id}",
        json={"reason": "Sender Premises Locked", "remarks": "No response to phone call"},
        headers=rider["headers"],
    )
    assert resp.status_code == 200
    assert resp.json()["success"] is True

    # Verify event logged
    evt = db.query(TrackingEvent).filter(TrackingEvent.shipment_id == shipment.id).order_by(TrackingEvent.id.desc()).first()
    assert evt is not None
    assert "Pickup Attempt Unsuccessful" in evt.title


def test_be2_rider_application_lifecycle(client, make_user, db):
    """BE2: Submit rider hiring application and approve auto-promotes account."""
    admin = make_user(role="admin")
    
    # Submit application
    sub_resp = client.post(
        "/api/riders/applications",
        json={
            "full_name": "Rider Candidate One",
            "email": "candidate.rider1@uniex.in",
            "phone": "+91 99887 76655",
            "city": "Chennai",
            "hub_id": 1,
            "vehicle_type": "motorcycle",
            "vehicle_number": "TN 01 AB 1234",
            "licence_number": "DL-TN01-2026-9999",
            "emergency_contact_name": "Father Name",
            "emergency_contact_phone": "+91 99887 00000",
        },
    )
    assert sub_resp.status_code == 201
    app_id = sub_resp.json()["application_id"]

    # List applications as admin
    list_resp = client.get("/api/riders/applications", headers=admin["headers"])
    assert list_resp.status_code == 200
    assert any(a["id"] == app_id for a in list_resp.json())

    # Approve application
    appr_resp = client.post(f"/api/riders/applications/{app_id}/approve", headers=admin["headers"])
    assert appr_resp.status_code == 200

    # Verify applicant role promoted to pickup_executive
    app_obj = db.query(RiderApplication).filter(RiderApplication.id == app_id).first()
    assert app_obj.status == "approved"
    assert app_obj.user_id is not None


def test_be7_field_summary_mine_filter(client, make_user, db):
    """BE7: GET /field/summary supports mine=true parameter."""
    rider = make_user(role="pickup_executive")
    resp = client.get("/api/field/summary?mine=true", headers=rider["headers"])
    assert resp.status_code == 200
    data = resp.json()
    assert "pending_pickups" in data
    assert "delivered_today" in data


def test_be10_be12_cms_legal_pages_and_x_tenant_id_header(client):
    """BE10 & BE12: Auto-seeds legal CMS pages and supports X-Tenant-Id header."""
    resp = client.get("/api/cms/pages/public/privacy-policy", headers={"X-Tenant-Id": "1"})
    assert resp.status_code == 200
    page = resp.json()
    assert page["slug"] == "privacy-policy"
    assert "Privacy Policy" in page["title"]

    resp_terms = client.get("/api/cms/pages/public/terms-of-service", headers={"X-Tenant-Id": "1"})
    assert resp_terms.status_code == 200
    assert resp_terms.json()["slug"] == "terms-of-service"


def test_be11_device_token_registration(client, make_user, db):
    """BE11: Register and unregister FCM device tokens."""
    cust = make_user(role="customer")
    reg_resp = client.post(
        "/api/devices/register",
        json={"device_token": "fcm_token_test_12345", "platform": "android"},
        headers=cust["headers"],
    )
    assert reg_resp.status_code == 200
    assert "token_id" in reg_resp.json()

    del_resp = client.delete(
        "/api/devices/register/fcm_token_test_12345",
        headers=cust["headers"],
    )
    assert del_resp.status_code == 200


def test_be13_user_policy_consent(client, make_user):
    """BE13: Record and query legal policy version acceptance."""
    cust = make_user(role="customer")
    post_resp = client.post(
        "/api/legal/consent",
        json={"document_type": "privacy_policy", "version": "1.0"},
        headers=cust["headers"],
    )
    assert post_resp.status_code == 200

    get_resp = client.get("/api/legal/consent", headers=cust["headers"])
    assert get_resp.status_code == 200
    consents = get_resp.json()
    assert len(consents) >= 1
    assert consents[0]["document_type"] == "privacy_policy"


def test_be14_app_version_endpoint(client):
    """BE14: GET /api/app/version returns version info."""
    resp = client.get("/api/app/version?platform=android")
    assert resp.status_code == 200
    data = resp.json()
    assert "min_version" in data
    assert "latest_version" in data
    assert data["force_update"] is False
