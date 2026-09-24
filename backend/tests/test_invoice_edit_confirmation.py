"""
Unit & Integration tests for Performa Invoice In-Place Edit, Confirmation Gate, and Reopen workflow.
"""
import uuid
from app.models.shipment import Shipment


def _create_sample_shipment(db, customer_id: int):
    uniq = uuid.uuid4().hex[:8]
    s = Shipment(
        tenant_id=1,
        booking_number=f"BK-INV-{uniq}",
        customer_id=customer_id,
        sender_name="Jebakumar Paulraj",
        sender_phone="+91 9944784251",
        sender_email="jebakumar45@gmail.com",
        sender_address="12/4 Gandhi Street, T Nagar",
        sender_city="Chennai",
        sender_state="Tamil Nadu",
        sender_pincode="600017",
        receiver_name="John Smith",
        receiver_phone="+1 415 555 0199",
        receiver_email="john.smith@example.com",
        receiver_address="742 Evergreen Terrace",
        receiver_city="Springfield",
        receiver_state="OR",
        receiver_pincode="97477",
        receiver_country="United States",
        actual_weight=2.5,
        chargeable_weight=3.0,
        length=20,
        width=15,
        height=10,
        category="Cotton Garments",
        description="Personal cotton shirts and trousers",
        item_description='[{"name": "COTTON SHIRTS", "hsn": "62052000", "qty": 3, "unit_value": 800}]',
        declared_value=2400.0,
        base_price=3500.0,
        total_price=4130.0,
        status="weight_verified",
        awb_number=f"AWB-INV-{uniq}",
        invoice_number=f"INV-BK-INV-{uniq}",
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def test_invoice_draft_auto_initialization_and_details(client, make_user, db):
    """Verify GET /api/admin/invoices/{id} auto-initializes a draft invoice with goods rows."""
    customer = make_user(role="customer")
    ops_user = make_user(role="operations")
    shipment = _create_sample_shipment(db, customer["user_id"])

    resp = client.get(f"/api/admin/invoices/{shipment.id}", headers=ops_user["headers"])
    assert resp.status_code == 200, resp.text
    data = resp.json()

    assert data["shipment_id"] == shipment.id
    assert data["status"] == "draft"
    assert data["shipper_name"] == "Jebakumar Paulraj"
    assert "Chennai" in data["shipper_address"]
    assert data["consignee_name"] == "John Smith"
    assert data["final_destination"] == "UNITED STATES"
    assert len(data["goods_rows"]) >= 1
    assert data["goods_rows"][0]["hsn_code"] == "62052000"
    assert data["grand_total"] > 0
    assert "INR" in data["amount_in_words"]


def test_invoice_pdf_blocked_while_draft(client, make_user, db):
    """Verify that Performa Invoice PDF download is strictly blocked (403) while in draft."""
    customer = make_user(role="customer")
    ops_user = make_user(role="operations")
    shipment = _create_sample_shipment(db, customer["user_id"])

    # 1. Admin endpoint
    resp = client.get(f"/api/admin/invoices/{shipment.id}/pdf", headers=ops_user["headers"])
    assert resp.status_code == 403, resp.text
    assert "must be confirmed before download" in resp.json()["detail"]

    # 2. Documents endpoint (proforma-invoice)
    resp2 = client.get(f"/api/shipments/{shipment.id}/proforma-invoice", headers=ops_user["headers"])
    assert resp2.status_code == 403, resp2.text
    assert "must be confirmed before download" in resp2.json()["detail"]


def test_invoice_partial_patch_updates_and_recalculates(client, make_user, db):
    """Verify that PATCH /api/admin/invoices/{id} accepts partial updates and recomputes totals."""
    customer = make_user(role="customer")
    ops_user = make_user(role="operations")
    shipment = _create_sample_shipment(db, customer["user_id"])

    # 1. Partial update of text fields
    resp = client.patch(
        f"/api/admin/invoices/{shipment.id}",
        json={"consignee_phone": "+1 415 555 9999", "shipper_aadhar": "1234-5678-9012"},
        headers=ops_user["headers"],
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["consignee_phone"] == "+1 415 555 9999"
    assert data["shipper_aadhar"] == "1234-5678-9012"
    assert data["status"] == "draft"

    # 2. Partial update of goods table
    updated_rows = [
        {"id": "r1", "description": "HANDMADE SILK SCARF", "hsn_code": "62141000", "qty": 2.0, "unit_value": 1500.0},
        {"id": "r2", "description": "COTTON KURTA", "hsn_code": "62042200", "qty": 1.0, "unit_value": 2000.0},
    ]
    resp2 = client.patch(
        f"/api/admin/invoices/{shipment.id}",
        json={"goods_rows": updated_rows},
        headers=ops_user["headers"],
    )
    assert resp2.status_code == 200, resp2.text
    data2 = resp2.json()
    assert len(data2["goods_rows"]) == 2
    assert data2["goods_rows"][0]["total"] == 3000.0
    assert data2["goods_rows"][1]["total"] == 2000.0
    assert data2["grand_total"] == 5000.0
    assert "FIVE THOUSAND" in data2["amount_in_words"]


def test_invoice_patch_rejects_goods_value_over_cap(client, make_user, db):
    """PATCH must reject a goods table whose total exceeds the ₹25,000
    self-service Performa Invoice cap, and must not persist the rejected
    total (the invoice's grand_total stays at whatever it was before)."""
    customer = make_user(role="customer")
    ops_user = make_user(role="operations")
    shipment = _create_sample_shipment(db, customer["user_id"])

    # Establish a baseline under the cap first.
    resp0 = client.patch(
        f"/api/admin/invoices/{shipment.id}",
        json={"goods_rows": [{"id": "r1", "description": "COTTON SHIRTS", "hsn_code": "62052000", "qty": 1.0, "unit_value": 2000.0}]},
        headers=ops_user["headers"],
    )
    assert resp0.status_code == 200, resp0.text
    assert resp0.json()["grand_total"] == 2000.0

    over_cap_rows = [
        {"id": "r1", "description": "GOLD JEWELLERY", "hsn_code": "71131900", "qty": 1.0, "unit_value": 30000.0},
    ]
    resp = client.patch(
        f"/api/admin/invoices/{shipment.id}",
        json={"goods_rows": over_cap_rows},
        headers=ops_user["headers"],
    )
    assert resp.status_code == 422, resp.text
    assert "25,000" in resp.text or "25000" in resp.text

    # Confirm the rejected edit never got saved.
    resp_get = client.get(f"/api/admin/invoices/{shipment.id}", headers=ops_user["headers"])
    assert resp_get.json()["grand_total"] == 2000.0


def test_invoice_confirm_rejects_over_cap_grand_total(client, make_user, db):
    """confirm_invoice's own validation must also catch an over-cap total,
    as a second gate independent of the PATCH-time check."""
    from app.models.invoice import Invoice
    import datetime

    customer = make_user(role="customer")
    ops_user = make_user(role="operations")
    shipment = _create_sample_shipment(db, customer["user_id"])

    # Seed a draft invoice, then bypass the PATCH gate by writing an
    # over-cap grand_total directly, to isolate confirm_invoice's own check.
    client.get(f"/api/admin/invoices/{shipment.id}", headers=ops_user["headers"])
    inv = db.query(Invoice).filter(Invoice.shipment_id == shipment.id).first()
    inv.grand_total = 30000.0
    inv.items_json = '[{"id": "r1", "description": "GOLD JEWELLERY", "hsn_code": "71131900", "qty": 1.0, "unit_value": 30000.0, "total": 30000.0}]'
    db.commit()

    resp = client.post(f"/api/admin/invoices/{shipment.id}/confirm", headers=ops_user["headers"])
    assert resp.status_code == 400, resp.text
    assert "25,000" in resp.text or "25000" in resp.text


def test_invoice_confirm_validation_failures(client, make_user, db):
    """Verify validation failures when confirming an invoice with missing required data."""
    customer = make_user(role="customer")
    ops_user = make_user(role="operations")
    shipment = _create_sample_shipment(db, customer["user_id"])

    # Set invalid goods rows (empty description, 0 qty)
    client.patch(
        f"/api/admin/invoices/{shipment.id}",
        json={"shipper_name": "", "goods_rows": [{"id": "r1", "description": "", "hsn_code": "", "qty": 0, "unit_value": 0}]},
        headers=ops_user["headers"],
    )

    # Attempt confirm -> should fail 400
    resp = client.post(f"/api/admin/invoices/{shipment.id}/confirm", headers=ops_user["headers"])
    assert resp.status_code == 400, resp.text
    detail = resp.json()["detail"]
    assert "errors" in detail
    assert any("Shipper name" in e for e in detail["errors"])


def test_invoice_confirm_unlocks_pdf_and_blocks_further_edits(client, make_user, db):
    """Verify successful confirmation locks the invoice and enables PDF downloads."""
    customer = make_user(role="customer")
    ops_user = make_user(role="operations")
    shipment = _create_sample_shipment(db, customer["user_id"])

    # Patch valid data
    client.patch(
        f"/api/admin/invoices/{shipment.id}",
        json={
            "shipper_name": "Jebakumar Paulraj",
            "shipper_address": "12/4 Gandhi Street, Chennai 600017",
            "consignee_name": "John Smith",
            "consignee_address": "742 Evergreen Terrace, Springfield, OR 97477, USA",
            "goods_rows": [
                {"id": "r1", "description": "COTTON SHIRTS", "hsn_code": "62052000", "qty": 2.0, "unit_value": 1200.0}
            ],
        },
        headers=ops_user["headers"],
    )

    # Confirm
    resp_conf = client.post(f"/api/admin/invoices/{shipment.id}/confirm", headers=ops_user["headers"])
    assert resp_conf.status_code == 200, resp_conf.text
    data_conf = resp_conf.json()
    assert data_conf["status"] == "confirmed"
    assert data_conf["confirmed_by_name"] is not None

    # Editing while confirmed must return 409 Conflict
    resp_edit = client.patch(
        f"/api/admin/invoices/{shipment.id}",
        json={"shipper_name": "Changed Name"},
        headers=ops_user["headers"],
    )
    assert resp_edit.status_code == 409, resp_edit.text

    # PDF download must now SUCCEED (200 OK)
    resp_pdf = client.get(f"/api/admin/invoices/{shipment.id}/pdf", headers=ops_user["headers"])
    assert resp_pdf.status_code == 200
    assert resp_pdf.headers["content-type"] == "application/pdf"
    assert len(resp_pdf.content) > 1000

    # Documents endpoint also succeeds
    resp_doc_pdf = client.get(f"/api/shipments/{shipment.id}/proforma-invoice", headers=ops_user["headers"])
    assert resp_doc_pdf.status_code == 200
    assert resp_doc_pdf.headers["content-type"] == "application/pdf"


def test_invoice_reopen_and_reconfirm_cycle(client, make_user, db):
    """Verify admin-role can reopen a confirmed invoice back to draft."""
    customer = make_user(role="customer")
    admin_user = make_user(role="admin")
    shipment = _create_sample_shipment(db, customer["user_id"])

    # Ensure confirmed first
    client.patch(
        f"/api/admin/invoices/{shipment.id}",
        json={
            "shipper_name": "Jebakumar Paulraj",
            "shipper_address": "12/4 Gandhi Street, Chennai",
            "consignee_name": "John Smith",
            "consignee_address": "742 Evergreen Terrace, Springfield, USA",
            "goods_rows": [{"id": "r1", "description": "COTTON SHIRTS", "hsn_code": "62052000", "qty": 1.0, "unit_value": 1000.0}],
        },
        headers=admin_user["headers"],
    )
    client.post(f"/api/admin/invoices/{shipment.id}/confirm", headers=admin_user["headers"])

    # Reopen
    resp_reopen = client.post(f"/api/admin/invoices/{shipment.id}/reopen", headers=admin_user["headers"])
    assert resp_reopen.status_code == 200, resp_reopen.text
    data_reopen = resp_reopen.json()
    assert data_reopen["status"] == "draft"
    assert data_reopen["confirmed_by_name"] is None

    # Now edits are allowed again
    resp_patch = client.patch(
        f"/api/admin/invoices/{shipment.id}",
        json={"no_of_boxes": 3},
        headers=admin_user["headers"],
    )
    assert resp_patch.status_code == 200
    assert resp_patch.json()["no_of_boxes"] == 3

    # Re-confirm
    resp_reconf = client.post(f"/api/admin/invoices/{shipment.id}/confirm", headers=admin_user["headers"])
    assert resp_reconf.status_code == 200
    assert resp_reconf.json()["status"] == "confirmed"
