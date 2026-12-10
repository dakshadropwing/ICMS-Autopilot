import pytest
from app.models.kyc import KYCDocument
from app.models.audit_log import AuditLog


def test_kyc_auto_validation_and_approval(client, make_user, png_bytes, db):
    customer = make_user()
    admin = make_user(role="admin")

    # 1. Customer uploads a valid PAN card
    upload_res = client.post(
        "/api/kyc/upload",
        headers=customer["headers"],
        data={"doc_type": "pan"},
        files={"file": ("ABCDE1234F_pan.png", png_bytes, "image/png")},
    )
    assert upload_res.status_code == 201
    doc_id = upload_res.json()["id"]

    # 2. Admin calls auto-validate on this doc (auto-approve must remain disabled)
    val_res = client.post(
        f"/api/kyc/admin/{doc_id}/auto-validate",
        headers=admin["headers"],
    )
    assert val_res.status_code == 200
    val_data = val_res.json()
    assert val_data["doc_id"] == doc_id
    assert val_data["confidence_score"] >= 80
    assert val_data["risk_level"] == "LOW"
    assert val_data["is_auto_approvable"] is False
    assert val_data["recommendation"] == "MANUAL_INSPECTION_REQUIRED"
    assert any("PAN alphanumeric pattern" in r for r in val_data["reasons"])

    # 3. Admin calls auto-approve -> blocked (403); document remains pending
    appr_res = client.post(
        f"/api/kyc/admin/{doc_id}/auto-approve",
        headers=admin["headers"],
    )
    assert appr_res.status_code == 403
    assert "disabled" in appr_res.json()["detail"].lower()

    doc_row = db.query(KYCDocument).filter(KYCDocument.id == doc_id).first()
    assert doc_row is not None and doc_row.status == "pending"

    # Verify audit log recorded the blocked attempt
    audit = db.query(AuditLog).filter(
        AuditLog.action == "kyc_document.auto_approve_blocked",
        AuditLog.entity_id == str(doc_id),
    ).first()
    assert audit is not None


def test_kyc_auto_validation_blocks_suspicious_doc(client, make_user, db):
    customer = make_user()
    admin = make_user(role="admin")

    # Directly create a suspicious document (< 50 Bytes)
    bad_doc = KYCDocument(
        user_id=customer["user_id"],
        doc_type="passport",
        file_url="/uploads/corrupt.png",
        file_name="corrupt.png",
        size_bytes=10,
        mime_type="image/png",
        status="pending",
    )
    db.add(bad_doc)
    db.commit()
    db.refresh(bad_doc)
    doc_id = bad_doc.id

    # Validate doc
    val_res = client.post(
        f"/api/kyc/admin/{doc_id}/auto-validate",
        headers=admin["headers"],
    )
    assert val_res.status_code == 200
    val_data = val_res.json()
    assert val_data["is_auto_approvable"] is False
    assert val_data["risk_level"] == "HIGH"

    # Auto-approve must be rejected
    appr_res = client.post(
        f"/api/kyc/admin/{doc_id}/auto-approve",
        headers=admin["headers"],
    )
    assert appr_res.status_code == 403
    assert "disabled" in appr_res.json()["detail"].lower()


def test_kyc_batch_auto_validate(client, make_user, png_bytes, db):
    customer = make_user()
    admin = make_user(role="admin")

    # Upload two documents
    client.post(
        "/api/kyc/upload",
        headers=customer["headers"],
        data={"doc_type": "pan"},
        files={"file": ("ABCDE9876G.png", png_bytes, "image/png")},
    )

    batch_res = client.post(
        "/api/kyc/admin/batch-auto-validate",
        headers=admin["headers"],
    )
    assert batch_res.status_code == 200
    b_data = batch_res.json()
    assert b_data["total_scanned"] >= 1
    assert "auto_approvable_count" in b_data
