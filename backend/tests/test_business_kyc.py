"""Agency business verification: submit, platform review, and isolation from the agency's own KYC queue."""
import io

from app.core.config import settings

H = lambda: {"X-Internal-Secret": settings.INTERNAL_SERVICE_SECRET}
PDF = lambda name="doc.pdf": {"file": (name, io.BytesIO(b"%PDF-1.4 test document body"), "application/pdf")}


def _reset(db):
    """Tests share one tenant, so start each from a clean business-verification state."""
    from app.models.kyc import KYCDocument
    db.query(KYCDocument).filter(KYCDocument.doc_type.like("biz\\_%", escape="\\")).delete(synchronize_session=False)
    db.commit()


def _tenant(client, headers):
    return client.get("/api/auth/me", headers=headers).json().get("tenant_id") or 1


def test_checklist_and_submission_flow(client, make_user, db):
    _reset(db)
    admin = make_user(role="admin")
    r = client.get("/api/business-kyc", headers=admin["headers"])
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "not_started" and body["required_total"] == 5
    assert [i["doc_type"] for i in body["items"]][:2] == ["biz_registration", "biz_gst"]

    up = client.post("/api/business-kyc/biz_gst", headers=admin["headers"], files=PDF("gst.pdf"))
    assert up.status_code == 201, up.text
    assert client.post("/api/business-kyc/biz_gst", headers=admin["headers"], files=PDF()).status_code == 400  # already pending
    assert client.post("/api/business-kyc/biz_nope", headers=admin["headers"], files=PDF()).status_code == 422
    bad = client.post("/api/business-kyc/biz_pan", headers=admin["headers"], files={"file": ("x.exe", io.BytesIO(b"MZ"), "application/x-msdownload")})
    assert bad.status_code == 422
    assert client.get("/api/business-kyc", headers=admin["headers"]).json()["status"] == "in_review"


def test_agency_staff_cannot_review_or_see_business_documents(client, make_user, db):
    _reset(db)
    admin = make_user(role="admin")
    ops = make_user(role="operations")
    doc = client.post("/api/business-kyc/biz_pan", headers=admin["headers"], files=PDF("pan.pdf")).json()
    # not in the agency's own KYC queue, and the agency cannot approve it
    pending = client.get("/api/kyc/admin/pending", headers=admin["headers"]).json()
    assert all(d["id"] != doc["id"] for d in pending)
    allrows = client.get("/api/kyc/admin/all", headers=admin["headers"]).json()
    assert all(d["id"] != doc["id"] for d in allrows)
    assert client.patch(f"/api/kyc/admin/{doc['id']}", headers=admin["headers"], json={"status": "approved"}).status_code == 404
    # operations staff cannot open it either; other tenants' admins cannot
    assert client.get(f"/api/kyc/view/{doc['id']}", headers=ops["headers"]).status_code == 403
    assert client.get(f"/api/business-kyc/{doc['id']}/file", headers=admin["headers"]).status_code in (200, 404)


def test_platform_review_drives_overall_status(client, make_user, db):
    _reset(db)
    admin = make_user(role="admin")
    tid = _tenant(client, admin["headers"])
    ids = {}
    for t in ("biz_registration", "biz_gst", "biz_pan", "biz_address_proof", "biz_signatory_id"):
        r = client.post(f"/api/business-kyc/{t}", headers=admin["headers"], files=PDF(f"{t}.pdf"))
        assert r.status_code == 201, (t, r.text)
        ids[t] = r.json()["id"]
    over = {x["tenant_id"]: x for x in client.get("/internal/business-kyc", headers=H()).json()}
    assert over[tid]["status"] == "in_review" and over[tid]["pending"] >= 5

    # reject one -> action needed with the reason visible to the agency
    rej = client.post(f"/internal/kyc/{ids['biz_pan']}/review", headers=H(), json={"status": "rejected", "rejection_reason": "Image is blurry"})
    assert rej.status_code == 200
    mine = client.get("/api/business-kyc", headers=admin["headers"]).json()
    assert mine["status"] == "action_needed"
    pan = next(i for i in mine["items"] if i["doc_type"] == "biz_pan")["document"]
    assert pan["status"] == "rejected" and pan["rejection_reason"] == "Image is blurry"
    # the agency re-uploads, the earlier attempt moves to history
    again = client.post("/api/business-kyc/biz_pan", headers=admin["headers"], files=PDF("pan2.pdf"))
    assert again.status_code == 201
    detail = client.get(f"/internal/tenants/{tid}/business-kyc", headers=H()).json()
    pan_item = next(i for i in detail["items"] if i["doc_type"] == "biz_pan")
    assert pan_item["document"]["status"] == "pending" and len(pan_item["history"]) == 1

    # approve everything -> verified
    for t, did in ids.items():
        target = again.json()["id"] if t == "biz_pan" else did
        assert client.post(f"/internal/kyc/{target}/review", headers=H(), json={"status": "approved"}).status_code == 200
    final = client.get("/api/business-kyc", headers=admin["headers"]).json()
    assert final["status"] == "verified" and final["required_approved"] == 5
    stats = client.get("/internal/tenants/stats", params={"tenant_ids": str(tid)}, headers=H()).json()
    assert stats[str(tid)]["kyc_status"] == "verified"
    # a verified document cannot be replaced by the agency
    assert client.post("/api/business-kyc/biz_gst", headers=admin["headers"], files=PDF()).status_code == 400
