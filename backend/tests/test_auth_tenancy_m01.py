"""Module M01: Auth & Tenancy Integration Tests.

Validates:
1. Tenant context propagation via X-Tenant-ID and X-Tenant-Slug.
2. Phone login with Dev-OTP delivery in dev/test environment.
3. Twilio SMS fallback mechanism in notification service.
4. Token refresh and rotation.
"""
from unittest.mock import patch
import pytest
from app.models.tenant import Tenant
from app.models.user import User
from app.services.notification_service import send_sms


def test_tenant_context_propagation_header(client, db):
    """Scenario: Tenant context propagation
    Given a user accessing customer-frontend with X-Tenant-ID
    When the app initializes API client
    Then X-Tenant-ID header is automatically attached and resolved on the backend.
    """
    tenant = db.query(Tenant).filter(Tenant.id == 99).first()
    if not tenant:
        tenant = Tenant(
            id=99,
            company_name="Acme Logistics",
            slug="acme",
            status="active",
            is_active=True,
        )
        db.add(tenant)
        db.commit()

    # 1. Access with X-Tenant-ID
    res = client.get("/api/tenant/public/config", headers={"X-Tenant-ID": "99"})
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["tenant_id"] == 99
    assert data["company_name"] == "Acme Logistics"

    # 2. Access with X-Tenant-Slug
    res_slug = client.get("/api/tenant/public/config", headers={"x-tenant-slug": "acme"})
    assert res_slug.status_code == 200, res_slug.text
    assert res_slug.json()["tenant_id"] == 99


def test_phone_login_with_dev_otp(client, db):
    """Customer and admin login with phone number and Dev-OTP."""
    phone = "9876543210"
    user = db.query(User).filter(User.phone == phone).first()
    if not user:
        user = User(
            email="phone_user_m01@uniex.in",
            hashed_password="dummy_password_hash",
            full_name="Phone User M01",
            phone=phone,
            role="customer",
            is_active=True,
            is_verified=True,
            tenant_id=1,
        )
        db.add(user)
        db.commit()

    # Request Phone OTP
    res_send = client.post("/api/auth/phone/otp/send", json={"phone": phone})
    assert res_send.status_code == 200, res_send.text
    data_send = res_send.json()
    dev_otp = data_send.get("dev_otp")
    assert dev_otp is not None, "Dev-OTP must be present in development environment"
    assert len(dev_otp) == 6

    # Verify Phone OTP
    res_verify = client.post("/api/auth/phone/otp/verify", json={"phone": phone, "otp": dev_otp})
    assert res_verify.status_code == 200, res_verify.text
    tokens = res_verify.json()
    assert "access_token" in tokens
    assert "refresh_token" in tokens
    assert tokens["phone"] == phone


def test_jwt_token_refresh_flow(client, db):
    """Auto-refresh JWT tokens via /api/auth/refresh."""
    phone = "9876543211"
    user = db.query(User).filter(User.phone == phone).first()
    if not user:
        user = User(
            email="refresh_user_m01@uniex.in",
            hashed_password="dummy_password_hash",
            full_name="Refresh User M01",
            phone=phone,
            role="customer",
            is_active=True,
            is_verified=True,
            tenant_id=1,
        )
        db.add(user)
        db.commit()

    # Login to obtain initial tokens
    client.post("/api/auth/phone/otp/send", json={"phone": phone})
    send_res = client.post("/api/auth/phone/otp/send", json={"phone": phone})
    otp = send_res.json()["dev_otp"]
    login_res = client.post("/api/auth/phone/otp/verify", json={"phone": phone, "otp": otp})
    assert login_res.status_code == 200
    initial_refresh = login_res.json()["refresh_token"]

    # Refresh token exchange
    refresh_res = client.post("/api/auth/refresh", json={"refresh_token": initial_refresh})
    assert refresh_res.status_code == 200, refresh_res.text
    refreshed = refresh_res.json()
    assert "access_token" in refreshed
    assert "refresh_token" in refreshed
    assert refreshed["refresh_token"] != initial_refresh


def test_twilio_sms_fallback():
    """Verify send_sms falls back to Twilio when 2Factor is not configured or fails."""
    # Scenario: 2Factor fails, Twilio succeeds
    mock_2fa_fail = {"success": False, "status": "FAILED", "error": "2Factor gateway timeout"}
    mock_twilio_success = {"success": True, "status": "SENT", "channel": "sms", "message_id": "SM12345"}

    with patch("app.services.notification_service.send_twofactor_sms", return_value=mock_2fa_fail), \
         patch("app.services.notification_service.send_twilio_sms", return_value=mock_twilio_success):
        result = send_sms("+919876543210", "Test OTP message", otp_code="123456")
        assert result["success"] is True
        assert result["message_id"] == "SM12345"


def test_admin_2fa_totp_enforcement_and_verification(client, db):
    """Scenario: Admin 2FA TOTP enforcement
    Given an administrator with 2FA TOTP enabled on their account
    When they submit their email and password
    Then the system requires a 2FA challenge (mfa_required=True, mfa_method='totp')
    And completing the challenge with a valid TOTP code grants access tokens.
    """
    import pyotp
    from app.core.security import get_password_hash
    from app.core.crypto import encrypt_secret

    email = "admin_mfa_test@uniex.in"
    password = "AdminSecurePassword@123"
    totp_secret = pyotp.random_base32()

    user = db.query(User).filter(User.email == email).first()
    if not user:
        user = User(
            email=email,
            hashed_password=get_password_hash(password),
            full_name="Admin MFA Tester",
            role="admin",
            is_active=True,
            is_verified=True,
            tenant_id=1,
            mfa_enabled=True,
            mfa_secret=encrypt_secret(totp_secret),
        )
        db.add(user)
        db.commit()
    else:
        user.hashed_password = get_password_hash(password)
        user.mfa_enabled = True
        user.mfa_secret = encrypt_secret(totp_secret)
        db.commit()

    # Step 1: Login with password - must intercept and require 2FA
    login_res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert login_res.status_code == 200, login_res.text
    login_data = login_res.json()
    assert login_data["access_token"] is None
    assert login_data["mfa_required"] is True
    assert login_data["mfa_method"] == "totp"
    assert login_data["mfa_token"] is not None

    mfa_token = login_data["mfa_token"]

    # Step 2: Invalid TOTP code must fail
    invalid_res = client.post(
        "/api/auth/mfa/complete-login",
        json={"mfa_token": mfa_token, "totp_code": "000000"},
    )
    assert invalid_res.status_code == 400

    # Step 3: Valid TOTP code from authenticator app succeeds
    valid_totp = pyotp.TOTP(totp_secret).now()
    complete_res = client.post(
        "/api/auth/mfa/complete-login",
        json={"mfa_token": mfa_token, "totp_code": valid_totp},
    )
    assert complete_res.status_code == 200, complete_res.text
    auth_data = complete_res.json()
    assert auth_data["access_token"] is not None
    assert auth_data["refresh_token"] is not None
    assert auth_data["role"] == "admin"
    assert auth_data["email"] == email

