"""Test suite for Google OAuth2 authentication across portal, admin, and superadmin apps."""
import urllib.parse
from unittest.mock import patch, MagicMock

import pytest

from app.core.config import settings
from app.models.tenant import Tenant
from app.models.user import User
from app.core.security import decode_access_token, get_password_hash


def test_google_status_endpoint(client, monkeypatch):
    """GET /api/auth/google/status reports enabled/disabled accurately."""
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "")
    res = client.get("/api/auth/google/status")
    assert res.status_code == 200
    assert res.json() == {"enabled": False, "client_id": None}

    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-secret")
    res = client.get("/api/auth/google/status")
    assert res.status_code == 200
    assert res.json() == {
        "enabled": True,
        "client_id": "test-client-id.apps.googleusercontent.com",
    }


def test_google_login_redirect_construction(client, monkeypatch):
    """GET /api/auth/google/login constructs consent URL with client_id, scope, and signed state."""
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-secret")

    res = client.get(
        "/api/auth/google/login?tenant_id=1&app=portal&origin=http://localhost:3000",
        follow_redirects=False,
    )
    assert res.status_code in (302, 307)
    location = res.headers["location"]
    assert location.startswith("https://accounts.google.com/o/oauth2/v2/auth?")

    parsed = urllib.parse.urlparse(location)
    params = urllib.parse.parse_qs(parsed.query)

    assert params["client_id"] == ["test-client-id.apps.googleusercontent.com"]
    assert "openid email profile" in params["scope"][0]
    assert "state" in params


def test_google_callback_portal_auto_creates_customer(db, client, monkeypatch):
    """Google OAuth callback auto-creates customer account with is_verified=True and returns JWT in URL fragment."""
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-secret")

    # Ensure tenant exists
    tenant = db.query(Tenant).filter(Tenant.id == 1).first()
    if not tenant:
        db.add(Tenant(id=1, company_name="UniEx", slug="uniex", status="active", is_active=True))
        db.commit()

    from app.api.auth_google import _make_state
    state = _make_state(1, "portal", "testnonce", origin="http://localhost:3000")

    mock_tokens = {"access_token": "mock-google-access-token"}
    mock_google_user = {
        "email": "newcustomer@gmail.com",
        "email_verified": True,
        "name": "Jane Customer",
        "given_name": "Jane",
        "family_name": "Customer",
    }

    with patch("app.api.auth_google._exchange_code", return_value=mock_tokens), \
         patch("app.api.auth_google._get_google_user", return_value=mock_google_user):

        client.cookies.set("uniex_oauth_state", "testnonce", path="/api/auth/google")
        res = client.get(f"/api/auth/google/callback?code=valid-code&state={state}", follow_redirects=False)

        assert res.status_code in (302, 307)
        location = res.headers["location"]
        assert location.startswith("http://localhost:3000/auth/sso-callback?provider=google")
        assert "token" not in location and "#" not in location
        cookies = res.headers.get_list("set-cookie")
        assert any(c.startswith("uniex_portal_at=") and "HttpOnly" in c for c in cookies)
        assert any(c.startswith("uniex_portal_rt=") and "Path=/api/auth" in c for c in cookies)

        # Verify user in database
        user = db.query(User).filter(User.email == "newcustomer@gmail.com").first()
        assert user is not None
        assert user.role == "customer"
        assert user.is_verified is True
        assert user.full_name == "Jane Customer"


def test_google_callback_admin_existing_staff(db, client, monkeypatch):
    """Google OAuth callback for admin app succeeds for an existing staff member."""
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-secret")

    # Create staff user
    staff = db.query(User).filter(User.email == "ops.staff@uniex.in").first()
    if not staff:
        staff = User(
            email="ops.staff@uniex.in",
            hashed_password=get_password_hash("StaffPass123!"),
            full_name="Ops Staff",
            role="operations",
            is_active=True,
            is_verified=True,
            tenant_id=1,
        )
        db.add(staff)
        db.commit()

    from app.api.auth_google import _make_state
    state = _make_state(1, "admin", "testnonce", origin="http://localhost:3001")

    mock_tokens = {"access_token": "mock-google-access-token"}
    mock_google_user = {
        "email": "ops.staff@uniex.in",
        "email_verified": True,
        "name": "Ops Staff",
    }

    with patch("app.api.auth_google._exchange_code", return_value=mock_tokens), \
         patch("app.api.auth_google._get_google_user", return_value=mock_google_user):

        client.cookies.set("uniex_oauth_state", "testnonce", path="/api/auth/google")
        res = client.get(f"/api/auth/google/callback?code=valid-code&state={state}", follow_redirects=False)

        assert res.status_code in (302, 307)
        location = res.headers["location"]
        assert location.startswith("http://localhost:3001/auth/sso-callback?provider=google")
        assert "token" not in location and "#" not in location


def test_google_callback_admin_rejects_non_staff(db, client, monkeypatch):
    """Admin app rejects customer accounts trying to log in via Google with 403."""
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-secret")

    # Customer user exists
    cust = db.query(User).filter(User.email == "justacustomer@gmail.com").first()
    if not cust:
        cust = User(
            email="justacustomer@gmail.com",
            hashed_password=get_password_hash("CustPass123!"),
            full_name="Just Customer",
            role="customer",
            is_active=True,
            is_verified=True,
            tenant_id=1,
        )
        db.add(cust)
        db.commit()

    from app.api.auth_google import _make_state
    state = _make_state(1, "admin", "testnonce", origin="http://localhost:3001")

    mock_tokens = {"access_token": "mock-google-access-token"}
    mock_google_user = {
        "email": "justacustomer@gmail.com",
        "email_verified": True,
        "name": "Just Customer",
    }

    with patch("app.api.auth_google._exchange_code", return_value=mock_tokens), \
         patch("app.api.auth_google._get_google_user", return_value=mock_google_user):

        client.cookies.set("uniex_oauth_state", "testnonce", path="/api/auth/google")
        res = client.get(f"/api/auth/google/callback?code=valid-code&state={state}", follow_redirects=False)

        assert res.status_code in (302, 307)
        location = res.headers["location"]
        assert "error=" in location
        assert "staff" in location.lower()


def test_google_callback_superadmin_strict_role(db, client, monkeypatch):
    """Superadmin app requires role='superadmin' and accepts accounts with tenant_id=None."""
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-secret")

    # Superadmin user with tenant_id=None
    sa = db.query(User).filter(User.email == "real.sa@uniex.in").first()
    if not sa:
        sa = User(
            email="real.sa@uniex.in",
            hashed_password=get_password_hash("SuperAdmin123!"),
            full_name="Super Admin",
            role="superadmin",
            is_active=True,
            is_verified=True,
            tenant_id=None,
        )
        db.add(sa)
        db.commit()

    from app.api.auth_google import _make_state
    state = _make_state(1, "superadmin", "testnonce", origin="http://localhost:3002")

    mock_tokens = {"access_token": "mock-google-access-token"}
    mock_google_user = {
        "email": "real.sa@uniex.in",
        "email_verified": True,
        "name": "Super Admin",
    }

    with patch("app.api.auth_google._exchange_code", return_value=mock_tokens), \
         patch("app.api.auth_google._get_google_user", return_value=mock_google_user):

        client.cookies.set("uniex_oauth_state", "testnonce", path="/api/auth/google")
        res = client.get(f"/api/auth/google/callback?code=valid-code&state={state}", follow_redirects=False)

        assert res.status_code in (302, 307)
        location = res.headers["location"]
        assert location.startswith("http://localhost:3002/auth/sso-callback?provider=google")
        assert "token" not in location and "#" not in location


def test_google_verify_id_token_endpoint(db, client, monkeypatch):
    """POST /api/auth/google/verify verifies ID token and issues token response."""
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-secret")

    mock_tokeninfo = {
        "aud": "test-client-id.apps.googleusercontent.com",
        "email": "idtokencust@gmail.com",
        "email_verified": "true",
        "name": "ID Token Customer",
        "sub": "google-user-12345",
    }

    mock_response = MagicMock()
    mock_response.is_success = True
    mock_response.json.return_value = mock_tokeninfo

    with patch("httpx.get", return_value=mock_response):
        res = client.post(
            "/api/auth/google/verify",
            json={
                "credential": "mock-raw-google-id-token",
                "app": "portal",
                "tenant_id": 1,
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert data["access_token"] is not None
        assert data["email"] == "idtokencust@gmail.com"
        assert data["role"] == "customer"

        payload = decode_access_token(data["access_token"])
        assert payload is not None
        assert payload["email"] == "idtokencust@gmail.com"


def test_google_callback_csrf_state_tampering(client, monkeypatch):
    """Tampering with OAuth state signature is rejected with error redirect."""
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-secret")

    res = client.get("/api/auth/google/callback?code=code&state=tampered:state:123", follow_redirects=False)
    assert res.status_code in (302, 307)
    assert "error=" in res.headers["location"]
