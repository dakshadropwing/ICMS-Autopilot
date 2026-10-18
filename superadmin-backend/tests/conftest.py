"""Pytest fixtures for superadmin-backend tests.

Each test session gets its own throwaway PostgreSQL schema (same credentials,
different DB name). The schema is built from the real Alembic migration chain so
the tests also verify that the migrations run cleanly.
"""
import os
import datetime

import pytest

# ── Env vars MUST be set before any app module is imported ────────────────────
db_url = os.environ.get("TEST_DATABASE_URL")
if not db_url:
    raise RuntimeError(
        "TEST_DATABASE_URL is not set. Point it at a disposable PostgreSQL database, "
        "e.g. TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/uniex_superadmin_test"
    )
os.environ.update({
    "ENV": "development",
    "DATABASE_URL": db_url,
    "JWT_SECRET": "test-secret-key-that-is-long-enough-to-pass-checks",
    "INTERNAL_SERVICE_SECRET": "local-dev-only-distinct-not-production-000000000000000000000000",
    "RATE_LIMITS_ENABLED": "false",
    "SEED_FEATURE_CATALOG_ON_STARTUP": "false",
    "ENABLE_DOCS": "true",
    "MONOLITH_INTERNAL_URL": "http://localhost:8000",
})

from jose import jwt as _jose_jwt  # noqa: E402

from alembic import command as _alembic_command  # noqa: E402
from alembic.config import Config as _AlembicConfig  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

_SUPERADMIN_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_JWT_SECRET = "test-secret-key-that-is-long-enough-to-pass-checks"
_JWT_ALGORITHM = "HS256"


def _mint_token(sub: str = "1", role: str = "superadmin", email: str = "sa@example.com",
                tenant_id=None, expire_delta_seconds: int = 3600) -> str:
    """Mint a JWT with the test secret — same shape as the monolith mints."""
    now = datetime.datetime.utcnow()
    claims = {
        "sub": sub,
        "role": role,
        "email": email,
        "iat": now,
        "exp": now + datetime.timedelta(seconds=expire_delta_seconds),
        "jti": "test-jti",
    }
    if tenant_id is not None:
        claims["tenant_id"] = tenant_id
    return _jose_jwt.encode(claims, _JWT_SECRET, algorithm=_JWT_ALGORITHM)


def _sa_headers(sub: str = "1", email: str = "sa@example.com") -> dict:
    """Authorization headers for a superadmin token."""
    return {"Authorization": f"Bearer {_mint_token(sub=sub, email=email, role='superadmin')}"}


def _tenant_headers(sub: str = "99", tenant_id: int = 1) -> dict:
    """Authorization headers for a tenant-admin token (not superadmin)."""
    return {"Authorization": f"Bearer {_mint_token(sub=sub, role='admin', tenant_id=tenant_id)}"}


@pytest.fixture(scope="session", autouse=True)
def _schema():
    """Build the schema once per test session."""
    from app.database import Base, engine
    import app.models  # noqa: F401

    if engine.dialect.name == "sqlite":
        Base.metadata.drop_all(bind=engine)
        Base.metadata.create_all(bind=engine)
    else:
        cfg = _AlembicConfig(os.path.join(_SUPERADMIN_BACKEND_DIR, "alembic.ini"))
        cfg.set_main_option("script_location", os.path.join(_SUPERADMIN_BACKEND_DIR, "alembic"))
        with engine.begin() as conn:
            conn.execute(text("DROP SCHEMA public CASCADE"))
            conn.execute(text("CREATE SCHEMA public"))
        _alembic_command.upgrade(cfg, "head")
        Base.metadata.create_all(bind=engine)
    yield
    if engine.dialect.name == "sqlite":
        test_db_file = "./test_superadmin.db"
        if os.path.exists(test_db_file):
            try:
                os.remove(test_db_file)
            except OSError:
                pass


@pytest.fixture(autouse=True)
def _clean_leads(_schema):
    """Enquiry intake de-duplicates identical submissions, so start each test without leads."""
    from app.database import SessionLocal
    from app.models.lead import MarketingLead

    session = SessionLocal()
    try:
        session.query(MarketingLead).delete()
        session.commit()
    finally:
        session.close()
    yield


@pytest.fixture()
def db(_schema):
    from app.database import SessionLocal
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture()
def client(_schema):
    from app.main import app
    with TestClient(app, raise_server_exceptions=True) as c:
        yield c


# Re-export helpers so tests can import from conftest
mint_token = _mint_token
sa_headers = _sa_headers
tenant_headers = _tenant_headers
