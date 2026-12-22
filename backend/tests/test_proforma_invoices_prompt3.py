"""Prompt 3 tests: Proforma Invoice Management, Pricing Integration, Approval Workflow, PDF & Payments Sync."""
import datetime
import uuid

from app.models.crm import CRMQuotation
from app.models.tenant import Tenant
from app.models.user import User


def test_proforma_create_from_quotation_pricing_and_duplicate_guard(client, db, make_user):
    fin = make_user(role="finance")
    cust = make_user(role="customer")

    q = CRMQuotation(
        tenant_id=1,
        quote_number=f"QT-{uuid.uuid4().hex[:6].upper()}",
        customer_id=cust["user_id"],
        origin_country="India",
        destination_country="United Kingdom",
        actual_weight=5.0,
        chargeable_weight=5.0,
        courier_name="DHL",
        service_name="Express Worldwide",
        base_rate=4000.0,
        fuel_surcharge=500.0,
        gst_amount=810.0,
        discount_amount=0.0,
        final_total=5310.0,
        currency="INR",
        status="accepted",
        approval_status="approved",
        commercial_terms="Pay within 15 days of invoice date.",
    )
    db.add(q)
    db.commit()
    db.refresh(q)

    # References endpoint returns customers & accepted quotations
    refs = client.get("/api/admin/invoices/references", headers=fin["headers"])
    assert refs.status_code == 200, refs.text
    assert any(x["id"] == cust["user_id"] for x in refs.json()["customers"])
    assert any(x["id"] == q.id for x in refs.json()["quotations"])

    # Create commercial proforma linked to quotation -> pulls exact quote totals
    inv_num = f"PI-TEST-{uuid.uuid4().hex[:6].upper()}"
    c1 = client.post(
        "/api/admin/invoices",
        headers=fin["headers"],
        json={
            "customer_id": cust["user_id"],
            "quotation_id": q.id,
            "invoice_number": inv_num,
            "due_date": (datetime.date.today() + datetime.timedelta(days=15)).isoformat(),
            "payment_terms": "Net 15 Days",
        },
    )
    assert c1.status_code == 201, c1.text
    inv = c1.json()
    assert inv["invoice_number"] == inv_num
    assert inv["workflow_status"] == "draft"
    assert inv["subtotal"] == 4000.0
    assert inv["additional_charges"] == 500.0
    assert inv["tax_amount"] == 810.0
    assert inv["grand_total"] == 5310.0
    assert inv["outstanding_amount"] == 5310.0

    # Duplicate invoice number -> 409 Conflict
    dup = client.post(
        "/api/admin/invoices",
        headers=fin["headers"],
        json={
            "customer_id": cust["user_id"],
            "invoice_number": inv_num,
            "service_description": "Courier Charge",
            "items": [{"description": "Freight", "quantity": 1, "unit_value": 1000.0}],
            "tax_rate": 18.0,
        },
    )
    assert dup.status_code == 409

    # Pricing Console lookup endpoint works cleanly without inventing rates
    p_lookup = client.post(
        "/api/admin/invoices/pricing-lookup",
        headers=fin["headers"],
        json={"destination_country": "United Kingdom", "actual_weight": 2.0},
    )
    assert p_lookup.status_code == 200
    assert "options" in p_lookup.json()


def test_proforma_workflow_validation_pdf_payments_and_history(client, db, make_user):
    ops = make_user(role="operations")
    fin = make_user(role="finance")
    cust = make_user(role="customer")

    inv_num = f"PI-WF-{uuid.uuid4().hex[:6].upper()}"
    res = client.post(
        "/api/admin/invoices",
        headers=ops["headers"],
        json={
            "customer_id": cust["user_id"],
            "invoice_number": inv_num,
            "due_date": (datetime.date.today() + datetime.timedelta(days=10)).isoformat(),
            "service_description": "Air Cargo Export Chennai to Frankfurt",
            "items": [
                {"description": "Air Freight (25kg)", "hsn_code": "996812", "quantity": 2, "unit_value": 2500.0},
            ],
            "additional_charges": 500.0,
            "discount_amount": 0.0,
            "tax_rate": 18.0,
            "bank_details": "HDFC Bank · Acct 0011223344",
            "commercial_conditions": "Non-refundable once customs filed.",
        },
    )
    assert res.status_code == 201, res.text
    inv = res.json()
    inv_id = inv["id"]
    # subtotal=5000 + add=500 = 5500; tax 18% = 990; grand_total = 6490
    assert inv["subtotal"] == 5000.0
    assert inv["tax_amount"] == 990.0
    assert inv["grand_total"] == 6490.0

    # 1. Validation check passes cleanly
    val = client.post(f"/api/admin/invoices/{inv_id}/validate", headers=ops["headers"])
    assert val.status_code == 200
    assert val.json()["valid"] is True

    # 2. PDF blocked (403) while draft
    assert client.get(f"/api/admin/invoices/commercial/{inv_id}/pdf", headers=ops["headers"]).status_code == 403

    # 3. Draft -> Pending Review -> Request Corrections -> Draft Edit -> Pending Approval
    s1 = client.post(f"/api/admin/invoices/{inv_id}/workflow", headers=ops["headers"], json={"action": "submit_review"})
    assert s1.status_code == 200
    assert s1.json()["workflow_status"] == "pending_review"

    corr = client.post(
        f"/api/admin/invoices/{inv_id}/workflow",
        headers=fin["headers"],
        json={"action": "request_corrections", "reason": "Add fuel surcharge breakup"},
    )
    assert corr.status_code == 200
    assert corr.json()["workflow_status"] == "corrections_requested"

    # Edit in corrections_requested -> adjust charges
    edt = client.patch(
        f"/api/admin/invoices/{inv_id}/commercial",
        headers=ops["headers"],
        json={
            "items": [{"description": "Air Freight (25kg)", "quantity": 2, "unit_value": 2500.0}],
            "additional_charges": 1000.0,
            "tax_rate": 18.0,
        },
    )
    assert edt.status_code == 200
    # 5000 + 1000 = 6000; tax=1080 -> 7080
    assert edt.json()["grand_total"] == 7080.0

    s2 = client.post(f"/api/admin/invoices/{inv_id}/workflow", headers=ops["headers"], json={"action": "submit_approval"})
    assert s2.status_code == 200
    assert s2.json()["workflow_status"] == "pending_approval"

    # Operations role cannot approve -> 403
    assert client.post(f"/api/admin/invoices/{inv_id}/workflow", headers=ops["headers"], json={"action": "approve"}).status_code == 403

    # Finance approves -> status becomes confirmed & workflow_status approved
    appv = client.post(f"/api/admin/invoices/{inv_id}/workflow", headers=fin["headers"], json={"action": "approve"})
    assert appv.status_code == 200
    assert appv.json()["workflow_status"] == "approved"
    assert appv.json()["status"] == "confirmed"

    # Mark sent
    sent = client.post(f"/api/admin/invoices/{inv_id}/workflow", headers=fin["headers"], json={"action": "mark_sent"})
    assert sent.status_code == 200
    assert sent.json()["workflow_status"] == "sent"

    # 4. PDF download succeeds with real %PDF header
    pdf_res = client.get(f"/api/admin/invoices/commercial/{inv_id}/pdf", headers=ops["headers"])
    assert pdf_res.status_code == 200
    assert pdf_res.content.startswith(b"%PDF")

    # 5. Payments Integration: Partial payment -> updates paid_amount & outstanding_amount, never premature 'paid'
    p1 = client.post(
        "/api/payments/record",
        headers=fin["headers"],
        json={
            "direction": "incoming",
            "amount": 3000.0,
            "paid_amount": 3000.0,
            "invoice_id": inv_id,
            "payment_method": "bank_transfer",
            "transaction_reference": f"PI-TX1-{uuid.uuid4().hex[:6]}",
            "status": "paid",
        },
    )
    assert p1.status_code == 201, p1.text

    mgmt1 = client.get(f"/api/admin/invoices/management?search={inv_num}", headers=fin["headers"])
    assert mgmt1.status_code == 200
    row1 = next(r for r in mgmt1.json()["items"] if r["id"] == inv_id)
    assert row1["paid_amount"] == 3000.0
    assert row1["outstanding_amount"] == 4080.0
    assert row1["payment_status"] == "partially_paid"

    # Overpayment > outstanding (5000 > 4080) rejected 400
    over = client.post(
        "/api/payments/record",
        headers=fin["headers"],
        json={
            "direction": "incoming",
            "amount": 5000.0,
            "paid_amount": 5000.0,
            "invoice_id": inv_id,
            "payment_method": "upi",
            "transaction_reference": f"PI-OV-{uuid.uuid4().hex[:6]}",
            "status": "paid",
        },
    )
    assert over.status_code == 400

    # Settle remaining balance 4080 -> invoice becomes paid
    p2 = client.post(
        "/api/payments/record",
        headers=fin["headers"],
        json={
            "direction": "incoming",
            "amount": 4080.0,
            "paid_amount": 4080.0,
            "invoice_id": inv_id,
            "payment_method": "upi",
            "transaction_reference": f"PI-TX2-{uuid.uuid4().hex[:6]}",
            "status": "paid",
        },
    )
    assert p2.status_code == 201

    mgmt2 = client.get(f"/api/admin/invoices/management?search={inv_num}", headers=fin["headers"])
    row2 = next(r for r in mgmt2.json()["items"] if r["id"] == inv_id)
    assert row2["paid_amount"] == 7080.0
    assert row2["outstanding_amount"] == 0.0
    assert row2["payment_status"] == "paid"

    # Cancellation blocked once payments exist (409)
    assert client.post(f"/api/admin/invoices/{inv_id}/workflow", headers=fin["headers"], json={"action": "cancel"}).status_code == 409

    # 6. Revision & Audit History
    hist = client.get(f"/api/admin/invoices/{inv_id}/history", headers=fin["headers"])
    assert hist.status_code == 200
    assert len(hist.json()["revisions"]) >= 4
    assert len(hist.json()["payments"]) == 2
    assert len(hist.json()["audit_logs"]) >= 4

    # Revise creates version 2 draft
    rev = client.post(f"/api/admin/invoices/{inv_id}/workflow", headers=fin["headers"], json={"action": "revise"})
    assert rev.status_code == 200
    assert rev.json()["version"] == 2
    assert rev.json()["workflow_status"] == "draft"

    # Reject requires reason (400 if blank, succeeds with reason)
    assert client.post(f"/api/admin/invoices/{inv_id}/workflow", headers=fin["headers"], json={"action": "reject", "reason": ""}).status_code == 400
    rej = client.post(f"/api/admin/invoices/{inv_id}/workflow", headers=fin["headers"], json={"action": "reject", "reason": "Superseded"})
    assert rej.status_code == 200
    assert rej.json()["workflow_status"] == "rejected"

    # CSV Export works
    exp = client.get(f"/api/admin/invoices/management/export?search={inv_num}", headers=fin["headers"])
    assert exp.status_code == 200
    assert inv_num in exp.text


def test_proforma_rbac_and_tenant_isolation(client, db, make_user):
    fin = make_user(role="finance")
    cust = make_user(role="customer")
    driver = make_user(role="pickup_executive")

    for u in (cust, driver):
        assert client.get("/api/admin/invoices/management", headers=u["headers"]).status_code == 403
        assert client.post(
            "/api/admin/invoices",
            headers=u["headers"],
            json={"customer_name": "X", "service_description": "Y", "items": [{"description": "Y", "quantity": 1, "unit_value": 100}]},
        ).status_code == 403

    # Tenant 2 isolation
    t2 = Tenant(company_name="Inv Tenant Two", slug=f"invt2-{uuid.uuid4().hex[:6]}", is_active=True)
    db.add(t2)
    db.commit()
    db.refresh(t2)
    fin_t2 = make_user(role="finance")
    u2 = db.query(User).filter(User.id == fin_t2["user_id"]).first()
    u2.tenant_id = t2.id
    db.commit()

    created = client.post(
        "/api/admin/invoices",
        headers=fin["headers"],
        json={"customer_name": "T1 Client", "service_description": "Air", "items": [{"description": "Freight", "quantity": 1, "unit_value": 2000}]},
    )
    assert created.status_code == 201
    t1_id = created.json()["id"]

    assert client.post(f"/api/admin/invoices/{t1_id}/validate", headers=fin_t2["headers"]).status_code == 404
    assert client.post(f"/api/admin/invoices/{t1_id}/workflow", headers=fin_t2["headers"], json={"action": "approve"}).status_code == 404
    assert client.get(f"/api/admin/invoices/{t1_id}/history", headers=fin_t2["headers"]).status_code == 404
