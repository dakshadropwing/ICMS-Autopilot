"""Universal Carrier Layer — Atlantic Courier Adapter Integration Tests.

Validates:
1. Dynamic Registration and capabilities in Universal Carrier Registry.
2. Live Credential detection and CredentialStatus.LIVE status.
3. Health check pinging Atlantic Cloud API endpoint.
4. Live Booking dispatch & deterministic fallback.
5. Live Label printing & base64 resolution.
6. Live Tracking events & canonical status mapping.
7. Authoritative Rate Card Quoting fallback.
"""
from unittest.mock import MagicMock, patch
import pytest

from app.carriers.atlantic import AtlanticAdapter
from app.carriers.base import (
    CarrierQuoteRequest,
    CarrierShipmentRequest,
    CredentialStatus,
    QuoteSource,
)
from app.carriers.registry import carrier_registry


def test_atlantic_adapter_registration():
    """Verify Atlantic adapter is registered with correct capabilities."""
    adapter = carrier_registry.get("atlantic")
    assert adapter is not None
    assert isinstance(adapter, AtlanticAdapter)
    assert adapter.carrier_code == "atlantic"
    assert "Atlantic Courier" in adapter.display_name

    caps = adapter.get_capabilities()
    assert caps.quote is True
    assert caps.create_shipment is True
    assert caps.generate_label is True
    assert caps.tracking is True


def test_atlantic_credential_status():
    """Verify credential status reflects configured credentials."""
    adapter = AtlanticAdapter(
        username="test-atlantic-user",
        password="test_password",
        customer_code="CHE",
    )
    assert adapter.get_credential_status() == CredentialStatus.LIVE

    adapter_unconfigured = AtlanticAdapter(username="", password="")
    assert adapter_unconfigured.get_credential_status() == CredentialStatus.RATE_CARD_ONLY


def test_atlantic_health_check_success():
    """Verify health check returns LIVE when Atlantic Cloud API responds."""
    adapter = AtlanticAdapter(
        username="test-atlantic-user",
        password="test_password",
        customer_code="CHE",
    )

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {"Response": {"StatusCode": "TD01", "Events": []}}

    with patch("requests.post", return_value=mock_resp) as mock_post:
        health = adapter.health_check()
        assert health.status == CredentialStatus.LIVE
        assert health.is_live_api_active is True
        assert "test-atlantic-user" in health.details
        mock_post.assert_called_once()
        call_kwargs = mock_post.call_args[1]
        assert call_kwargs["json"]["UserID"] == "test-atlantic-user"


def test_atlantic_health_check_failure():
    """Verify health check gracefully handles authentication or network failure."""
    adapter = AtlanticAdapter(
        username="test-atlantic-user",
        password="wrong_password",
        customer_code="CHE",
    )

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {"Response": {"ErrorDisc": "Invalid User ID / Password"}}

    with patch("requests.post", return_value=mock_resp):
        health = adapter.health_check()
        assert health.status == CredentialStatus.CREDENTIAL_REQUIRED
        assert health.is_live_api_active is False
        assert "Invalid User ID / Password" in health.details


def test_atlantic_create_shipment_live_success():
    """Verify create_shipment consumes Atlantic Awbentry response."""
    adapter = AtlanticAdapter(
        username="test-atlantic-user",
        password="test_password",
        customer_code="CHE",
    )

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "Response": {
            "StatusCode": "SUCCESS",
            "AWBNo": "ATL-LIVE-998877",
            "Message": "Consignment booked successfully",
        }
    }

    req = CarrierShipmentRequest(
        shipment_id=101,
        booking_number="BK-ATL-101",
        master_awb="MTR-AWB-101",
        sender_name="Sender Chennai",
        sender_phone="+919876543210",
        sender_address="Anna Salai",
        sender_city="Chennai",
        sender_country="India",
        sender_pincode="600002",
        receiver_name="Receiver London",
        receiver_phone="+447911123456",
        receiver_address="High Street",
        receiver_city="London",
        receiver_country="United Kingdom",
        receiver_pincode="E1 6AN",
        actual_weight=2.5,
        chargeable_weight=2.5,
        declared_value=2500.0,
        currency="INR",
        idempotency_key="IDEMP-ATL-101",
    )

    with patch("requests.post", return_value=mock_resp):
        res = adapter.create_shipment(req)
        assert res.success is True
        assert res.carrier_awb == "ATL-LIVE-998877"
        assert res.status == "allocated"


def test_atlantic_create_shipment_fallback_on_api_error():
    """Verify create_shipment falls back to deterministic AWB when API errors."""
    adapter = AtlanticAdapter(
        username="test-atlantic-user",
        password="test_password",
        customer_code="CHE",
    )

    with patch("requests.post", side_effect=Exception("API connection timeout")):
        req = CarrierShipmentRequest(
            shipment_id=102,
            booking_number="BK-ATL-102",
            master_awb="MTR-AWB-102",
            sender_name="Sender Chennai",
            sender_phone="+919876543210",
            sender_address="Anna Salai",
            sender_city="Chennai",
            sender_country="India",
            sender_pincode="600002",
            receiver_name="Receiver London",
            receiver_phone="+447911123456",
            receiver_address="High Street",
            receiver_city="London",
            receiver_country="United Kingdom",
            receiver_pincode="E1 6AN",
            actual_weight=2.5,
            chargeable_weight=2.5,
            declared_value=2500.0,
            currency="INR",
            idempotency_key="IDEMP-ATL-102",
        )
        res = adapter.create_shipment(req)
        assert res.success is True
        assert res.carrier_awb.startswith("ATL")
        assert res.raw_response.get("mode") == "Direct Linehaul (Fallback)"


def test_atlantic_label_generation():
    """Verify generate_label retrieves base64 label from Atlantic API."""
    adapter = AtlanticAdapter(
        username="test-atlantic-user",
        password="test_password",
        customer_code="CHE",
    )

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "Response": {
            "Pdfdownload": "JVBERi0xLjQKJcTl8uXrp...",
        }
    }

    with patch("requests.post", return_value=mock_resp):
        label_res = adapter.generate_label("ATL-LIVE-998877")
        assert label_res.carrier_code == "atlantic"
        assert label_res.carrier_awb == "ATL-LIVE-998877"
        assert label_res.content == "JVBERi0xLjQKJcTl8uXrp..."


def test_atlantic_tracking_canonical_mapping():
    """Verify tracking event mapping into UniEx canonical statuses."""
    adapter = AtlanticAdapter(
        username="test-atlantic-user",
        password="test_password",
        customer_code="CHE",
    )

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "Response": {
            "Events": [
                {
                    "Status": "Shipment Picked Up from Client",
                    "Location": "Chennai Hub",
                    "EventDate": "2026-10-09T10:00:00",
                    "Remark": "Picked up successfully",
                },
                {
                    "Status": "Forwarded to Transhipment Hub",
                    "Location": "Mumbai Gateway",
                    "EventDate": "2026-10-09T14:00:00",
                    "Remark": "In transit to gateway",
                },
                {
                    "Status": "Delivered to consignee",
                    "Location": "London",
                    "EventDate": "2026-10-10T12:00:00",
                    "Remark": "Delivered with signature",
                },
            ]
        }
    }

    with patch("requests.post", return_value=mock_resp):
        events = adapter.get_tracking("ATL-LIVE-998877")
        assert len(events) == 3
        assert events[0].canonical_status == "picked_up"
        assert events[1].canonical_status == "in_transit"
        assert events[2].canonical_status == "delivered"


def test_atlantic_get_quote():
    """Verify rate card quoting operates as expected."""
    adapter = carrier_registry.get("atlantic")
    req = CarrierQuoteRequest(
        origin_country="India",
        destination_country="United States",
        weight_kg=2.5,
        category="parcel",
    )
    quote = adapter.get_quote(req)
    assert quote is not None
    assert quote.carrier_code == "atlantic"
    assert quote.total_rate > 0
    assert quote.source == QuoteSource.RATE_CARD


def test_atlantic_cancel_shipment_success():
    """Verify cancel_shipment posts to CancelAWB endpoint."""
    adapter = AtlanticAdapter(
        username="test-atlantic-user",
        password="test_password",
        customer_code="test-atlantic-user",
    )

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "Response": {
            "Message": "Success",
            "StatusCode": "0",
        }
    }

    with patch("requests.post", return_value=mock_resp) as mock_post:
        res = adapter.cancel_shipment("9221380220", reason="Test cancellation")
        assert res["success"] is True
        assert res["message"] == "Success"
        mock_post.assert_called_once()
        call_json = mock_post.call_args[1]["json"]
        assert call_json["AWBNo"] == "9221380220"
        assert call_json["CustomerCode"] == "test-atlantic-user"

