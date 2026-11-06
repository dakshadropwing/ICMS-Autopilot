"""Comprehensive Integration & QA Test Suite for UX-62:
Manifest Generation, Carrier Handover, 3PL Integrations & Vendor Bill Weight Reconciliation.

Covers:
1. Manifest Candidate Query & Filter (GET /api/manifest/shipments, POST /api/manifest/filter)
2. ReportLab Manifest PDF Generation (Carrier header, AWB table, gross weight, sign-off)
3. Carrier Dispatch Handover & Bulk Status Advancement to 'dispatched' with 'DISPATCHED_TO_CARRIER' TrackingEvent
4. 3PL Carrier Integration Resilience (capturing error in Shipment.assignment_pending_reason)
5. Idempotent Inbound Tracking Webhook Ingestion
6. Vendor Bill Auto-Generation from Manifest (POST /api/vendor-bills/generate-from-manifest)
7. Vendor Bill Weight Discrepancy Reconciliation Engine (Gherkin AC: 4.2 kg vs 3.5 kg -> +0.7 kg discrepancy alert & excess freight cost)
8. Carrier Invoice CSV Ingestion & Reconciliation
9. Vendor Bill Payment Recording & Ledger Settlement
"""
import datetime
import io
import json
from unittest.mock import MagicMock, patch
import pypdf
import pytest

from app.models.carrier import CarrierShipment
from app.models.manifest import Manifest
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.vendor_bill import VendorBill, VendorBillPayment


def _create_candidate_shipment(
    db, user_id, tenant_id=1, courier_name="DHL Express", status="received_hub",
    actual_weight=3.5, chargeable_weight=3.5, awb="UX-1002", base_price=1400.0,
    boxes=None, hub_id=None,
):
    """Seed a candidate shipment in the database."""
    boxes_data = boxes or [
        {"length": 30.0, "width": 20.0, "height": 15.0, "actual_weight": actual_weight}
    ]
    shp = Shipment(
        booking_number=f"BK-{awb}",
        awb_number=awb,
        customer_id=user_id,
        tenant_id=tenant_id,
        hub_id=hub_id,
        sender_name="NAMMA EXPORTS CHENNAI",
        sender_phone="+919840011223",
        sender_address="10 Guindy Industrial Estate",
        sender_city="Chennai",
        sender_pincode="600032",
        receiver_name="John Global Consignee",
        receiver_phone="+447700900123",
        receiver_address="10 Downing Street",
        receiver_city="London",
        receiver_pincode="SW1A 2AA",
        receiver_country="United Kingdom",
        courier_name=courier_name,
        service_name=f"{courier_name} Worldwide",
        actual_weight=actual_weight,
        chargeable_weight=chargeable_weight,
        category="parcel",
        item_description="Textile Apparel Samples",
        customer_product_value=2500.0,
        declared_value=2500.0,
        currency="INR",
        base_price=base_price,
        total_price=base_price * 1.18,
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


def test_manifest_generation_and_carrier_dispatch_advancement(client, make_user, db, make_hub):
    """
    Scenario: Dispatch Manifest generation and carrier status advancement.
    Given 5 shipments assigned to carrier 'DHL' with status 'received_at_hub'
    When the operations executive generates a dispatch manifest for carrier 'DHL'
    Then a signed PDF manifest document is generated and saved in storage
    And all 5 shipments advance to 'dispatched' with tracking event 'DISPATCHED_TO_CARRIER'.
    """
    ops = make_user(role="operations")
    headers = ops["headers"]
    user_id = ops["user_id"]

    # 1. Seed 5 shipments assigned to carrier DHL with status 'received_hub' (received_at_hub)
    hub = make_hub()
    shipments = []
    for i in range(1, 6):
        shp = _create_candidate_shipment(
            db, user_id=user_id, courier_name="DHL", status="received_hub", hub_id=hub.id,
            awb=f"DHL-E2E-{i:03d}", actual_weight=2.0 + i * 0.5, chargeable_weight=2.0 + i * 0.5,
        )
        shipments.append(shp)

    shp_ids = [s.id for s in shipments]
    assert len(shp_ids) == 5

    # 2. Test filtering candidate shipments via GET and POST
    get_cand_resp = client.get(
        f"/api/manifest/shipments?carrier_code=DHL&status=received_at_hub&hub_id={hub.id}",
        headers=headers,
    )
    assert get_cand_resp.status_code == 200, get_cand_resp.text
    cand_data = get_cand_resp.json()
    assert cand_data["total_count"] >= 5

    post_filter_resp = client.post(
        "/api/manifest/filter",
        json={"carrier_code": "DHL", "status_filter": "received_at_hub", "hub_id": hub.id},
        headers=headers,
    )
    assert post_filter_resp.status_code == 200, post_filter_resp.text
    assert post_filter_resp.json()["total_count"] >= 5

    # 3. Generate dispatch manifest PDF and persist manifest record
    manifest_no = f"MAN-DHL-{datetime.date.today().strftime('%Y%m%d')}-001"
    gen_resp = client.post(
        "/api/manifest/generate",
        json={
            "manifest_no": manifest_no,
            "carrier_code": "DHL",
            "hub_id": hub.id,
            "shipment_ids": shp_ids,
            "remarks": "Official Handover to DHL Airport Linehaul Van",
        },
        headers=headers,
    )
    assert gen_resp.status_code == 200, gen_resp.text
    gen_data = gen_resp.json()
    assert gen_data["success"] is True
    assert gen_data["manifest_no"] == manifest_no
    assert gen_data["total_shipments"] == 5
    manifest_id = gen_data["manifest_id"]

    # Verify PDF stream contains table & carrier details
    pdf_resp = client.post(
        "/api/manifest/pdf",
        json={"manifest_no": manifest_no, "carrier_code": "DHL", "hub_id": hub.id, "shipment_ids": shp_ids},
        headers=headers,
    )
    assert pdf_resp.status_code == 200
    assert pdf_resp.headers["content-type"] == "application/pdf"
    assert pdf_resp.content.startswith(b"%PDF")

    reader = pypdf.PdfReader(io.BytesIO(pdf_resp.content))
    pdf_text = "\n".join([page.extract_text() for page in reader.pages])
    assert manifest_no in pdf_text
    assert "DHL" in pdf_text
    assert "DHL-E2E-001" in pdf_text

    # 4. Dispatch handover execution
    dispatch_resp = client.post(
        "/api/manifest/dispatch",
        json={
            "manifest_no": manifest_no,
            "carrier_code": "DHL",
            "hub_id": hub.id,
            "shipment_ids": shp_ids,
            "remarks": "Handed over to DHL driver Rajesh (Vehicle TN-09-CB-1234)",
        },
        headers=headers,
    )
    assert dispatch_resp.status_code == 200, dispatch_resp.text
    disp_data = dispatch_resp.json()
    assert disp_data["success"] is True
    assert disp_data["dispatched_count"] == 5

    # Verify all 5 shipments advanced to 'dispatched' with 'DISPATCHED_TO_CARRIER' TrackingEvent
    db.expire_all()
    for s_id in shp_ids:
        shp = db.query(Shipment).filter(Shipment.id == s_id).first()
        assert shp.status == "dispatched"

        tev = (
            db.query(TrackingEvent)
            .filter(TrackingEvent.shipment_id == s_id, TrackingEvent.status == "dispatched")
            .first()
        )
        assert tev is not None
        assert tev.raw_status == "DISPATCHED_TO_CARRIER" or "DISPATCHED_TO_CARRIER" in (tev.description or "") or "DISPATCHED_TO_CARRIER" in (tev.title or "")
        assert manifest_no in tev.description


def test_carrier_error_resilience_and_assignment_pending_reason(client, make_user, db):
    """
    Verify carrier dispatch errors are cleanly recorded in Shipment.assignment_pending_reason
    without throwing uncaught 500 exceptions.
    """
    admin = make_user(role="admin")
    headers = admin["headers"]
    user_id = admin["user_id"]

    shp = _create_candidate_shipment(
        db, user_id=user_id, courier_name="Atlantic Courier International", status="weight_verified",
        awb="UX-FAIL-001",
    )

    # Allocate carrier
    # Allocate carrier
    client.post(
        f"/api/carriers/shipments/{shp.id}/allocate",
        json={"carrier_code": "dhl"},
        headers=headers,
    )

    # Mock carrier API rejection (e.g. invalid commodity code or postal code)
    from app.carriers.base import CarrierShipmentResponse
    mock_bad_resp = CarrierShipmentResponse(
        success=False,
        carrier_code="dhl",
        carrier_shipment_id="",
        carrier_awb="",
        service_name="DHL Express",
        error_message="Invalid destination postal code SW1A 2AA for destination service zone",
    )

    with patch("app.carriers.registry.carrier_registry.create_shipment_with_fallback", return_value=mock_bad_resp):
        create_resp = client.post(
            f"/api/carriers/shipments/{shp.id}/create-shipment",
            headers=headers,
        )
        assert create_resp.status_code == 400
        err_data = create_resp.json()
        assert "Invalid destination postal code" in err_data["detail"]

    # Verify assignment_pending_reason was persisted in the database
    db.refresh(shp)
    assert shp.assignment_pending_reason is not None
    assert "Invalid destination postal code" in shp.assignment_pending_reason


def test_carrier_webhook_idempotent_ingestion(client, make_user, db):
    """
    Verify webhook ingestion (/api/carriers/webhook/{carrier_code}) correctly
    advances milestone states without duplicate tracking entries.
    """
    admin = make_user(role="admin")
    headers = admin["headers"]
    user_id = admin["user_id"]

    shp = _create_candidate_shipment(
        db, user_id=user_id, courier_name="DHL", status="dispatched",
        awb="UX-TRACK-101",
    )
    shp.carrier_awb = "DHL-TRK-999"
    cs = CarrierShipment(
        shipment_id=shp.id,
        carrier_code="dhl",
        carrier_service="Express Worldwide",
        carrier_shipment_id="CS-999",
        carrier_tracking_number="DHL-TRK-999",
        idempotency_key=f"IDEMP-{shp.id}-999",
        status="dispatched",
    )
    db.add(cs)
    db.commit()

    webhook_payload = {
        "event": "tracking_update",
        "msg": {
            "tracking_number": "DHL-TRK-999",
            "tag": "InTransit",
            "subtag": "InTransit_001",
            "subtag_message": "Departed Heathrow Gateway Hub",
            "checkpoints": [
                {
                    "checkpoint_id": "CP-HEATHROW-01",
                    "checkpoint_time": datetime.datetime.utcnow().isoformat() + "Z",
                    "city": "London",
                    "country_name": "United Kingdom",
                    "tag": "InTransit",
                    "subtag": "InTransit_001",
                    "message": "Processed at DHL London Heathrow Facility",
                }
            ],
        },
    }

    # First webhook post
    with patch("app.carriers.aftership.verify_aftership_webhook_signature", return_value=True):
        resp1 = client.post(
            "/api/carriers/webhook/aftership",
            json=webhook_payload,
            headers={"X-Carrier-Signature": "dummy_sig"},
        )
        assert resp1.status_code == 200, resp1.text

    # Verify event logged
    events1 = (
        db.query(TrackingEvent)
        .filter(TrackingEvent.shipment_id == shp.id, TrackingEvent.carrier_code == "aftership")
        .all()
    )
    assert len(events1) >= 1

    # Second duplicate webhook post (idempotency test)
    with patch("app.carriers.aftership.verify_aftership_webhook_signature", return_value=True):
        resp2 = client.post(
            "/api/carriers/webhook/aftership",
            json=webhook_payload,
            headers={"X-Carrier-Signature": "dummy_sig"},
        )
        assert resp2.status_code == 200

    # Ensure no duplicates created
    events2 = (
        db.query(TrackingEvent)
        .filter(TrackingEvent.shipment_id == shp.id, TrackingEvent.carrier_code == "aftership")
        .all()
    )
    assert len(events2) == len(events1)


def test_vendor_bill_generation_and_weight_discrepancy_reconciliation(client, make_user, db, make_hub):
    """
    Scenario: Vendor bill reconciliation highlights weight discrepancy.
    Given a vendor invoice uploaded with AWB "UX-1002" billed at 4.2 kg
    And the warehouse measured weight was 3.5 kg
    When vendor bill reconciliation runs
    Then the system flags AWB "UX-1002" with a weight discrepancy alert of +0.7 kg
    And calculates the excess freight cost for finance review
    And marks the vendor bill as 'disputed'.
    """
    finance = make_user(role="finance")
    headers = finance["headers"]
    user_id = finance["user_id"]

    # 1. Seed shipment UX-1002 with warehouse measured weight 3.5 kg
    hub = make_hub()
    shipment = _create_candidate_shipment(
        db, user_id=user_id, courier_name="DHL", status="dispatched", hub_id=hub.id,
        awb="UX-1002", actual_weight=3.5, chargeable_weight=3.5, base_price=1750.0,
    )
    shipment_id = shipment.id

    # 2. Seed a second clean shipment UX-1003 measured at 2.0 kg
    shipment_clean = _create_candidate_shipment(
        db, user_id=user_id, courier_name="DHL", status="dispatched", hub_id=hub.id,
        awb="UX-1003", actual_weight=2.0, chargeable_weight=2.0, base_price=1000.0,
    )

    # 3. Create a manifest for DHL containing these shipments
    manifest_no = f"MAN-DHL-REC-{datetime.date.today().strftime('%Y%m%d')}-002"
    gen_resp = client.post(
        "/api/manifest/generate",
        json={
            "manifest_no": manifest_no,
            "carrier_code": "DHL",
            "hub_id": hub.id,
            "shipment_ids": [shipment.id, shipment_clean.id],
        },
        headers=headers,
    )
    assert gen_resp.status_code == 200, gen_resp.text
    manifest_id = gen_resp.json()["manifest_id"]

    # 4. Generate Vendor Bill from Manifest
    bill_gen_resp = client.post(
        "/api/vendor-bills/generate-from-manifest",
        json={"manifest_id": manifest_id},
        headers=headers,
    )
    assert bill_gen_resp.status_code == 201, bill_gen_resp.text
    bill_data = bill_gen_resp.json()
    bill_id = bill_data["id"]
    assert bill_data["manifest_no"] == manifest_no
    assert bill_data["vendor_name"] == "DHL"
    assert bill_data["payment_status"] == "unpaid"
    assert bill_data["awb_count"] == 2

    # 5. Execute Weight Discrepancy Reconciliation
    # Scenario: Carrier bills UX-1002 at 4.2 kg (excess +0.7 kg), UX-1003 at 2.0 kg (accurate)
    rec_payload = {
        "tolerance_kg": 0.1,
        "auto_flag_dispute": True,
        "carrier_data": [
            {
                "awb_number": "UX-1002",
                "billed_weight": 4.2,
                "billed_amount": 2100.0,  # 500/kg
            },
            {
                "awb_number": "UX-1003",
                "billed_weight": 2.0,
                "billed_amount": 1000.0,
            },
        ],
    }

    rec_resp = client.post(
        f"/api/vendor-bills/{bill_id}/reconcile",
        json=rec_payload,
        headers=headers,
    )
    assert rec_resp.status_code == 200, rec_resp.text
    rec_result = rec_resp.json()

    # Verify Gherkin criteria
    assert rec_result["total_items"] == 2
    assert rec_result["matched_items"] == 2
    assert rec_result["discrepancy_count"] == 1
    assert rec_result["status"] == "disputed"

    # Discrepancy item audit
    disc_items = rec_result["discrepancies"]
    assert len(disc_items) == 1
    d_item = disc_items[0]
    assert d_item["awb_number"] == "UX-1002"
    assert d_item["measured_weight"] == 3.5
    assert d_item["billed_weight"] == 4.2
    assert round(d_item["weight_delta"], 2) == 0.70
    assert d_item["discrepancy_detected"] is True
    # Rate: 2100 / 4.2 = 500/kg; Excess cost: 0.7 * 500 = 350.0
    assert d_item["excess_cost"] == 350.0
    assert "+0.70 kg" in d_item["reason"] or "+0.7 kg" in d_item["reason"]

    # Verify VendorBill entity in DB is flagged as 'disputed' with notes
    bill_db = db.query(VendorBill).filter(VendorBill.id == bill_id).first()
    assert bill_db.payment_status == "disputed"
    assert "[Weight Audit Alert]" in bill_db.notes
    assert "0.7" in bill_db.notes


def test_carrier_csv_upload_and_reconciliation(client, make_user, db):
    """
    Test uploading a carrier invoice CSV and reconciling it against database shipments.
    """
    finance = make_user(role="finance")
    headers = finance["headers"]
    user_id = finance["user_id"]

    # Create shipment UX-2001 measured at 1.5 kg
    shp = _create_candidate_shipment(
        db, user_id=user_id, courier_name="FEDEX", status="dispatched",
        awb="UX-2001", actual_weight=1.5, chargeable_weight=1.5,
    )

    # CSV data where carrier overbilled at 2.4 kg (+0.9 kg)
    csv_content = (
        "awb_number,billed_weight,billed_amount,consignee_name,destination_country\n"
        "UX-2001,2.4,1200.00,Consignee Corp,USA\n"
    )

    # 1. Create bill from CSV
    upload_resp = client.post(
        "/api/vendor-bills/upload-carrier-csv",
        data={"vendor_code": "FEDEX", "vendor_name": "FedEx Express", "bill_number": "FEDEX-INV-999"},
        files={"file": ("carrier_bill.csv", csv_content.encode("utf-8"), "text/csv")},
        headers=headers,
    )
    assert upload_resp.status_code == 201, upload_resp.text
    new_bill = upload_resp.json()
    bill_id = new_bill["id"]
    assert new_bill["awb_count"] == 1
    assert new_bill["total_amount"] == 1416.0  # 1200 + 18% GST

    # 2. Reconcile via CSV upload
    rec_csv_resp = client.post(
        f"/api/vendor-bills/{bill_id}/reconcile-csv",
        data={"tolerance_kg": "0.1", "auto_flag_dispute": "true"},
        files={"file": ("carrier_bill.csv", csv_content.encode("utf-8"), "text/csv")},
        headers=headers,
    )
    assert rec_csv_resp.status_code == 200, rec_csv_resp.text
    res = rec_csv_resp.json()
    assert res["discrepancy_count"] == 1
    assert res["status"] == "disputed"
    assert round(res["discrepancies"][0]["weight_delta"], 2) == 0.90


def test_vendor_bill_payment_recording_and_ledger(client, make_user, db):
    """
    Test logging partial and full payments against a vendor bill with ledger balance calculations.
    """
    finance = make_user(role="finance")
    headers = finance["headers"]

    # Create bill
    create_resp = client.post(
        "/api/vendor-bills",
        json={
            "vendor_code": "ARAMEX",
            "vendor_name": "Aramex Logistics",
            "bill_number": "ARX-2026-901",
            "total_amount": 5000.0,
            "subtotal": 4237.29,
            "tax_amount": 762.71,
        },
        headers=headers,
    )
    assert create_resp.status_code == 201, create_resp.text
    bill_id = create_resp.json()["id"]

    # Record partial payment of 2000
    pmt1_resp = client.post(
        f"/api/vendor-bills/{bill_id}/payments",
        json={
            "amount_paid": 2000.0,
            "payment_method": "neft_rtgs",
            "transaction_reference": "NEFT12345678",
            "notes": "First tranche",
        },
        headers=headers,
    )
    assert pmt1_resp.status_code in (200, 201), pmt1_resp.text
    bill1 = pmt1_resp.json()
    assert bill1["paid_amount"] == 2000.0
    assert bill1["balance_amount"] == 3000.0
    assert bill1["payment_status"] == "partially_paid"

    # Record final settlement of 3000
    pmt2_resp = client.post(
        f"/api/vendor-bills/{bill_id}/payments",
        json={
            "amount_paid": 3000.0,
            "payment_method": "bank_transfer",
            "transaction_reference": "NEFT87654321",
            "notes": "Final settlement",
        },
        headers=headers,
    )
    assert pmt2_resp.status_code in (200, 201), pmt2_resp.text
    bill2 = pmt2_resp.json()
    assert bill2["paid_amount"] == 5000.0
    assert bill2["balance_amount"] == 0.0
    assert bill2["payment_status"] == "paid"
