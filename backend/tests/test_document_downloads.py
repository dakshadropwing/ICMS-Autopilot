import io
import pytest
import pypdf
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.shipment import Shipment
from app.models.user import User
from app.services.document_service import (
    generate_awb_label_pdf,
    generate_awb_pdf,
    generate_invoice_pdf,
    generate_merged_shipment_pdf,
    _merge_pdf_bytes,
)


def _make_dummy_shipment(awb="UNX-TEST-AWB-01"):
    s = Shipment()
    s.id = 99999
    s.tenant_id = 1
    s.booking_number = "BK-TEST-DOC-01"
    s.awb_number = awb
    s.status = "booked"
    s.total_price = None
    s.base_price = None
    s.gst = None
    s.sender_name = "Shipper One"
    s.sender_address = "Address 1"
    s.sender_city = "Chennai"
    s.sender_country = "India"
    s.receiver_name = "Receiver Two"
    s.receiver_address = "Address 2"
    s.receiver_city = "Dubai"
    s.receiver_country = "United Arab Emirates"
    return s


def test_merge_pdf_bytes_empty_and_valid():
    assert _merge_pdf_bytes([]) == b""

    # Generate two minimal PDFs
    s = _make_dummy_shipment()
    b1 = generate_awb_label_pdf(s)
    b2 = generate_invoice_pdf(s)

    merged = _merge_pdf_bytes([b1, b2])
    assert len(merged) > 1000
    reader = pypdf.PdfReader(io.BytesIO(merged))
    assert len(reader.pages) >= 2


def test_generate_merged_shipment_pdf_skips_missing_awb(db: Session):
    # Shipment without AWB
    s = _make_dummy_shipment(awb=None)
    s.carrier_awb = None

    merged = generate_merged_shipment_pdf(s, db=db)
    assert len(merged) > 1000
    reader = pypdf.PdfReader(io.BytesIO(merged))
    # Should include Invoice (1 page), skipping Label and AWB
    assert len(reader.pages) >= 1


def test_generate_merged_shipment_pdf_with_awb(db: Session):
    s = _make_dummy_shipment(awb="UNX-TEST-AWB-01")

    merged = generate_merged_shipment_pdf(s, db=db)
    assert len(merged) > 1000
    reader = pypdf.PdfReader(io.BytesIO(merged))
    # Should include Label, Invoice, and AWB (at least 3 pages)
    assert len(reader.pages) >= 3


def test_download_awb_and_label_400_when_no_awb(client: TestClient, db: Session):
    # Create test shipment with no AWB
    user = db.query(User).filter(User.role == "superadmin").first()
    shipment = Shipment(
        tenant_id=1,
        booking_number="BK-NO-AWB-UNIT-TEST",
        customer_id=user.id if user else 1,
        sender_name="Sender",
        sender_city="Chennai",
        receiver_name="Receiver",
        receiver_city="New York",
        receiver_country="United States",
        actual_weight=1.5,
        chargeable_weight=1.5,
        status="booked",
        awb_number=None,
        carrier_awb=None,
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    try:
        # GET /awb should return 400
        resp_awb = client.get(f"/api/shipments/{shipment.id}/awb?booking_number={shipment.booking_number}")
        assert resp_awb.status_code == 400
        assert "AWB not yet generated" in resp_awb.json()["detail"]

        # GET /label should return 400
        resp_lbl = client.get(f"/api/shipments/{shipment.id}/label?booking_number={shipment.booking_number}")
        assert resp_lbl.status_code == 400
        assert "Shipping label not yet generated" in resp_lbl.json()["detail"]

        # GET /invoice should succeed (200)
        resp_inv = client.get(f"/api/shipments/{shipment.id}/invoice?booking_number={shipment.booking_number}")
        assert resp_inv.status_code == 200
        assert resp_inv.headers["content-type"] == "application/pdf"

        # GET /documents/merged should succeed (200) with whatever exists
        resp_mrg = client.get(f"/api/shipments/{shipment.id}/documents/merged?booking_number={shipment.booking_number}")
        assert resp_mrg.status_code == 200
        assert resp_mrg.headers["content-type"] == "application/pdf"
    finally:
        db.delete(shipment)
        db.commit()
