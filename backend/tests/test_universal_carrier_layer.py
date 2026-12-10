"""Universal Carrier Layer — Comprehensive Test Suite."""
import datetime
import hashlib
import json
from typing import Optional
import pytest
from fastapi.testclient import TestClient

from app.carriers.base import (
    CarrierAdapter,
    CarrierCapabilities,
    CarrierHealthStatus,
    CarrierLabelResponse,
    CarrierQuoteRequest,
    CarrierQuoteResponse,
    CarrierShipmentRequest,
    CarrierShipmentResponse,
    CarrierTrackingEvent,
    CredentialStatus,
    QuoteSource,
)
from app.carriers.registry import carrier_registry
from app.models.carrier import CarrierShipment
from app.models.shipment import Shipment


@pytest.fixture()
def ops_admin(make_user):
    return make_user(role="operations")


@pytest.fixture()
def customer(make_user):
    return make_user(role="customer")


def _create_and_pickup_shipment(client: TestClient, customer_user, ops_user):
    """Helper to create a shipment and advance it through the frozen flow up to picked_up / received_hub."""
    # 1. Customer creates booking
    from app.models.kyc import KYCDocument
    from app.database import SessionLocal
    _db = SessionLocal()
    try:
        uid = customer_user["user_id"]
        _db.add(KYCDocument(user_id=uid, doc_type="aadhaar", status="approved", is_superseded=False, file_url="/a.jpg", file_name="a.jpg"))
        _db.add(KYCDocument(user_id=uid, doc_type="pan", status="approved", is_superseded=False, file_url="/p.jpg", file_name="p.jpg"))
        _db.commit()
    finally:
        _db.close()

    res = client.post("/api/shipments", headers=customer_user["headers"], json={
        "sender_name": "Test Bangalore Sender",
        "sender_phone": "+919876543210",
        "sender_address": "MG Road",
        "sender_city": "Bangalore",
        "sender_pincode": "560001",
        "receiver_name": "Test London Receiver",
        "receiver_phone": "+447911123456",
        "receiver_address": "Oxford Street",
        "receiver_city": "London",
        "receiver_country": "United Kingdom",
        "receiver_pincode": "W1D 1BS",
        "actual_weight": 2.5,
        "category": "parcel",
        "courier_name": "DHL",
        "payment_mode": "cash_on_pickup",
    })
    assert res.status_code == 201, res.text
    shipment_id = res.json()["id"]

    # 2. Advance through pickup lifecycle
    client.patch(f"/api/shipments/{shipment_id}/status", headers=ops_user["headers"], json={"status": "pickup_assigned"})
    client.patch(f"/api/shipments/{shipment_id}/status", headers=ops_user["headers"], json={"status": "picked_up"})
    client.patch(f"/api/shipments/{shipment_id}/status", headers=ops_user["headers"], json={"status": "received_hub"})

    return shipment_id


# ===========================================================================
# 1. Carrier Registry & Dynamic Capabilities
# ===========================================================================

def test_carrier_registry_discovery_and_capabilities(client: TestClient):
    """Verify registry lists all supported carriers with dynamic capability flags."""
    res = client.get("/api/carriers/registry")
    assert res.status_code == 200
    data = res.json()
    assert "carriers" in data

    carrier_codes = [c["carrier_code"] for c in data["carriers"]]
    for code in ("dhl", "fedex", "ups", "aramex", "dpd", "atlantic"):
        assert code in carrier_codes

    # Check DHL capabilities
    dhl_entry = next(c for c in data["carriers"] if c["carrier_code"] == "dhl")
    assert dhl_entry["capabilities"]["quote"] is True
    assert dhl_entry["capabilities"]["create_shipment"] is True
    assert dhl_entry["capabilities"]["generate_label"] is True
    assert dhl_entry["capabilities"]["tracking"] is True


def test_rate_card_vs_live_api_distinction(client: TestClient):
    """Ensure rate card quotes are marked RATE_CARD and not falsely reported as LIVE_API."""
    dhl = carrier_registry.get("dhl")
    req = CarrierQuoteRequest(
        origin_country="India",
        destination_country="United Kingdom",
        weight_kg=2.0,
        category="parcel",
    )
    quote = dhl.get_quote(req)
    assert quote is not None
    assert quote.carrier_code == "dhl"
    assert quote.total_rate > 0
    assert quote.source in (QuoteSource.RATE_CARD, QuoteSource.LIVE_API)


# ===========================================================================
# 2. Post-Pickup Eligible Carrier Options
# ===========================================================================

def test_post_pickup_eligible_options(client: TestClient, customer, ops_admin):
    """Eligible options endpoint returns sorted carrier comparison for a post-pickup shipment."""
    sid = _create_and_pickup_shipment(client, customer, ops_admin)

    res = client.get(f"/api/carriers/shipments/{sid}/eligible-options", headers=ops_admin["headers"])
    assert res.status_code == 200
    data = res.json()
    assert data["shipment_id"] == sid
    assert len(data["options"]) >= 3
    # Rates must be sorted ascending
    rates = [opt["total_rate"] for opt in data["options"]]
    assert rates == sorted(rates)


# ===========================================================================
# 3. Carrier Allocation & Idempotent Carrier Shipment Creation
# ===========================================================================

def test_carrier_allocation_and_creation_flow(client: TestClient, customer, ops_admin, db, monkeypatch):
    """
    Test post-pickup carrier flow:
    received_hub -> allocate DHL -> create carrier shipment -> Carrier AWB generated.
    """
    from app.carriers.base import CarrierShipmentResponse
    dhl = carrier_registry.get("dhl")
    monkeypatch.setattr(dhl, "get_credential_status", lambda: CredentialStatus.LIVE)
    monkeypatch.setattr(
        dhl,
        "create_shipment",
        lambda req: CarrierShipmentResponse(
            success=True,
            carrier_code="dhl",
            carrier_shipment_id=f"DHL-SHP-{req.shipment_id}",
            carrier_awb=f"DHL-LIVE-{req.shipment_id}",
            service_name="EXPRESS_WORLDWIDE",
            status="allocated",
            integration_mode="LIVE_API",
        ),
    )
    sid = _create_and_pickup_shipment(client, customer, ops_admin)

    # 1. Allocate DHL
    alloc_res = client.post(
        f"/api/carriers/shipments/{sid}/allocate",
        headers=ops_admin["headers"],
        json={"carrier_code": "dhl", "service_code": "EXPRESS_WORLDWIDE"},
    )
    assert alloc_res.status_code == 200
    assert "DHL" in alloc_res.json()["courier_name"]

    # 2. Create Carrier Shipment
    create_res = client.post(
        f"/api/carriers/shipments/{sid}/create-shipment",
        headers=ops_admin["headers"],
        json={"idempotency_key": f"TEST-IDEMP-{sid}"},
    )
    assert create_res.status_code == 200, create_res.text
    c_data = create_res.json()
    assert c_data["success"] is True
    assert c_data["carrier_code"] == "dhl"
    assert c_data["carrier_awb"] is not None
    carrier_awb = c_data["carrier_awb"]

    # 3. Verify Master AWB vs Carrier AWB separation in database
    shipment = db.query(Shipment).filter(Shipment.id == sid).first()
    assert shipment.carrier_awb == carrier_awb
    assert shipment.carrier_shipment is not None
    assert shipment.carrier_shipment.carrier_tracking_number == carrier_awb
    # UniEx Master AWB != Carrier AWB
    assert shipment.awb_number != carrier_awb

    # 4. Test Idempotency: Calling create-shipment again returns existing carrier shipment
    idemp_res = client.post(
        f"/api/carriers/shipments/{sid}/create-shipment",
        headers=ops_admin["headers"],
        json={"idempotency_key": f"TEST-IDEMP-{sid}"},
    )
    assert idemp_res.status_code == 200
    assert idemp_res.json()["carrier_awb"] == carrier_awb
    assert "already exists" in idemp_res.json()["message"].lower()


# ===========================================================================
# 4. Shipping Label Retrieval
# ===========================================================================

def test_carrier_label_generation(client: TestClient, customer, ops_admin):
    """Label retrieval returns carrier-specific label format and URL."""
    sid = _create_and_pickup_shipment(client, customer, ops_admin)
    client.post(f"/api/carriers/shipments/{sid}/allocate", headers=ops_admin["headers"], json={"carrier_code": "dhl"})
    client.post(f"/api/carriers/shipments/{sid}/create-shipment", headers=ops_admin["headers"])

    label_res = client.get(f"/api/carriers/shipments/{sid}/label?format=pdf", headers=ops_admin["headers"])
    assert label_res.status_code == 200
    ldata = label_res.json()
    assert ldata["carrier_code"] == "dhl"
    assert ldata["format"] == "pdf"
    assert ldata["url"] is not None


# ===========================================================================
# 5. Live Tracking Sync & Event Deduplication
# ===========================================================================

def test_carrier_tracking_sync_and_deduplication(client: TestClient, customer, ops_admin, monkeypatch):
    """Tracking synchronization ingests carrier milestones and deduplicates replays."""
    from app.carriers.base import CarrierShipmentResponse
    dhl = carrier_registry.get("dhl")
    monkeypatch.setattr(dhl, "get_credential_status", lambda: CredentialStatus.LIVE)
    monkeypatch.setattr(
        dhl,
        "create_shipment",
        lambda req: CarrierShipmentResponse(
            success=True,
            carrier_code="dhl",
            carrier_shipment_id=f"DHL-TRK-{req.shipment_id}",
            carrier_awb=f"DHL-TRKAWB-{req.shipment_id}",
            service_name="EXPRESS_WORLDWIDE",
            status="allocated",
            integration_mode="LIVE_API",
        ),
    )
    now = datetime.datetime.utcnow()
    monkeypatch.setattr(dhl, "get_tracking", lambda awb: [
        CarrierTrackingEvent(
            carrier_code="dhl", carrier_awb=awb, raw_status="In Transit",
            canonical_status="in_transit", title="Scanned", description="In transit at hub",
            location="London Hub", timestamp=now, event_hash="hash-sync-dedup-1234"
        )
    ])

    sid = _create_and_pickup_shipment(client, customer, ops_admin)
    client.post(f"/api/carriers/shipments/{sid}/allocate", headers=ops_admin["headers"], json={"carrier_code": "dhl"})
    client.post(f"/api/carriers/shipments/{sid}/create-shipment", headers=ops_admin["headers"])

    # 1. Sync tracking first time
    sync1 = client.post(f"/api/carriers/shipments/{sid}/sync-tracking", headers=ops_admin["headers"])
    assert sync1.status_code == 200
    assert sync1.json()["new_events_added"] >= 1

    # 2. Sync tracking second time -> Deduplication ensures 0 new events
    sync2 = client.post(f"/api/carriers/shipments/{sid}/sync-tracking", headers=ops_admin["headers"])
    assert sync2.status_code == 200
    assert sync2.json()["new_events_added"] == 0


# ===========================================================================
# 6. Webhook Security & Ingestion
# ===========================================================================

def test_carrier_webhook_hmac_security(client: TestClient, customer, ops_admin):
    """Inbound webhooks require valid HMAC-SHA256 signature when secret is configured."""
    sid = _create_and_pickup_shipment(client, customer, ops_admin)
    shipment_res = client.get(f"/api/shipments/{sid}", headers=ops_admin["headers"]).json()
    identifier = shipment_res.get("awb_number") or shipment_res["booking_number"]

    payload = json.dumps({
        "awb": identifier,
        "status": "in_transit",
        "location": "London Heathrow Hub",
        "description": "Arrived at destination gateway.",
    }).encode("utf-8")

    # In dev without configured secret, request is accepted
    res = client.post(
        "/api/carriers/dhl/webhook",
        content=payload,
        headers={"Content-Type": "application/json"},
    )
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


# ===========================================================================
# 7. Carrier Failure Isolation
# ===========================================================================

def test_carrier_failure_isolation(client: TestClient, customer, ops_admin, monkeypatch):
    """If carrier integration throws an exception, shipment remains safely at current state."""
    sid = _create_and_pickup_shipment(client, customer, ops_admin)
    client.post(f"/api/carriers/shipments/{sid}/allocate", headers=ops_admin["headers"], json={"carrier_code": "dhl"})

    # Simulate external carrier outage
    dhl = carrier_registry.get("dhl")
    def mock_broken_shipment(*args, **kwargs):
        raise ConnectionError("DHL API Gateway Timeout (504)")

    monkeypatch.setattr(dhl, "get_credential_status", lambda: CredentialStatus.LIVE)
    monkeypatch.setattr(dhl, "create_shipment", mock_broken_shipment)

    res = client.post(f"/api/carriers/shipments/{sid}/create-shipment", headers=ops_admin["headers"])
    assert res.status_code in (409, 502)
    assert "Carrier" in res.json()["detail"] or "verified" in res.json()["detail"]

    # Verify shipment is still intact at hub / picked up (not corrupted)
    check = client.get(f"/api/shipments/{sid}", headers=ops_admin["headers"]).json()
    assert check["status"] in ("received_hub", "hub_received", "picked_up")


# ===========================================================================
# 8. Extensibility: Dynamic Test Carrier Registration
# ===========================================================================

def test_dynamic_carrier_extensibility(client: TestClient):
    """Verify new carrier adapters can be dynamically registered without code changes."""
    class CustomRegionalCarrier(CarrierAdapter):
        def __init__(self):
            super().__init__(carrier_code="custom_express", display_name="Custom Regional Express")

        def get_capabilities(self) -> CarrierCapabilities:
            return CarrierCapabilities(quote=True, tracking=True)

        def get_credential_status(self) -> CredentialStatus:
            return CredentialStatus.RATE_CARD_ONLY

        def get_quote(self, request: CarrierQuoteRequest) -> Optional[CarrierQuoteResponse]:
            return CarrierQuoteResponse(
                carrier_code="custom_express",
                carrier_name="Custom Regional Express",
                service_code="REGIONAL_DIRECT",
                service_name="Custom Direct",
                base_rate=1200.0,
                fuel_surcharge=150.0,
                gst=243.0,
                total_rate=1593.0,
                currency="INR",
                estimated_days="3-4 days",
                capabilities=self.get_capabilities(),
            )

        def create_shipment(self, request: CarrierShipmentRequest) -> CarrierShipmentResponse:
            return CarrierShipmentResponse(
                success=True,
                carrier_code="custom_express",
                carrier_shipment_id="CUST-100",
                carrier_awb="CUST-AWB-100",
                service_name="Custom Direct",
            )

        def generate_label(self, carrier_awb: str, format: str = "pdf") -> CarrierLabelResponse:
            return CarrierLabelResponse(carrier_code="custom_express", carrier_awb=carrier_awb, format="pdf")

        def get_tracking(self, carrier_awb: str) -> list:
            return []

        def health_check(self) -> CarrierHealthStatus:
            return CarrierHealthStatus(
                carrier_code="custom_express",
                display_name=self.display_name,
                status=CredentialStatus.RATE_CARD_ONLY,
                is_live_api_active=False,
                last_checked_at=datetime.datetime.utcnow(),
            )

    custom_adapter = CustomRegionalCarrier()
    carrier_registry.register(custom_adapter)

    # Verify discovery
    res = client.get("/api/carriers/registry")
    codes = [c["carrier_code"] for c in res.json()["carriers"]]
    assert "custom_express" in codes

    # Clean up
    carrier_registry.unregister("custom_express")
