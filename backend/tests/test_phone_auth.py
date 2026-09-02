"""Phone-number sign-in: existing users only, never auto-create, no duplicates.

Covers the required logic:
  * Unregistered phone → Sign In → 404 ACCOUNT_NOT_FOUND (no OTP, no user).
  * Registered phone → Sign In → OTP → authentication.
  * Same phone cannot create duplicate accounts.
  * verify never auto-provisions a user.
"""
import uuid

from app.models.user import User


def _register(client, phone=None, email=None):
    email = email or f"pa_{uuid.uuid4().hex[:10]}@uniex.in"
    body = {"email": email, "password": "Password123!", "full_name": "Phone Auth"}
    if phone:
        body["phone"] = phone
    return client.post("/api/auth/register", json=body), email


def test_signin_unknown_phone_returns_account_not_found(client, db):
    phone = "9810000001"
    r = client.post("/api/auth/phone/otp/send", json={"phone": phone})
    assert r.status_code == 404, r.text
    assert "create an account" in r.json()["detail"].lower()
    # No user was created as a side effect.
    assert db.query(User).filter(User.phone == phone).first() is None


def test_registered_phone_full_signin_flow(client):
    phone = "9810000002"
    reg, _ = _register(client, phone=phone)
    assert reg.status_code == 201, reg.text

    # Sign in → OTP sent (dev_otp returned in non-prod test env).
    send = client.post("/api/auth/phone/otp/send", json={"phone": phone})
    assert send.status_code == 200, send.text
    dev_otp = send.json().get("dev_otp")
    assert dev_otp, "dev_otp should be present outside production"

    # Verify → authenticated session.
    verify = client.post(
        "/api/auth/phone/otp/verify", json={"phone": phone, "otp": dev_otp}
    )
    assert verify.status_code == 200, verify.text
    assert verify.json().get("access_token")


def test_register_rejects_duplicate_phone(client):
    phone = "9810000003"
    first, _ = _register(client, phone=phone)
    assert first.status_code == 201, first.text
    second, _ = _register(client, phone=phone)  # different email, same phone
    assert second.status_code == 400, second.text
    assert "already registered" in second.json()["detail"].lower()


def test_verify_never_autocreates_a_user(client, db):
    phone = "9810000004"
    before = db.query(User).filter(User.phone == phone).count()
    # No OTP was ever issued for this number, and there is no account.
    r = client.post("/api/auth/phone/otp/verify", json={"phone": phone, "otp": "123456"})
    assert r.status_code in (400, 404), r.text
    after = db.query(User).filter(User.phone == phone).count()
    assert after == before  # nothing provisioned


def test_phone_is_normalized_so_signin_matches_registration(client):
    # Register with a +91-prefixed number; sign-in with the bare 10 digits must
    # still resolve to the same account.
    reg, _ = _register(client, phone="+91 98100 00005")
    assert reg.status_code == 201, reg.text
    send = client.post("/api/auth/phone/otp/send", json={"phone": "9810000005"})
    assert send.status_code == 200, send.text
