"""Release gate, POD, NDR, cash, uploads, refresh tokens and carrier sync."""
import hashlib
import hmac
import json

import pytest

pytestmark = pytest.mark.usefixtures("seeded_rates")


def book(client, user, **overrides):
    payload = {
        "sender_name": "A", "receiver_name": "B",
        "receiver_country": "United Kingdom", "actual_weight": 5.0,
        "sender_address_pending": True,
        "receiver_address_pending": True,
    }
    payload.update(overrides)
    response = client.post("/api/shipments", headers=user["headers"], json=payload)
    assert response.status_code == 201, response.text
    return response.json()


# ---------------------------------------------------------------------------
# Uploads
# ---------------------------------------------------------------------------

def test_real_multipart_upload(client, make_user, png_bytes):
    """Uploads used to be a `file_url` string -- a URL or a base64 blob --
    written into a VARCHAR, with no storage, size cap or type check."""
    user = make_user()
    response = client.post("/api/kyc/upload", headers=user["headers"],
                           data={"doc_type": "passport"},
                           files={"file": ("p.png", png_bytes, "image/png")})
    assert response.status_code == 201
    body = response.json()
    # KYC files are no longer public: the response carries a short-lived signed link, not a /uploads path.
    assert body["file_url"].startswith("/api/kyc/signed/") and "/uploads/" not in body["file_url"]
    assert body["mime_type"] == "image/png"
    assert body["size_bytes"] == len(png_bytes)
    fetched = client.get(body["file_url"])
    assert fetched.status_code == 200 and fetched.content == png_bytes


def test_executable_upload_is_rejected(client, make_user):
    user = make_user()
    assert client.post("/api/kyc/upload", headers=user["headers"],
                       data={"doc_type": "passport"},
                       files={"file": ("x.exe", b"MZ\x90\x00",
                                       "application/x-msdownload")}
                       ).status_code == 415


def test_content_type_lie_is_caught_by_magic_bytes(client, make_user):
    user = make_user()
    assert client.post("/api/kyc/upload", headers=user["headers"],
                       data={"doc_type": "passport"},
                       files={"file": ("fake.png", b"MZ\x90\x00 not a png",
                                       "image/png")}
                       ).status_code == 415


def test_oversize_upload_is_rejected(client, make_user):
    user = make_user()
    payload = b"%PDF-" + b"0" * (11 * 1024 * 1024)
    assert client.post("/api/kyc/upload", headers=user["headers"],
                       data={"doc_type": "passport"},
                       files={"file": ("big.pdf", payload, "application/pdf")}
                       ).status_code == 413


# ---------------------------------------------------------------------------
# AWB
# ---------------------------------------------------------------------------

def test_awb_is_allocated_and_unique(client, make_user):
    """There was no AWB generator, and no uniqueness constraint, despite the
    spec requiring both."""
    customer, ops = make_user(), make_user(role="operations")
    first, second = book(client, customer), book(client, customer)

    allocated = client.patch("/api/shipments/{0}/awb".format(first["id"]),
                             headers=ops["headers"], json={})
    assert allocated.status_code == 200
    awb = allocated.json()["awb_number"]
    assert awb

    clash = client.patch("/api/shipments/{0}/awb".format(second["id"]),
                         headers=ops["headers"], json={"awb_number": awb})
    assert clash.status_code == 409


def test_invoice_numbers_are_unique(client, make_user):
    user = make_user()
    numbers = {book(client, user)["invoice_number"] for _ in range(5)}
    assert len(numbers) == 5
    assert all(numbers)


# ---------------------------------------------------------------------------
# Release gate (spec 7.1)
# ---------------------------------------------------------------------------

def test_release_gate_holds_until_conditions_pass(client, make_user):
    customer = make_user()
    shipment = book(
        client, customer,
        sender_name="Rajesh Kumar", sender_phone="9876543210",
        sender_address="45 Anna Salai, Guindy", sender_city="Chennai", sender_pincode="600032",
        receiver_name="John Smith", receiver_phone="+447700900123",
        receiver_address="742 Evergreen Terrace", receiver_city="London", receiver_pincode="SW1A 1AA",
        sender_address_pending=False, receiver_address_pending=False,
    )

    gate = client.get("/api/shipments/{0}/release-gate".format(shipment["id"]),
                      headers=customer["headers"]).json()
    assert gate["is_ready_for_release"] is False
    assert gate["is_payment_verified"] is False
    assert isinstance(gate["is_carrier_assigned"], bool)
    assert gate["is_weight_verified"] is True
    assert gate["is_destination_valid"] is True
    assert gate["failure_notes"]


def test_only_staff_may_override_the_gate(client, make_user):
    customer, ops = make_user(), make_user(role="operations")
    shipment = book(client, customer)
    path = "/api/shipments/{0}/release-gate/override".format(shipment["id"])

    assert client.post(path, headers=customer["headers"],
                       json={"reason": "please"}).status_code == 403

    response = client.post(path, headers=ops["headers"],
                           json={"reason": "Customer indemnity on file"})
    assert response.status_code == 200
    assert response.json()["is_ready_for_release"] is True
    assert response.json()["override_reason"] == "Customer indemnity on file"


# ---------------------------------------------------------------------------
# POD / NDR (spec 5.7, 5.8)
# ---------------------------------------------------------------------------

def test_ndr_uses_the_specification_reason_list(client, make_user):
    """The spec names Customs Issue; the uniex_impl_v1 draft omits it."""
    customer, ops = make_user(), make_user(role="operations")
    shipment = book(client, customer)
    path = "/api/shipments/{0}/ndr".format(shipment["id"])

    first = client.post(path, headers=ops["headers"], json={
        "reason": "customs_issue", "action_taken": "reschedule"})
    assert first.status_code == 201
    assert first.json()["attempt_number"] == 1

    second = client.post(path, headers=ops["headers"], json={
        "reason": "customer_unavailable", "action_taken": "retry_delivery"})
    assert second.json()["attempt_number"] == 2

    assert client.post(path, headers=ops["headers"], json={
        "reason": "aliens_intervened", "action_taken": "hold"}).status_code == 422


def test_pod_records_gps_fallback_without_blocking_delivery(client, make_user):
    customer, ops = make_user(), make_user(role="operations")
    with_gps, without_gps = book(client, customer), book(client, customer)

    a = client.post("/api/shipments/{0}/pod".format(with_gps["id"]),
                    headers=ops["headers"],
                    json={"receiver_name": "John Doe", "latitude": 44.0,
                          "longitude": -123.0})
    assert a.status_code == 201
    assert a.json()["gps_status"] == "CAPTURED_GPS"

    b = client.post("/api/shipments/{0}/pod".format(without_gps["id"]),
                    headers=ops["headers"], json={"receiver_name": "Jane Roe"})
    assert b.status_code == 201
    assert b.json()["gps_status"] == "FALLBACK_MANUAL"


def test_pod_receiver_name_is_masked_in_public_tracking(client, make_user):
    """The POD tracking event would otherwise publish the receiver's name on
    the unauthenticated tracking endpoint."""
    customer, ops = make_user(), make_user(role="operations")
    shipment = book(client, customer)
    client.post("/api/shipments/{0}/pod".format(shipment["id"]),
                headers=ops["headers"],
                json={"receiver_name": "John Doe", "receiver_phone": "+14155552671"})

    public = client.get("/api/tracking/{0}".format(shipment["booking_number"]))
    body = json.dumps(public.json())
    assert "John Doe" not in body
    assert "14155552671" not in body
    assert public.json()["is_delivered"] is True

    owned = client.get("/api/shipments/{0}/pod".format(shipment["id"]),
                       headers=customer["headers"]).json()
    assert owned["receiver_name"] == "John Doe"


# ---------------------------------------------------------------------------
# Cash on pickup (spec 7.3)
# ---------------------------------------------------------------------------

def test_cash_otp_flow_and_reconciliation(client, make_user, monkeypatch):
    customer = make_user()
    ops = make_user(role="operations")
    finance = make_user(role="finance")

    captured = []
    from app.services import notification_service
    monkeypatch.setattr(notification_service, "send_cash_otp_notification", lambda phone, otp_code, booking_number, amount, **kw: (captured.append(otp_code), {"success": True, "status": "SENT", "channel": "whatsapp"})[1])

    shipment = book(client, customer, payment_mode="cash_on_pickup")
    sid = shipment["id"]

    issued = client.post("/api/shipments/{0}/cash-otp".format(sid),
                         headers=ops["headers"])
    assert issued.status_code == 200
    assert len(captured) > 0
    code = captured[-1]

    assert client.post("/api/shipments/{0}/verify-cash-otp".format(sid),
                       headers=ops["headers"],
                       json={"otp": "0000"}).status_code in (400, 429)

    collected = client.post("/api/shipments/{0}/verify-cash-otp".format(sid),
                            headers=ops["headers"], json={"otp": code})
    assert collected.status_code == 200

    status = client.get("/api/payments/{0}".format(sid),
                        headers=customer["headers"]).json()
    assert status["payment_status"] == "cash_collected"

    gate = client.get("/api/shipments/{0}/release-gate".format(sid),
                      headers=customer["headers"]).json()
    assert gate["is_payment_verified"] is True

    # Enable MOD-FIN (branch_cod_reconciliation) for Cash Desk reconciliation flow
    from app.database import SessionLocal
    from app.models.tenant import TenantFeature
    _fdb = SessionLocal()
    try:
        tf = _fdb.query(TenantFeature).filter(
            TenantFeature.tenant_id == 1,
            TenantFeature.feature_key == "branch_cod_reconciliation",
        ).first()
        if tf is None:
            _fdb.add(TenantFeature(tenant_id=1, feature_key="branch_cod_reconciliation", is_enabled=True))
        else:
            tf.is_enabled = True
        _fdb.commit()
    finally:
        _fdb.close()

    # Spec 7.3: unreconciled cash automatically creates an exception.
    swept = client.post("/api/cash/sweep-unreconciled?older_than_hours=0",
                        headers=finance["headers"]).json()
    assert swept["exceptions_created"] >= 1

    txn_id = collected.json()["id"]
    assert client.post("/api/cash/reconcile", headers=finance["headers"], json={
        "transaction_ids": [txn_id], "note": "Day end"}).json()["reconciled"] == 1


def test_cash_otp_refused_on_prepaid_booking(client, make_user):
    customer, ops = make_user(), make_user(role="operations")
    shipment = book(client, customer)
    assert client.post("/api/shipments/{0}/cash-otp".format(shipment["id"]),
                       headers=ops["headers"]).status_code == 400


# ---------------------------------------------------------------------------
# Refresh tokens
# ---------------------------------------------------------------------------

def test_refresh_rotates_and_detects_reuse(client, make_user):
    """There was no refresh mechanism, no logout and no revocation at all."""
    user = make_user()
    original = user["refresh_token"]
    assert original

    first = client.post("/api/auth/refresh", json={"refresh_token": original})
    assert first.status_code == 200
    rotated = first.json()["refresh_token"]
    assert rotated != original

    # Replaying the spent token is treated as capture: the family is revoked.
    assert client.post("/api/auth/refresh",
                       json={"refresh_token": original}).status_code == 401
    assert client.post("/api/auth/refresh",
                       json={"refresh_token": rotated}).status_code == 401


def test_logout_revokes_the_refresh_token(client, make_user):
    user = make_user()
    assert client.post("/api/auth/logout",
                       json={"refresh_token": user["refresh_token"]}).status_code == 204
    assert client.post("/api/auth/refresh",
                       json={"refresh_token": user["refresh_token"]}).status_code == 401


# ---------------------------------------------------------------------------
# Unified tracking + carrier webhooks
# ---------------------------------------------------------------------------

def test_tracking_resolves_booking_awb_and_invoice(client, make_user):
    """Tracking only ever worked on booking_number, so a customer holding an
    AWB had no way to look their parcel up."""
    customer, ops = make_user(), make_user(role="operations")
    shipment = book(client, customer)
    awb = client.patch("/api/shipments/{0}/awb".format(shipment["id"]),
                       headers=ops["headers"], json={}).json()["awb_number"]

    for identifier in (shipment["booking_number"], awb, shipment["invoice_number"]):
        response = client.get("/api/tracking/{0}".format(identifier))
        assert response.status_code == 200, identifier
        assert response.json()["booking_number"] == shipment["booking_number"]


def _sign(secret, payload):
    raw = json.dumps(payload).encode()
    return raw, hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()


def test_carrier_webhook_requires_a_valid_signature(client, make_user):
    customer, ops = make_user(), make_user(role="operations")
    shipment = book(client, customer)
    awb = client.patch("/api/shipments/{0}/awb".format(shipment["id"]),
                       headers=ops["headers"], json={}).json()["awb_number"]

    payload = {"checkpoints": [{"awb": awb, "status": "in_transit"}]}
    raw, signature = _sign("test-fedex-secret", payload)

    assert client.post("/api/tracking/webhook/fedex", content=raw,
                       headers={"X-Uniex-Signature": "deadbeef",
                                "Content-Type": "application/json"}
                       ).status_code == 401
    assert client.post("/api/tracking/webhook/unknowncarrier", content=raw,
                       headers={"X-Uniex-Signature": signature,
                                "Content-Type": "application/json"}
                       ).status_code == 404

    accepted = client.post("/api/tracking/webhook/fedex", content=raw,
                           headers={"X-Uniex-Signature": signature,
                                    "Content-Type": "application/json"})
    assert accepted.status_code == 200
    assert accepted.json()["accepted"] == 1


def test_carrier_checkpoints_are_deduplicated(client, make_user):
    """Carriers retry; without a dedup hash every retry appended a duplicate."""
    customer, ops = make_user(), make_user(role="operations")
    shipment = book(client, customer)
    awb = client.patch("/api/shipments/{0}/awb".format(shipment["id"]),
                       headers=ops["headers"], json={}).json()["awb_number"]

    payload = {"checkpoints": [{"awb": awb, "status": "out_for_delivery",
                                "occurred_at": "2026-08-28T10:00:00"}]}
    raw, signature = _sign("test-fedex-secret", payload)
    headers = {"X-Uniex-Signature": signature, "Content-Type": "application/json"}

    assert client.post("/api/tracking/webhook/fedex", content=raw,
                       headers=headers).json()["accepted"] == 1
    assert client.post("/api/tracking/webhook/fedex", content=raw,
                       headers=headers).json()["duplicate"] == 1

    events = client.get("/api/tracking/{0}".format(
        shipment["booking_number"])).json()["events"]
    assert sum(1 for e in events if e["status"] == "out_for_delivery") == 1


# ---------------------------------------------------------------------------
# Coupons and audit
# ---------------------------------------------------------------------------

def test_coupon_is_consumed_on_redemption(client, make_user):
    """usage_count was never incremented, so a single-use coupon was infinite."""
    admin, customer = make_user(role="superadmin"), make_user()
    created = client.post("/api/coupons/admin", headers=admin["headers"], json={
        "code": "ONCE10", "discount_type": "percentage", "discount_value": 10,
        "max_uses": 1, "is_active": True})
    assert created.status_code == 201

    first = book(client, customer, coupon_code="ONCE10")
    assert first["coupon_code"] == "ONCE10"
    assert first["discount_amount"] > 0

    response = client.post("/api/shipments", headers=customer["headers"], json={
        "sender_name": "A", "receiver_name": "B",
        "receiver_country": "United Kingdom", "actual_weight": 5.0,
        "coupon_code": "ONCE10"})
    assert response.status_code == 422


def test_privileged_actions_are_audited(client, make_user, db):
    from app.models.audit_log import AuditLog
    admin = make_user(role="superadmin")
    client.patch("/api/pricing/config", headers=admin["headers"],
                 json={"margin_flat_inr": 1250.0})

    entry = (db.query(AuditLog)
             .filter(AuditLog.action == "pricing_config.update")
             .order_by(AuditLog.id.desc()).first())
    assert entry is not None
    assert entry.actor_email == admin["email"].lower()
    assert "1250" in entry.new_value

    client.patch("/api/pricing/config", headers=admin["headers"],
                 json={"margin_flat_inr": 1200.0})
