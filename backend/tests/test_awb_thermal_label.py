import io
import pytest
import pypdf
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.shipment import Shipment
from app.models.user import User
from app.services.document_service import generate_awb_label_pdf


def test_awb_label_pdf_dimensions_and_page_count():
    """Verify generated AWB label PDF is 4x7 inches (fits two compacted labels) and fits on 1 page."""
    s = Shipment()
    s.booking_number = "BK-TEST-LABEL-01"
    s.awb_number = "UNX-99887766-IN"
    s.courier_name = "DHL Express"
    s.service_name = "Priority Air Express"
    s.sender_name = "Rajesh Sharma Corp"
    s.sender_address = "Industrial Zone 4, Near Port"
    s.sender_city = "Chennai"
    s.sender_state = "Tamil Nadu"
    s.sender_pincode = "600001"
    s.sender_phone = "+91 9876543210"
    s.receiver_name = "Global Imports LLC"
    s.receiver_address = "123 Broadway Avenue, 4th Floor"
    s.receiver_city = "New York"
    s.receiver_state = "NY"
    s.receiver_pincode = "10001"
    s.receiver_country = "UNITED STATES"
    s.receiver_phone = "+1 212 555 0100"
    s.actual_weight = 2.5
    s.chargeable_weight = 3.0

    pdf_bytes = generate_awb_label_pdf(s)
    assert len(pdf_bytes) > 1000

    reader = pypdf.PdfReader(io.BytesIO(pdf_bytes))
    assert len(reader.pages) == 1, "Label PDF must fit strictly on 1 page"

    mediabox = reader.pages[0].mediabox
    width_pt = float(mediabox.width)
    height_pt = float(mediabox.height)

    # 4 inches = 288 pt, 7 inches = 504 pt — matches document_service.py's
    # PAGE_W/PAGE_H, sized to fit two compacted labels on one page.
    assert abs(width_pt - 288.0) < 0.01, f"Expected 288.0 pt width, got {width_pt}"
    assert abs(height_pt - 504.0) < 0.01, f"Expected 504.0 pt height, got {height_pt}"

    text = reader.pages[0].extract_text()
    assert "UNX-99887766-IN" in text
    assert "Rajesh Sharma Corp" in text
    assert "Global Imports LLC" in text
    assert "New York" in text


def test_awb_label_endpoint_streaming(client: TestClient, db: Session):
    """Verify GET /api/shipments/{id}/label endpoint streams valid PDF."""
    # Create test user and shipment in database
    user = db.query(User).filter(User.role == "customer").first()
    if not user:
        user = User(email="label_test@uniex.test", hashed_password="pw", full_name="Label User", role="customer", tenant_id=1)
        db.add(user)
        db.commit()
        db.refresh(user)

    import time
    booking_number = f"BK-LBL-{int(time.time() * 1000)}"
    shipment = Shipment(
        tenant_id=user.tenant_id,
        booking_number=booking_number,
        customer_id=user.id,
        sender_name="Sender Co",
        receiver_name="Consignee Co",
        receiver_country="USA",
        actual_weight=1.5,
        awb_number=f"UNX-LBL-{int(time.time())}",
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    # Call /label with booking_number query param for authorization
    res = client.get(f"/api/shipments/{shipment.id}/label?booking_number={shipment.booking_number}")
    assert res.status_code == 200
    assert res.headers["content-type"] == "application/pdf"
    assert f"Label_{shipment.awb_number or shipment.booking_number}.pdf" in res.headers.get("content-disposition", "")
    assert len(res.content) > 1000

    # Call /sticker alias as well
    res_sticker = client.get(f"/api/shipments/{shipment.id}/sticker?booking_number={shipment.booking_number}")
    assert res_sticker.status_code == 200
    assert res_sticker.headers["content-type"] == "application/pdf"
