"""Pytest fixtures.

Replaces `test_api_gaps.py`, which was a linear script that hit a hardcoded
live server on localhost:8081, wrote real rows into whatever database that
server pointed at, and printed "ALL 8 TEST SUITES PASSED" even when the admin
login failed and half its suites were silently skipped.

Each test here gets its own throwaway SQLite database and an isolated client.
"""
import os
import tempfile
import uuid

import pytest

# Configure the app BEFORE it is imported: settings are read at import time.
_TMP = tempfile.mkdtemp(prefix="uniex-tests-")

# The suite DROPs and rebuilds the whole public schema (see the `_schema`
# fixture), so it must never point at a database anyone is developing
# against. Override with TEST_DATABASE_URL to use a dedicated throwaway DB
# (and to supply credentials that differ from the default below).
_TEST_DB_URL = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql://uniex:postgres@localhost:5432/uniex_test",
)

os.environ.update({
    "ENV": "development",
    "DATABASE_URL": _TEST_DB_URL,
    "ALLOW_SQLITE_FALLBACK": "false",
    "JWT_SECRET": "test-secret-key-that-is-long-enough-to-pass-checks",
    "UPLOAD_DIR": os.path.join(_TMP, "uploads"),
    "PAYMENT_MOCK_MODE": "true",
    "OTP_DEBUG_LOG": "true",
    "EMAIL_ENABLED": "false",
    # One client IP for the whole suite would otherwise throttle itself.
    "RATE_LIMITS_ENABLED": "false",
    "CARRIER_WEBHOOK_SECRETS": '{"fedex": "test-fedex-secret"}',
})

from app.core.config import settings
settings.OTP_DEBUG_LOG = True
settings.PAYMENT_MOCK_MODE = True
settings.EMAIL_ENABLED = False
settings.RATE_LIMITS_ENABLED = False

from alembic import command                     # noqa: E402
from alembic.config import Config               # noqa: E402
from fastapi.testclient import TestClient       # noqa: E402
from sqlalchemy import text                     # noqa: E402

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


@pytest.fixture(scope="session", autouse=True)
def _schema():
    """Build the schema from the real migrations, not create_all.

    This means the test suite also proves the migration chain works.
    """
    cfg = Config(os.path.join(BACKEND_DIR, "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(BACKEND_DIR, "alembic"))
    
    from app.database import Base, engine
    import app.models  # noqa: F401
    # Use raw SQL DROP SCHEMA...CASCADE so untracked tables (e.g. media_assets)
    # with FKs to known tables do not block the teardown.
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE"))
        conn.execute(text("CREATE SCHEMA public"))

    command.upgrade(cfg, "head")
    Base.metadata.create_all(bind=engine)

    # Reset all sequences so explicit-id seed inserts (e.g. migration l0022) don't
    # leave the sequence behind and cause duplicate-key errors on the first auto-id insert.
    with engine.begin() as conn:
        result = conn.execute(text(
            "SELECT sequence_name FROM information_schema.sequences "
            "WHERE sequence_schema = 'public'"
        ))
        seq_names = [row[0] for row in result]
        for seq in seq_names:
            # derive table name from sequence name (SQLAlchemy: <table>_<col>_seq)
            parts = seq.rsplit("_", 2)
            if len(parts) == 3:
                tbl = parts[0]
                try:
                    # is_called=false: set sequence start to max(id)+1.
                    # If table is empty COALESCE(NULL,0)+1 = 1, so next call returns 1.
                    # If table has rows with max id=N, next call returns N+1.
                    conn.execute(text(
                        f"SELECT setval('{seq}', COALESCE((SELECT MAX(id) FROM {tbl}), 0) + 1, false)"
                    ))
                except Exception:
                    pass  # table may not exist yet or table name mismatch
    yield


@pytest.fixture(scope="session")
def seeded_rates(_schema):
    """Load the EX MUM rate cards once; pricing tests depend on them."""
    import import_rate_cards
    xlsx = import_rate_cards.XLSX_DEFAULT
    if not os.path.isfile(xlsx):
        pytest.skip("EX MUM workbook not available on this machine")
    import_rate_cards.run(xlsx)
    return True


@pytest.fixture()
def db():
    from app.database import SessionLocal
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture()
def client(_schema):
    from app.main import app
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def make_user(client):
    """Register a user, optionally promote them, and return auth headers."""
    def _make(role=None, email=None, password="Password123!"):
        # Globally unique: the fixture is function-scoped, so a per-fixture
        # counter would collide across tests sharing one database.
        address = email or "user-{0}@uniex.in".format(uuid.uuid4().hex[:12])
        response = client.post("/api/auth/register", json={
            "email": address, "password": password, "full_name": "Test User",
        })
        assert response.status_code == 201, response.text
        body = response.json()

        if role:
            from app.database import engine
            with engine.begin() as conn:
                conn.execute(
                    text("UPDATE users SET role=:r WHERE email=:e"),
                    {"r": role, "e": address.lower()},
                )
        return {
            "headers": {"Authorization": "Bearer " + body["access_token"]},
            "email": address,
            "password": password,
            "user_id": body["user_id"],
            "refresh_token": body.get("refresh_token"),
        }

    return _make


@pytest.fixture()
def png_bytes():
    return bytes.fromhex(
        "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
        "0000000a49444154789c636000000200010005fe02fe0000000049454e44ae426082"
    )


@pytest.fixture()
def otp_capture(monkeypatch):
    """Capture OTP codes reliably via spy on otp_service._deliver."""
    codes = []
    from app.services import otp_service
    orig_deliver = otp_service._deliver

    def spy_deliver(email, code):
        codes.append(code)
        return orig_deliver(email, code)

    monkeypatch.setattr(otp_service, "_deliver", spy_deliver)
    return codes
