"""superadmin-backend reads the monolith's httpOnly session cookie, with CSRF and explicit-origin CORS."""
import pytest

from app.core import auth_cookies
from app.core.config import Settings, settings
from conftest import mint_token

ORIGIN = "http://localhost:3002"
URL = "/api/superadmin/tenants"


def _cookie_client(client, role="superadmin", sub="1", tenant_id=None):
    client.cookies.set("uniex_super-admin_at", mint_token(sub=sub, role=role, tenant_id=tenant_id))
    return client


def _h(origin=ORIGIN, csrf=None, app="super-admin"):
    h = {"Origin": origin}
    if app:
        h["X-UniEx-App"] = app
    if csrf:
        h["X-CSRF-Token"] = csrf
    return h


def test_cookie_session_authenticates_safe_requests(client):
    _cookie_client(client)
    assert client.get(URL, headers=_h()).status_code == 200


def test_cookie_is_ignored_without_the_app_header_or_for_another_app(client):
    _cookie_client(client)
    assert client.get(URL, headers={"Origin": ORIGIN}).status_code == 401
    assert client.get(URL, headers=_h(app="admin")).status_code == 401


def test_bearer_header_still_works(client):
    from conftest import sa_headers
    assert client.get(URL, headers=sa_headers()).status_code == 200


def test_cookie_session_does_not_bypass_role_checks(client):
    _cookie_client(client, role="admin", sub="99", tenant_id=1)
    assert client.get(URL, headers=_h()).status_code == 403


def test_invalid_cookie_is_rejected(client):
    client.cookies.set("uniex_super-admin_at", "garbage")
    assert client.get(URL, headers=_h()).status_code == 401


def test_state_changing_cookie_request_needs_origin_and_csrf(client):
    _cookie_client(client, sub="7")
    good = auth_cookies.issue_csrf_token("super-admin", 7)
    other_user = auth_cookies.issue_csrf_token("super-admin", 8)
    other_app = auth_cookies.issue_csrf_token("admin", 7)

    assert client.post(URL, json={}, headers=_h()).status_code == 403
    assert client.post(URL, json={}, headers=_h(csrf=other_user)).status_code == 403
    assert client.post(URL, json={}, headers=_h(csrf=other_app)).status_code == 403
    assert client.post(URL, json={}, headers=_h(origin="https://evil.example.test", csrf=good)).status_code == 403
    assert client.post(URL, json={}, headers={"X-UniEx-App": "super-admin", "X-CSRF-Token": good}).status_code == 403
    # Passes authentication/CSRF: the empty body is then rejected by validation, not by the guard.
    assert client.post(URL, json={}, headers=_h(csrf=good)).status_code == 422


def test_bearer_requests_are_not_csrf_checked(client):
    from conftest import sa_headers
    assert client.post(URL, json={}, headers=sa_headers()).status_code == 422


def test_monolith_issued_csrf_token_format_is_accepted():
    # Same derivation as backend/app/core/auth_cookies.py (shared JWT secret).
    assert auth_cookies.verify_csrf_token(auth_cookies.issue_csrf_token("super-admin", 3), "super-admin", 3)
    assert not auth_cookies.verify_csrf_token("v1.1.bad", "super-admin", 3)


def _preflight(client, origin):
    return client.options(URL, headers={"Origin": origin, "Access-Control-Request-Method": "POST",
                                        "Access-Control-Request-Headers": "x-uniex-app,x-csrf-token"})


def test_cors_is_explicit_and_credentialed(client):
    ok = _preflight(client, ORIGIN)
    assert ok.headers["access-control-allow-origin"] == ORIGIN
    assert ok.headers["access-control-allow-credentials"] == "true"
    assert _preflight(client, "https://superadmins.santhoshv.xyz").headers["access-control-allow-origin"]
    for evil in ("https://evil.example.test", "https://random.santhoshv.xyz", "http://localhost.evil.test"):
        assert "access-control-allow-origin" not in _preflight(client, evil).headers, evil
    assert "*" not in settings.get_allowed_origins()


def test_production_origins_are_https_only():
    prod = Settings(ENV="production", JWT_SECRET="x" * 48, INTERNAL_SERVICE_SECRET="y" * 40, ENCRYPTION_KEY="k" * 44,
                    DATABASE_URL="postgresql://u:strongpass@db/x")
    assert prod.get_allowed_origins() and not [o for o in prod.get_allowed_origins() if o.startswith("http://")]


class _WS:
    def __init__(self, query=None, origin=None, cookies=None):
        self.query_params, self.headers, self.cookies = query or {}, ({"origin": origin} if origin else {}), cookies or {}


def test_websocket_cookie_auth(monkeypatch):
    cookies = {"uniex_super-admin_at": "jwt"}
    assert auth_cookies.websocket_token(_WS({"app": "super-admin"}, ORIGIN, cookies)) == "jwt"
    assert auth_cookies.websocket_token(_WS({"app": "super-admin"}, "https://evil.example.test", cookies)) is None
    assert auth_cookies.websocket_token(_WS({"app": "super-admin"}, None, cookies)) is None
    assert auth_cookies.websocket_token(_WS({}, ORIGIN, cookies)) is None
    assert auth_cookies.websocket_token(_WS({}, None, {}), "legacy") == "legacy"
    monkeypatch.setattr(settings, "AUTH_LEGACY_TOKEN_BODY", False)
    assert auth_cookies.websocket_token(_WS({}, None, {}), "legacy") is None
