"""
Unit and API integration tests for the Dispatch Manifest feature.
"""
import datetime
import pytest
from app.services.document_service import generate_dispatch_manifest_pdf
from app.models.hub import Hub
from app.models.shipment import Shipment
from app.models.user import User


def test_generate_dispatch_manifest_pdf_raw_bytes():
    """Verify ReportLab produces valid A4 PDF bytes for dispatch manifest."""
    manifest_meta = {
        "manifest_no": "UNX-MAN-TEST-260921/1",
        "date": "21-09-2026",
        "carrier_code": "DHL Express",
        "company_name": "UniEx Courier",
        "company_address": "Ekkattuthangal, Chennai, India",
    }

    sample_shipments = [
        {
            "awb": "91234544",
            "consignee": "SURESH BABU",
            "city": "LONDON",
            "postal_code": "SW1A 1AA",
            "destination": "UK",
            "service": "DHL_EXPRESS",
            "actual_weight": 26.0,
            "chargeable_weight": 26.0,
            "length": 48.0,
            "width": 60.0,
            "height": 25.0,
            "pcs": 1,
        },
        {
            "awb": "91236504",
            "consignee": "MANJULA ETTIKKAN",
            "city": "NOTTINGHAM",
            "postal_code": "NG2 7RQ",
            "destination": "UK",
            "service": "DHL_EXPRESS",
            "actual_weight": 21.2,
            "chargeable_weight": 21.2,
            "length": 59.0,
            "width": 42.0,
            "height": 42.0,
            "pcs": 1,
        },
    ]

    pdf_bytes = generate_dispatch_manifest_pdf(manifest_meta, sample_shipments)
    assert isinstance(pdf_bytes, bytes)
    assert len(pdf_bytes) > 500
    assert pdf_bytes.startswith(b"%PDF-")


@pytest.fixture
def manifest_lane():
    from app.database import SessionLocal
    from app.models.lane_rate import DestinationLane, LaneCountry, LaneRate
    db = SessionLocal()
    try:
        if not db.query(DestinationLane).filter(DestinationLane.code == "E2E_UK").first():
            db.add(DestinationLane(
                code="E2E_UK", name="E2E United Kingdom", carrier="DHL",
                service_name="Express Worldwide", transit_days="3-5",
                default_zone="DEFAULT", is_active=True))
            lc = db.query(LaneCountry).filter(LaneCountry.country_name == "uk").first()
            if lc:
                lc.lane_code = "E2E_UK"
            else:
                db.add(LaneCountry(country_name="uk", lane_code="E2E_UK"))
            db.add(LaneRate(lane_code="E2E_UK", zone="DEFAULT",
                            upto_weight_kg=50.0, rate_per_kg=500.0,
                            is_active=True))
            db.commit()
        yield "E2E_UK"
    finally:
        db.close()


def test_manifest_api_endpoints_workflow(client, make_user, manifest_lane, db):
    """Test /api/manifest endpoints for listing, PDF generation and dispatch."""
    ops_user = make_user(role="operations")
    ops = db.query(User).filter(User.id == ops_user["user_id"]).first()
    hub = Hub(tenant_id=ops.tenant_id or 1, name="Workflow Hub", code="WFH", is_active=True)
    db.add(hub)
    db.commit()
    db.refresh(hub)

    # 1. Book a shipment
    customer = make_user(role="customer")
    book_resp = client.post(
        "/api/shipments",
        headers=customer["headers"],
        json={
            "sender_name": "Rajesh Kumar",
            "sender_phone": "9876543210",
            "sender_address": "Anna Salai",
            "sender_city": "Chennai",
            "sender_pincode": "600032",
            "receiver_name": "John Smith",
            "receiver_phone": "447700900123",
            "receiver_address": "742 Evergreen Terrace",
            "receiver_city": "London",
            "receiver_pincode": "SW1A 1AA",
            "receiver_country": "UK",
            "actual_weight": 3.5,
            "length": 30.0,
            "width": 20.0,
            "height": 15.0,
            "category": "Document & Parcels",
            "courier_name": "DHL Express",
            "service_name": "Express Worldwide",
            "pickup_date": datetime.date.today().isoformat(),
            "pickup_slot": "morning",
            "payment_mode": "cash_on_pickup",
        },
    )
    assert book_resp.status_code == 201, book_resp.text
    shipment_id = book_resp.json()["id"]
    shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    shipment.hub_id = hub.id
    db.commit()

    # 2. List manifest candidate shipments
    assigned_carrier = book_resp.json().get("courier_name") or "DHL"
    list_resp = client.get(
        f"/api/manifest/shipments?carrier_code={assigned_carrier}&hub_id={hub.id}",
        headers=ops_user["headers"],
    )
    assert list_resp.status_code == 200, list_resp.text
    data = list_resp.json()
    assert "shipments" in data
    assert any(s["id"] == shipment_id for s in data["shipments"])

    # 3. Generate Manifest PDF via API
    pdf_resp = client.post(
        "/api/manifest/pdf",
        headers=ops_user["headers"],
        json={
            "manifest_no": "MAN-DHL-TEST-01",
            "date": "21-09-2026",
            "carrier_code": assigned_carrier,
            "shipment_ids": [shipment_id],
            "hub_id": hub.id,
        },
    )
    assert pdf_resp.status_code == 200, pdf_resp.text
    assert pdf_resp.headers["content-type"] == "application/pdf"
    assert pdf_resp.content.startswith(b"%PDF-")

    # 4. Dispatch manifest handover
    dispatch_resp = client.post(
        "/api/manifest/dispatch",
        headers=ops_user["headers"],
        json={
            "manifest_no": "MAN-DHL-TEST-01",
            "carrier_code": assigned_carrier,
            "shipment_ids": [shipment_id],
            "hub_id": hub.id,
            "remarks": "Handed over to airport linehaul feeder vehicle",
        },
    )
    assert dispatch_resp.status_code == 200, dispatch_resp.text
    assert dispatch_resp.json()["success"] is True
    assert dispatch_resp.json()["dispatched_count"] == 1

    # 5. Verify persistent manifest in /api/manifest/history
    hist_resp = client.get(
        f"/api/manifest/history?hub_id={hub.id}",
        headers=ops_user["headers"],
    )
    assert hist_resp.status_code == 200, hist_resp.text
    hist_data = hist_resp.json()
    assert hist_data["total_count"] >= 1
    found_manifest = next((m for m in hist_data["manifests"] if m["manifest_no"] == "MAN-DHL-TEST-01"), None)
    assert found_manifest is not None
    assert found_manifest["status"] == "dispatched"

    # 6. Verify manifest download endpoint
    dl_resp = client.get(
        f"/api/manifest/{found_manifest['id']}/download",
        headers=ops_user["headers"],
    )
    assert dl_resp.status_code == 200
    assert dl_resp.headers["content-type"] == "application/pdf"
    assert dl_resp.content.startswith(b"%PDF-")
