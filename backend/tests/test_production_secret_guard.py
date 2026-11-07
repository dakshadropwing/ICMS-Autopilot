"""Production start-up refuses placeholder or missing secrets, and never prints their values."""
import pytest

from app.core.config import Settings

_STRONG_JWT = "j" * 48 + "-test-only-not-a-real-secret"


def _production(**overrides):
    base = dict(ENV="production", JWT_SECRET=_STRONG_JWT, DATABASE_URL="postgresql://uniex:s3cretpw-test@db:5432/uniex",
                ALLOW_SQLITE_FALLBACK=False, PAYMENT_MOCK_MODE=False, ALLOW_DEV_OTP=False)
    base.update(overrides)
    return Settings(**base)


def test_internal_secret_is_not_derived_from_jwt_secret_in_production():
    with pytest.raises(Exception) as err:
        # INTERNAL_SERVICE_SECRET left at the committed default (not derived from the valid JWT secret)
        _production(INTERNAL_SERVICE_SECRET="change-me-internal-secret-shared-with-superadmin-backend")
    message = str(err.value)
    assert "INTERNAL_SERVICE_SECRET" in message
    assert _STRONG_JWT not in message and "s3cretpw-test" not in message


def test_placeholder_database_password_is_refused_without_echoing_it():
    with pytest.raises(Exception) as err:
        _production(INTERNAL_SERVICE_SECRET="i" * 40, DATABASE_URL="postgresql://uniex:uniex_pass@db:5432/uniex")
    assert "placeholder password" in str(err.value)
    assert "uniex_pass" not in str(err.value).replace("placeholder password", "")


def test_committed_default_jwt_secret_is_refused():
    with pytest.raises(Exception) as err:
        _production(INTERNAL_SERVICE_SECRET="i" * 40, JWT_SECRET="icms-secret-key-change-in-production-2024")
    assert "JWT_SECRET" in str(err.value)
