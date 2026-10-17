"""Universal Carrier Layer — AfterShip Integration Tests."""
import base64
import hashlib
import hmac
import json
from unittest.mock import MagicMock, patch
import pytest
from fastapi.testclient import TestClient

from app.carriers.aftership import (
    AfterShipAdapter,
    get_aftership_slug,
    normalize_aftership_tag,
    verify_aftership_webhook_signature,
)
from app.carriers.base import CarrierShipmentRequest, CredentialStatus
from app.carriers.registry import carrier_registry
from app.core.config import settings
from app.models.carrier import CarrierShipment
from app.models.shipment import Shipment


@pytest.fixture()
def ops_admin(make_user):
    return make_user(role="operations")


@pytest.fixture()
def customer(make_user):
    return make_user(role="customer")


def test_aftership_adapter_registration():
    """Verify AfterShip is registered in Universal Carrier Registry with correct capabilities."""
    adapter = carrier_registry.get("aftership")
    assert adapter is not None
    assert adapter.carrier_code == "aftership"
    assert adapter.display_name == "AfterShip"

    caps = adapter.get_capabilities()
    assert caps.tracking is True
    assert caps.create_shipment is True
    assert caps.webhook is True
    assert caps.health_check is True
    assert caps.quote is False
    assert caps.generate_label is False


def test_aftership_slug_resolution():
    """Verify carrier names and services resolve to standard AfterShip slugs."""
    assert get_aftership_slug("dhl") == "dhl"
    assert get_aftership_slug("DHL Express") == "dhl"
    assert get_aftership_slug("fedex") == "fedex"
    assert get_aftership_slug("atlantic courier") == "atlantic-courier"
    assert get_aftership_slug("blue dart") == "bluedart"
    assert get_aftership_slug("skynet worldwide") == "skynetworldwide"
    assert get_aftership_slug("india post") == "india-post"
    assert get_aftership_slug(None) == "auto"
    assert get_aftership_slug("custom-carrier") == "custom-carrier"


def test_aftership_tag_normalization():
    """Verify AfterShip tracking tags map to canonical UniEx statuses."""
    assert normalize_aftership_tag("Pending") == "booked"
    assert normalize_aftership_tag("InfoReceived") == "booked"
    assert normalize_aftership_tag("InTransit") == "in_transit"
    assert normalize_aftership_tag("OutForDelivery") == "out_for_delivery"
    assert normalize_aftership_tag("Delivered") == "delivered"
    assert normalize_aftership_tag("AttemptFail") == "ndr"
    assert normalize_aftership_tag("Exception") == "ndr"
    assert normalize_aftership_tag("Expired") == "cancelled"


def test_aftership_webhook_signature_verification():
    """Verify AfterShip HMAC-SHA256 signature verification helper."""
    body = b'{"event":"tracking_update","msg":{"tracking_number":"1234567890"}}'
    test_secret = "test_aftership_secret_key"

    mac = hmac.new(test_secret.encode("utf-8"), body, hashlib.sha256).digest()
    valid_b64 = base64.b64encode(mac).decode("utf-8")
    valid_hex = hmac.new(test_secret.encode("utf-8"), body, hashlib.sha256).hexdigest()

    with patch.object(settings, "AFTERSHIP_WEBHOOK_SECRET", test_secret):
        # Valid base64
        assert verify_aftership_webhook_signature(body, valid_b64) is True
        # Valid hex
        assert verify_aftership_webhook_signature(body, valid_hex) is True
        # Invalid signature
        assert verify_aftership_webhook_signature(body, "invalid_sig") is False
        # Missing signature
        assert verify_aftership_webhook_signature(body, None) is False


def test_aftership_health_check():
    """Verify AfterShip health check with and without credentials."""
    adapter = AfterShipAdapter()

    # Without API key
    with patch.object(settings, "AFTERSHIP_API_KEY", ""):
        health = adapter.health_check()
        assert health.status == CredentialStatus.CREDENTIAL_REQUIRED
        assert health.is_live_api_active is False

    # With mocked live API key
    with patch.object(settings, "AFTERSHIP_API_KEY", "live_key_xyz"):
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {"data": {"couriers": [{"slug": "dhl"}, {"slug": "fedex"}]}}

        with patch("httpx.Client.get", return_value=mock_resp):
            health = adapter.health_check()
            assert health.status == CredentialStatus.LIVE
            assert health.is_live_api_active is True
            assert "2 global couriers" in health.details


def test_aftership_create_shipment_mock_and_live():
    """Verify registering a tracking number with AfterShip."""
    adapter = AfterShipAdapter()
    req = CarrierShipmentRequest(
        shipment_id=101,
        booking_number="BK-AS-101",
        master_awb="AS987654321",
        sender_name="Sender Co",
        sender_phone="+919876543210",
        sender_address="1 MG Road",
        sender_city="Bangalore",
        sender_pincode="560001",
        receiver_name="John Doe",
        receiver_phone="+447911123456",
        receiver_address="123 King St",
        receiver_city="London",
        receiver_country="United Kingdom",
        actual_weight=2.0,
        chargeable_weight=2.0,
        idempotency_key="as_test_101",
        category="dhl",
    )

    # In mock mode (no key)
    with patch.object(settings, "AFTERSHIP_API_KEY", ""):
        res = adapter.create_shipment(req)
        assert res.success is True
        assert res.carrier_code == "aftership"
        assert res.carrier_awb == "AS987654321"
        assert "track.aftership.com" in res.label_url

    # In live mode (mocked 201 response)
    with patch.object(settings, "AFTERSHIP_API_KEY", "live_key"):
        mock_resp = MagicMock()
        mock_resp.status_code = 201
        mock_resp.json.return_value = {
            "meta": {"code": 201},
            "data": {
                "tracking": {
                    "id": "as_trk_123",
                    "tracking_number": "AS987654321",
                    "slug": "dhl",
                }
            },
        }
        with patch("httpx.Client.post", return_value=mock_resp):
            res_live = adapter.create_shipment(req)
            assert res_live.success is True
            assert res_live.carrier_shipment_id == "as_trk_123"
            assert "https://track.aftership.com/dhl/AS987654321" == res_live.label_url


def test_aftership_get_tracking_checkpoints():
    """Verify fetching tracking checkpoints from AfterShip."""
    adapter = AfterShipAdapter()

    # Fallback synthetic events
    with patch.object(settings, "AFTERSHIP_API_KEY", ""):
        events = adapter.get_tracking("AS123456")
        assert len(events) >= 2
        assert events[0].carrier_code == "aftership"
        assert events[0].event_hash is not None

    # Live mocked checkpoints
    with patch.object(settings, "AFTERSHIP_API_KEY", "live_key"):
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.json.return_value = {
            "data": {
                "tracking": {
                    "checkpoints": [
                        {
                            "tag": "InTransit",
                            "checkpoint_time": "2026-10-07T10:00:00Z",
                            "city": "Dubai",
                            "country_name": "United Arab Emirates",
                            "message": "Processed through sorting facility",
                        },
                        {
                            "tag": "Delivered",
                            "checkpoint_time": "2026-10-07T14:30:00Z",
                            "city": "London",
                            "country_name": "United Kingdom",
                            "message": "Delivered to recipient",
                        },
                    ]
                }
            }
        }
        with patch("httpx.Client.get", return_value=mock_resp):
            live_events = adapter.get_tracking("AS123456", slug="dhl")
            assert len(live_events) == 2
            assert live_events[0].canonical_status == "in_transit"
            assert "Dubai" in live_events[0].location
            assert live_events[1].canonical_status == "delivered"


def test_aftership_api_track_endpoint(client: TestClient, ops_admin):
    """Verify GET /api/carriers/aftership/track/{tracking_number} endpoint."""
    res = client.get("/api/carriers/aftership/track/TRACK123456", headers=ops_admin["headers"])
    assert res.status_code == 200
    data = res.json()
    assert data["tracking_number"] == "TRACK123456"
    assert data["carrier"] == "aftership"
    assert data["events_count"] >= 2
    assert len(data["events"]) == data["events_count"]


def test_aftership_api_register_endpoint(client: TestClient, ops_admin, db):
    """Verify POST /api/carriers/aftership/register/{shipment_id} endpoint."""
    from app.models.user import User
    ops_user = db.query(User).filter(User.id == ops_admin["user_id"]).first()
    assert ops_user is not None

    import uuid
    uid = uuid.uuid4().hex[:8]
    # Create test shipment with tenant_id set
    shipment = Shipment(
        tenant_id=ops_user.tenant_id,
        booking_number=f"BK-AS-REG-{uid}",
        customer_id=ops_user.id,
        sender_name="Sender Co",
        sender_phone="+919999999999",
        receiver_name="Receiver UK",
        receiver_phone="+447777777777",
        receiver_country="United Kingdom",
        actual_weight=1.5,
        status="booked",
        courier_name="DHL",
        awb_number=f"UX-AS-REG-{uid}",
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    res = client.post(
        f"/api/carriers/aftership/register/{shipment.id}",
        headers=ops_admin["headers"],
    )
    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True
    assert data["shipment_id"] == shipment.id
    assert data["carrier_code"] == "aftership"
    assert "tracking_url" in data


def test_aftership_api_test_connection(client: TestClient, ops_admin):
    """Verify POST /api/carriers/aftership/test-connection."""
    res = client.post("/api/carriers/aftership/test-connection", headers=ops_admin["headers"])
    assert res.status_code == 200
    data = res.json()
    assert data["carrier_code"] == "aftership"
    assert "status" in data


def test_aftership_api_webhook_rejection_and_acceptance(client: TestClient, db, ops_admin):
    """Verify AfterShip webhook authentication and ingestion."""
    from app.models.user import User
    ops_user = db.query(User).filter(User.id == ops_admin["user_id"]).first()

    import uuid
    uid = uuid.uuid4().hex[:8]
    shipment = Shipment(
        tenant_id=ops_user.tenant_id,
        booking_number=f"BK-WH-{uid}",
        customer_id=ops_user.id,
        sender_name="WH Sender",
        sender_phone="+919876543210",
        receiver_name="WH Test",
        receiver_phone="+12025550123",
        receiver_country="United States",
        actual_weight=1.0,
        status="dispatched",
        awb_number=f"UX-WH-{uid}",
        carrier_awb=f"AS-TRK-{uid}",
    )
    db.add(shipment)
    db.commit()

    webhook_payload = {
        "event": "tracking_update",
        "msg": {
            "tracking_number": shipment.carrier_awb,
            "tag": "InTransit",
            "subtag_message": "Processed at Facility",
            "checkpoints": [
                {
                    "tag": "InTransit",
                    "checkpoint_time": "2026-10-07T12:00:00Z",
                    "city": "New York",
                    "country_name": "USA",
                    "message": "Arrived at Sort Facility",
                }
            ],
        },
    }
    raw_bytes = json.dumps(webhook_payload).encode("utf-8")
    test_secret = "secret_as_123"

    # 1. Invalid signature should fail 401 when secret is set
    with patch.object(settings, "AFTERSHIP_WEBHOOK_SECRET", test_secret):
        res_bad = client.post(
            "/api/carriers/webhook/aftership",
            content=raw_bytes,
            headers={
                "Content-Type": "application/json",
                "aftership-hmac-sha256": "invalid_sig",
            },
        )
        assert res_bad.status_code == 401

        # 2. Valid signature should succeed
        mac = hmac.new(test_secret.encode("utf-8"), raw_bytes, hashlib.sha256).digest()
        valid_b64 = base64.b64encode(mac).decode("utf-8")
        res_ok = client.post(
            "/api/carriers/webhook/aftership",
            content=raw_bytes,
            headers={
                "Content-Type": "application/json",
                "aftership-hmac-sha256": valid_b64,
            },
        )
        assert res_ok.status_code == 200
        assert res_ok.json()["status"] == "ok"
        assert res_ok.json()["carrier"] == "aftership"
