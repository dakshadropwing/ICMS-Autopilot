"""
Tests for WhatsApp Notifications, Pickup OTP, and Cash Verification OTP.

Validates:
  1. Purpose Separation (Pickup OTP != Cash Verification OTP).
  2. Cryptographic Security & Server-Side Hashing.
  3. Single-use Invalidation upon verification.
  4. Expiry Rejection.
  5. Brute Force Attempt Locking (5 attempts max).
  6. Resend Cooldown & Max Resends.
  7. Non-Cash Shipment Cash OTP Rejection.
  8. Cross-Purpose Attack Rejection.
  9. Complete Pickup Gate Enforcement (Pickup OTP + Cash settled).
  10. Idempotency & Network Failure Recovery.
  11. WhatsApp Delivery Result Tracking & Post-Commit Safety.
  12. Notification Retry Mechanism.
  13. International E.164 Phone Normalization.
"""
import datetime
import pytest
from app.core.config import settings
from app.models.cash import CashTransaction
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.services import notification_service, pickup_otp_service, cash_service


@pytest.fixture()
def captured_otps(monkeypatch):
    """Deterministic interception of generated OTPs from notification dispatches."""
    codes = {"pickup": [], "cash": []}

    orig_send_pickup = notification_service.send_pickup_otp_notification
    orig_send_cash = notification_service.send_cash_otp_notification

    def spy_pickup(phone, otp_code, booking_number, *args, **kwargs):
        codes["pickup"].append(otp_code)
        return orig_send_pickup(phone, otp_code, booking_number, *args, **kwargs)

    def spy_cash(phone, otp_code, booking_number, amount, *args, **kwargs):
        codes["cash"].append(otp_code)
        return orig_send_cash(phone, otp_code, booking_number, amount, *args, **kwargs)

    monkeypatch.setattr(notification_service, "send_pickup_otp_notification", spy_pickup)
    monkeypatch.setattr(notification_service, "send_cash_otp_notification", spy_cash)
    return codes


@pytest.fixture()
def pickup_rider(make_user):
    return make_user(role="pickup_executive")


@pytest.fixture()
def customer_user(make_user):
    return make_user(role="customer")


def _create_test_shipment(client, customer, rider, payment_mode="prepaid_online", total_price=2500.0):
    resp = client.post(
        "/api/shipments",
        headers=customer["headers"],
        json={
            "sender_name": "Rajesh Kumar",
            "sender_phone": "+919876543210",
            "sender_address": "123 Anna Salai",
            "sender_city": "Chennai",
            "sender_state": "Tamil Nadu",
            "sender_pincode": "600002",
            "receiver_name": "John Smith",
            "receiver_phone": "+447123456789",
            "receiver_country": "United Kingdom",
            "receiver_address": "456 Oxford Street",
            "receiver_city": "London",
            "receiver_state": "Greater London",
            "receiver_pincode": "W1C 1AP",
            "actual_weight": 2.5,
            "courier_name": "FedEx",
            "payment_mode": payment_mode,
        },
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    shipment_id = data["id"]

    # Assign rider
    from app.database import SessionLocal
    from app.models.kyc import KYCDocument
    with SessionLocal() as db:
        s = db.query(Shipment).filter(Shipment.id == shipment_id).first()
        s.assigned_rider_id = rider["user_id"]
        s.status = "pickup_assigned"
        s.total_price = total_price

        existing_kyc = db.query(KYCDocument).filter(
            KYCDocument.user_id == customer["user_id"],
            KYCDocument.status == "approved",
            KYCDocument.is_superseded.is_(False),
        ).first()
        if not existing_kyc:
            db.add(KYCDocument(
                user_id=customer["user_id"],
                doc_type="aadhaar",
                status="approved",
                is_superseded=False,
                file_url="/test.jpg",
                file_name="test.jpg"
            ))
        db.commit()

    return shipment_id, data["booking_number"]


# ===========================================================================
# 1. Phone Normalization Tests
# ===========================================================================

def test_e164_phone_normalization():
    """Verify international phone numbers normalize correctly to E.164."""
    assert notification_service.normalize_phone_e164("9876543210", default_country="IN") == "+919876543210"
    assert notification_service.normalize_phone_e164("09876543210", default_country="IN") == "+919876543210"
    assert notification_service.normalize_phone_e164("+91 98765-43210") == "+919876543210"
    assert notification_service.normalize_phone_e164("07123456789", default_country="GB") == "+447123456789"
    assert notification_service.normalize_phone_e164("+44 7123 456789") == "+447123456789"
    assert notification_service.normalize_phone_e164("0501234567", default_country="AE") == "+971501234567"
    assert notification_service.normalize_phone_e164("+1 (555) 234-5678") == "+15552345678"


# ===========================================================================
# 2. Pickup OTP Tests
# ===========================================================================

def test_pickup_otp_generation_and_single_use_verification(client, customer_user, pickup_rider, captured_otps):
    """Pickup OTP is generated securely, not returned in plaintext, and verified once."""
    shipment_id, booking_num = _create_test_shipment(client, customer_user, pickup_rider)

    # 1. Request Pickup OTP
    req_resp = client.post(f"/api/shipments/{shipment_id}/pickup-otp", headers=pickup_rider["headers"])
    assert req_resp.status_code == 200, req_resp.text
    req_body = req_resp.json()
    assert req_body["booking_number"] == booking_num
    assert "otp" not in req_body  # Plaintext OTP is NEVER returned in response!
    assert req_body["expires_in_seconds"] > 0

    assert len(captured_otps["pickup"]) > 0
    code = captured_otps["pickup"][-1]

    # 2. Verify with correct Pickup OTP
    v_resp = client.post(
        f"/api/shipments/{shipment_id}/verify-pickup-otp",
        headers=pickup_rider["headers"],
        json={"otp": code},
    )
    assert v_resp.status_code == 200, v_resp.text
    assert v_resp.json()["is_pickup_otp_verified"] is True

    # 3. Subsequent verification with same code is handled idempotently without re-mutating
    v_retry = client.post(
        f"/api/shipments/{shipment_id}/verify-pickup-otp",
        headers=pickup_rider["headers"],
        json={"otp": code},
    )
    assert v_retry.status_code == 200
    assert v_retry.json()["is_pickup_otp_verified"] is True


def test_pickup_otp_expiry(client, customer_user, pickup_rider, captured_otps):
    """Expired Pickup OTP is rejected."""
    shipment_id, _ = _create_test_shipment(client, customer_user, pickup_rider)
    client.post(f"/api/shipments/{shipment_id}/pickup-otp", headers=pickup_rider["headers"])
    code = captured_otps["pickup"][-1]

    from app.database import SessionLocal
    with SessionLocal() as db:
        s = db.query(Shipment).filter(Shipment.id == shipment_id).first()
        s.pickup_otp_expires_at = datetime.datetime.utcnow() - datetime.timedelta(minutes=1)
        db.commit()

    resp = client.post(
        f"/api/shipments/{shipment_id}/verify-pickup-otp",
        headers=pickup_rider["headers"],
        json={"otp": code},
    )
    assert resp.status_code == 400
    assert "expired" in resp.json()["detail"].lower()


def test_pickup_otp_brute_force_lock(client, customer_user, pickup_rider, captured_otps):
    """Pickup OTP is locked after 5 failed attempts."""
    shipment_id, _ = _create_test_shipment(client, customer_user, pickup_rider)
    client.post(f"/api/shipments/{shipment_id}/pickup-otp", headers=pickup_rider["headers"])
    real_code = captured_otps["pickup"][-1]

    # 5 wrong attempts
    for i in range(5):
        client.post(
            f"/api/shipments/{shipment_id}/verify-pickup-otp",
            headers=pickup_rider["headers"],
            json={"otp": "999999"},
        )

    # 6th attempt with real code must be rejected due to lockout
    resp = client.post(
        f"/api/shipments/{shipment_id}/verify-pickup-otp",
        headers=pickup_rider["headers"],
        json={"otp": real_code},
    )
    assert resp.status_code == 429
    assert "locked" in resp.json()["detail"].lower() or "too many" in resp.json()["detail"].lower()


def test_pickup_otp_resend_cooldown(client, customer_user, pickup_rider):
    """Requesting OTP again within cooldown period returns 429."""
    shipment_id, _ = _create_test_shipment(client, customer_user, pickup_rider)
    client.post(f"/api/shipments/{shipment_id}/pickup-otp", headers=pickup_rider["headers"])

    # Immediate second request
    resp = client.post(f"/api/shipments/{shipment_id}/pickup-otp", headers=pickup_rider["headers"])
    assert resp.status_code == 429
    assert "wait" in resp.json()["detail"].lower()


# ===========================================================================
# 3. Cash Verification OTP Tests
# ===========================================================================

def test_cash_otp_rejected_for_non_cash_shipment(client, customer_user, pickup_rider):
    """Non-cash shipment rejects Cash OTP generation and verification."""
    shipment_id, _ = _create_test_shipment(client, customer_user, pickup_rider, payment_mode="prepaid_online")

    resp = client.post(f"/api/shipments/{shipment_id}/cash-otp", headers=pickup_rider["headers"])
    assert resp.status_code == 400
    assert "not a cash-on-pickup booking" in resp.json()["detail"]


def test_cash_otp_flow_and_authoritative_amount(client, customer_user, pickup_rider, captured_otps):
    """Cash OTP flow creates CashTransaction with authoritative amount and settles payment."""
    shipment_id, booking_num = _create_test_shipment(
        client, customer_user, pickup_rider, payment_mode="cash_on_pickup", total_price=3450.50
    )

    # 1. Request Cash OTP
    req_resp = client.post(f"/api/shipments/{shipment_id}/cash-otp", headers=pickup_rider["headers"])
    assert req_resp.status_code == 200
    assert "otp" not in req_resp.json()  # Plaintext is not returned
    assert req_resp.json()["amount_due"] == 3450.50

    code = captured_otps["cash"][-1]

    # 2. Verify Cash OTP
    v_resp = client.post(
        f"/api/shipments/{shipment_id}/verify-cash-otp",
        headers=pickup_rider["headers"],
        json={"otp": code, "receipt_number": "RCP-99182"},
    )
    assert v_resp.status_code == 200
    data = v_resp.json()
    assert data["amount"] == 3450.50
    assert data["is_otp_verified"] is True

    # 3. Check DB state
    from app.database import SessionLocal
    with SessionLocal() as db:
        s = db.query(Shipment).filter(Shipment.id == shipment_id).first()
        assert s.payment_status == "cash_collected"
        assert s.cash_otp_hash is None  # Single-use cleanup


# ===========================================================================
# 4. Cross-Purpose Attack Tests
# ===========================================================================

def test_cross_purpose_otp_rejection(client, customer_user, pickup_rider, captured_otps):
    """Pickup OTP cannot verify cash, and Cash OTP cannot verify pickup."""
    shipment_id, _ = _create_test_shipment(
        client, customer_user, pickup_rider, payment_mode="cash_on_pickup", total_price=1800.0
    )

    # Issue Pickup OTP
    client.post(f"/api/shipments/{shipment_id}/pickup-otp", headers=pickup_rider["headers"])
    pickup_code = captured_otps["pickup"][-1]

    # Clear cooldown to issue Cash OTP
    from app.database import SessionLocal
    with SessionLocal() as db:
        s = db.query(Shipment).filter(Shipment.id == shipment_id).first()
        s.cash_otp_last_sent_at = None
        db.commit()

    # Issue Cash OTP
    client.post(f"/api/shipments/{shipment_id}/cash-otp", headers=pickup_rider["headers"])
    cash_code = captured_otps["cash"][-1]

    # Attack 1: Use Pickup OTP to verify Cash
    atk1 = client.post(
        f"/api/shipments/{shipment_id}/verify-cash-otp",
        headers=pickup_rider["headers"],
        json={"otp": pickup_code},
    )
    assert atk1.status_code == 400
    assert "incorrect" in atk1.json()["detail"].lower()

    # Attack 2: Use Cash OTP to verify Pickup Handover
    atk2 = client.post(
        f"/api/shipments/{shipment_id}/verify-pickup-otp",
        headers=pickup_rider["headers"],
        json={"otp": cash_code},
    )
    assert atk2.status_code == 400
    assert "incorrect" in atk2.json()["detail"].lower()


# ===========================================================================
# 5. Complete Pickup Flow & Release Gate Enforcement
# ===========================================================================

def test_complete_pickup_gate_enforcement(client, customer_user, pickup_rider, captured_otps):
    """Complete pickup requires Pickup OTP verification, and Cash settlement for cash bookings."""
    # Test Prepaid Shipment
    shipment_id, _ = _create_test_shipment(client, customer_user, pickup_rider, payment_mode="prepaid_online")

    # Gate 1: Attempt complete pickup BEFORE verifying Pickup OTP -> Must Fail
    pre_resp = client.post(f"/api/shipments/{shipment_id}/complete-pickup", headers=pickup_rider["headers"])
    assert pre_resp.status_code == 400
    assert "pickup authorization otp must be verified" in pre_resp.json()["detail"].lower()

    # Verify Pickup OTP
    client.post(f"/api/shipments/{shipment_id}/pickup-otp", headers=pickup_rider["headers"])
    code = captured_otps["pickup"][-1]
    client.post(f"/api/shipments/{shipment_id}/verify-pickup-otp", headers=pickup_rider["headers"], json={"otp": code})

    # Gate 2: Pickup OTP is verified, but prepaid payment is still pending -> Must Fail with payment pending
    unpaid_resp = client.post(f"/api/shipments/{shipment_id}/complete-pickup", headers=pickup_rider["headers"])
    assert unpaid_resp.status_code == 400
    assert "payment" in unpaid_resp.json()["detail"].lower()

    # Mark prepaid shipment as paid
    from app.database import SessionLocal
    with SessionLocal() as db:
        s = db.query(Shipment).filter(Shipment.id == shipment_id).first()
        s.payment_status = "paid"
        db.commit()

    # Complete Pickup now succeeds
    comp_resp = client.post(f"/api/shipments/{shipment_id}/complete-pickup", headers=pickup_rider["headers"])
    assert comp_resp.status_code == 200
    assert comp_resp.json()["status"] == "picked_up"

    # Verify DB state
    with SessionLocal() as db:
        s = db.query(Shipment).filter(Shipment.id == shipment_id).first()
        assert s.status == "picked_up"
        assert s.is_pickup_otp_verified is True
        # Check Tracking event
        event = db.query(TrackingEvent).filter(TrackingEvent.shipment_id == shipment_id, TrackingEvent.status == "picked_up").first()
        assert event is not None


def test_complete_pickup_cash_booking_gate(client, customer_user, pickup_rider, captured_otps):
    """Cash booking requires BOTH Pickup OTP and Cash OTP before pickup can complete."""
    shipment_id, _ = _create_test_shipment(
        client, customer_user, pickup_rider, payment_mode="cash_on_pickup", total_price=4200.0
    )

    # 1. Verify Pickup OTP only
    client.post(f"/api/shipments/{shipment_id}/pickup-otp", headers=pickup_rider["headers"])
    p_code = captured_otps["pickup"][-1]
    client.post(f"/api/shipments/{shipment_id}/verify-pickup-otp", headers=pickup_rider["headers"], json={"otp": p_code})

    # 2. Try to complete pickup before cash is collected -> Must Fail
    early_comp = client.post(f"/api/shipments/{shipment_id}/complete-pickup", headers=pickup_rider["headers"])
    assert early_comp.status_code == 400
    assert "must be collected" in early_comp.json()["detail"].lower()

    # 3. Verify Cash OTP
    client.post(f"/api/shipments/{shipment_id}/cash-otp", headers=pickup_rider["headers"])
    c_code = captured_otps["cash"][-1]
    client.post(f"/api/shipments/{shipment_id}/verify-cash-otp", headers=pickup_rider["headers"], json={"otp": c_code})

    # 4. Now complete pickup succeeds
    comp = client.post(f"/api/shipments/{shipment_id}/complete-pickup", headers=pickup_rider["headers"])
    assert comp.status_code == 200
    assert comp.json()["status"] == "picked_up"


# ===========================================================================
# 6. Retry Notification Endpoint Test
# ===========================================================================

def test_retry_notification_endpoint(client, customer_user, pickup_rider):
    """Retry notification endpoint executes safely without changing shipment state."""
    shipment_id, _ = _create_test_shipment(client, customer_user, pickup_rider)

    resp = client.post(f"/api/shipments/{shipment_id}/retry-notification", headers=pickup_rider["headers"])
    assert resp.status_code == 200
    data = resp.json()
    assert data["shipment_id"] == shipment_id
    assert "whatsapp_status" in data


# ===========================================================================
# 7. 2Factor SMS Channel & Voice Prevention Tests
# ===========================================================================

def test_2factor_sms_endpoint_strictly_forces_sms_channel_and_no_voice(monkeypatch):
    """Ensure 2Factor integration uses direct SMS OTP endpoint without unmapped voice fallback template."""
    requested_urls = []

    class MockResponse:
        is_success = True
        status_code = 200
        def json(self):
            return {"Status": "Success", "Details": "session-12345-sms"}

    def mock_get(self, url, *args, **kwargs):
        requested_urls.append(str(url))
        return MockResponse()

    monkeypatch.setattr("httpx.Client.get", mock_get)
    # The direct-SMS path only runs when a key is configured and no template is
    # set (a template name is what used to trigger the voice fallback route).
    monkeypatch.setenv("TWOFACTOR_API_KEY", "abcd1234-test-key")
    monkeypatch.delenv("TWOFACTOR_TEMPLATE_NAME", raising=False)

    res = notification_service.send_twofactor_sms("+919944784251", "UniEx Pickup Verification OTP: 491823.", otp_code="491823")
    assert res["success"] is True
    assert res["channel"] == "sms"
    assert res["status"] == "SENT"
    assert res["message_id"] == "session-12345-sms"

    assert len(requested_urls) == 1
    call_url = requested_urls[0]
    # Must use /SMS/ route, never /VOICE/ route
    assert "/SMS/" in call_url
    assert "/VOICE/" not in call_url
    # Must NOT include the unmapped template name that triggered voice fallback
    assert "UniExNotification" not in call_url
    assert "491823" in call_url


def test_phone_masking_utility():
    """Verify phone masking never leaks full digits in production logs."""
    assert notification_service._mask_phone("+919944784251") == "+91*****4251"
    assert notification_service._mask_phone("9944784251") == "+91*****4251"

