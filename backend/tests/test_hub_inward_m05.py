"""
Module M05: Hub UI: Barcode/AWB Scanning, Scale Integration & Discrepancy Alert Modal
Acceptance Criteria Verification:
- Scenario: Hub inward scanning
  Given a hub manager scanning an arriving shipment AWB
  When actual weight is submitted via the inward desk
  Then the shipment moves to 'weight_verified' and package photo is attached to record
- Threshold warning when weight diverges by >10%
- Modal ops confirmation or customer notification when balance due is assessed
"""
import datetime
import uuid
import pytest
from app.models.user import User
from app.models.shipment import Shipment
from app.models.kyc import KYCDocument
from app.models.cash import Exception_


def _create_hub(client, admin_headers, name="Operations Hub Chennai"):
    resp = client.post("/api/hubs", json={"name": name, "daily_capacity": 500, "city": "Chennai"}, headers=admin_headers)
    assert resp.status_code == 201, resp.text
    return resp.json()


def _create_arriving_shipment(db, tenant_id, booking_number, booked_weight=2.0, status="picked_up"):
    cust = db.query(User).filter(User.tenant_id == tenant_id, User.role == "customer").first()
    if not cust:
        cust = db.query(User).filter(User.tenant_id == tenant_id).first()
    customer_id = cust.id if cust else 1

    # Ensure approved KYC exists for customer
    kyc = db.query(KYCDocument).filter(KYCDocument.user_id == customer_id, KYCDocument.status == "approved").first()
    if not kyc:
        kyc = KYCDocument(
            user_id=customer_id,
            doc_type="passport",
            file_url="https://cdn.uniex.in/kyc/passport.jpg",
            status="approved",
            is_superseded=False,
            reviewed_at=datetime.datetime.utcnow(),
        )
        db.add(kyc)
        db.commit()

    s = Shipment(
        tenant_id=tenant_id,
        booking_number=booking_number,
        awb_number=f"AWB-{booking_number}",
        customer_id=customer_id,
        sender_name="Priya Sharma",
        sender_phone="+919876543210",
        sender_address="10 Anna Salai, Mount Road",
        sender_city="Chennai",
        sender_pincode="600001",
        receiver_name="John Doe",
        receiver_phone="+447123456789",
        receiver_address="221B Baker Street, Marylebone",
        receiver_city="London",
        receiver_country="United Kingdom",
        actual_weight=booked_weight,
        chargeable_weight=booked_weight,
        status=status,
        total_price=2000.0,
        payment_mode="card",
        payment_status="paid",
        created_at=datetime.datetime.utcnow(),
        updated_at=datetime.datetime.utcnow(),
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def test_hub_inward_scanning_moves_to_weight_verified_and_attaches_photo(client, make_user, db):
    """
    Scenario: Hub inward scanning
      Given a hub manager scanning an arriving shipment AWB
      When actual weight is submitted via the inward desk
      Then the shipment moves to 'weight_verified' and package photo is attached to record
    """
    admin = make_user(role="admin")
    admin_u = db.query(User).filter(User.id == admin["user_id"]).first()
    hub = _create_hub(client, admin["headers"], "Chennai Operations Hub")

    # Manager assigned to this hub
    manager = make_user(role="hub_manager")
    mgr_u = db.query(User).filter(User.id == manager["user_id"]).first()
    mgr_u.hub_id = hub["id"]
    db.commit()

    # Arriving shipment picked up by rider, awaiting inward scan
    b_num = f"UNX-INW-{uuid.uuid4().hex[:6].upper()}"
    shipment = _create_arriving_shipment(db, admin_u.tenant_id, b_num, booked_weight=2.0, status="picked_up")

    # Inward scan with verified scale weight and parcel photo
    photo_url = "https://cdn.uniex.in/evidence/handover_parcel_01.jpg"
    resp = client.post(
        f"/api/hubs/{hub['id']}/inward",
        json={
            "booking_number": shipment.booking_number,
            "verified_scale_weight": 2.05,
            "package_photo_url": photo_url,
            "seal_number": "SEAL-7712",
            "hub_notes": "Weighed on digital scale #3. Packaging intact.",
        },
        headers=manager["headers"],
    )
    assert resp.status_code == 200, resp.text
    result = resp.json()

    assert result["status"] == "weight_verified"
    assert result["verified_scale_weight"] == 2.05
    assert result["package_photo_url"] == photo_url

    # Verify database state
    db.refresh(shipment)
    assert shipment.status == "weight_verified"
    assert shipment.verified_scale_weight == 2.05
    assert shipment.package_photo_url == photo_url
    assert shipment.handover_photo_url == photo_url
    assert shipment.hub_id == hub["id"]


def test_hub_inward_weight_discrepancy_over_10_percent_logs_exception(client, make_user, db):
    """
    When actual scale weight diverges by >10%, logs weight_mismatch exception row
    and records operations action / reason.
    """
    admin = make_user(role="admin")
    admin_u = db.query(User).filter(User.id == admin["user_id"]).first()
    hub = _create_hub(client, admin["headers"], "Bangalore Sorting Hub")

    manager = make_user(role="hub_manager")
    mgr_u = db.query(User).filter(User.id == manager["user_id"]).first()
    mgr_u.hub_id = hub["id"]
    db.commit()

    # Booked at 2.00 kg. Scale reads 2.60 kg (+30% divergence, >10%)
    b_num = f"UNX-DISC-{uuid.uuid4().hex[:6].upper()}"
    shipment = _create_arriving_shipment(db, admin_u.tenant_id, b_num, booked_weight=2.0, status="picked_up")

    resp = client.post(
        f"/api/hubs/{hub['id']}/inward",
        json={
            "shipment_id": shipment.id,
            "verified_scale_weight": 2.60,
            "package_photo_url": "https://cdn.uniex.in/evidence/scale_reading_260.jpg",
            "discrepancy_action": "charge_customer",
            "discrepancy_reason": "Customer added additional contents. Balance due assessed: 600 INR.",
            "seal_number": "SEAL-9011",
        },
        headers=manager["headers"],
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["status"] == "weight_verified"
    assert data["verified_scale_weight"] == 2.60

    db.refresh(shipment)
    assert shipment.status == "weight_verified"
    assert shipment.weight_mismatch_pct == 30.0

    # Verify Exception_ table
    exc = db.query(Exception_).filter(
        Exception_.shipment_id == shipment.id,
        Exception_.exception_type == "weight_mismatch",
    ).first()
    assert exc is not None
    assert "30.0%" in exc.detail
    assert "charge_customer" in exc.detail
    assert "Customer added additional contents" in exc.detail


def test_hub_inward_ops_override_discrepancy(client, make_user, db):
    """
    Operations override option allows waiving discrepancy with justification note.
    """
    admin = make_user(role="admin")
    admin_u = db.query(User).filter(User.id == admin["user_id"]).first()
    hub = _create_hub(client, admin["headers"], "Mumbai Air Cargo Hub")

    manager = make_user(role="hub_manager")
    mgr_u = db.query(User).filter(User.id == manager["user_id"]).first()
    mgr_u.hub_id = hub["id"]
    db.commit()

    b_num = f"UNX-OVR-{uuid.uuid4().hex[:6].upper()}"
    shipment = _create_arriving_shipment(db, admin_u.tenant_id, b_num, booked_weight=1.0, status="picked_up")

    # Measured 1.25 kg (+25% > 10%)
    resp = client.post(
        f"/api/hubs/{hub['id']}/handover",
        json={
            "booking_number": shipment.booking_number,
            "verified_scale_weight": 1.25,
            "package_photo_url": "https://cdn.uniex.in/evidence/reboxed_01.jpg",
            "discrepancy_action": "ops_override",
            "discrepancy_reason": "Extra weight due to secondary protective bubble packaging applied at hub.",
        },
        headers=manager["headers"],
    )
    assert resp.status_code == 200, resp.text
    db.refresh(shipment)
    assert shipment.status == "weight_verified"

    exc = db.query(Exception_).filter(
        Exception_.shipment_id == shipment.id,
        Exception_.exception_type == "weight_mismatch",
    ).first()
    assert exc is not None
    assert "ops_override" in exc.detail
    assert "secondary protective bubble packaging" in exc.detail
