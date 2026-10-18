"""Regression tests for the exploitable defects fixed in the P0 pass.

Each test names the behaviour that was previously possible.
"""
import json

import pytest


# ---------------------------------------------------------------------------
# Authentication
# ---------------------------------------------------------------------------

def test_mixed_case_email_can_log_in(client):
    """Registering with capitals used to lock the account out permanently:
    registration stored the address verbatim, login lowercased it."""
    client.post("/api/auth/register", json={
        "email": "Mixed@Case.com", "password": "Password123!", "full_name": "M"})
    assert client.post("/api/auth/login", json={
        "email": "mixed@case.com", "password": "Password123!"}).status_code == 200
    assert client.post("/api/auth/login", json={
        "email": "MIXED@CASE.COM", "password": "Password123!"}).status_code == 200


def test_duplicate_registration_differing_only_by_case_is_rejected(client):
    client.post("/api/auth/register", json={
        "email": "dupe@uniex.in", "password": "Password123!", "full_name": "D"})
    response = client.post("/api/auth/register", json={
        "email": "DUPE@uniex.in", "password": "Password123!", "full_name": "D"})
    assert response.status_code == 400


def test_weak_password_rejected(client):
    assert client.post("/api/auth/register", json={
        "email": "weak@uniex.in", "password": "weak", "full_name": "W"
    }).status_code == 422


# ---------------------------------------------------------------------------
# OTP
# ---------------------------------------------------------------------------

def test_otp_is_not_returned_in_the_response(client, make_user):
    """The code used to come back in the response body, so anyone who knew an
    address could obtain that account's OTP."""
    user = make_user()
    response = client.post("/api/auth/otp/send", json={"email": user["email"]})
    assert response.status_code == 200
    assert "otp" not in response.json()
    assert not any(ch.isdigit() for ch in response.json()["message"] if ch not in "5")


def test_otp_send_does_not_enumerate_accounts(client, make_user):
    """Unknown addresses used to return 404 'No account found'."""
    user = make_user()
    known = client.post("/api/auth/otp/send", json={"email": user["email"]})
    unknown = client.post("/api/auth/otp/send", json={"email": "ghost@nowhere.in"})
    assert known.status_code == unknown.status_code == 200
    k_body = known.json()
    u_body = unknown.json()
    k_body.pop("dev_otp", None)
    u_body.pop("dev_otp", None)
    assert k_body == u_body


def test_otp_verifies_and_is_single_use(client, make_user, otp_capture):
    user = make_user()
    client.post("/api/auth/otp/send", json={"email": user["email"]})
    code = otp_capture[-1]
    assert client.post("/api/auth/otp/verify", json={
        "email": user["email"], "otp": code}).status_code == 200
    assert client.post("/api/auth/otp/verify", json={
        "email": user["email"], "otp": code}).status_code == 400


def test_otp_brute_force_is_capped(client, make_user, otp_capture):
    """A 6-digit code with unlimited attempts is guessable inside its window."""
    user = make_user()
    client.post("/api/auth/otp/send", json={"email": user["email"]})
    real = otp_capture[-1]

    wrong = [f"{n:06d}" for n in range(6) if f"{n:06d}" != real][:5]
    for code in wrong:
        client.post("/api/auth/otp/verify", json={"email": user["email"], "otp": code})

    # Even the CORRECT code is refused once the cap is reached.
    assert client.post("/api/auth/otp/verify", json={
        "email": user["email"], "otp": real}).status_code == 429


# ---------------------------------------------------------------------------
# Pricing authority
# ---------------------------------------------------------------------------

def test_client_cannot_dictate_the_price(client, make_user, seeded_rates):
    """POST /api/shipments used to persist client-supplied base_price,
    gst and total_price verbatim, so any shipment could be booked for zero."""
    user = make_user()
    response = client.post("/api/shipments", headers=user["headers"], json={
        "sender_name": "A", "receiver_name": "B",
        "receiver_country": "United Kingdom", "actual_weight": 5.0,
        "base_price": 0.0, "gst": 0.0, "total_price": 0.0,
        "payment_status": "paid",
        "sender_address_pending": True,
        "receiver_address_pending": True,
    })
    assert response.status_code == 201
    body = response.json()
    assert body["total_price"] > 0
    assert body["base_price"] > 0
    assert body["payment_status"] == "pending"


def test_unserviceable_destination_is_refused(client, make_user, seeded_rates):
    user = make_user()
    assert client.post("/api/shipments", headers=user["headers"], json={
        "sender_name": "A", "receiver_name": "B",
        "receiver_country": "Atlantis", "actual_weight": 5.0,
    }).status_code == 422


# ---------------------------------------------------------------------------
# Payments
# ---------------------------------------------------------------------------

def _book(client, user):
    res = client.post("/api/shipments", headers=user["headers"], json={
        "sender_name": "A", "receiver_name": "B",
        "receiver_country": "United Kingdom", "actual_weight": 5.0,
        "sender_address_pending": True,
        "receiver_address_pending": True,
    })
    assert res.status_code == 201, res.text
    return res.json()


def test_cannot_create_an_order_against_another_users_shipment(
        client, make_user, seeded_rates):
    alice, bob = make_user(), make_user()
    shipment = _book(client, alice)
    assert client.post("/api/payments/create-order", headers=bob["headers"],
                       json={"shipment_id": shipment["id"]}).status_code == 404


def test_cannot_mark_another_users_shipment_paid(client, make_user, seeded_rates):
    """With mock mode on and no ownership check, knowing an order id was
    enough to settle someone else's shipment."""
    alice, bob = make_user(), make_user()
    shipment = _book(client, alice)
    order = client.post("/api/payments/create-order", headers=alice["headers"],
                        json={"shipment_id": shipment["id"]}).json()

    assert client.post("/api/payments/verify", headers=bob["headers"], json={
        "razorpay_order_id": order["order_id"],
        "razorpay_payment_id": "forged", "razorpay_signature": "mock_signature_123",
    }).status_code == 404

    status = client.get("/api/payments/{0}".format(shipment["id"]),
                        headers=alice["headers"]).json()
    assert status["payment_status"] == "pending"


def test_order_amount_comes_from_the_server(client, make_user, seeded_rates):
    user = make_user()
    shipment = _book(client, user)
    order = client.post("/api/payments/create-order", headers=user["headers"],
                        json={"shipment_id": shipment["id"]}).json()
    assert order["amount"] == int(round(shipment["total_price"] * 100))


# ---------------------------------------------------------------------------
# Public tracking
# ---------------------------------------------------------------------------

def test_public_tracking_exposes_no_pii_or_pricing(client, make_user, seeded_rates):
    """The public endpoint used to return the full 45-field ShipmentOut:
    both parties' contact details, GPS, declared value, prices and payment ids."""
    user = make_user()
    res = client.post("/api/shipments", headers=user["headers"], json={
        "sender_name": "Rajesh Kumar", "sender_phone": "9876543210",
        "sender_email": "rajesh@example.com", "sender_address": "14 Marine Drive",
        "sender_city": "Mumbai", "sender_pincode": "400020",
        "receiver_name": "John Doe", "receiver_phone": "+14155552671",
        "receiver_address": "221B Baker Street", "receiver_city": "London",
        "receiver_pincode": "NW1 6XE",
        "receiver_country": "United Kingdom", "receiver_lat": 51.52,
        "actual_weight": 5.0, "declared_value": 85000,
    })
    assert res.status_code == 201, res.text
    shipment = res.json()

    response = client.get("/api/tracking/{0}".format(shipment["booking_number"]))
    assert response.status_code == 200
    body = json.dumps(response.json())

    for secret in ("9876543210", "14155552671", "rajesh@example.com",
                   "Marine Drive", "Baker Street", "John Doe", "85000", "51.52"):
        assert secret not in body, "leaked: " + secret
    for field in ("total_price", "base_price", "payment_id", "razorpay"):
        assert field not in body, "leaked field: " + field

    # ...but still useful
    assert response.json()["destination_city"] == "London"
    assert response.json()["receiver_name_masked"]


# ---------------------------------------------------------------------------
# Authorisation
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("method,path", [
    ("get", "/api/admin/shipments"),
    ("get", "/api/admin/users"),
    ("get", "/api/admin/stats"),
    ("get", "/api/operations/shipments"),
    ("patch", "/api/pricing/config"),
    ("get", "/api/kyc/admin/pending"),
    ("get", "/api/cash/transactions"),
])
def test_customer_is_denied_staff_endpoints(client, make_user, method, path):
    """No test previously asserted that a customer is DENIED anything."""
    user = make_user()
    call = getattr(client, method)
    response = call(path, headers=user["headers"], json={}) if method != "get" \
        else call(path, headers=user["headers"])
    assert response.status_code == 403, "{0} {1} -> {2}".format(
        method, path, response.status_code)


def test_unauthenticated_requests_are_rejected(client):
    for path in ("/api/shipments", "/api/auth/me", "/api/notifications"):
        assert client.get(path).status_code in (401, 403)


def test_unknown_role_is_rejected(client, make_user):
    """The role column is free text; any string used to be accepted."""
    admin = make_user(role="superadmin")
    victim = make_user()
    assert client.patch("/api/admin/users/{0}".format(victim["user_id"]),
                        headers=admin["headers"],
                        json={"role": "wizard"}).status_code == 422
