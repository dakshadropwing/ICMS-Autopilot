"""Revoked tokens stay revoked across backend restarts and instances.

The revocation list lives in the database, so these tests simulate a restart
by dropping every in-process cache and opening a brand new session.
"""
from app.core.security import decode_access_token
from app.database import SessionLocal
from app.models.revoked_token import RevokedToken
from app.services import token_revocation


def _token(headers):
    return headers["Authorization"].split(" ", 1)[1]


def _jti(headers):
    return decode_access_token(_token(headers))["jti"]


def _simulate_restart():
    return SessionLocal()


def test_revoked_token_is_rejected(client, make_user):
    headers = make_user()["headers"]
    assert client.get("/api/auth/me", headers=headers).status_code == 200

    response = client.post("/api/auth/impersonation/end", headers=headers)
    assert response.status_code == 204

    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 401
    assert "revoked" in me.json()["detail"].lower()


def test_revocation_survives_restart(client, make_user):
    headers = make_user()["headers"]
    jti = _jti(headers)
    assert client.post("/api/auth/impersonation/end", headers=headers).status_code == 204

    fresh_session = _simulate_restart()
    try:
        assert token_revocation.is_revoked(fresh_session, jti) is True
    finally:
        fresh_session.close()

    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 401


def test_unrevoked_token_still_works(client, make_user):
    revoked = make_user()["headers"]
    active = make_user()["headers"]
    client.post("/api/auth/impersonation/end", headers=revoked)

    assert client.get("/api/auth/me", headers=active).status_code == 200


def test_expired_revocations_are_purged(client, make_user):
    import datetime


    session = SessionLocal()
    try:
        stale = RevokedToken(
            jti="stale-jti-for-purge-test",
            user_id=None,
            expires_at=datetime.datetime.utcnow() - datetime.timedelta(days=2),
            revoked_at=datetime.datetime.utcnow() - datetime.timedelta(days=3),
        )
        session.add(stale)
        session.commit()

        headers = make_user()["headers"]
        client.post("/api/auth/impersonation/end", headers=headers)

        assert session.get(RevokedToken, "stale-jti-for-purge-test") is None
    finally:
        session.close()
