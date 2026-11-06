"""End-to-End Test Suite: Vendor Allocation, 3PL Live Booking, DB Persistence, and Manifest Flow.

Verifies:
1. Vendor Allocation: Admin/Ops allocates carrier ('atlantic') to a post-pickup shipment.
2. 3PL Third-Party Booking: Calls carrier API to create shipment and receives vendor AWB ('9221380220').
3. Database Persistence: Verifies shipment.carrier_awb, shipment.status ('vendor_allocated'),
   CarrierShipment record, and TrackingEvent are saved correctly in PostgreSQL / SQLite.
4. Manifest Candidate Listing: Verifies the shipment appears under /api/manifest/shipments
   with the 3PL carrier_awb populated.
5. Manifest PDF Generation: Generates the official dispatch manifest PDF containing the vendor AWB.
6. Manifest Dispatch Handover: Dispatches the manifest, verifying shipment advances to 'dispatched'.
7. Resilient Fallback: When third-party API is unavailable/500, fallback AWB is safely recorded.
"""
import datetime
import io
import json
from unittest.mock import MagicMock, patch
import pypdf
import pytest

from app.models.carrier import CarrierShipment
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent


def _create_test_shipment(db, user_id, tenant_id=1, status="weight_verified", boxes=None, hub_id=None):
    """Helper to seed a test shipment in the database."""
    boxes_data = boxes or [
        {"length": 25.0, "width": 20.0, "height": 15.0, "actual_weight": 2.5}
    ]
    shp = Shipment(
        booking_number=f"BK-TEST-{datetime.datetime.utcnow().strftime('%f')}",
        awb_number=f"UNX-AWB-{datetime.datetime.utcnow().strftime('%f')}",
        customer_id=user_id,
        tenant_id=tenant_id,
        hub_id=hub_id,
        sender_name="NAMMA COURIER",
        sender_phone="+919840012345",
        sender_address="12 Anna Salai, T Nagar",
        sender_city="Chennai",
        sender_pincode="600017",
        receiver_name="Global Consignee",
        receiver_phone="+12025550199",
        receiver_address="100 Main St, Suite 400",
        receiver_city="New York",
        receiver_pincode="10001",
        receiver_country="United States",
        actual_weight=2.5,
        chargeable_weight=2.5,
        category="parcel",
        item_description="Textile Samples and Documents",
        customer_product_value=1200.0,
        declared_value=1200.0,
        currency="INR",
        total_price=2800.0,
        base_price=2500.0,
        payment_status="paid",
        payment_mode="prepaid_online",
        balance_due=0.0,
        status=status,
        boxes_detail=json.dumps(boxes_data),
        created_at=datetime.datetime.utcnow(),
    )
    db.add(shp)
    db.commit()
    db.refresh(shp)
    return shp


def test_vendor_booking_and_manifest_e2e_flow(client, make_user, db, make_hub):
    """Full lifecycle: Create shipment -> Allocate vendor -> 3PL Live API book -> Store AWB -> Manifest -> Dispatch."""
    admin = make_user(role="admin")
    headers = admin["headers"]
    user_id = admin["user_id"]

    # Step 1: Create shipment at weight_verified status
    hub = make_hub()
    shipment = _create_test_shipment(db, user_id=user_id, hub_id=hub.id)
    shipment_id = shipment.id
    assert shipment.carrier_awb is None
    assert shipment.status == "weight_verified"

    # Step 2: Allocate carrier to Atlantic
    alloc_resp = client.post(
        f"/api/carriers/shipments/{shipment_id}/allocate",
        json={"carrier_code": "atlantic", "service_code": "FEDEX"},
        headers=headers,
    )
    assert alloc_resp.status_code == 200, alloc_resp.text
    alloc_data = alloc_resp.json()
    assert alloc_data["success"] is True
    assert "Atlantic" in alloc_data["courier_name"]

    # Verify DB has courier_name updated
    db.refresh(shipment)
    assert shipment.courier_name == "Atlantic Courier International"

    # Step 3: Book via Third-Party Live API (Mocked 200 from Atlantic Cloud API)
    mock_live_response = MagicMock()
    mock_live_response.status_code = 200
    mock_live_response.json.return_value = {
        "Response": {
            "StatusCode": "SUCCESS",
            "Status": "Success",
            "AWBNo": "9221380220",
            "Message": "Airway bill booked successfully in Atlantic partner network",
            "Pdfdownload": "JVBERi0xLjQKJcTl8uXrp...",
        }
    }

    with patch("requests.post", return_value=mock_live_response) as mock_post:
        create_resp = client.post(
            f"/api/carriers/shipments/{shipment_id}/create-shipment",
            json={"carrier_code": "atlantic", "service_code": "FEDEX"},
            headers=headers,
        )
        assert create_resp.status_code == 200, create_resp.text
        book_data = create_resp.json()
        assert book_data["success"] is True
        assert book_data["carrier_code"] == "atlantic"
        assert book_data["carrier_awb"] == "9221380220"

    # Step 4: Verify DB Persistence
    db.refresh(shipment)
    assert shipment.carrier_awb == "9221380220"
    assert shipment.status == "vendor_allocated"

    # Check CarrierShipment record in DB
    cs = db.query(CarrierShipment).filter(CarrierShipment.shipment_id == shipment_id).first()
    assert cs is not None
    assert cs.carrier_code == "atlantic"
    assert cs.carrier_tracking_number == "9221380220"
    assert cs.status == "allocated"

    # Check TrackingEvent
    event = (
        db.query(TrackingEvent)
        .filter(TrackingEvent.shipment_id == shipment_id, TrackingEvent.status == "vendor_allocated")
        .first()
    )
    assert event is not None
    assert "9221380220" in event.description

    # Step 5: Verify Manifest Candidate Listing
    manifest_list_resp = client.get(
        f"/api/manifest/shipments?carrier_code=atlantic&hub_id={hub.id}",
        headers=headers,
    )
    assert manifest_list_resp.status_code == 200, manifest_list_resp.text
    candidates = manifest_list_resp.json()["shipments"]
    matching_candidates = [c for c in candidates if c["id"] == shipment_id]
    assert len(matching_candidates) == 1
    cand = matching_candidates[0]
    assert cand["carrier_awb"] == "9221380220"
    assert cand["booking_number"] == shipment.booking_number
    assert cand["status"] == "vendor_allocated"

    # Step 6: Verify Manifest PDF Generation
    pdf_resp = client.post(
        "/api/manifest/pdf",
        json={
            "shipment_ids": [shipment_id],
            "carrier_code": "ATLANTIC",
            "hub_id": hub.id,
            "manifest_no": "MAN-ATL-20261010-001",
        },
        headers=headers,
    )
    assert pdf_resp.status_code == 200, pdf_resp.text
    assert pdf_resp.headers["content-type"] == "application/pdf"
    assert pdf_resp.content.startswith(b"%PDF")

    # Verify PDF content contains the vendor 3PL AWB
    reader = pypdf.PdfReader(io.BytesIO(pdf_resp.content))
    pdf_text = "\n".join([page.extract_text() for page in reader.pages])
    assert "9221380220" in pdf_text
    assert "3PL: 9221380220" in pdf_text

    # Step 7: Verify Carrier Label and Tracking Endpoints
    label_resp = client.get(
        f"/api/carriers/shipments/{shipment_id}/label",
        headers=headers,
    )
    assert label_resp.status_code == 200, label_resp.text

    track_resp = client.get(
        f"/api/carriers/shipments/{shipment_id}/tracking-status",
        headers=headers,
    )
    assert track_resp.status_code == 200, track_resp.text
    track_data = track_resp.json()
    assert track_data["carrier_awb"] == "9221380220"
    assert track_data["carrier_code"] == "atlantic"

    # Step 8: Verify Manifest Dispatch Handover
    dispatch_resp = client.post(
        "/api/manifest/dispatch",
        json={
            "shipment_ids": [shipment_id],
            "carrier_code": "Atlantic Courier International",
            "hub_id": hub.id,
            "manifest_no": "MAN-ATL-20261010-001",
            "remarks": "Handed over to Atlantic airport van",
        },
        headers=headers,
    )
    assert dispatch_resp.status_code == 200, dispatch_resp.text
    disp_data = dispatch_resp.json()
    assert disp_data["success"] is True
    assert disp_data["dispatched_count"] == 1

    # Verify DB status moved to dispatched
    db.refresh(shipment)
    assert shipment.status == "dispatched"
    dispatch_event = (
        db.query(TrackingEvent)
        .filter(TrackingEvent.shipment_id == shipment_id, TrackingEvent.status == "dispatched")
        .first()
    )
    assert dispatch_event is not None
    assert "MAN-ATL-20261010-001" in dispatch_event.description


def test_vendor_booking_fallback_on_carrier_outage(client, make_user, db):
    """When third-party API returns 500 (e.g. disk space error), fallback AWB is safely recorded."""
    admin = make_user(role="admin")
    headers = admin["headers"]
    user_id = admin["user_id"]

    shipment = _create_test_shipment(db, user_id=user_id)
    shipment_id = shipment.id

    # Allocate carrier
    client.post(
        f"/api/carriers/shipments/{shipment_id}/allocate",
        json={"carrier_code": "atlantic"},
        headers=headers,
    )

    # Mock 500 from third-party vendor
    mock_500_resp = MagicMock()
    mock_500_resp.status_code = 500
    mock_500_resp.text = "<title>There is not enough space on the disk.</title>"

    with patch("requests.post", return_value=mock_500_resp):
        create_resp = client.post(
            f"/api/carriers/shipments/{shipment_id}/create-shipment",
            headers=headers,
        )
        assert create_resp.status_code == 200, create_resp.text
        data = create_resp.json()
        assert data["success"] is True
        assert data["carrier_code"] == "atlantic"
        # Starts with ATL fallback pattern
        assert data["carrier_awb"].startswith("ATL")

    # DB persistence verification
    db.refresh(shipment)
    assert shipment.carrier_awb.startswith("ATL")
    assert shipment.status == "vendor_allocated"
