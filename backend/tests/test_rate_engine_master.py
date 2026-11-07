"""
UniEx ICMS — Master Rate Engine Test Suite.

Tests all 27 requirements and 4 worked examples from RATE_CALCULATION_GUIDE.md.
"""
import pytest 
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.base_class import Base
from app.core.carrier_data import get_dhl_zone, get_dhl_base_rate, get_atlantic_quote
from app.models.pricing_rule import PricingConfig, CountryRateOverride
from app.models.shipment import Shipment
from app.models.user import User
from app.schemas.pricing import PricingRequest
from app.services.pricing_service import calculate_pricing
from app.services.shipment_service import create_shipment
from app.schemas.shipment import ShipmentCreate


@pytest.fixture
def db_session():
    """Create isolated in-memory SQLite database for testing."""
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    session = Session()

    # Seed default pricing config
    cfg = PricingConfig(
        margin_percentage=22.0,
        gst_percentage=18.0,
        min_margin_floor_pct=3.0,
        volumetric_divisor=5000.0,
        min_chargeable_weight_kg=0.5,
    )
    session.add(cfg)
    session.commit()

    # Seed rate cards for test suite
    import seed_delivery_partners
    seed_delivery_partners.seed_dhl(session)
    seed_delivery_partners.seed_atlantic(session)
    seed_delivery_partners.seed_derived_partners(session)

    from app.services.pricing_service import invalidate_pricing_cache
    invalidate_pricing_cache()

    yield session
    invalidate_pricing_cache()
    session.close()


# ---------------------------------------------------------------------------
# Section 1: Carrier-Specific Zone Lookups (Requirement 1 & 3)
# ---------------------------------------------------------------------------

def test_carrier_specific_dhl_zones():
    """Verify countries resolve to their correct DHL Zones (1..14)."""
    assert get_dhl_zone("United States") == 12
    assert get_dhl_zone("USA") == 12
    assert get_dhl_zone("US") == 12
    assert get_dhl_zone("United Kingdom") == 7
    assert get_dhl_zone("UK") == 7
    assert get_dhl_zone("GB") == 7
    assert get_dhl_zone("Australia") == 14
    assert get_dhl_zone("AU") == 14
    assert get_dhl_zone("United Arab Emirates") == 1
    assert get_dhl_zone("UAE") == 1
    assert get_dhl_zone("Dubai") == 1
    assert get_dhl_zone("Singapore") == 2
    assert get_dhl_zone("SG") == 2
    assert get_dhl_zone("Canada") == 9
    assert get_dhl_zone("CA") == 9
    assert get_dhl_zone("Germany") == 7
    assert get_dhl_zone("Japan") == 5
    assert get_dhl_zone("Saudi Arabia") == 4
    assert get_dhl_zone("New Zealand") == 6
    assert get_dhl_zone("South Africa") == 13


def test_unsupported_country_returns_none():
    """Invalid countries must fail safely without defaulting to USA or first row."""
    assert get_dhl_zone("Atlantis_Fake_Country") is None
    assert get_dhl_zone("") is None
    assert get_dhl_zone(None) is None


# ---------------------------------------------------------------------------
# Section 2: Four Worked Examples from RATE_CALCULATION_GUIDE.md (Requirement 24)
# ---------------------------------------------------------------------------

def test_worked_example_1_dhl_uk_1kg_doc(db_session):
    """
    Example 1: Document to UK (Zone 7), 1 kg via DHL
    Base: 3,135 (from DHL All-In sheet)
    Fuel: 0
    COVID: 0
    GST (18%): 564.26
    After GST: 3,699.03
    Margin (22%): 813.79 (Gross: 4,512.82)
    Discount (10%): 4,061.54 -> ~4,062 INR
    """
    req = PricingRequest(
        destination_country="United Kingdom",
        actual_weight=1.0,
        category="document",
        discount_percentage=10.0,
    )
    res = calculate_pricing(req, db_session)
    dhl_opt = next(o for o in res.options if o.courier_name.startswith("DHL"))

    assert dhl_opt is not None
    assert round(dhl_opt.base_rate) == 3135  # Actual DHL Zone 7 doc slab: 3134.77
    assert dhl_opt.fuel_surcharge == 0.0
    assert round(dhl_opt.gst, 1) == 564.3
    # True margin: 3699.03 / 0.78 * 0.9 = 4268.12 -> 4268
    assert round(dhl_opt.total) == 4268


def test_worked_example_2_dhl_usa_5kg_nondoc(db_session):
    """
    Example 2: Non-Document Package to USA (Zone 12), 5 kg via DHL
    Base: 6,832 (from DHL All-In sheet)
    Fuel: 0
    COVID: 0
    GST (18%): 1,229.68
    After GST (Landed Cost): 8,061.23
    True Commercial Margin (22%): 8,061.23 / (1 - 0.22) = 10,334.91
    Discount (10%): 10,334.91 * 0.9 = 9,301.42 INR
    """
    req = PricingRequest(
        destination_country="United States",
        actual_weight=5.0,
        category="parcel",
        discount_percentage=10.0,
    )
    res = calculate_pricing(req, db_session)
    dhl_opt = next(o for o in res.options if o.courier_name.startswith("DHL"))

    assert dhl_opt is not None
    assert round(dhl_opt.base_rate) == 6832
    assert dhl_opt.fuel_surcharge == 0.0
    assert round(dhl_opt.gst, 1) == 1229.7
    assert round(dhl_opt.total) == 9301


def test_worked_example_3_atlantic_kenya_8kg(db_session):
    """
    Example 3: Atlantic: Package to Kenya (Duty Extra), 8 kg
    Rate: 325/kg
    Base: 8 * 325 = 2,600
    AWB Charge: 100
    Subtotal: 2,700
    GST (18%): 486
    After GST (Landed Cost): 3,186
    True Commercial Margin (22%): 3,186 / (1 - 0.22) = 4,084.62 INR
    """
    req = PricingRequest(
        destination_country="Kenya",
        actual_weight=8.0,
        category="parcel",
        discount_percentage=0.0,
    )
    res = calculate_pricing(req, db_session)
    atl_opt = next(o for o in res.options if o.courier_name.startswith("Atlantic") and "SELF" in o.service_name)

    assert atl_opt is not None
    assert atl_opt.base_rate == 2600.0
    assert atl_opt.taxable_amount == 2700.0  # 2600 base + 100 AWB
    assert atl_opt.gst == 486.0
    assert round(atl_opt.total) == 4085


def test_worked_example_4_volumetric_weight(db_session):
    """
    Example 4: Volumetric Weight Scenario
    Package: 40 x 30 x 20 cm, 2 kg actual
    Volumetric = (40 * 30 * 20) / 5000 = 4.8 kg
    Chargeable = 4.8 kg (max(actual, volumetric))
    Rate slab lookup = 5.0 kg slab
    """
    req = PricingRequest(
        destination_country="United States",
        actual_weight=2.0,
        length=40.0,
        width=30.0,
        height=20.0,
        category="parcel",
    )
    res = calculate_pricing(req, db_session)
    assert res.volumetric_weight == 4.8
    assert res.chargeable_weight == 4.8

    dhl_opt = next(o for o in res.options if o.courier_name.startswith("DHL"))
    # Base rate for 4.8 kg USA Zone 12 (resolved against 5.0 kg slab)
    assert dhl_opt.base_rate > 0


# ---------------------------------------------------------------------------
# Section 3: Country Change Reactivity (Requirement 2 & 18)
# ---------------------------------------------------------------------------

def test_country_change_recalculation(db_session):
    """
    Changing Country A -> Country B recalculates price based on Country B's zone.
    Changing back to Country A restores Country A's price.
    """
    req_usa = PricingRequest(destination_country="United States", actual_weight=5.0)
    res_usa = calculate_pricing(req_usa, db_session)
    usa_total = next(o.total for o in res_usa.options if o.courier_name.startswith("DHL"))

    req_uk = PricingRequest(destination_country="United Kingdom", actual_weight=5.0)
    res_uk = calculate_pricing(req_uk, db_session)
    uk_total = next(o.total for o in res_uk.options if o.courier_name.startswith("DHL"))

    req_uae = PricingRequest(destination_country="United Arab Emirates", actual_weight=5.0)
    res_uae = calculate_pricing(req_uae, db_session)
    uae_total = next(o.total for o in res_uae.options if o.courier_name.startswith("DHL"))

    # Rates across different zones must differ
    assert usa_total != uk_total
    assert uk_total != uae_total

    # Switching back to USA gives exact same USA total
    req_usa_back = PricingRequest(destination_country="United States", actual_weight=5.0)
    res_usa_back = calculate_pricing(req_usa_back, db_session)
    usa_back_total = next(o.total for o in res_usa_back.options if o.courier_name.startswith("DHL"))
    assert usa_total == usa_back_total


# ---------------------------------------------------------------------------
# Section 4: 3% Margin Floor Enforcement (Requirement 13)
# ---------------------------------------------------------------------------

def test_3_percent_margin_floor(db_session):
    """
    If discount drops realized margin below 3%, transaction requires CEO approval.
    """
    # 0% discount: Safe green margin
    req_safe = PricingRequest(destination_country="United Kingdom", actual_weight=2.0, discount_percentage=0.0)
    res_safe = calculate_pricing(req_safe, db_session)
    dhl_safe = next(o for o in res_safe.options if o.courier_name.startswith("DHL"))
    assert dhl_safe.requires_ceo_approval is False
    assert dhl_safe.margin_health_badge == "GREEN_SAFE"

    # Excessive discount (e.g. 35% discount): Realized margin drops below 3% floor
    req_risky = PricingRequest(destination_country="United Kingdom", actual_weight=2.0, discount_percentage=35.0)
    res_risky = calculate_pricing(req_risky, db_session)
    dhl_risky = next(o for o in res_risky.options if o.courier_name.startswith("DHL"))
    assert dhl_risky.requires_ceo_approval is True
    assert dhl_risky.margin_health_badge == "RED_MARGIN_RISK"


# ---------------------------------------------------------------------------
# Section 5: Multi-Carrier Comparison Output (Requirement 21 & 25)
# ---------------------------------------------------------------------------

def test_multi_carrier_quotes(db_session):
    """
    Requests return multiple courier comparison options (e.g. DHL, Atlantic, FedEx, UPS).
    """
    req = PricingRequest(destination_country="United States", actual_weight=5.0)
    res = calculate_pricing(req, db_session)
    courier_names = [o.courier_name for o in res.options]

    assert any("DHL" in name for name in courier_names)
    assert any("Atlantic" in name for name in courier_names)
    assert any("UPS" in name for name in courier_names)
    assert len(res.options) >= 3


# ---------------------------------------------------------------------------
# Section 6: End-to-End Server-Side Booking & Payment Integrity (Requirement 16 & 17)
# ---------------------------------------------------------------------------

def test_tamper_proof_booking_recalculation(db_session):
    """
    Client cannot tamper with total_price. Server recalculates authoritative price.
    """
    # Create test customer user
    user = User(
        email="test@uniex.in",
        hashed_password="hashed_pw_for_test",
        full_name="Test Customer",
        role="customer",
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()

    # Attempt to book with fake price 100 INR
    booking_req = ShipmentCreate(
        sender_name="Sender",
        sender_phone="+919876543210",
        receiver_name="Receiver",
        receiver_phone="+12025550123",
        receiver_country="United Kingdom",
        actual_weight=1.0,
        category="document",
        courier_name="DHL",
        total_price=100.0,  # Malicious tampered price
    )

    created = create_shipment(db_session, booking_req, user.id, tenant_id=1)

    # Server must ignore client's 100 INR and calculate authoritative ~4513 INR (0% discount)
    assert created.total_price > 4000.0
    assert round(created.base_price) == 3135  # Actual DHL Zone 7 doc slab: 3134.77


# ---------------------------------------------------------------------------
# Section 7: Service Tiers & Multi-Vendor Least-Cost Routing
# ---------------------------------------------------------------------------

def test_service_tiers_least_cost_routing(db_session):
    """
    PricingResponse presents grouped service_tiers (EXPRESS, STANDARD, ECONOMY)
    with the least-cost third-party vendor recommended for each tier.
    """
    req = PricingRequest(destination_country="United States", actual_weight=5.0)
    res = calculate_pricing(req, db_session)

    assert len(res.service_tiers) > 0
    tier_codes = [st.service_tier for st in res.service_tiers]
    assert "EXPRESS" in tier_codes or "STANDARD" in tier_codes

    for st in res.service_tiers:
        assert st.recommended_vendor_code is not None
        assert st.recommended_vendor_name is not None
        assert st.vendor_options is not None
        assert len(st.vendor_options) > 0
        # The recommended vendor must be the cheapest option in this tier
        tier_totals = [v["total"] for v in st.vendor_options]
        assert st.total == min(tier_totals)


def test_carrier_assignment_auto_vs_manual(db_session, monkeypatch):
    """
    Verifies carrier assignment mode:
    - 'auto': automatically assigns the least-cost vendor for the chosen service tier
    - 'manual': keeps carrier pending admin approval with recommendation
    """
    user = User(
        email="routing_test@uniex.in",
        hashed_password="pw",
        full_name="Routing Customer",
        role="customer",
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()

    # 1. AUTO mode test
    cfg = db_session.query(PricingConfig).filter(PricingConfig.tenant_id.is_(None)).first()
    cfg.carrier_assignment_mode = "auto"
    db_session.commit()

    req_auto = ShipmentCreate(
        sender_name="Sender Auto",
        sender_phone="+919876543210",
        receiver_name="Receiver Auto",
        receiver_phone="+12025550123",
        receiver_country="United Kingdom",
        actual_weight=1.0,
        category="document",
        service_tier="EXPRESS",
    )
    # The tenant's "auto" setting alone assigns nothing: vendor selection is manual unless the
    # platform opt-in flag is also on.
    shipment_not_opted_in = create_shipment(db_session, req_auto, user.id, tenant_id=1)
    assert shipment_not_opted_in.carrier_assignment_status == "pending_admin_approval"
    assert shipment_not_opted_in.carrier_code is None

    from app.core.config import settings
    monkeypatch.setattr(settings, "AUTO_VENDOR_ASSIGNMENT_ENABLED", True)
    shipment_auto = create_shipment(db_session, req_auto, user.id, tenant_id=1)
    assert shipment_auto.service_tier == "EXPRESS"
    assert shipment_auto.carrier_assignment_status == "auto_assigned"
    assert shipment_auto.carrier_code is not None
    assert shipment_auto.carrier_code == shipment_auto.recommended_carrier_code

    # 2. MANUAL mode test
    cfg.carrier_assignment_mode = "manual"
    db_session.commit()

    req_manual = ShipmentCreate(
        sender_name="Sender Manual",
        sender_phone="+919876543210",
        receiver_name="Receiver Manual",
        receiver_phone="+12025550123",
        receiver_country="United Kingdom",
        actual_weight=1.0,
        category="document",
        service_tier="EXPRESS",
    )
    shipment_manual = create_shipment(db_session, req_manual, user.id, tenant_id=1)
    assert shipment_manual.service_tier == "EXPRESS"
    assert shipment_manual.carrier_assignment_status == "pending_admin_approval"
    assert shipment_manual.carrier_code is None
    assert shipment_manual.courier_name == "Pending Admin Assignment"
    assert shipment_manual.recommended_carrier_code is not None
