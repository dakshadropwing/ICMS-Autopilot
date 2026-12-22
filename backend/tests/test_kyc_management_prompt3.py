"""Prompt 3 tests: Multi-entity KYC Submissions, File Validation & Masking,
Duplicate & Expiry Detection, Review Lifecycle & Resubmission History,
AI KYC Verification Agent Safeguards, Automation Notifications, and Tenant Isolation.
"""
import datetime
import uuid

from app.models.carrier_onboarding import Carrier
from app.models.kyc import KYCDocument, KYCSubmission
from app.models.notification import Notification
from app.models.tenant import Tenant
from app.models.user import User


def _minimal_png_bytes() -> bytes:
    return (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x06\x00\x00\x00\x1f\x15c4\x00\x00\x00\x0bIDATx\x9cc`\x00\x02"
        b"\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
    )


def _minimal_pdf_bytes() -> bytes:
    return b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n"


def test_kyc_upload_validation_masking_lifecycle_resubmission_and_audit(client, db, make_user):
    admin = make_user(role="admin")
    ops = make_user(role="operations")
    cust = make_user(role="customer")
    staff = make_user(role="operations")

    # Tag staff user with E-102 code for agent lookup testing
    st_row = db.query(User).filter(User.id == staff["user_id"]).first()
    st_row.employee_code = "EMP-0102"
    st_row.full_name = "Vikram Nair"
    db.commit()

    # 1. Customer forbidden from admin KYC endpoints
    assert client.get("/api/kyc/admin/overview", headers=cust["headers"]).status_code == 403
    assert client.get("/api/kyc/admin/submissions", headers=cust["headers"]).status_code == 403

    # 2. Invalid MIME / tiny file rejected cleanly
    bad_mime = client.post(
        "/api/kyc/admin/submissions/upload",
        headers=admin["headers"],
        data={"entity_type": "staff", "entity_id": str(staff["user_id"]), "doc_type": "pan"},
        files={"file": ("script.exe", b"MZ-not-allowed-payload", "application/x-msdownload")},
    )
    assert bad_mime.status_code == 422

    empty_file = client.post(
        "/api/kyc/admin/submissions/upload",
        headers=admin["headers"],
        data={"entity_type": "staff", "entity_id": str(staff["user_id"]), "doc_type": "pan"},
        files={"file": ("tiny.png", b"\x89PNG\r\n\x1a\n12", "image/png")},
    )
    assert empty_file.status_code == 422

    # 3. Upload valid PAN for E-102 -> doc_number masked cleanly, raw secret not exposed
    raw_pan = "ABCDE1234F"
    up1 = client.post(
        "/api/kyc/admin/submissions/upload",
        headers=admin["headers"],
        data={
            "entity_type": "staff",
            "entity_id": str(staff["user_id"]),
            "doc_category": "identity",
            "doc_type": "pan",
            "doc_number": raw_pan,
            "issuing_authority": "Income Tax Dept",
            "issue_date": "2024-01-10",
            "expires_at": "2030-01-10",
        },
        files={"file": ("pan.png", _minimal_png_bytes(), "image/png")},
    )
    assert up1.status_code == 201, up1.text
    detail1 = up1.json()
    sub_id = detail1["submission"]["id"]
    assert raw_pan not in str(detail1)
    assert detail1["documents"][0]["doc_number_masked"] == "XXXXXX234F"
    assert detail1["submission"]["is_incomplete"] is True  # Missing Aadhaar

    # 4. AI Agent reviews staff E-102 -> reports missing Aadhaar & safeguard notice; blocks auto-approve
    ag_block = client.post(
        "/api/kyc/admin/agent/query",
        headers=ops["headers"],
        json={"message": "Auto approve KYC for E-102"},
    )
    assert ag_block.status_code == 200
    assert ag_block.json()["intent"] == "human_review_required_guard"

    ag_inspect = client.post(
        "/api/kyc/admin/agent/query",
        headers=ops["headers"],
        json={"message": "Review the KYC submission for staff member E-102"},
    )
    assert ag_inspect.status_code == 200, ag_inspect.text
    ag_data = ag_inspect.json()
    assert ag_data["intent"] == "inspect_submission"
    assert "aadhaar" in ag_data["data"]["missing_docs"]
    assert ag_data["requires_human_review"] is True
    assert raw_pan not in str(ag_data)

    # 5. Assign reviewer & mark document valid; reject requires mandatory reason
    assign_res = client.post(
        f"/api/kyc/admin/submissions/{sub_id}/assign",
        headers=admin["headers"],
        json={"reviewer_id": ops["user_id"], "notes": "Check original scan"},
    )
    assert assign_res.status_code == 200
    assert assign_res.json()["submission"]["status"] == "under_review"

    no_reason_rej = client.post(
        f"/api/kyc/admin/submissions/{sub_id}/lifecycle",
        headers=ops["headers"],
        json={"status": "rejected"},
    )
    assert no_reason_rej.status_code == 422

    ask_resub = client.post(
        f"/api/kyc/admin/submissions/{sub_id}/lifecycle",
        headers=ops["headers"],
        json={"status": "additional_info_required", "reason": "Upload Aadhaar PDF as well"},
    )
    assert ask_resub.status_code == 200
    assert ask_resub.json()["submission"]["status"] == "additional_info_required"

    # 6. Upload second doc (Aadhaar PDF) -> preserves PAN doc, counts both active docs
    up2 = client.post(
        "/api/kyc/admin/submissions/upload",
        headers=admin["headers"],
        data={
            "entity_type": "staff",
            "entity_id": str(staff["user_id"]),
            "doc_category": "identity",
            "doc_type": "aadhaar",
            "doc_number": "234567890123",
            "issuing_authority": "UIDAI",
        },
        files={"file": ("aadhaar.pdf", _minimal_pdf_bytes(), "application/pdf")},
    )
    assert up2.status_code == 201
    assert up2.json()["submission"]["document_count"] == 2
    assert up2.json()["submission"]["resubmission_count"] == 1

    # Approve via human reviewer
    app_res = client.post(
        f"/api/kyc/admin/submissions/{sub_id}/lifecycle",
        headers=ops["headers"],
        json={"status": "approved", "reviewer_notes": "Verified IDs"},
    )
    assert app_res.status_code == 200
    assert app_res.json()["submission"]["status"] == "approved"
    assert len(app_res.json()["audit_history"]) >= 3

    # Export CSV & overview metrics
    ov = client.get("/api/kyc/admin/overview", headers=admin["headers"]).json()
    assert ov["total_submissions"] >= 1
    assert ov["approved"] >= 1
    csv_res = client.get("/api/kyc/admin/submissions/export", headers=admin["headers"])
    assert csv_res.status_code == 200
    assert app_res.json()["submission"]["kyc_code"] in csv_res.text


def test_kyc_duplicate_expiry_carrier_entity_and_tenant_isolation(client, db, make_user):
    admin = make_user(role="admin")
    cust_a = make_user(role="customer")
    cust_b = make_user(role="customer")

    # Duplicate PAN number across two customers flags requires_manual_review
    shared_pan = "ZZZPP1111Q"
    res_a = client.post(
        "/api/kyc/admin/submissions/upload",
        headers=admin["headers"],
        data={
            "entity_type": "customer",
            "entity_id": str(cust_a["user_id"]),
            "doc_type": "pan",
            "doc_number": shared_pan,
        },
        files={"file": ("pan_a.png", _minimal_png_bytes(), "image/png")},
    )
    assert res_a.status_code == 201

    res_b = client.post(
        "/api/kyc/admin/submissions/upload",
        headers=admin["headers"],
        data={
            "entity_type": "customer",
            "entity_id": str(cust_b["user_id"]),
            "doc_type": "pan",
            "doc_number": shared_pan,
            "expires_at": "2020-01-01",
        },
        files={"file": ("pan_b.png", _minimal_png_bytes(), "image/png")},
    )
    assert res_b.status_code == 201
    b_detail = res_b.json()
    sub_b_id = b_detail["submission"]["id"]
    assert b_detail["submission"]["requires_manual_review"] is True
    assert "Duplicate" in (b_detail["submission"]["manual_review_reason"] or "")

    # Cannot approve expired doc submission (409)
    app_expired = client.post(
        f"/api/kyc/admin/submissions/{sub_b_id}/lifecycle",
        headers=admin["headers"],
        json={"status": "approved"},
    )
    assert app_expired.status_code == 409

    # Carrier KYC submission works cleanly
    carrier = Carrier(
        tenant_id=1,
        code=f"CAR-{uuid.uuid4().hex[:4].upper()}",
        name="BlueDart Partner",
        carrier_type="domestic",
        contact_person="Suresh",
        phone="9876543210",
        email="ops@carrier.in",
        registered_address="Mumbai",
    )
    db.add(carrier)
    db.commit()
    db.refresh(carrier)

    car_up = client.post(
        "/api/kyc/admin/submissions/upload",
        headers=admin["headers"],
        data={
            "entity_type": "carrier",
            "entity_id": str(carrier.id),
            "doc_category": "tax_registration",
            "doc_type": "gst_certificate",
            "doc_number": "27AAAAA0000A1Z5",
        },
        files={"file": ("gst.pdf", _minimal_pdf_bytes(), "application/pdf")},
    )
    assert car_up.status_code == 201
    assert car_up.json()["submission"]["entity_type"] == "carrier"

    # Automation scan marks expired submissions and generates notifications
    scan = client.post("/api/kyc/admin/automation/scan", headers=admin["headers"])
    assert scan.status_code == 200
    assert scan.json()["marked_expired"] >= 1
    assert scan.json()["notifications_sent"] >= 1

    # Cross-tenant KYC isolation (404 scoped)
    t2 = Tenant(company_name="Tenant Two KYC", slug=f"t2-kyc-{uuid.uuid4().hex[:6]}", is_active=True)
    db.add(t2)
    db.flush()
    t2_sub = KYCSubmission(
        tenant_id=t2.id,
        kyc_code=f"KYC-{t2.id}-9999",
        entity_type="customer",
        applicant_name="T2 Secret User",
        status="submitted",
    )
    db.add(t2_sub)
    db.commit()
    db.refresh(t2_sub)

    assert (
        client.get(f"/api/kyc/admin/submissions/{t2_sub.id}", headers=admin["headers"]).status_code
        == 404
    )
