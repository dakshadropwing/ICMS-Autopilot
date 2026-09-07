"""Regression tests for MFA-secret encryption at rest and backup codes.

Proves:
  1. mfa_secret is stored encrypted, not in plaintext, and round-trips.
  2. Enabling MFA issues one-time backup codes; each works exactly once.
  3. A backup code lets a superadmin complete login without their TOTP app.
  4. Regenerating backup codes invalidates the previous set.
  5. Disabling MFA clears both the secret and any remaining backup codes.
"""
import pyotp
import pytest

from app.core.crypto import decrypt_secret
from app.models.mfa_backup_code import MFABackupCode
from app.models.user import User


@pytest.fixture()
def superadmin(make_user):
    return make_user(role="superadmin")


def _setup_and_enable_mfa(client, headers):
    r = client.post("/api/auth/mfa/setup", headers=headers)
    assert r.status_code == 200, r.text
    secret = r.json()["secret"]

    totp = pyotp.TOTP(secret)
    r2 = client.post("/api/auth/mfa/enable", json={"totp_code": totp.now()}, headers=headers)
    assert r2.status_code == 200, r2.text
    backup_codes = r2.json()["backup_codes"]
    assert len(backup_codes) == 10
    return secret, backup_codes


class TestMFASecretEncryption:
    def test_secret_is_encrypted_at_rest_and_round_trips(self, client, db, superadmin):
        secret, _ = _setup_and_enable_mfa(client, superadmin["headers"])

        db.expire_all()
        user = db.query(User).filter(User.email == superadmin["email"]).first()
        assert user.mfa_secret != secret  # not stored in plaintext
        assert decrypt_secret(user.mfa_secret) == secret  # but recoverable


class TestMFABackupCodes:
    def test_login_flow_with_totp_after_mfa_enabled(self, client, superadmin):
        secret, _ = _setup_and_enable_mfa(client, superadmin["headers"])

        login = client.post("/api/auth/login", json={
            "email": superadmin["email"], "password": superadmin["password"],
        })
        assert login.status_code == 200, login.text
        body = login.json()
        assert body["mfa_required"] is True
        assert body["mfa_token"]

        totp = pyotp.TOTP(secret)
        complete = client.post("/api/auth/mfa/complete-login", json={
            "mfa_token": body["mfa_token"], "totp_code": totp.now(),
        })
        assert complete.status_code == 200, complete.text
        assert complete.json()["access_token"]

    def test_backup_code_completes_login_and_is_single_use(self, client, superadmin):
        _, backup_codes = _setup_and_enable_mfa(client, superadmin["headers"])
        code = backup_codes[0]

        login = client.post("/api/auth/login", json={
            "email": superadmin["email"], "password": superadmin["password"],
        })
        mfa_token = login.json()["mfa_token"]

        r1 = client.post("/api/auth/mfa/complete-login", json={
            "mfa_token": mfa_token, "backup_code": code,
        })
        assert r1.status_code == 200, r1.text
        assert r1.json()["access_token"]

        # Same code, fresh mfa_token -- must be rejected the second time.
        login2 = client.post("/api/auth/login", json={
            "email": superadmin["email"], "password": superadmin["password"],
        })
        r2 = client.post("/api/auth/mfa/complete-login", json={
            "mfa_token": login2.json()["mfa_token"], "backup_code": code,
        })
        assert r2.status_code == 400

    def test_wrong_backup_code_rejected(self, client, superadmin):
        _setup_and_enable_mfa(client, superadmin["headers"])
        login = client.post("/api/auth/login", json={
            "email": superadmin["email"], "password": superadmin["password"],
        })
        r = client.post("/api/auth/mfa/complete-login", json={
            "mfa_token": login.json()["mfa_token"], "backup_code": "0000-0000",
        })
        assert r.status_code == 400

    def test_regenerate_invalidates_previous_codes(self, client, db, superadmin):
        _, old_codes = _setup_and_enable_mfa(client, superadmin["headers"])
        secret_row = db.query(User).filter(User.email == superadmin["email"]).first()
        secret = decrypt_secret(secret_row.mfa_secret)

        r = client.post("/api/auth/mfa/backup-codes/regenerate",
                         json={"totp_code": pyotp.TOTP(secret).now()},
                         headers=superadmin["headers"])
        assert r.status_code == 200, r.text
        new_codes = r.json()["backup_codes"]
        assert len(new_codes) == 10
        assert set(new_codes).isdisjoint(set(old_codes))

        login = client.post("/api/auth/login", json={
            "email": superadmin["email"], "password": superadmin["password"],
        })
        stale = client.post("/api/auth/mfa/complete-login", json={
            "mfa_token": login.json()["mfa_token"], "backup_code": old_codes[1],
        })
        assert stale.status_code == 400

        login2 = client.post("/api/auth/login", json={
            "email": superadmin["email"], "password": superadmin["password"],
        })
        fresh = client.post("/api/auth/mfa/complete-login", json={
            "mfa_token": login2.json()["mfa_token"], "backup_code": new_codes[0],
        })
        assert fresh.status_code == 200, fresh.text

    def test_disable_clears_secret_and_backup_codes(self, client, db, superadmin):
        _setup_and_enable_mfa(client, superadmin["headers"])
        db.expire_all()
        user = db.query(User).filter(User.email == superadmin["email"]).first()
        secret = decrypt_secret(user.mfa_secret)

        r = client.post("/api/auth/mfa/disable",
                         json={"totp_code": pyotp.TOTP(secret).now()},
                         headers=superadmin["headers"])
        assert r.status_code == 204

        db.expire_all()
        user = db.query(User).filter(User.email == superadmin["email"]).first()
        assert user.mfa_enabled is False
        assert user.mfa_secret is None
        assert db.query(MFABackupCode).filter(MFABackupCode.user_id == user.id).count() == 0

    def test_backup_codes_status_reports_remaining_count(self, client, superadmin):
        _, backup_codes = _setup_and_enable_mfa(client, superadmin["headers"])

        status = client.get("/api/auth/mfa/backup-codes/status", headers=superadmin["headers"])
        assert status.status_code == 200
        assert status.json()["remaining"] == 10

        login = client.post("/api/auth/login", json={
            "email": superadmin["email"], "password": superadmin["password"],
        })
        client.post("/api/auth/mfa/complete-login", json={
            "mfa_token": login.json()["mfa_token"], "backup_code": backup_codes[0],
        })

        status2 = client.get("/api/auth/mfa/backup-codes/status", headers=superadmin["headers"])
        assert status2.json()["remaining"] == 9
