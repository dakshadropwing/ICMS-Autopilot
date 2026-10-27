"""Cookie-based browser authentication: issuance/clearing, refresh, logout, CSRF, CORS, isolation, SSO."""
import time

import pytest

from app.core import auth_cookies
from app.core.config import Settings, settings

ORIGIN = "http://localhost:3000"
ADMIN_ORIGIN = "http://localhost:3001"


def _hdr(app="portal", origin=ORIGIN, csrf=None):
    h = {"X-UniEx-App": app, "Origin": origin}
    if csrf:
        h["X-CSRF-Token"] = csrf
    return h


def _login(client, user, app="portal", origin=ORIGIN):
    res = client.post("/api/auth/login", json={"email": user["email"], "password": user["password"]},
                      headers=_hdr(app, origin))
    assert res.status_code == 200, res.text
    return res


def _cookie_lines(res):
    return res.headers.get_list("set-cookie")


# ── issuance ────────────────────────────────────────────────────────────────

def test_login_sets_httponly_cookies_and_keeps_tokens_out_of_body(client, make_user):
    user = make_user()
    res = _login(client, user)
    body = res.json()
    assert body["access_token"] is None and body["refresh_token"] is None
    assert body["csrf_token"] and body["email"] == user["email"]

    lines = _cookie_lines(res)
    access = next(c for c in lines if c.startswith("uniex_portal_at="))
    refresh = next(c for c in lines if c.startswith("uniex_portal_rt="))
    for line in (access, refresh):
        assert "HttpOnly" in line and "SameSite=lax" in line
    assert "Path=/;" in access + ";" and f"Max-Age={settings.JWT_EXPIRE_MINUTES * 60}" in access
    assert "Path=/api/auth" in refresh and f"Max-Age={settings.REFRESH_TOKEN_DAYS * 86400}" in refresh


def test_secure_flag_and_domain_follow_settings(client, make_user, monkeypatch):
    user = make_user()
    monkeypatch.setattr(settings, "AUTH_COOKIE_SECURE", True)
    monkeypatch.setattr(settings, "AUTH_COOKIE_DOMAIN", ".example.test")
    lines = _cookie_lines(_login(client, user))
    assert all("Secure" in c and "Domain=.example.test" in c for c in lines if c.startswith("uniex_"))


def test_legacy_client_without_app_header_still_gets_body_tokens(client, make_user):
    user = make_user()
    res = client.post("/api/auth/login", json={"email": user["email"], "password": user["password"]})
    assert res.json()["access_token"] and res.json()["refresh_token"]
    assert not [c for c in _cookie_lines(res) if c.startswith("uniex_")]


def test_legacy_body_tokens_can_be_switched_off(client, make_user, monkeypatch):
    user = make_user()
    monkeypatch.setattr(settings, "AUTH_LEGACY_TOKEN_BODY", False)
    res = client.post("/api/auth/login", json={"email": user["email"], "password": user["password"]})
    assert res.status_code == 400 and "access_token" not in res.text
    assert _login(client, user).status_code == 200  # cookie clients are unaffected


def test_cookie_auth_can_be_disabled(client, make_user, monkeypatch):
    user = make_user()
    monkeypatch.setattr(settings, "AUTH_COOKIES_ENABLED", False)
    res = _login(client, user)
    assert res.json()["access_token"] and not [c for c in _cookie_lines(res) if c.startswith("uniex_")]


# ── session validation and role/tenant isolation ───────────────────────────

def test_session_endpoint_restores_cookie_session(client, make_user):
    user = make_user()
    _login(client, user)
    res = client.get("/api/auth/session", headers=_hdr())
    assert res.status_code == 200
    assert res.json()["user"]["email"] == user["email"] and res.json()["csrf_token"]
    assert client.get("/api/auth/me", headers=_hdr()).status_code == 200


def test_unauthenticated_and_garbage_cookie_are_rejected(client):
    assert client.get("/api/auth/session", headers=_hdr()).status_code == 401
    client.cookies.set("uniex_portal_at", "not-a-jwt")
    assert client.get("/api/auth/session", headers=_hdr()).status_code == 401


def test_cookies_are_per_app_and_need_the_app_header(client, make_user):
    user = make_user()
    _login(client, user, app="portal")
    assert client.get("/api/auth/me", headers=_hdr("admin", ADMIN_ORIGIN)).status_code == 401
    assert client.get("/api/auth/me", headers={"Origin": ORIGIN}).status_code == 401  # cookie ignored without header
    assert client.get("/api/auth/me", headers=_hdr("portal")).status_code == 200


def test_role_checks_still_apply_to_cookie_sessions(client, make_user):
    customer = make_user()
    _login(client, customer)
    assert client.get("/api/admin/users", headers=_hdr()).status_code == 403


def test_tenant_header_cannot_widen_a_cookie_session(client, make_user):
    customer = make_user()
    _login(client, customer)
    spoof = {**_hdr(), "X-Tenant-ID": "999999", "X-Tenant-Slug": "someone-else"}
    assert client.get("/api/auth/me", headers=spoof).json()["email"] == customer["email"]
    assert client.get("/api/admin/users", headers=spoof).status_code == 403  # still a customer, whatever the header


# ── CSRF ────────────────────────────────────────────────────────────────────

def test_state_changing_cookie_request_needs_csrf_token_and_trusted_origin(client, make_user):
    user = make_user()
    csrf = _login(client, user).json()["csrf_token"]
    url = "/api/auth/sessions/revoke-others"

    assert client.post(url, headers=_hdr()).status_code == 403                                  # no token
    assert client.post(url, headers=_hdr(csrf="v1.9999999999.forged")).status_code == 403       # forged token
    assert client.post(url, headers=_hdr(origin="https://evil.example.test", csrf=csrf)).status_code == 403
    no_origin = {"X-UniEx-App": "portal", "X-CSRF-Token": csrf}
    assert client.post(url, headers=no_origin).status_code == 403                               # no Origin/Referer
    assert client.post(url, headers=_hdr(csrf=csrf)).status_code == 200                         # valid
    referer_only = {"X-UniEx-App": "portal", "X-CSRF-Token": csrf, "Referer": ORIGIN + "/dashboard"}
    assert client.post(url, headers=referer_only).status_code == 200


def test_csrf_token_is_bound_to_user_and_app(client, make_user):
    a, b = make_user(), make_user()
    csrf_a = _login(client, a).json()["csrf_token"]
    client.cookies.clear()
    _login(client, b)
    assert client.post("/api/auth/sessions/revoke-others", headers=_hdr(csrf=csrf_a)).status_code == 403
    assert auth_cookies.verify_csrf_token(csrf_a, "portal", 1) is False


def test_csrf_token_expiry():
    token = auth_cookies.issue_csrf_token("portal", 7, now=1000)
    assert auth_cookies.verify_csrf_token(token, "portal", 7, now=1001)
    assert not auth_cookies.verify_csrf_token(token, "admin", 7, now=1001)
    assert not auth_cookies.verify_csrf_token(token, "portal", 8, now=1001)
    assert not auth_cookies.verify_csrf_token(token, "portal", 7, now=1000 + settings.REFRESH_TOKEN_DAYS * 86400 + 1)


def test_safe_methods_and_bearer_clients_are_not_csrf_checked(client, make_user):
    user = make_user()
    assert client.get("/api/auth/me", headers=user["headers"]).status_code == 200
    assert client.post("/api/auth/sessions/revoke-others", headers=user["headers"]).status_code == 200
    _login(client, user)
    assert client.get("/api/auth/session", headers=_hdr()).status_code == 200  # GET: no CSRF token needed


# ── refresh ─────────────────────────────────────────────────────────────────

def test_refresh_rotates_cookies_and_detects_reuse(client, make_user):
    user = make_user()
    _login(client, user)
    old_refresh = client.cookies.get("uniex_portal_rt", path="/api/auth")
    res = client.post("/api/auth/refresh", headers=_hdr())
    assert res.status_code == 200
    body = res.json()
    assert body["access_token"] is None and body["refresh_token"] is None and body["csrf_token"]
    new_refresh = client.cookies.get("uniex_portal_rt", path="/api/auth")
    assert new_refresh and new_refresh != old_refresh
    assert client.get("/api/auth/me", headers=_hdr()).status_code == 200

    # Replaying the old refresh cookie: whole family revoked, cookies cleared.
    client.cookies.set("uniex_portal_rt", old_refresh, path="/api/auth")
    replay = client.post("/api/auth/refresh", headers=_hdr())
    assert replay.status_code == 401
    cleared = _cookie_lines(replay)
    assert any(c.startswith("uniex_portal_rt=") and "Max-Age=0" in c for c in cleared)
    assert any(c.startswith("uniex_portal_at=") and "Max-Age=0" in c for c in cleared)


def test_refresh_requires_trusted_origin_and_a_cookie(client, make_user):
    user = make_user()
    _login(client, user)
    assert client.post("/api/auth/refresh", headers=_hdr(origin="https://evil.example.test")).status_code == 403
    assert client.post("/api/auth/refresh", headers={"X-UniEx-App": "portal"}).status_code == 403
    client.cookies.clear()
    assert client.post("/api/auth/refresh", headers=_hdr()).status_code == 401


def test_legacy_refresh_with_body_token_still_works(client, make_user):
    user = make_user()
    res = client.post("/api/auth/refresh", json={"refresh_token": user["refresh_token"]})
    assert res.status_code == 200 and res.json()["access_token"] and res.json()["refresh_token"]


# ── logout ──────────────────────────────────────────────────────────────────

def test_logout_revokes_session_and_clears_cookies(client, make_user):
    user = make_user()
    _login(client, user)
    res = client.post("/api/auth/logout", headers=_hdr())
    assert res.status_code == 204
    lines = _cookie_lines(res)
    assert any(c.startswith("uniex_portal_at=") and "Max-Age=0" in c for c in lines)
    assert any(c.startswith("uniex_portal_rt=") and "Max-Age=0" in c for c in lines)
    assert client.get("/api/auth/session", headers=_hdr()).status_code == 401


def test_logout_from_untrusted_origin_is_refused(client, make_user):
    user = make_user()
    _login(client, user)
    assert client.post("/api/auth/logout", headers=_hdr(origin="https://evil.example.test")).status_code == 403
    assert client.get("/api/auth/session", headers=_hdr()).status_code == 200


def test_logout_all_clears_cookies(client, make_user):
    user = make_user()
    csrf = _login(client, user).json()["csrf_token"]
    assert client.post("/api/auth/logout-all", headers=_hdr()).status_code == 403
    res = client.post("/api/auth/logout-all", headers=_hdr(csrf=csrf))
    assert res.status_code == 204 and any("Max-Age=0" in c for c in _cookie_lines(res))
    assert client.get("/api/auth/session", headers=_hdr()).status_code == 401


# ── CORS ────────────────────────────────────────────────────────────────────

def _preflight(client, origin):
    return client.options("/api/auth/login", headers={
        "Origin": origin, "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "x-uniex-app,x-csrf-token,content-type",
    })


def test_cors_allows_only_explicit_origins_with_credentials(client):
    ok = _preflight(client, ORIGIN)
    assert ok.headers["access-control-allow-origin"] == ORIGIN
    assert ok.headers["access-control-allow-credentials"] == "true"
    assert "x-csrf-token" in ok.headers["access-control-allow-headers"].lower()
    for evil in ("https://evil.example.test", "https://random.santhoshv.xyz", "http://localhost.evil.test"):
        res = _preflight(client, evil)
        assert "access-control-allow-origin" not in res.headers, evil
    assert "*" not in ok.headers.get("access-control-allow-origin", "")
    assert settings.get_allowed_origins() and "*" not in settings.get_allowed_origins()


def test_live_hosts_are_explicitly_trusted():
    allowed = settings.get_allowed_origins()
    for host in ("customer", "admins", "superadmins"):
        assert f"https://{host}.santhoshv.xyz" in allowed


def test_production_cors_and_cookie_guards(monkeypatch):
    base = dict(ENV="production", JWT_SECRET="x" * 48, INTERNAL_SERVICE_SECRET="y" * 40,
                DATABASE_URL="postgresql://u:strongpass@db/x", PAYMENT_MOCK_MODE=False,
                ALLOW_SQLITE_FALLBACK=False, ALLOW_DEV_OTP=False, OTP_DEBUG_LOG=False)
    prod = Settings(**base)
    assert prod.auth_cookie_secure is True
    assert not [o for o in prod.get_allowed_origins() if o.startswith("http://")]
    with pytest.raises(Exception):
        Settings(**base, AUTH_COOKIE_SECURE=False)
    with pytest.raises(Exception):
        Settings(**base, AUTH_COOKIE_SAMESITE="bogus")
    assert Settings(ENV="development").auth_cookie_secure is False


def test_maintenance_503_does_not_echo_untrusted_origins(client):
    from app.middleware.maintenance import set_maintenance_state
    set_maintenance_state(enabled=True, message="down", updated_by="t")
    try:
        evil = client.get("/api/shipments", headers={"Origin": "https://evil.example.test"})
        good = client.get("/api/shipments", headers={"Origin": ORIGIN})
    finally:
        set_maintenance_state(enabled=False, updated_by="t")
    assert evil.status_code == 503 and "access-control-allow-origin" not in evil.headers
    assert good.headers["access-control-allow-origin"] == ORIGIN


# ── WebSocket token source ──────────────────────────────────────────────────

class _WS:
    def __init__(self, query=None, origin=None, cookies=None):
        self.query_params = query or {}
        self.headers = {"origin": origin} if origin else {}
        self.cookies = cookies or {}


def test_websocket_cookie_auth_needs_trusted_origin_and_app(monkeypatch):
    cookies = {"uniex_portal_at": "jwt-value"}
    assert auth_cookies.websocket_token(_WS({"app": "portal"}, ORIGIN, cookies)) == "jwt-value"
    assert auth_cookies.websocket_token(_WS({"app": "portal"}, "https://evil.example.test", cookies)) is None
    assert auth_cookies.websocket_token(_WS({"app": "portal"}, None, cookies)) is None
    assert auth_cookies.websocket_token(_WS({}, ORIGIN, cookies)) is None
    assert auth_cookies.websocket_token(_WS({"app": "admin"}, ADMIN_ORIGIN, cookies)) is None  # other app's cookie
    assert auth_cookies.websocket_token(_WS({}, None, {}), "legacy") == "legacy"
    monkeypatch.setattr(settings, "AUTH_LEGACY_TOKEN_BODY", False)
    assert auth_cookies.websocket_token(_WS({}, None, {}), "legacy") is None


# ── Google SSO callback ─────────────────────────────────────────────────────

class TestGoogleCallbackSecurity:
    @pytest.fixture(autouse=True)
    def _google(self, monkeypatch):
        monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "cid.apps.googleusercontent.com")
        monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "csecret")

    def _callback(self, client, state, nonce="n1", code="c"):
        from unittest.mock import patch
        if nonce is not None:
            client.cookies.set("uniex_oauth_state", nonce, path="/api/auth/google")
        with patch("app.api.auth_google._exchange_code", return_value={"access_token": "g"}), \
             patch("app.api.auth_google._get_google_user", return_value={
                 "email": "sso.person@example.com", "email_verified": True, "name": "Sso Person"}):
            return client.get(f"/api/auth/google/callback?code={code}&state={state}", follow_redirects=False)

    @pytest.fixture()
    def tenant(self, db):
        from app.models.tenant import Tenant
        if not db.query(Tenant).filter(Tenant.id == 1).first():
            db.add(Tenant(id=1, company_name="UniEx", slug="uniex", status="active", is_active=True))
            db.commit()

    def test_login_binds_state_to_the_browser(self, client):
        res = client.get("/api/auth/google/login?tenant_id=1&app=portal&origin=" + ORIGIN, follow_redirects=False)
        cookie = next(c for c in _cookie_lines(res) if c.startswith("uniex_oauth_state="))
        assert "HttpOnly" in cookie and "Path=/api/auth/google" in cookie and "SameSite=lax" in cookie

    def test_success_sets_cookies_and_never_puts_tokens_in_the_url(self, client, tenant):
        from app.api.auth_google import _make_state
        res = self._callback(client, _make_state(1, "portal", "n1", origin=ORIGIN))
        location = res.headers["location"]
        assert location == f"{ORIGIN}/auth/sso-callback?provider=google&tenant_id=1"
        assert "#" not in location and "token" not in location
        lines = _cookie_lines(res)
        assert any(c.startswith("uniex_portal_at=") for c in lines) and any(c.startswith("uniex_portal_rt=") for c in lines)
        assert "no-store" in res.headers["cache-control"]
        assert client.get("/api/auth/session", headers=_hdr()).json()["user"]["email"] == "sso.person@example.com"

    def test_state_without_matching_browser_cookie_is_rejected(self, client, tenant):
        from app.api.auth_google import _make_state
        state = _make_state(1, "portal", "n1", origin=ORIGIN)
        for nonce in (None, "someone-elses-nonce"):
            client.cookies.clear()
            res = self._callback(client, state, nonce=nonce)
            assert "error=invalid_oauth_state" in res.headers["location"]
            assert not [c for c in _cookie_lines(res) if c.startswith("uniex_portal_at=") and "Max-Age=0" not in c]

    def test_tampered_or_expired_state_is_rejected(self, client, tenant):
        from app.api.auth_google import _make_state
        good = _make_state(1, "portal", "n1", origin=ORIGIN)
        body, mac = good.split(".")
        bad_sig = f"{body}.{mac[:-2]}xx"
        expired = _make_state(1, "portal", "n1", origin=ORIGIN, now=time.time() - 3600)
        for state in (bad_sig, expired, "garbage", body):
            res = self._callback(client, state)
            assert "OAuth+state" in res.headers["location"] or "OAuth%20state" in res.headers["location"], state
            assert not [c for c in _cookie_lines(res) if c.startswith("uniex_portal_at=") and "Max-Age=0" not in c]

    def test_untrusted_post_login_origin_falls_back_to_the_app_url(self, client, tenant):
        from app.api.auth_google import _make_state
        for origin in ("https://evil.example.test", "https://random.santhoshv.xyz", "http://localhost:3000.evil.test"):
            res = self._callback(client, _make_state(1, "portal", "n1", origin=origin))
            assert res.headers["location"].startswith(settings.FRONTEND_URL.rstrip("/") + "/auth/sso-callback")

    def test_without_cookie_auth_the_redirect_flow_is_unavailable(self, client, tenant, monkeypatch):
        from app.api.auth_google import _make_state
        monkeypatch.setattr(settings, "AUTH_COOKIES_ENABLED", False)
        res = self._callback(client, _make_state(1, "portal", "n1", origin=ORIGIN))
        assert "error=sso_unavailable" in res.headers["location"] and "token" not in res.headers["location"].split("error=")[0]

    def test_google_verify_endpoint_uses_cookies_for_browser_apps(self, client, tenant):
        from unittest.mock import patch, MagicMock
        resp = MagicMock(is_success=True)
        resp.json.return_value = {"email": "gis.person@example.com", "email_verified": "true", "aud": settings.GOOGLE_CLIENT_ID,
                                  "name": "Gis Person"}
        with patch("app.api.auth_google.httpx.get", return_value=resp):
            res = client.post("/api/auth/google/verify", json={"credential": "x", "app": "portal", "tenant_id": 1},
                              headers=_hdr())
        assert res.status_code == 200
        assert res.json()["access_token"] is None and res.json()["csrf_token"]
        assert any(c.startswith("uniex_portal_at=") for c in _cookie_lines(res))
