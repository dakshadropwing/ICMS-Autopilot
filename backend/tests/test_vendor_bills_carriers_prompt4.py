"""Prompt 4 tests: Vendor Bills workflow, verification, OCR parse, Carrier onboarding, banking RBAC, automation & tenant isolation."""
import datetime
import io
import uuid

from app.models.tenant import Tenant
from app.models.user import User


def test_vendor_bill_parse_verify_duplicate_workflow_and_payments(client, db, make_user):
    ops = make_user(role="operations")
    fin = make_user(role="finance")

    # 1. Document parsing returns extracted draft preview before saving (valid PDF magic header)
    sample_pdf = b"%PDF-1.4\nTAX INVOICE\nFEDEX EXPRESS\nInvoice No: FDX-PARSED-991\nSubtotal: 4000.00\nGST: 720.00\nGrand Total: 4720.00\n%%EOF"
    parse_res = client.post(
        "/api/vendor-bills/parse-document",
        headers=ops["headers"],
        files={"file": ("fedex_bill.pdf", io.BytesIO(sample_pdf), "application/pdf")},
    )
    assert parse_res.status_code == 200, parse_res.text
    ext = parse_res.json()["extracted"]
    assert ext["bill_number"] == "FDX-PARSED-991"
    assert ext["vendor_code"] == "FEDEX"
    assert ext["total_amount"] == 4720.0

    # 2. Create draft bill with math mismatch first -> verify flags it and blocks approval
    inv_no = f"FDX-{uuid.uuid4().hex[:6].upper()}"
    b1 = client.post(
        "/api/vendor-bills",
        headers=ops["headers"],
        json={
            "vendor_code": "FEDEX",
            "vendor_name": "FedEx Express",
            "bill_number": inv_no,
            "due_date": (datetime.date.today() + datetime.timedelta(days=2)).isoformat(),
            "subtotal": 4000.0,
            "tax_amount": 720.0,
            "other_charges": 0.0,
            "total_amount": 6000.0,
            "workflow_status": "draft",
        },
    )
    assert b1.status_code == 201, b1.text
    bill_id = b1.json()["id"]

    v_bad = client.post(f"/api/vendor-bills/{bill_id}/verify", headers=ops["headers"])
    assert v_bad.status_code == 200
    assert v_bad.json()["valid"] is False
    assert v_bad.json()["verification_status"] == "flagged"

    # Approval blocked while flagged
    assert client.post(f"/api/vendor-bills/{bill_id}/workflow", headers=fin["headers"], json={"action": "approve"}).status_code == 400

    # Fix bill math and re-verify
    upd = client.patch(f"/api/vendor-bills/{bill_id}", headers=ops["headers"], json={"total_amount": 4720.0, "attachment_url": "/uploads/inv.pdf"})
    assert upd.status_code == 200

    v_ok = client.post(f"/api/vendor-bills/{bill_id}/verify", headers=ops["headers"])
    assert v_ok.status_code == 200
    assert v_ok.json()["valid"] is True

    # Duplicate bill detection catches second bill with same invoice number & vendor
    b_dup = client.post(
        "/api/vendor-bills",
        headers=ops["headers"],
        json={
            "vendor_code": "FEDEX",
            "vendor_name": "FedEx Express",
            "bill_number": inv_no,
            "subtotal": 4000.0,
            "tax_amount": 720.0,
            "total_amount": 4720.0,
            "workflow_status": "draft",
        },
    )
    assert b_dup.status_code == 201
    v_dup = client.post(f"/api/vendor-bills/{b_dup.json()['id']}/verify", headers=ops["headers"])
    assert v_dup.json()["valid"] is False
    assert any("Duplicate vendor invoice" in f for f in v_dup.json()["flags"])

    # Reject the flagged duplicate bill with required reason (fails 400 if empty, passes with reason)
    assert client.post(f"/api/vendor-bills/{b_dup.json()['id']}/workflow", headers=fin["headers"], json={"action": "reject", "reason": ""}).status_code == 400
    assert client.post(f"/api/vendor-bills/{b_dup.json()['id']}/workflow", headers=fin["headers"], json={"action": "reject", "reason": "Duplicate submission"}).status_code == 200

    # 3. Workflow: Draft -> Pending Review -> Pending Approval -> Approved -> Scheduled -> Partial Pay -> Paid
    assert client.post(f"/api/vendor-bills/{bill_id}/workflow", headers=ops["headers"], json={"action": "submit_review"}).status_code == 200
    assert client.post(f"/api/vendor-bills/{bill_id}/workflow", headers=ops["headers"], json={"action": "submit_approval"}).status_code == 200
    # operations cannot approve (403)
    assert client.post(f"/api/vendor-bills/{bill_id}/workflow", headers=ops["headers"], json={"action": "approve"}).status_code == 403
    # finance approves & schedules
    app = client.post(f"/api/vendor-bills/{bill_id}/workflow", headers=fin["headers"], json={"action": "approve"})
    assert app.status_code == 200
    assert app.json()["workflow_status"] == "approved"

    sch = client.post(
        f"/api/vendor-bills/{bill_id}/workflow",
        headers=fin["headers"],
        json={"action": "schedule_payment", "scheduled_payment_date": datetime.date.today().isoformat()},
    )
    assert sch.status_code == 200
    assert sch.json()["workflow_status"] == "scheduled_payment"

    # Partial payment syncs balance and reflects in Payments Ledger outgoing entries
    p1 = client.post(
        f"/api/vendor-bills/{bill_id}/payments",
        headers=fin["headers"],
        json={"amount_paid": 2000.0, "payment_method": "neft_rtgs", "transaction_reference": f"UTR-VB-{uuid.uuid4().hex[:6]}"},
    )
    assert p1.status_code == 200
    assert p1.json()["payment_status"] == "partially_paid"
    assert p1.json()["balance_amount"] == 2720.0

    ledger = client.get("/api/payments/ledger?direction=outgoing", headers=fin["headers"])
    assert ledger.status_code == 200
    assert any(it["vendor_bill_id"] == bill_id and it["direction"] == "outgoing" for it in ledger.json()["items"])

    # Audit history & CSV export
    hist = client.get(f"/api/vendor-bills/{bill_id}/audit-history", headers=fin["headers"])
    assert hist.status_code == 200
    assert len(hist.json()["items"]) >= 4

    exp = client.get("/api/vendor-bills/export/csv", headers=fin["headers"])
    assert exp.status_code == 200
    assert inv_no in exp.text


def test_carrier_addition_duplicates_onboarding_banking_rbac_and_automation(client, db, make_user):
    ops = make_user(role="operations")
    fin = make_user(role="finance")

    code = f"CR{uuid.uuid4().hex[:5].upper()}"
    email = f"carrier-{code.lower()}@logistics.in"

    # 1. Operations cannot submit confidential banking details -> 403
    bad_role = client.post(
        "/api/vendor-bills/carriers",
        headers=ops["headers"],
        json={
            "code": code,
            "name": f"Global {code} Cargo",
            "contact_person": "Vikram Rao",
            "phone": "+919840099887",
            "email": email,
            "registered_address": "Mumbai Air Cargo Complex",
            "services_provided": ["Air Express"],
            "bank_account_number": "998877665544",
        },
    )
    assert bad_role.status_code == 403

    # 2. Finance creates carrier cleanly
    created = client.post(
        "/api/vendor-bills/carriers",
        headers=fin["headers"],
        json={
            "code": code,
            "name": f"Global {code} Cargo",
            "carrier_type": "international_express",
            "contact_person": "Vikram Rao",
            "phone": "+919840099887",
            "email": email,
            "registered_address": "Mumbai Air Cargo Complex",
            "operating_regions": ["India", "UAE", "UK"],
            "services_provided": ["Air Express", "Linehaul"],
            "transport_modes": ["Air", "Road"],
            "tax_id": f"27AABCU{uuid.uuid4().hex[:4].upper()}1Z5",
            "bank_account_name": f"Global {code} Cargo Pvt Ltd",
            "bank_account_number": "123456789012",
            "bank_ifsc_swift": "HDFC0001234",
            "bank_name": "HDFC Bank",
            "contract_ref": f"CNT-{code}",
            "contract_end_date": (datetime.date.today() + datetime.timedelta(days=10)).isoformat(),
        },
    )
    assert created.status_code == 201, created.text
    cid = created.json()["id"]
    assert created.json()["bank_account_number"] == "123456789012"
    assert created.json()["is_active"] is False

    # Operations reads profile -> bank account is masked
    ops_prof = client.get(f"/api/vendor-bills/carriers/{cid}", headers=ops["headers"])
    assert ops_prof.status_code == 200
    assert ops_prof.json()["carrier"]["sensitive_masked"] is True
    assert ops_prof.json()["carrier"]["bank_account_number"].endswith("9012")
    assert "12345678" not in ops_prof.json()["carrier"]["bank_account_number"]

    # 3. Duplicate carrier rejected 409
    dup_c = client.post(
        "/api/vendor-bills/carriers",
        headers=fin["headers"],
        json={
            "code": code,
            "name": "Different Name",
            "contact_person": "X",
            "phone": "+919000000000",
            "email": "other@x.in",
            "registered_address": "Delhi",
        },
    )
    assert dup_c.status_code == 409

    # 4. Onboarding Automation Gates: cannot activate before docs/approval (400)
    assert client.post(f"/api/vendor-bills/carriers/{cid}/onboarding", headers=fin["headers"], json={"step": "active"}).status_code == 400
    assert client.post(f"/api/vendor-bills/carriers/{cid}/onboarding", headers=ops["headers"], json={"step": "info_validated"}).status_code == 200
    assert client.post(f"/api/vendor-bills/carriers/{cid}/onboarding", headers=ops["headers"], json={"step": "duplicate_checked"}).status_code == 200

    # Docs collection fails until doc uploaded
    assert client.post(f"/api/vendor-bills/carriers/{cid}/onboarding", headers=ops["headers"], json={"step": "docs_collected"}).status_code == 400
    doc = client.post(
        f"/api/vendor-bills/carriers/{cid}/documents",
        headers=ops["headers"],
        json={
            "doc_type": "GST_CERTIFICATE",
            "file_name": "gst.pdf",
            "file_url": "/uploads/gst.pdf",
            "expiry_date": (datetime.date.today() + datetime.timedelta(days=15)).isoformat(),
        },
    )
    assert doc.status_code == 200
    assert client.post(f"/api/vendor-bills/carriers/{cid}/onboarding", headers=ops["headers"], json={"step": "docs_reviewed"}).status_code == 200

    # Operations cannot approve (403); Finance approves -> activates
    assert client.post(f"/api/vendor-bills/carriers/{cid}/onboarding", headers=ops["headers"], json={"step": "approved"}).status_code == 403
    assert client.post(f"/api/vendor-bills/carriers/{cid}/onboarding", headers=fin["headers"], json={"step": "approved"}).status_code == 200
    act = client.post(f"/api/vendor-bills/carriers/{cid}/onboarding", headers=fin["headers"], json={"step": "active"})
    assert act.status_code == 200
    assert act.json()["is_active"] is True
    assert act.json()["status"] == "active"
    assert act.json()["partner_id"] is not None

    # 5. Automation Scan picks up contract/doc expiry & alerts
    auto = client.post("/api/vendor-bills/automation/run", headers=fin["headers"])
    assert auto.status_code == 200
    assert auto.json()["alerts_count"] >= 1
    assert any(a["alert_type"] == "document_expiry" and a["entity_id"] == cid for a in auto.json()["alerts"])

    # 6. Tenant isolation for carriers
    t2 = Tenant(company_name="VB Tenant Two", slug=f"vbt2-{uuid.uuid4().hex[:6]}", is_active=True)
    db.add(t2)
    db.commit()
    db.refresh(t2)
    fin_t2 = make_user(role="finance")
    u2 = db.query(User).filter(User.id == fin_t2["user_id"]).first()
    u2.tenant_id = t2.id
    db.commit()

    assert client.get(f"/api/vendor-bills/carriers/{cid}", headers=fin_t2["headers"]).status_code == 404
    assert client.post(f"/api/vendor-bills/carriers/{cid}/onboarding", headers=fin_t2["headers"], json={"step": "active"}).status_code == 404
