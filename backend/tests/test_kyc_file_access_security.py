"""KYC document access: authentication, tenant/role authorisation, path containment, signed links,
no public static serving, restrictive headers, and a privacy-safe audit trail."""
import base64
import datetime
import json
import logging
import os
import uuid

import pytest
from sqlalchemy import text

from app.core import file_access
from app.core.config import settings
from app.models.audit_log import AuditLog
from app.models.kyc import KYCDocument
from app.models.shipment import Shipment

SECRET = b"%PDF-1.4 SECRET-KYC-CONTENT-0f3a"


# ── helpers ──────────────────────────────────────────────────────────────────

def _ensure_tenant(db, tenant_id):
    from app.models.tenant import Tenant
    if not db.query(Tenant).filter(Tenant.id == tenant_id).first():
        db.add(Tenant(id=tenant_id, company_name=f"Tenant {tenant_id}", slug=f"tenant-{tenant_id}-{uuid.uuid4().hex[:4]}",
                      status="active", is_active=True))
        db.commit()


def _place(db, user, tenant_id):
    """Move a registered test user into `tenant_id` (a fresh login token carries nothing tenant-specific)."""
    _ensure_tenant(db, tenant_id)
    db.execute(text("UPDATE users SET tenant_id=:t WHERE id=:i"), {"t": tenant_id, "i": user["user_id"]})
    db.commit()
    db.expire_all()


def _kyc_doc(db, owner_id, content=SECRET, ext="pdf", mime="application/pdf", nested=False):
    """Files are stored as `kyc_<user id>/<uuid>.<ext>` (storage flattens "kyc/<id>"); `nested=True` makes the
    older `kyc/<user id>/` layout, which must be protected too."""
    top = f"kyc/{owner_id}" if nested else f"kyc_{owner_id}"
    folder = os.path.join(settings.UPLOAD_DIR, *top.split("/"))
    os.makedirs(folder, exist_ok=True)
    stored = f"{uuid.uuid4().hex}.{ext}"
    path = os.path.join(folder, stored)
    with open(path, "wb") as fh:
        fh.write(content)
    doc = KYCDocument(user_id=owner_id, doc_type="passport", file_url=f"/uploads/{top}/{stored}",
                      file_name=f"passport-of-user-{owner_id}.{ext}", storage_path=path, mime_type=mime,
                      size_bytes=len(content), status="pending", is_superseded=False)
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return doc, f"{top}/{stored}"


@pytest.fixture
def world(client, make_user, db):
    """customer in tenant 1 with a KYC doc, plus staff/other users in tenants 1 and 2."""
    owner = make_user(role="customer")
    _place(db, owner, 1)
    doc, rel = _kyc_doc(db, owner["user_id"])
    users = {"owner": owner, "doc": doc, "rel": rel}
    for name, role, tenant in (
        ("admin1", "admin", 1), ("ops1", "operations", 1), ("finance1", "finance", 1), ("rider1", "pickup_executive", 1),
        ("other_customer", "customer", 1), ("admin2", "admin", 2), ("ops2", "operations", 2), ("super", "superadmin", 1),
    ):
        u = make_user(role=role)
        _place(db, u, tenant)
        users[name] = u
    yield users
    # Leave no active staff behind: later suites (e.g. unassigned-shipment alerts) notify every active admin.
    ids = [u["user_id"] for u in users.values() if isinstance(u, dict) and "user_id" in u]
    db.execute(text("UPDATE users SET is_active=false WHERE id IN (%s)" % ",".join(str(i) for i in ids)))
    db.commit()


def _last_audit_id(db):
    db.expire_all()
    return db.query(AuditLog).order_by(AuditLog.id.desc()).first().id if db.query(AuditLog).count() else 0


def _audit(db, doc_id=None, action_prefix="KYC_FILE_ACCESS", after=0):
    db.expire_all()
    q = db.query(AuditLog).filter(AuditLog.action.like(action_prefix + "%"), AuditLog.id > after)
    if doc_id is not None:
        q = q.filter(AuditLog.entity_id == str(doc_id))
    return q.order_by(AuditLog.id).all()


def _all_routes(doc, rel):
    return {
        "view": f"/api/kyc/view/{doc.id}",
        "download": f"/api/kyc/{doc.id}/download",
        "file": f"/api/kyc/file/{rel}",
        "file_with_prefix": f"/api/kyc/file/uploads/{rel}",
    }


# ── 1. authentication and authorisation ──────────────────────────────────────

def test_unauthenticated_requests_get_401_on_every_kyc_route(client, world):
    for name, url in _all_routes(world["doc"], world["rel"]).items():
        r = client.get(url)
        assert r.status_code == 401, (name, r.status_code)
        assert b"SECRET-KYC-CONTENT" not in r.content


def test_owner_same_tenant_staff_and_superadmin_can_read(client, world):
    for who in ("owner", "admin1", "ops1", "super"):
        for name, url in _all_routes(world["doc"], world["rel"]).items():
            r = client.get(url, headers=world[who]["headers"])
            assert r.status_code == 200, (who, name, r.status_code, r.text[:80])
            assert r.content == SECRET, (who, name)


def test_other_customers_and_non_kyc_roles_get_403(client, world):
    for who in ("other_customer", "finance1", "rider1"):
        for name, url in _all_routes(world["doc"], world["rel"]).items():
            r = client.get(url, headers=world[who]["headers"])
            assert r.status_code == 403, (who, name, r.status_code)
            assert b"SECRET-KYC-CONTENT" not in r.content


def test_staff_of_another_tenant_get_403_everywhere(client, world):
    for who in ("admin2", "ops2"):
        for name, url in _all_routes(world["doc"], world["rel"]).items():
            r = client.get(url, headers=world[who]["headers"])
            assert r.status_code == 403, (who, name, r.status_code)
            assert b"SECRET-KYC-CONTENT" not in r.content


def test_probing_unknown_paths_does_not_reveal_whether_a_file_exists(client, world):
    ghost = f"kyc_{world['owner']['user_id']}/{uuid.uuid4().hex}.pdf"
    assert client.get(f"/api/kyc/file/{ghost}", headers=world["other_customer"]["headers"]).status_code == 403
    assert client.get(f"/api/kyc/file/{world['rel']}", headers=world["other_customer"]["headers"]).status_code == 403
    assert client.get(f"/api/kyc/file/{ghost}", headers=world["admin1"]["headers"]).status_code == 404


def test_file_route_serves_only_the_kyc_tree(client, world, db):
    folder = os.path.join(settings.UPLOAD_DIR, "shipments", "1")
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, "invoice.pdf"), "wb") as fh:
        fh.write(b"%PDF-1.4 not-kyc")
    r = client.get("/api/kyc/file/shipments/1/invoice.pdf", headers=world["admin1"]["headers"])
    assert r.status_code == 403


# ── 3. path containment ──────────────────────────────────────────────────────

@pytest.mark.parametrize("path", [
    "../etc/passwd", "kyc/../../etc/passwd", "kyc/%2e%2e/%2e%2e/etc/passwd", "kyc/%252e%252e/%252e%252e/etc/passwd",
    "..%2f..%2fetc%2fpasswd", "kyc/..%5c..%5csecret", "%2fetc%2fpasswd", "kyc/./x.pdf", "kyc//x.pdf",
    "kyc/x.pdf%00.png", "C:/Windows/win.ini",
])
def test_traversal_encoded_traversal_and_malformed_paths_are_rejected(client, world, path):
    r = client.get(f"/api/kyc/file/{path}", headers=world["admin1"]["headers"])
    assert r.status_code in (400, 403, 404, 422), (path, r.status_code)
    assert b"root:" not in r.content and b"SECRET-KYC-CONTENT" not in r.content


def test_absolute_path_is_rejected(client, world):
    r = client.get("/api/kyc/file//etc/passwd", headers=world["admin1"]["headers"])
    assert r.status_code in (403, 404)
    assert b"root:" not in r.content


def test_resolve_in_root_rejects_every_escape(tmp_path):
    root = tmp_path / "uploads"
    (root / "kyc" / "1").mkdir(parents=True)
    (root / "kyc" / "1" / "ok.pdf").write_bytes(b"x")
    sibling = tmp_path / "uploads_evil"          # shares the root's name as a string prefix
    sibling.mkdir()
    (sibling / "loot.pdf").write_bytes(b"x")
    outside = tmp_path / "outside.txt"
    outside.write_text("secret")
    (root / "kyc" / "link.txt").symlink_to(outside)               # symlink pointing out of the root
    (root / "kyc" / "dirlink").symlink_to(sibling, target_is_directory=True)

    assert file_access.resolve_in_root(str(root), "kyc/1/ok.pdf") == os.path.realpath(root / "kyc" / "1" / "ok.pdf")
    for bad in ("../uploads_evil/loot.pdf", "kyc/../../uploads_evil/loot.pdf", "kyc/link.txt", "kyc/dirlink/loot.pdf",
                "/etc/passwd", "\\windows\\win.ini", "C:/x", "kyc/%2e%2e/x", "kyc/%252e%252e/x", "kyc/../kyc/1/ok.pdf",
                "", "kyc//1/ok.pdf", "kyc/1/ok.pdf\x00", "."):
        with pytest.raises(file_access.UnsafePathError):
            file_access.resolve_in_root(str(root), bad)
    # the sibling-prefix case for an absolute stored path
    assert not file_access.is_within_root(str(root), str(sibling / "loot.pdf"))
    assert not file_access.is_within_root(str(root), str(root / "kyc" / "link.txt"))
    assert file_access.is_within_root(str(root), str(root / "kyc" / "1" / "ok.pdf"))


def test_stored_path_outside_the_root_is_never_streamed(client, world, db, tmp_path):
    outside = tmp_path / "outside.pdf"
    outside.write_bytes(b"%PDF-1.4 OUTSIDE-ROOT-SECRET")
    doc = world["doc"]
    doc.storage_path = str(outside)
    db.commit()
    r = client.get(f"/api/kyc/view/{doc.id}", headers=world["owner"]["headers"])
    assert b"OUTSIDE-ROOT-SECRET" not in r.content


# ── 2. no public static serving ──────────────────────────────────────────────

def test_kyc_tree_is_not_served_by_the_public_static_mounts(client, world, db):
    rel = world["rel"]
    for prefix in ("/uploads/", "/api/uploads/"):
        assert client.get(prefix + rel).status_code == 404
        assert client.get(prefix + rel, headers=world["admin1"]["headers"]).status_code == 404   # not even for staff
        assert client.get(prefix + "media/../" + rel).status_code == 404
        assert client.get(prefix + "kyc/").status_code == 404
        assert client.get(prefix + f"kyc_{world['owner']['user_id']}/").status_code == 404
        assert client.get(prefix + "KYC_1/x.pdf").status_code == 404
        assert client.get(prefix + "ocr_temp/x.png").status_code == 404
    ocr = os.path.join(settings.UPLOAD_DIR, "ocr_temp")
    os.makedirs(ocr, exist_ok=True)
    with open(os.path.join(ocr, "scan.png"), "wb") as fh:
        fh.write(b"\x89PNG\r\n\x1a\n id-card")
    assert client.get("/uploads/ocr_temp/scan.png").status_code == 404


def test_symlink_from_a_public_folder_into_kyc_does_not_bypass_the_block(client, world):
    media = os.path.join(settings.UPLOAD_DIR, "media")
    os.makedirs(media, exist_ok=True)
    link = os.path.join(media, f"sneaky-{uuid.uuid4().hex[:6]}")
    os.symlink(os.path.join(settings.UPLOAD_DIR, world["rel"].split("/", 1)[0]), link)
    try:
        r = client.get(f"/uploads/media/{os.path.basename(link)}/{world['rel'].split('/', 1)[1]}")
        assert r.status_code == 404 and b"SECRET-KYC-CONTENT" not in r.content
    finally:
        os.remove(link)


def test_public_assets_are_still_served(client):
    folder = os.path.join(settings.UPLOAD_DIR, "branding", "tenant_1")
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, "logo.png"), "wb") as fh:
        fh.write(b"\x89PNG\r\n\x1a\n logo")
    for prefix in ("/uploads/", "/api/uploads/"):
        r = client.get(prefix + "branding/tenant_1/logo.png")
        assert r.status_code == 200 and r.content.startswith(b"\x89PNG")


# ── signed links ─────────────────────────────────────────────────────────────

def test_listings_return_signed_links_not_storage_paths(client, world):
    for who, url in (("owner", "/api/kyc/"), ("owner", "/api/kyc/status"), ("admin1", "/api/kyc/admin/all"),
                     ("admin1", "/api/kyc/admin/pending")):
        body = client.get(url, headers=world[who]["headers"]).json()
        docs = body["documents"] if isinstance(body, dict) else body
        mine = [d for d in docs if d["id"] == world["doc"].id]
        assert mine, (who, url)
        link = mine[0]["file_url"]
        assert link.startswith("/api/kyc/signed/") and link.endswith(".pdf")
        assert "/uploads/" not in link and world["rel"] not in link and str(world["doc"].storage_path) not in link


def test_signed_link_works_without_a_header_and_expires(client, world):
    link = client.get("/api/kyc/", headers=world["owner"]["headers"]).json()[0]["file_url"]
    ok = client.get(link)                                  # no Authorization header, as in a new tab or iframe
    assert ok.status_code == 200 and ok.content == SECRET
    token = link.split("/")[4]
    expired = file_access.sign_file_token(file_access.verify_file_token(token) | {}, ttl_seconds=-5)
    assert client.get(f"/api/kyc/signed/{expired}/x.pdf").status_code == 401
    assert client.get(f"/api/kyc/signed/{token}x/x.pdf").status_code == 401            # tampered signature
    body, sig = token.split(".")
    forged = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
    forged["id"] = forged["id"] + 1
    fb = base64.urlsafe_b64encode(json.dumps(forged, separators=(",", ":"), sort_keys=True).encode()).decode().rstrip("=")
    assert client.get(f"/api/kyc/signed/{fb}.{sig}/x.pdf").status_code == 401         # payload swapped, signature kept


def test_signed_link_stops_working_when_the_issuer_loses_access(client, world, db):
    link = client.get("/api/kyc/admin/all", headers=world["admin1"]["headers"]).json()
    link = next(d for d in link if d["id"] == world["doc"].id)["file_url"]
    assert client.get(link).status_code == 200
    _place(db, world["admin1"], 2)                                  # issuer moves to another tenant
    assert client.get(link).status_code == 403
    _place(db, world["admin1"], 1)
    db.execute(text("UPDATE users SET is_active=false WHERE id=:i"), {"i": world["admin1"]["user_id"]})
    db.commit()
    assert client.get(link).status_code == 403


def test_other_tenant_admin_gets_no_link_to_a_foreign_document(client, world):
    body = client.get("/api/kyc/admin/all", headers=world["admin2"]["headers"]).json()
    assert all(d["id"] != world["doc"].id for d in body)


# ── 4. headers ───────────────────────────────────────────────────────────────

def test_document_responses_have_restrictive_headers(client, world):
    for url in (f"/api/kyc/view/{world['doc'].id}", f"/api/kyc/file/{world['rel']}"):
        r = client.get(url, headers=world["owner"]["headers"] | {"Origin": "https://evil.example"})
        assert r.status_code == 200
        assert r.headers.get("access-control-allow-origin") not in ("*", "https://evil.example")
        csp = r.headers["content-security-policy"]
        assert csp.startswith("frame-ancestors ") and " * " not in csp + " " and not csp.endswith("*") and "'self'" in csp
        assert "x-frame-options" not in r.headers
        assert r.headers["cross-origin-resource-policy"] == "same-site"
        assert r.headers["x-content-type-options"] == "nosniff"
        assert "no-store" in r.headers["cache-control"]


def test_no_wildcard_cors_or_frame_headers_anywhere_in_the_app():
    import pathlib
    root = pathlib.Path(__file__).resolve().parents[1] / "app"
    offenders = []
    for path in root.rglob("*.py"):
        text_ = path.read_text(encoding="utf-8", errors="ignore")
        for needle in ('"Access-Control-Allow-Origin": "*"', "frame-ancestors *", 'Allow-Origin"] = "*"'):
            if needle in text_:
                offenders.append((path.name, needle))
    assert offenders == []


# ── 5. audit trail ───────────────────────────────────────────────────────────

def test_allowed_and_denied_access_is_audited_without_content_or_personal_data(client, world, db):
    doc = world["doc"]
    mark = _last_audit_id(db)
    client.get(f"/api/kyc/view/{doc.id}", headers=world["owner"]["headers"])
    client.get(f"/api/kyc/view/{doc.id}", headers=world["admin2"]["headers"])
    client.get(f"/api/kyc/view/{doc.id}")
    client.get("/api/kyc/file/kyc/%2e%2e/%2e%2e/etc/passwd", headers=world["admin1"]["headers"])
    rows = _audit(db, after=mark)
    outcomes = {(r.action, json.loads(r.new_value)["reason"]) for r in rows}
    assert ("KYC_FILE_ACCESS_ALLOWED", "owner") in outcomes
    assert ("KYC_FILE_ACCESS_DENIED", "cross_tenant") in outcomes
    assert ("KYC_FILE_ACCESS_DENIED", "unauthenticated") in outcomes
    assert ("KYC_FILE_ACCESS_DENIED", "path_rejected") in outcomes
    denied = next(r for r in rows if json.loads(r.new_value)["reason"] == "cross_tenant")
    assert denied.actor_id == world["admin2"]["user_id"] and denied.actor_role == "admin" and denied.entity_id == str(doc.id)
    blob = " ".join(str(v) for r in rows for v in (r.old_value, r.new_value, r.reason, r.actor_email))
    for forbidden in ("SECRET-KYC", doc.file_name, doc.storage_path, world["rel"], "etc/passwd", world["owner"]["email"],
                      world["admin2"]["email"], "Bearer", "/uploads/"):
        assert forbidden not in blob, forbidden
    assert all(r.actor_email is None for r in rows)
    assert all(json.loads(r.new_value).get("target_ref") is None or len(json.loads(r.new_value)["target_ref"]) == 16 for r in rows)


def test_access_log_does_not_contain_document_paths_or_signed_links(client, world):
    link = client.get("/api/kyc/", headers=world["owner"]["headers"]).json()[0]["file_url"]
    captured = []

    class _Grab(logging.Handler):
        def emit(self, record):
            captured.append(record.getMessage())

    # Attach to the request logger itself: other suites change root/propagation settings.
    audit_logger = logging.getLogger("icms.audit")
    handler, old_level = _Grab(level=logging.INFO), audit_logger.level
    audit_logger.addHandler(handler)
    audit_logger.setLevel(logging.INFO)
    try:
        client.get(link)
        client.get(f"/api/kyc/file/{world['rel']}", headers=world["owner"]["headers"])
        client.get(f"/uploads/{world['rel']}")
    finally:
        audit_logger.removeHandler(handler)
        audit_logger.setLevel(old_level)
    text_ = " ".join(captured)
    assert "/api/kyc/signed/[redacted]" in text_ and "/api/kyc/file/[redacted]" in text_ and "/uploads/[redacted]" in text_
    assert world["rel"].split("/")[-1] not in text_
    assert link.split("/")[4] not in text_


def test_uvicorn_access_filter_redacts_document_paths():
    from app.main import _RedactDocumentPaths
    record = logging.LogRecord("uvicorn.access", logging.INFO, "", 0, '%s - "%s %s HTTP/%s" %d',
                               ("1.2.3.4:5", "GET", "/uploads/kyc/1/secret.pdf?x=1", "1.1", 200), None)
    _RedactDocumentPaths().filter(record)
    assert "secret.pdf" not in record.getMessage() and "/uploads/[redacted]" in record.getMessage()


# ── shipment document routes that embed KYC ──────────────────────────────────

def _shipment(db, customer_id, tenant_id=1):
    awb = f"KYC-{uuid.uuid4().hex[:8].upper()}"
    s = Shipment(tenant_id=tenant_id, booking_number=awb, awb_number=awb, customer_id=customer_id, sender_name="S",
                 sender_phone="+919840011223", sender_address="10 Guindy", receiver_name="R", receiver_phone="+447700900123",
                 receiver_address="10 Downing Street", receiver_city="London", receiver_pincode="SW1A 2AA",
                 receiver_country="United Kingdom", actual_weight=1.0, chargeable_weight=1.0, status="booked",
                 payment_status="paid", payment_mode="prepaid_online", balance_due=0.0)
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def test_shipment_kyc_download_needs_authentication_and_authorisation_not_just_a_booking_number(client, world, db):
    s = _shipment(db, world["owner"]["user_id"])
    mark = _last_audit_id(db)
    url = f"/api/shipments/{s.id}/kyc"
    guest = client.get(url, params={"booking_number": s.booking_number})
    assert guest.status_code == 401 and b"SECRET-KYC-CONTENT" not in guest.content
    for who in ("other_customer", "admin2", "finance1", "rider1"):
        r = client.get(url, params={"booking_number": s.booking_number}, headers=world[who]["headers"])
        assert r.status_code == 403, who
        assert b"SECRET-KYC-CONTENT" not in r.content
    for who in ("owner", "admin1", "ops1", "super"):
        r = client.get(url, headers=world[who]["headers"])
        assert r.status_code == 200 and r.content == SECRET, who
    assert {json.loads(r.new_value)["via"] for r in _audit(db, after=mark)} >= {"shipment_kyc"}


def test_merged_shipment_pack_omits_the_kyc_page_for_guests_and_unauthorised_users(client, world, db, monkeypatch):
    from app.api import documents
    s = _shipment(db, world["owner"]["user_id"])
    seen = []

    def fake_pack(shipment, db_, branding=None, include_kyc=True):
        seen.append(include_kyc)
        return b"%PDF-1.4 pack"

    monkeypatch.setattr(documents, "generate_merged_shipment_pdf", fake_pack)
    url = f"/api/shipments/{s.id}/documents/merged"
    assert client.get(url, params={"booking_number": s.booking_number}).status_code == 200            # guest
    assert client.get(url, headers=world["other_customer"]["headers"], params={"booking_number": s.booking_number}).status_code in (200, 403)
    assert client.get(url, headers=world["owner"]["headers"]).status_code == 200
    assert client.get(url, headers=world["admin1"]["headers"]).status_code == 200
    assert seen[0] is False and seen[-2:] == [True, True]


# ── legacy data: URLs and update requests ────────────────────────────────────

def test_data_url_documents_are_still_served_to_authorised_users_only(client, world, db):
    owner = world["owner"]
    payload = base64.b64encode(b"%PDF-1.4 DATA-URL-SECRET").decode()
    doc = KYCDocument(user_id=owner["user_id"], doc_type="pan", file_url=f"data:application/pdf;base64,{payload}",
                      file_name="pan.pdf", status="pending", is_superseded=False)
    db.add(doc)
    db.commit()
    db.refresh(doc)
    assert client.get(f"/api/kyc/view/{doc.id}").status_code == 401
    assert client.get(f"/api/kyc/view/{doc.id}", headers=world["admin2"]["headers"]).status_code == 403
    r = client.get(f"/api/kyc/view/{doc.id}", headers=world["owner"]["headers"])
    assert r.status_code == 200 and r.content == b"%PDF-1.4 DATA-URL-SECRET"


def test_update_request_files_are_served_through_signed_links_only(client, world, db):
    from app.models.kyc import KYCUpdateRequest
    owner = world["owner"]
    doc, rel = _kyc_doc(db, owner["user_id"], content=b"%PDF-1.4 UPDATE-REQUEST-SECRET")
    req = KYCUpdateRequest(user_id=owner["user_id"], existing_doc_id=world["doc"].id, doc_type="passport", reason="renewal",
                           file_url=doc.file_url, file_name=doc.file_name, storage_path=doc.storage_path,
                           mime_type="application/pdf", status="pending")
    db.add(req)
    db.commit()
    mine = client.get("/api/kyc/update-requests", headers=owner["headers"]).json()
    link = next(r for r in mine if r["id"] == req.id)["file_url"]
    assert link.startswith("/api/kyc/signed/")
    assert client.get(link).content == b"%PDF-1.4 UPDATE-REQUEST-SECRET"
    assert client.get(f"/uploads/{rel}").status_code == 404
    assert client.get(f"/api/kyc/file/{rel}", headers=world["admin2"]["headers"]).status_code == 403


def test_legacy_nested_kyc_layout_is_protected_too(client, world, db):
    doc, rel = _kyc_doc(db, world["owner"]["user_id"], content=b"%PDF-1.4 NESTED-LAYOUT-SECRET", nested=True)
    assert rel.startswith("kyc/")
    for prefix in ("/uploads/", "/api/uploads/"):
        assert client.get(prefix + rel).status_code == 404
    assert client.get(f"/api/kyc/file/{rel}").status_code == 401
    assert client.get(f"/api/kyc/file/{rel}", headers=world["admin2"]["headers"]).status_code == 403
    assert client.get(f"/api/kyc/file/{rel}", headers=world["owner"]["headers"]).content == b"%PDF-1.4 NESTED-LAYOUT-SECRET"


def test_real_upload_flow_stores_kyc_where_the_protection_applies(client, world, db):
    files = {"file": ("id.pdf", b"%PDF-1.4 FRESH-UPLOAD-SECRET", "application/pdf")}
    up = client.post("/api/kyc/upload", headers=world["other_customer"]["headers"], data={"doc_type": "aadhaar"}, files=files)
    assert up.status_code == 201, up.text
    body = up.json()
    assert body["file_url"].startswith("/api/kyc/signed/")
    stored = db.query(KYCDocument).filter(KYCDocument.id == body["id"]).one()
    top = stored.file_url.lstrip("/").split("/")[1]
    assert top.startswith("kyc_"), stored.file_url
    for prefix in ("/uploads/", "/api/uploads/"):
        assert client.get(prefix + stored.file_url.split("/uploads/", 1)[1]).status_code == 404
    assert client.get(body["file_url"]).content == b"%PDF-1.4 FRESH-UPLOAD-SECRET"
