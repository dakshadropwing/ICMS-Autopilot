"""Passwordless customer sign-up and sign-in: the emailed code is the credential."""
import uuid

from app.models.user import User


def _email():
    return f"pw_{uuid.uuid4().hex[:10]}@uniex.in"


def test_passwordless_register_requires_code_even_in_dev(client, db):
    email = _email()
    r = client.post("/api/auth/register", json={"email": email, "full_name": "No Pass"})
    assert r.status_code == 201, r.text
    body = r.json()
    # No session until the code is entered, whatever the environment.
    assert body["access_token"] is None
    assert body["mfa_required"] is True and body["mfa_token"]
    user = db.query(User).filter(User.email == email).first()
    assert user is not None and user.is_verified is False

    bad = client.post("/api/auth/login-otp/complete", json={"mfa_token": body["mfa_token"], "otp": "000000"})
    assert bad.status_code == 400

    ok = client.post("/api/auth/login-otp/complete", json={"mfa_token": body["mfa_token"], "otp": body["dev_otp"]})
    assert ok.status_code == 200, ok.text
    assert ok.json()["access_token"]
    db.refresh(user)
    assert user.is_verified is True


def test_passwordless_account_cannot_password_login(client):
    email = _email()
    assert client.post("/api/auth/register", json={"email": email}).status_code == 201
    for guess in ("", "password", "Password123!"):
        r = client.post("/api/auth/login", json={"email": email, "password": guess})
        assert r.status_code in (400, 401, 422), r.text


def test_email_code_sign_in_for_existing_customer(client):
    email = _email()
    assert client.post("/api/auth/register", json={"email": email, "password": "Password123!"}).status_code == 201
    req = client.post("/api/auth/login-otp/request", json={"email": email})
    assert req.status_code == 200, req.text
    j = req.json()
    done = client.post("/api/auth/login-otp/complete", json={"mfa_token": j["mfa_token"], "otp": j["dev_otp"]})
    assert done.status_code == 200, done.text
    assert done.json()["email"] == email and done.json()["access_token"]


def test_email_code_request_does_not_reveal_unknown_accounts(client):
    known = _email()
    client.post("/api/auth/register", json={"email": known})
    a = client.post("/api/auth/login-otp/request", json={"email": known})
    b = client.post("/api/auth/login-otp/request", json={"email": _email()})
    assert a.status_code == b.status_code == 200
    assert set(a.json()) == set(b.json())
    assert a.json()["message"] == b.json()["message"]
    # An unknown address gets a challenge that can never be completed.
    r = client.post("/api/auth/login-otp/complete", json={"mfa_token": b.json()["mfa_token"], "otp": "123456"})
    assert r.status_code == 400


def test_email_code_sign_in_is_customer_only(client, db):
    email = _email()
    client.post("/api/auth/register", json={"email": email, "password": "Password123!"})
    u = db.query(User).filter(User.email == email).first()
    u.role = "admin"
    db.commit()
    r = client.post("/api/auth/login-otp/request", json={"email": email})
    assert r.status_code == 200 and not r.json().get("dev_otp")
