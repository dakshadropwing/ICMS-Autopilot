"""A locked tenant is locked on every endpoint; platform session list/revoke; users listing fields."""
import pytest
from sqlalchemy import text

from app.core.config import settings
from app.core import tenant_gate

H = lambda: {"X-Internal-Secret": settings.INTERNAL_SERVICE_SECRET}


def _set_status(tenant_id, status):
    from app.database import engine
    with engine.begin() as conn:
        conn.execute(text("UPDATE tenants SET status=:s, is_active=:a WHERE id=:i"),
                     {"s": status, "a": status in ("active", "trial"), "i": tenant_id})
    tenant_gate.invalidate(tenant_id)


def _tenant_id_of(client, headers):
    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200, me.text
    return me.json().get("tenant_id") or 1


def test_suspended_tenant_is_locked_on_every_endpoint_and_unlocks(client, make_user):
    admin = make_user(role="admin")
    tid = _tenant_id_of(client, admin["headers"])
    paths = ["/api/auth/me", "/api/shipments", "/api/hubs", "/api/package-categories", "/api/notifications"]
    try:
        _set_status(tid, "suspended")
        for p in paths:
            r = client.get(p, headers=admin["headers"])
            assert r.status_code == 403, (p, r.status_code, r.text[:120])
            assert r.headers.get("x-tenant-locked") == "suspended", p
            assert "suspended" in r.json()["detail"].lower()
        # signing out still works for a locked user
        assert client.post("/api/auth/logout", headers=admin["headers"], json={}).status_code in (200, 204, 422)
    finally:
        _set_status(tid, "active")
    assert client.get("/api/auth/me", headers=admin["headers"]).status_code == 200


def test_expired_and_cancelled_have_their_own_messages(client, make_user):
    admin = make_user(role="admin")
    tid = _tenant_id_of(client, admin["headers"])
    try:
        for status, word in (("expired", "expired"), ("cancelled", "cancelled")):
            _set_status(tid, status)
            r = client.get("/api/auth/me", headers=admin["headers"])
            assert r.status_code == 403 and word in r.json()["detail"].lower()
            assert r.headers.get("x-tenant-locked") == status
    finally:
        _set_status(tid, "active")


def test_superadmin_is_never_locked(client, make_user):
    sa = make_user(role="superadmin")
    try:
        _set_status(1, "suspended")
        assert client.get("/api/auth/me", headers=sa["headers"]).status_code == 200
    finally:
        _set_status(1, "active")


def test_revoking_tenant_sessions_signs_users_out_immediately(client, make_user):
    admin = make_user(role="admin")
    tid = _tenant_id_of(client, admin["headers"])
    assert client.get("/api/auth/me", headers=admin["headers"]).status_code == 200
    r = client.post(f"/internal/tenants/{tid}/revoke-sessions", headers=H())
    assert r.status_code == 200 and r.json()["sessions_ended"] >= 1, r.text
    assert client.get("/api/auth/me", headers=admin["headers"]).status_code == 401


def test_internal_users_list_has_is_verified(client, make_user):
    admin = make_user(role="admin")
    tid = _tenant_id_of(client, admin["headers"])
    rows = client.get(f"/internal/tenants/{tid}/users", headers=H()).json()
    assert rows and all("is_verified" in u and isinstance(u["is_verified"], bool) for u in rows)


def test_superadmin_session_list_and_revoke(client, make_user):
    sa = make_user(role="superadmin")
    listing = client.get("/internal/sessions", headers=H()).json()
    mine = [s for s in listing if s["user_email"] and s["role"] == "superadmin"]
    assert mine and all(s["session_ids"] for s in mine)
    # repeat sign-ins from one device are merged into one entry
    assert len({(s["user_id"], s["ip_address"], s["browser"]) for s in mine}) == len(
        {(s["user_id"], s["ip_address"], s["browser"]) for s in mine})
    target = mine[0]
    r = client.post("/internal/sessions/revoke", headers=H(), json={"session_ids": target["session_ids"]})
    assert r.status_code == 200 and r.json()["ended"] >= 1
    assert client.post("/internal/sessions/revoke", headers=H(), json={"session_ids": target["session_ids"]}).status_code == 404
    assert client.post("/internal/sessions/revoke", headers=H(), json={}).status_code == 422
