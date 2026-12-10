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

# The suite DROPs and rebuilds the whole schema (see the `_schema`
# fixture), so it must never point at a development or production database.
# Default to an isolated temporary SQLite database. Override with
# TEST_DATABASE_URL only if a dedicated throwaway DB is intentionally supplied.
_TEST_DB_URL = os.environ.get(
    "TEST_DATABASE_URL",
    f"sqlite:///{os.path.join(_TMP, 'test_icms.db')}",
)

os.environ.update({
    "ENV": "development",
    "DATABASE_URL": _TEST_DB_URL,
    "ALLOW_SQLITE_FALLBACK": "true",
    "ALLOW_DEV_OTP": "true",
    "JWT_SECRET": "test-secret-key-that-is-long-enough-to-pass-checks",
    "UPLOAD_DIR": os.path.join(_TMP, "uploads"),
    "PAYMENT_MOCK_MODE": "true",
    "RAZORPAY_KEY_ID": "",
    "RAZORPAY_KEY_SECRET": "",
    "OTP_DEBUG_LOG": "true",
    "EMAIL_ENABLED": "false",
    # One client IP for the whole suite would otherwise throttle itself.
    "RATE_LIMITS_ENABLED": "false",
    "CARRIER_WEBHOOK_SECRETS": '{"fedex": "test-fedex-secret"}',
})

from app.core.config import settings
settings.ALLOW_SQLITE_FALLBACK = True
settings.DATABASE_URL = _TEST_DB_URL
settings.ALLOW_DEV_OTP = True
settings.OTP_DEBUG_LOG = True
settings.PAYMENT_MOCK_MODE = True
settings.RAZORPAY_KEY_ID = ""
settings.RAZORPAY_KEY_SECRET = ""
settings.EMAIL_ENABLED = False
settings.RATE_LIMITS_ENABLED = False

import app.services.payment_service
app.services.payment_service.MOCK_MODE = True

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
    
    if engine.name == "postgresql":
        with engine.begin() as conn:
            conn.execute(text("DROP SCHEMA public CASCADE"))
            conn.execute(text("CREATE SCHEMA public"))

    command.upgrade(cfg, "head")
    Base.metadata.create_all(bind=engine)

    if engine.name == "postgresql":
        with engine.begin() as conn:
            result = conn.execute(text(
                "SELECT sequence_name FROM information_schema.sequences "
                "WHERE sequence_schema = 'public'"
            ))
            seq_names = [row[0] for row in result]
            for seq in seq_names:
                parts = seq.rsplit("_", 2)
                if len(parts) == 3:
                    tbl = parts[0]
                    try:
                        conn.execute(text(
                            f"SELECT setval('{seq}', COALESCE((SELECT MAX(id) FROM {tbl}), 0) + 1, false)"
                        ))
                    except Exception:
                        pass
                    pass  # table may not exist yet or table name mismatch
    yield


@pytest.fixture(scope="session", autouse=True)
def seed_default_lanes(_schema):
    """Seed default destination lanes for test suite when xlsx rate cards are not present."""
    from app.database import SessionLocal
    from app.models.lane_rate import DestinationLane, LaneCountry, LaneRate

    db = SessionLocal()
    try:
        destinations = [
            ("united kingdom", "GB"),
            ("united states", "US"),
            ("australia", "AU"),
            ("united arab emirates", "AE"),
            ("singapore", "SG"),
            ("canada", "CA"),
            ("germany", "DE"),
            ("india", "IN"),
            ("uae", "AE_ALIAS"),
            ("usa", "US_ALIAS"),
            ("uk", "GB_ALIAS"),
        ]
        for country_name, country_code in destinations:
            code = f"TEST-{country_code}"
            if not db.query(DestinationLane).filter(DestinationLane.code == code).first():
                lane = DestinationLane(
                    code=code,
                    name=f"Test {country_name.title()}",
                    carrier="DHL",
                    service_name="Express Worldwide",
                    transit_days="3-5",
                    default_zone="DEFAULT",
                    is_active=True,
                )
                db.add(lane)
                db.add(LaneRate(
                    lane_code=code,
                    zone="DEFAULT",
                    upto_weight_kg=1000.0,
                    rate_per_kg=900.0,
                    is_active=True,
                ))
            if not db.query(LaneCountry).filter(LaneCountry.country_name == country_name).first():
                db.add(LaneCountry(country_name=country_name, lane_code=code))
        db.commit()
    finally:
        db.close()


@pytest.fixture()
def seeded_rates(_schema):
    """Load rate cards; pricing tests depend on them."""
    from app.database import SessionLocal
    from app.models.delivery_partner import DeliveryPartner
    import import_rate_cards
    import seed_delivery_partners

    db = SessionLocal()
    try:
        has_dhl = db.query(DeliveryPartner).filter(DeliveryPartner.code == "DHL").first() is not None
        if not has_dhl:
            xlsx = import_rate_cards.XLSX_DEFAULT
            if os.path.isfile(xlsx):
                import_rate_cards.run(xlsx)
            else:
                seed_delivery_partners.seed_dhl(db)
                seed_delivery_partners.seed_atlantic(db)
                fedex_pdf = seed_delivery_partners.find_fedex_pdf()
                if os.path.isfile(fedex_pdf):
                    seed_delivery_partners.seed_fedex(db, fedex_pdf)
                seed_delivery_partners.seed_derived_partners(db)
    finally:
        db.close()
    return True


@pytest.fixture()
def make_hub(db):
    """Create a hub in the given tenant (default 1) and return it."""
    def _make(name=None, tenant_id=1, active=True):
        from app.models.hub import Hub
        tag = uuid.uuid4().hex[:6].upper()
        hub = Hub(tenant_id=tenant_id, name=name or f"Hub {tag}", code=f"H-{tag}", is_active=active)
        db.add(hub)
        db.commit()
        db.refresh(hub)
        return hub
    return _make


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
        if body.get("mfa_required"):
            otp_res = client.post("/api/auth/login-otp/complete", json={
                "mfa_token": body["mfa_token"],
                "otp": body.get("dev_otp") or "123456",
            })
            assert otp_res.status_code == 200, otp_res.text
            body = otp_res.json()

        # A unique dummy phone — booking now requires the account to have a
        # contact number on file (no OTP, just presence), so every test user
        # needs one by default just like a real registered customer would.
        phone = "+9198" + uuid.uuid4().hex[:8]
        if role:
            from app.database import engine
            with engine.begin() as conn:
                conn.execute(
                    text("UPDATE users SET role=:r, is_verified=true, phone=:p WHERE email=:e"),
                    {"r": role, "e": address.lower(), "p": phone},
                )
        else:
            from app.database import engine
            with engine.begin() as conn:
                conn.execute(
                    text("UPDATE users SET is_verified=true, phone=:p WHERE email=:e"),
                    {"e": address.lower(), "p": phone},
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


@pytest.fixture
def db_session(_schema):
    """Fresh isolated DB session per test function with transaction rollback."""
    from app.database import SessionLocal, engine
    connection = engine.connect()
    transaction = connection.begin()
    session = SessionLocal(bind=connection)

    yield session

    session.close()
    transaction.rollback()
    connection.close()


@pytest.fixture
def sample_user(db_session):
    """Creates a sample test customer."""
    from app.models.user import User
    from app.core.security import get_password_hash
    user = User(
        tenant_id=1,
        email="test_user@uniex.in",
        full_name="Rajesh Exports",
        phone="+919840012345",
        role="customer",
        hashed_password=get_password_hash("Password123!"),
        is_active=True,
        is_verified=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


@pytest.fixture
def sample_customer(db_session):
    """Create a sample active customer."""
    from app.models.user import User
    from app.core.security import get_password_hash
    user = User(
        tenant_id=1,
        email="customer@example.com",
        hashed_password=get_password_hash("Password123!"),
        full_name="Rajesh Kumar",
        phone="+919876543210",
        role="customer",
        is_active=True,
        is_verified=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


@pytest.fixture
def sample_shipment(db_session, sample_customer):
    """Create a sample shipment record."""
    from app.models.shipment import Shipment
    shipment = Shipment(
        tenant_id=1,
        booking_number="ICMS-20260829-0001",
        customer_id=sample_customer.id,
        sender_name="Rajesh Kumar",
        sender_phone="+919876543210",
        sender_email="customer@example.com",
        sender_address="123 MG Road, Indiranagar",
        sender_city="Bangalore",
        sender_state="Karnataka",
        sender_pincode="560038",
        receiver_name="John Doe",
        receiver_phone="+14155552671",
        receiver_address="456 Market St, Suite 300",
        receiver_city="San Francisco",
        receiver_country="USA",
        actual_weight=2.5,
        length=20.0,
        width=15.0,
        height=10.0,
        volumetric_weight=0.6,
        chargeable_weight=2.5,
        courier_name="DHL",
        service_name="Express Worldwide",
        base_price=3500.0,
        fuel_surcharge=500.0,
        gst=720.0,
        total_price=4720.0,
        status="booked",
        pickup_date="2026-08-30",
        pickup_slot="10:00 - 13:00",
    )
    db_session.add(shipment)
    db_session.commit()
    db_session.refresh(shipment)
    return shipment
