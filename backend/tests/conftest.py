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
os.environ.update({
    "ENV": "development",
    "DATABASE_URL": "sqlite:///" + os.path.join(_TMP, "test.db").replace("\\", "/"),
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
    command.upgrade(cfg, "head")
    from app.database import Base, engine
    import app.models  # noqa: F401
    Base.metadata.create_all(bind=engine)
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
def otp_capture():
    """Capture OTP codes from the dev log so the verify flow can be tested."""
    import logging
    import re
    from app.core.config import settings
    settings.OTP_DEBUG_LOG = True

    codes = []

    class Handler(logging.Handler):
        def emit(self, record):
            match = re.search(r"code=(\d{6})", record.getMessage())
            if match:
                codes.append(match.group(1))

    handler = Handler()
    otp_logger = logging.getLogger("icms.otp")
    otp_logger.setLevel(logging.DEBUG)
    otp_logger.addHandler(handler)
    yield codes
    otp_logger.removeHandler(handler)
