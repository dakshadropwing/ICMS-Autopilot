import pytest
from app.models.kyc import KYCDocument, KYCUpdateRequest


def test_kyc_update_flow(client, make_user, png_bytes, db):
    customer = make_user()
    admin = make_user(role="admin")

    # 1. Initially user cannot request update if no approved doc exists
    res = client.post(
        "/api/kyc/update-request",
        headers=customer["headers"],
        data={"doc_type": "passport", "reason": "Name correction on passport"},
        files={"file": ("passport_new.png", png_bytes, "image/png")},
    )
    assert res.status_code == 400
    assert "No approved Passport document found" in res.json()["detail"]

    # 2. Upload initial passport document and approve it via admin
    upload_res = client.post(
        "/api/kyc/upload",
        headers=customer["headers"],
        data={"doc_type": "passport"},
        files={"file": ("passport_orig.png", png_bytes, "image/png")},
    )
    assert upload_res.status_code == 201
    doc_id = upload_res.json()["id"]

    # Admin approves initial doc
    admin_approve_res = client.patch(
        f"/api/kyc/admin/{doc_id}",
        headers=admin["headers"],
        json={"status": "approved"},
    )
    assert admin_approve_res.status_code == 200
    assert admin_approve_res.json()["status"] == "approved"

    # 3. Now customer submits KYC update request with reason and new file
    update_res = client.post(
        "/api/kyc/update-request",
        headers=customer["headers"],
        data={"doc_type": "passport", "reason": "Renewed passport with new 10-year validity"},
        files={"file": ("passport_v2.png", png_bytes, "image/png")},
    )
    assert update_res.status_code == 201
    update_data = update_res.json()
    assert update_data["status"] == "pending"
    assert update_data["doc_type"] == "passport"
    assert update_data["reason"] == "Renewed passport with new 10-year validity"
    assert update_data["existing_doc_id"] == doc_id
    update_req_id = update_data["id"]

    # Customer can list their update requests
    my_updates = client.get("/api/kyc/update-requests", headers=customer["headers"]).json()
    assert len(my_updates) >= 1
    assert my_updates[0]["id"] == update_req_id

    # Duplicate pending update request should be blocked
    dup_res = client.post(
        "/api/kyc/update-request",
        headers=customer["headers"],
        data={"doc_type": "passport", "reason": "Another reason"},
        files={"file": ("passport_v3.png", png_bytes, "image/png")},
    )
    assert dup_res.status_code == 400
    assert "already pending" in dup_res.json()["detail"]

    # 4. Admin lists update requests in updation queue
    admin_queue = client.get("/api/kyc/admin/update-requests", headers=admin["headers"]).json()
    assert any(r["id"] == update_req_id for r in admin_queue)

    # 5. Admin approves the update request
    review_res = client.patch(
        f"/api/kyc/admin/update-requests/{update_req_id}",
        headers=admin["headers"],
        json={"status": "approved"},
    )
    assert review_res.status_code == 200
    assert review_res.json()["status"] == "approved"

    # Verify that the original document is now superseded
    old_doc = db.query(KYCDocument).filter(KYCDocument.id == doc_id).first()
    assert old_doc.is_superseded is True

    # Verify that a new active approved document was created
    new_doc = (
        db.query(KYCDocument)
        .filter(
            KYCDocument.user_id == customer["user_id"],
            KYCDocument.doc_type == "passport",
            KYCDocument.is_superseded.is_(False),
        )
        .first()
    )
    assert new_doc is not None
    assert new_doc.status == "approved"
    assert new_doc.file_name == "passport_v2.png"


def test_kyc_update_rejection_flow(client, make_user, png_bytes, db):
    customer = make_user()
    admin = make_user(role="admin")

    # Upload & approve Aadhaar
    upload_res = client.post(
        "/api/kyc/upload",
        headers=customer["headers"],
        data={"doc_type": "aadhaar"},
        files={"file": ("aadhaar_orig.png", png_bytes, "image/png")},
    )
    doc_id = upload_res.json()["id"]

    client.patch(
        f"/api/kyc/admin/{doc_id}",
        headers=admin["headers"],
        json={"status": "approved"},
    )

    # Submit update request
    update_res = client.post(
        "/api/kyc/update-request",
        headers=customer["headers"],
        data={"doc_type": "aadhaar", "reason": "Address change update"},
        files={"file": ("aadhaar_blurry.png", png_bytes, "image/png")},
    )
    update_req_id = update_res.json()["id"]

    # Admin rejects the update request
    reject_res = client.patch(
        f"/api/kyc/admin/update-requests/{update_req_id}",
        headers=admin["headers"],
        json={"status": "rejected", "rejection_reason": "Blurry scan copy, address unreadable"},
    )
    assert reject_res.status_code == 200
    assert reject_res.json()["status"] == "rejected"
    assert reject_res.json()["rejection_reason"] == "Blurry scan copy, address unreadable"

    # Original document is NOT superseded and remains approved
    orig_doc = db.query(KYCDocument).filter(KYCDocument.id == doc_id).first()
    assert orig_doc.is_superseded is False
    assert orig_doc.status == "approved"
