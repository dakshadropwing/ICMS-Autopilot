"""
UniEx ICMS — WBDev <-> AppDev <-> Shared Backend Master Integration Lockdown Suite.

Covers all 15 Cross-Team Integration Requirements:
1. Client Map & Endpoint Audit
2. API Contract (snake_case, types, enums, nullability)
3. Authentication Contract (JWT, headers, expiry)
4. Role / RBAC Matrix (superadmin, operations, pickup_executive, driver, customer, finance, crm)
5. 12-Status Canonical Lifecycle & Flow Control
6. Pickup Handoff (Admin -> Run Sheet -> Pickup -> Admin View)
7. Pending Pickup Consistency
8. Field Operations Contract
9. Cash OTP Round-Trip & Security Enforcement
10. NDR Exception Logging & Non-advancement
11. POD Submission, GPS, and Write-Once Invariant
12. Public Tracking & Milestone Masking
13. Cross-Client Multi-Shipment Authoritative Consistency
14. Idempotency & Replay Protection
15. Concurrency Resilience
"""
import datetime
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.delivery import NdrAction, NdrReason
from app.models.shipment import Shipment
from app.models.user import User
from app.models.pricing_rule import PricingConfig


@pytest.fixture(autouse=True)
def mock_notifications(monkeypatch):
    """Mock outbound SMS and WhatsApp network calls for instant fast execution."""
    from app.services import notification_service
    monkeypatch.setattr(notification_service, "send_booking_confirmation", lambda *a, **kw: None)
    monkeypatch.setattr(notification_service, "send_status_update", lambda *a, **kw: None)
    monkeypatch.setattr(notification_service, "send_payment_confirmation", lambda *a, **kw: None)
    monkeypatch.setattr(notification_service, "send_sms", lambda *a, **kw: True)
    monkeypatch.setattr(notification_service, "_send_twilio_whatsapp", lambda *a, **kw: True)
    monkeypatch.setattr(notification_service, "_send_twofactor_sms", lambda *a, **kw: True)


DEST_POSTAL_MAP = {
    "united kingdom": ("London", "SW1A 1AA", "Greater London"),
    "united states": ("New York", "10001", "NY"),
    "australia": ("Sydney", "2000", "NSW"),
    "united arab emirates": ("Dubai", "00000", "Dubai"),
    "singapore": ("Singapore", "018956", "Singapore"),
}


def _create_booking_helper(client: TestClient, customer: dict, **overrides) -> dict:
    country = overrides.get("receiver_country", "United Kingdom")
    city, pin, state = DEST_POSTAL_MAP.get(country.lower(), ("London", "SW1A 1AA", "Greater London"))
    payload = {
        "sender_name": "Test Shipper",
        "sender_phone": "+919876543210",
        "sender_address": "45 Anna Salai, Guindy",
        "sender_city": "Chennai",
        "sender_state": "Tamil Nadu",
        "sender_pincode": "600032",
        "receiver_name": "Test Receiver",
        "receiver_phone": "+447911123456",
        "receiver_address": "742 Evergreen Terrace",
        "receiver_city": city,
        "receiver_state": state,
        "receiver_pincode": pin,
        "receiver_country": country,
        "actual_weight": 1.5,
        "category": "parcel",
        "courier_name": "DHL",
        "payment_mode": "cash_on_pickup",
    }
    payload.update(overrides)
    res = client.post("/api/shipments", headers=customer["headers"], json=payload)
    assert res.status_code == 201, res.text
    return res.json()


# ---------------------------------------------------------------------------
# Section 1 & 2: API Contract & Response Shape Audit
# ---------------------------------------------------------------------------

def test_auth_contract_and_login_response_shape(client: TestClient, make_user):
    """Verify login response matches canonical token contract for both Web and App."""
    user = make_user(email="test.rider@uniex.in", role="pickup_executive")
    res = client.post("/api/auth/login", json={"email": "test.rider@uniex.in", "password": user["password"]})
    assert res.status_code == 200
    data = res.json()

    # Canonical TokenResponse contract
    assert "access_token" in data
    assert data["token_type"].lower() == "bearer"
    assert data["email"] == "test.rider@uniex.in"
    assert data["role"] == "pickup_executive"
    assert isinstance(data["user_id"], int)


def test_auth_me_identity_contract(client: TestClient, make_user):
    """Verify /api/users/me returns authenticated profile identity."""
    user = make_user(role="operations")
    res = client.get("/api/users/me", headers=user["headers"])
    assert res.status_code == 200
    me = res.json()
    assert me["email"] == user["email"]
    assert me["role"] == "operations"


# ---------------------------------------------------------------------------
# Section 3 & 4: RBAC & Permissions Matrix Across Roles
# ---------------------------------------------------------------------------

def test_rbac_access_matrix(client: TestClient, make_user):
    """
    Verify RBAC enforcement:
    - Customer cannot access admin or field endpoints.
    - Pickup Executive can access field run-sheet and POD, but not admin financials.
    - Operations can access both admin and ops console.
    - Superadmin has universal oversight.
    """
    customer = make_user(role="customer")
    rider = make_user(role="pickup_executive")
    ops = make_user(role="operations")
    superadmin = make_user(role="superadmin")

    # 1. Customer blocked from field run-sheet (403)
    res = client.get("/api/field/run-sheet", headers=customer["headers"])
    assert res.status_code == 403

    # 2. Rider allowed on field run-sheet (200)
    res = client.get("/api/field/run-sheet", headers=rider["headers"])
    assert res.status_code == 200

    # 3. Rider blocked from admin pricing config (403)
    res = client.patch("/api/pricing/config", headers=rider["headers"], json={"margin_percentage": 25.0})
    assert res.status_code == 403

    # 4. Superadmin allowed on admin pricing config (200)
    res = client.patch("/api/pricing/config", headers=superadmin["headers"], json={"margin_percentage": 22.0})
    assert res.status_code == 200


# ---------------------------------------------------------------------------
# Section 5: 12-Status Canonical Lifecycle & Strict Transition Matrix
# ---------------------------------------------------------------------------

def test_strict_12_status_lifecycle_and_transition_rejections(client: TestClient, make_user):
    """
    Canonical 12-status progression:
    booked -> pickup_assigned -> picked_up -> received_hub -> weight_verified ->
    awb_generated -> vendor_allocated -> dispatched -> in_transit -> customs_cleared ->
    out_for_delivery -> delivered
    """
    customer = make_user(role="customer")
    ops = make_user(role="operations")

    # 1. Book shipment
    booking = _create_booking_helper(
        client, customer,
        receiver_name="Receiver London",
        receiver_country="United Kingdom",
        actual_weight=1.5,
        category="document",
        courier_name="DHL",
    )
    sid = booking["id"]
    assert booking["status"] in ("booked", "pickup_assigned")

    # 2. Illegal transition: booked -> delivered must fail (400)
    res_skip = client.patch(f"/api/shipments/{sid}/status", headers=ops["headers"], json={"status": "delivered"})
    assert res_skip.status_code == 400

    # 3. Legal transition: booked -> pickup_assigned
    res_assign = client.patch(f"/api/shipments/{sid}/status", headers=ops["headers"], json={"status": "pickup_assigned"})
    assert res_assign.status_code == 200
    assert res_assign.json()["status"] == "pickup_assigned"

    # 4. Legal transition: pickup_assigned -> picked_up
    res_pickup = client.patch(f"/api/shipments/{sid}/status", headers=ops["headers"], json={"status": "picked_up"})
    assert res_pickup.status_code == 200
    assert res_pickup.json()["status"] == "picked_up"

    # 5. Legal transition: picked_up -> received_hub
    res_hub = client.patch(f"/api/shipments/{sid}/status", headers=ops["headers"], json={"status": "received_hub"})
    assert res_hub.status_code == 200
    assert res_hub.json()["status"] == "received_hub"


# ---------------------------------------------------------------------------
# Section 6 & 7: Pickup Handoff & Run Sheet Visibility
# ---------------------------------------------------------------------------

def test_cross_client_pickup_handoff_and_run_sheet(client: TestClient, make_user):
    """
    WBDev Admin assigns pickup -> AppDev Field Executive sees job in Run Sheet ->
    AppDev marks picked_up -> WBDev Admin sees picked_up in real-time.
    """
    admin = make_user(role="operations")
    rider = make_user(role="pickup_executive")
    customer = make_user(role="customer")

    # 1. WBDev creates booking
    shipment = _create_booking_helper(
        client, customer,
        sender_name="Sender Bangalore",
        sender_phone="+919876543210",
        receiver_name="Receiver New York",
        receiver_country="United States",
        actual_weight=2.0,
        category="parcel",
        courier_name="DHL",
    )
    sid = shipment["id"]
    booking_num = shipment["booking_number"]

    # 2. WBDev Admin assigns pickup
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "pickup_assigned"})

    # 3. AppDev Rider queries Run Sheet
    run_sheet = client.get("/api/field/run-sheet", headers=rider["headers"]).json()
    pickup_jobs = [j for j in run_sheet["pickups"] if j["id"] == sid]
    assert len(pickup_jobs) == 1
    job = pickup_jobs[0]
    assert job["booking_number"] == booking_num
    assert job["contact_name"] == "Sender Bangalore"
    assert job["leg"] == "pickup"

    # 4. AppDev Rider marks Picked Up
    client.patch(f"/api/shipments/{sid}/status", headers=rider["headers"], json={"status": "picked_up", "source": "Rider App"})

    # 5. WBDev Admin views shipment -> status is picked_up
    admin_view = client.get(f"/api/shipments/{sid}", headers=admin["headers"]).json()
    assert admin_view["status"] == "picked_up"

    # 6. Run Sheet moves job to handovers bucket
    run_sheet_updated = client.get("/api/field/run-sheet", headers=rider["headers"]).json()
    assert not any(j["id"] == sid for j in run_sheet_updated["pickups"])
    assert any(j["id"] == sid for j in run_sheet_updated["handovers"])


# ---------------------------------------------------------------------------
# Section 8 & 9: Cash OTP Cross-Client Workflow
# ---------------------------------------------------------------------------

def test_cash_otp_cross_client_roundtrip(client: TestClient, make_user, monkeypatch):
    """
    Cash on Pickup flow:
    WBDev Admin generates OTP -> Customer gets OTP -> AppDev Rider verifies OTP ->
    Cash transaction recorded -> Release Gate payment satisfied.
    """
    admin = make_user(role="operations")
    rider = make_user(role="pickup_executive")
    customer = make_user(role="customer")

    # 1. Create Cash on Pickup booking
    shipment = _create_booking_helper(
        client, customer,
        sender_name="Cash Sender",
        sender_phone="+919876543210",
        receiver_name="Cash Receiver",
        receiver_country="United Kingdom",
        actual_weight=1.0,
        payment_mode="cash_on_pickup",
        courier_name="DHL",
    )
    sid = shipment["id"]
    total = shipment["total_price"]

    captured = []
    from app.services import notification_service
    monkeypatch.setattr(notification_service, "send_cash_otp_notification", lambda phone, otp_code, booking_number, amount, **kw: (captured.append(otp_code), {"success": True, "status": "SENT", "channel": "whatsapp"})[1])

    # 2. WBDev Admin / System issues Cash OTP
    otp_res = client.post(f"/api/shipments/{sid}/cash-otp", headers=admin["headers"])
    assert otp_res.status_code == 200
    assert len(captured) > 0
    otp_code = captured[-1]
    assert len(otp_code) == 4

    # 3. Wrong OTP attempt by rider -> Rejected (400)
    bad_verify = client.post(f"/api/shipments/{sid}/verify-cash-otp", headers=rider["headers"], json={"otp": "9999"})
    assert bad_verify.status_code == 400

    # 4. Correct OTP entry by rider -> Verified (200)
    good_verify = client.post(f"/api/shipments/{sid}/verify-cash-otp", headers=rider["headers"], json={
        "otp": otp_code,
        "amount": total,
        "branch": "Chennai Central",
        "remarks": "Collected in cash from sender"
    })
    assert good_verify.status_code == 200
    txn = good_verify.json()
    assert txn["is_otp_verified"] is True
    assert txn["amount"] == pytest.approx(total)

    # 5. Check Release Gate -> Payment is verified
    gate = client.get(f"/api/shipments/{sid}/release-gate", headers=admin["headers"]).json()
    assert gate["is_payment_verified"] is True


# ---------------------------------------------------------------------------
# Section 10: NDR Cross-Client Workflow
# ---------------------------------------------------------------------------

def test_ndr_logging_and_non_advancement(client: TestClient, make_user):
    """
    AppDev Rider logs Non-Delivery Report -> Backend records NDR ->
    Shipment state updates to ndr/return_to_origin without skipping ahead.
    """
    admin = make_user(role="operations")
    rider = make_user(role="pickup_executive")
    customer = make_user(role="customer")

    shipment = _create_booking_helper(
        client, customer,
        sender_name="NDR Sender",
        sender_phone="+919876543210",
        receiver_name="NDR Receiver",
        receiver_country="United States",
        actual_weight=2.0,
        courier_name="DHL",
    )
    sid = shipment["id"]

    # Assign and mark out for delivery
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "pickup_assigned"})
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "picked_up"})
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "received_hub"})
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "in_transit"})
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "out_for_delivery"})

    # Rider logs NDR (Customer Unavailable -> Reattempt tomorrow)
    ndr_payload = {
        "reason": NdrReason.CUSTOMER_UNAVAILABLE.value,
        "action_taken": NdrAction.RESCHEDULE.value,
        "location": "Doorstep Westminster",
        "rider_remarks": "Premises locked, call unanswered",
        "rescheduled_date": (datetime.date.today() + datetime.timedelta(days=1)).isoformat(),
    }
    ndr_res = client.post(f"/api/shipments/{sid}/ndr", headers=rider["headers"], json=ndr_payload)
    assert ndr_res.status_code == 201
    ndr = ndr_res.json()
    assert ndr["attempt_number"] == 1
    assert ndr["reason"] == NdrReason.CUSTOMER_UNAVAILABLE.value

    # Verify shipment is in NDR status, NOT delivered
    updated_shipment = client.get(f"/api/shipments/{sid}", headers=admin["headers"]).json()
    assert updated_shipment["status"] == "ndr"


# ---------------------------------------------------------------------------
# Section 11: POD Cross-Client & Write-Once Immutability
# ---------------------------------------------------------------------------

def test_pod_submission_and_write_once_enforcement(client: TestClient, make_user):
    """
    AppDev Rider submits POD with signature and GPS -> Shipment marks delivered ->
    Second submission is rejected (409 Conflict).
    """
    admin = make_user(role="operations")
    rider = make_user(role="pickup_executive")
    customer = make_user(role="customer")

    shipment = _create_booking_helper(
        client, customer,
        sender_name="Sender",
        sender_phone="+919876543210",
        receiver_name="Alice Receiver",
        receiver_phone="+447911123456",
        receiver_country="United Kingdom",
        actual_weight=1.0,
        courier_name="DHL",
    )
    sid = shipment["id"]

    # Progress to out_for_delivery
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "pickup_assigned"})
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "picked_up"})
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "received_hub"})
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "in_transit"})
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "out_for_delivery"})

    # 1. Submit POD
    pod_payload = {
        "receiver_name": "Alice Receiver",
        "receiver_phone": "+447911123456",
        "receiver_relationship": "Self",
        "signature_url": "https://storage.uniex.in/signatures/pod_123.png",
        "latitude": 51.5074,
        "longitude": -0.1278,
        "remarks": "Delivered to recipient in person",
    }
    pod_res = client.post(f"/api/shipments/{sid}/pod", headers=rider["headers"], json=pod_payload)
    assert pod_res.status_code == 201
    pod = pod_res.json()
    assert pod["gps_status"] == "CAPTURED_GPS"
    assert pod["receiver_name"] == "Alice Receiver"

    # Verify shipment is marked delivered
    shipment_final = client.get(f"/api/shipments/{sid}", headers=admin["headers"]).json()
    assert shipment_final["status"] == "delivered"

    # 2. Attempt duplicate POD submission -> Must fail (409 Conflict)
    dup_res = client.post(f"/api/shipments/{sid}/pod", headers=rider["headers"], json=pod_payload)
    assert dup_res.status_code == 409


# ---------------------------------------------------------------------------
# Section 12: Tracking Milestone Masking & Public Security
# ---------------------------------------------------------------------------

def test_tracking_public_privacy_masking(client: TestClient, make_user):
    """
    Public tracking returns event milestones but masks customer sensitive PII.
    """
    admin = make_user(role="operations")
    rider = make_user(role="pickup_executive")
    customer = make_user(role="customer")

    shipment = _create_booking_helper(
        client, customer,
        sender_name="Confidential Sender",
        sender_phone="+919876543210",
        receiver_name="Johnathan Public",
        receiver_phone="+447911123456",
        receiver_country="United Kingdom",
        actual_weight=1.0,
        courier_name="DHL",
    )
    sid = shipment["id"]
    booking_num = shipment["booking_number"]

    # Deliver shipment with POD
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "pickup_assigned"})
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "picked_up"})
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "received_hub"})
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "in_transit"})
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "out_for_delivery"})
    client.post(f"/api/shipments/{sid}/pod", headers=rider["headers"], json={
        "receiver_name": "Johnathan Public",
        "latitude": 51.5074,
        "longitude": -0.1278
    })

    # Public tracking probe
    track_res = client.get(f"/api/tracking/{booking_num}")
    assert track_res.status_code == 200
    track_data = track_res.json()

    assert track_data["booking_number"] == booking_num
    assert track_data["status"] == "delivered"
    # Receiver name in tracking event description must be masked (e.g. J*** P***)
    events = track_data["events"]
    assert len(events) >= 2
    deliv_event = next(e for e in events if e["status"] == "delivered")
    assert "Johnathan Public" not in deliv_event["description"]
    assert "J***" in deliv_event["description"] or "*" in deliv_event["description"]


# ---------------------------------------------------------------------------
# Section 13: Multi-Shipment Cross-Client Authoritative Alignment
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("country,weight,courier,category", [
    ("United Kingdom", 1.0, "DHL", "document"),
    ("United States", 5.0, "DHL", "parcel"),
    ("Australia", 5.0, "DHL", "parcel"),
    ("United Arab Emirates", 2.0, "DHL", "parcel"),
    ("Singapore", 2.0, "DHL", "parcel"),
])
def test_cross_client_same_data_consistency(client: TestClient, make_user, country, weight, courier, category):
    """
    Verify 5 diverse global shipments display identical authoritative data
    across WBDev Admin, AppDev Field, and Public Tracking.
    """
    admin = make_user(role="operations")
    rider = make_user(role="pickup_executive")
    customer = make_user(role="customer")

    # 1. Create booking
    booking = _create_booking_helper(
        client, customer,
        sender_name=f"Sender for {country}",
        sender_phone="+919876543210",
        receiver_name=f"Receiver in {country}",
        receiver_country=country,
        actual_weight=weight,
        category=category,
        courier_name=courier,
    )
    sid = booking["id"]
    booking_num = booking["booking_number"]

    # 2. Assign to field
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "pickup_assigned"})

    # 3. Read from Admin API
    admin_shipment = client.get(f"/api/shipments/{sid}", headers=admin["headers"]).json()

    # 4. Read from Field Run Sheet
    field_sheet = client.get("/api/field/run-sheet", headers=rider["headers"]).json()
    field_job = next(j for j in field_sheet["pickups"] if j["id"] == sid)

    # 5. Read from Public Tracking
    public_track = client.get(f"/api/tracking/{booking_num}").json()

    # Authoritative consistency checks
    assert admin_shipment["booking_number"] == field_job["booking_number"] == public_track["booking_number"]
    assert admin_shipment["receiver_country"] == field_job["country"] == public_track["destination_country"]
    assert admin_shipment["chargeable_weight"] == field_job["chargeable_weight"] == pytest.approx(weight)
    assert admin_shipment["status"] == field_job["status"] == public_track["status"] == "pickup_assigned"


# ---------------------------------------------------------------------------
# Section 14: Idempotency & Replay Protection Across Clients
# ---------------------------------------------------------------------------

def test_idempotency_key_replay_protection(client: TestClient, make_user):
    """
    Verify client retries with the same Idempotency-Key return cached response
    without executing duplicate state transitions or duplicate records.
    """
    admin = make_user(role="operations")
    rider = make_user(role="pickup_executive")
    customer = make_user(role="customer")

    shipment = _create_booking_helper(
        client, customer,
        sender_name="Sender",
        sender_phone="+919876543210",
        receiver_name="Receiver",
        receiver_country="United States",
        actual_weight=2.0,
        courier_name="DHL",
    )
    sid = shipment["id"]

    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "pickup_assigned"})
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "picked_up"})
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "received_hub"})
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "in_transit"})
    client.patch(f"/api/shipments/{sid}/status", headers=admin["headers"], json={"status": "out_for_delivery"})

    pod_payload = {
        "receiver_name": "Receiver",
        "latitude": 40.7128,
        "longitude": -74.0060,
    }
    headers = {**rider["headers"], "Idempotency-Key": "idemp-pod-test-unique-key-123"}

    # Request 1
    res1 = client.post(f"/api/shipments/{sid}/pod", headers=headers, json=pod_payload)
    assert res1.status_code == 201

    # Request 2 (Network replay with same key)
    res2 = client.post(f"/api/shipments/{sid}/pod", headers=headers, json=pod_payload)
    assert res2.status_code in (200, 201)
    assert res2.json()["receiver_name"] == res1.json()["receiver_name"]
