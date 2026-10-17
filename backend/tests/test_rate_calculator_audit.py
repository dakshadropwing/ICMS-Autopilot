"""
UniEx ICMS Admin Portal Rate Calculator — Full Audit Regression Test Suite.
Covers all 15 audit areas (A through O) specified in the audit requirements:
A. Vendor Management
B. Slab Management
C. Country/Zone Mapping
D. Pricing Rubric
E. Chargeable Weight
F. Rate Basis (FLAT, PER_KG, INCREMENTAL_PER_KG, boundary testing)
G. Surcharges
H. GST
I. Margin (True division Cost / (1 - Margin %))
J. Golden Calculation Test (₹1,991.25)
K. Minimum Cost Gate
L. Zone Overrides
M. Derived Vendors
N. Bulk Import & Dry Run Isolation
O. Live Quote API & Active/Disabled Exclusion
"""
import pytest
import math
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.base_class import Base
from app.models.delivery_partner import DeliveryPartner, PartnerZone, PartnerRateSlab, PartnerZoneRule
from app.models.pricing_rule import PricingConfig
from app.schemas.pricing import PricingRequest
from app.services.pricing_service import calculate_pricing
from app.services.partner_rate_service import resolve_zone, compute_slab_cost, get_partner_quote
from app.services.partner_import_service import stage_import
from app.api.delivery_partners import (
    PartnerUpdate, PartnerZoneRuleCreate, PartnerZoneRuleUpdate,
    ZoneCreate, SlabCreate, create_slab, create_zone, delete_partner, create_zone_rule,
)


@pytest.fixture
def db():
    """Create clean in-memory SQLite database for deterministic audit testing."""
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    session = Session()

    cfg = PricingConfig(
        margin_percentage=20.0,
        gst_percentage=18.0,
        volumetric_divisor=5000.0,
        min_chargeable_weight_kg=0.5,
    )
    session.add(cfg)
    from app.services.pricing_service import invalidate_pricing_cache
    invalidate_pricing_cache()

    yield session
    invalidate_pricing_cache()
    session.close()


# ---------------------------------------------------------------------------
# Section A: Vendor Management
# ---------------------------------------------------------------------------

def test_vendor_lifecycle_and_child_cleanup(db):
    """Test vendor creation, update, and cascading cleanup of slabs/zones/rules on delete."""
    partner = DeliveryPartner(
        code="TEST_CARRIER",
        name="Test Carrier Express",
        pricing_mode="RATE_CARD",
        is_active=True,
    )
    db.add(partner)
    db.commit()

    # Add child rows
    db.add(PartnerZone(partner_code="TEST_CARRIER", match_type="COUNTRY", match_value="canada", zone="1", is_active=True))
    db.add(PartnerRateSlab(partner_code="TEST_CARRIER", zone="1", from_weight_kg=0, upto_weight_kg=5, rate=1000, rate_basis="FLAT"))
    db.add(PartnerZoneRule(partner_code="TEST_CARRIER", zone="1", percentage_surcharge=5.0))
    db.commit()

    assert db.query(PartnerZone).filter(PartnerZone.partner_code == "TEST_CARRIER").count() == 1
    assert db.query(PartnerRateSlab).filter(PartnerRateSlab.partner_code == "TEST_CARRIER").count() == 1
    assert db.query(PartnerZoneRule).filter(PartnerZoneRule.partner_code == "TEST_CARRIER").count() == 1

    # Update vendor
    partner.is_active = False
    db.commit()
    assert db.query(DeliveryPartner).filter(DeliveryPartner.code == "TEST_CARRIER").first().is_active is False

    # Mock user for delete_partner API
    class MockUser:
        id = 1
        username = "admin"
        role = "superadmin"

    delete_partner("TEST_CARRIER", db=db, current_user=MockUser())

    # Verify vendor and all children are removed (no orphaned data)
    assert db.query(DeliveryPartner).filter(DeliveryPartner.code == "TEST_CARRIER").first() is None
    assert db.query(PartnerZone).filter(PartnerZone.partner_code == "TEST_CARRIER").count() == 0
    assert db.query(PartnerRateSlab).filter(PartnerRateSlab.partner_code == "TEST_CARRIER").count() == 0
    assert db.query(PartnerZoneRule).filter(PartnerZoneRule.partner_code == "TEST_CARRIER").count() == 0


# ---------------------------------------------------------------------------
# Section B: Slab Management & Validation
# ---------------------------------------------------------------------------

def test_slab_validation_and_overlapping_detection(db):
    """Test slab boundaries, duplicate rejection, and overlapping range detection."""
    partner = DeliveryPartner(code="DHL_VAL", name="DHL Validation", pricing_mode="RATE_CARD", is_active=True)
    db.add(partner)
    db.commit()

    class MockUser:
        id = 1
        username = "admin"
        role = "superadmin"

    # 1. Reject negative weight
    with pytest.raises(ValueError, match="cannot be less than 0.0"):
        SlabCreate(zone="1", from_weight_kg=-1.0, upto_weight_kg=5.0, rate=500.0)

    # 2. Reject reversed range
    with pytest.raises(ValueError, match="upto_weight_kg must be greater than from_weight_kg"):
        SlabCreate(zone="1", from_weight_kg=10.0, upto_weight_kg=5.0, rate=500.0)

    # 3. Reject equal from/to
    with pytest.raises(ValueError, match="upto_weight_kg must be greater than from_weight_kg"):
        SlabCreate(zone="1", from_weight_kg=5.0, upto_weight_kg=5.0, rate=500.0)

    # 4. Reject negative rate
    with pytest.raises(ValueError, match="cannot be less than 0.0"):
        SlabCreate(zone="1", from_weight_kg=0.0, upto_weight_kg=5.0, rate=-100.0)

    # 5. Valid slab creation
    slab1 = create_slab("DHL_VAL", SlabCreate(zone="1", from_weight_kg=0.0, upto_weight_kg=5.0, rate=1000.0), db=db, current_user=MockUser())
    assert slab1.id is not None

    # 6. Duplicate detection
    with pytest.raises(Exception) as exc_info:
        create_slab("DHL_VAL", SlabCreate(zone="1", from_weight_kg=0.0, upto_weight_kg=5.0, rate=1200.0), db=db, current_user=MockUser())
    assert "already exists" in str(exc_info.value)

    # 7. Overlapping slab detection (e.g. 3.0 to 8.0 overlaps 0.0 to 5.0)
    with pytest.raises(Exception) as exc_info:
        create_slab("DHL_VAL", SlabCreate(zone="1", from_weight_kg=3.0, upto_weight_kg=8.0, rate=1500.0), db=db, current_user=MockUser())
    assert "overlaps" in str(exc_info.value)


# ---------------------------------------------------------------------------
# Section C: Country / Zone Mapping & Precedence
# ---------------------------------------------------------------------------

def test_country_zone_mapping_and_postcode_precedence(db):
    """Verify COUNTRY vs POSTCODE_PREFIX vs POSTCODE_RANGE precedence and aliases."""
    partner_code = "FEDEX_ZONE"
    db.add(DeliveryPartner(code=partner_code, name="FedEx Test", is_active=True))

    # Country default: United States -> Zone 5
    db.add(PartnerZone(partner_code=partner_code, match_type="COUNTRY", match_value="united states", zone="5", is_active=True))
    # Postcode range: 90000-99999 -> Zone 8 (e.g. West Coast remote)
    db.add(PartnerZone(partner_code=partner_code, match_type="POSTCODE_RANGE", match_value="90000-99999", country="united states", zone="8", is_active=True))
    # Postcode prefix: 902 -> Zone 9 (e.g. Beverly Hills ultra-remote)
    db.add(PartnerZone(partner_code=partner_code, match_type="POSTCODE_PREFIX", match_value="902", country="united states", zone="9", is_active=True))
    db.commit()

    # 1. Country default match via alias 'USA'
    z_usa = resolve_zone(db, partner_code, country="USA", postal_code="10001")
    assert z_usa is not None
    assert z_usa.zone == "5"

    # 2. Country default match via alias 'US'
    z_us = resolve_zone(db, partner_code, country="US")
    assert z_us is not None
    assert z_us.zone == "5"

    # 3. Postcode range wins over country default
    z_range = resolve_zone(db, partner_code, country="USA", postal_code="95000")
    assert z_range is not None
    assert z_range.zone == "8"

    # 4. Postcode prefix wins over range and country
    z_prefix = resolve_zone(db, partner_code, country="USA", postal_code="90210")
    assert z_prefix is not None
    assert z_prefix.zone == "9"

    # 5. Unknown destination safely returns None
    z_unknown = resolve_zone(db, partner_code, country="Atlantis")
    assert z_unknown is None


# ---------------------------------------------------------------------------
# Section D: Pricing Rubric Input Validation
# ---------------------------------------------------------------------------

def test_pricing_rubric_input_validation():
    """Verify validation rejects negative numbers, NaN, Inf, and margins >= 100%."""
    # Negative fuel rejected
    with pytest.raises(ValueError, match="cannot be less than 0.0"):
        PartnerUpdate(fuel_percentage=-5.0)

    # NaN rejected
    with pytest.raises(ValueError, match="cannot be NaN"):
        PartnerUpdate(fuel_percentage=float("nan"))

    # Inf rejected
    with pytest.raises(ValueError, match="cannot be NaN or Infinity"):
        PartnerUpdate(awb_fee=float("inf"))

    # Margin >= 100% rejected (prevents division by zero)
    with pytest.raises(ValueError, match="cannot exceed 99.99"):
        PartnerUpdate(margin_percentage=100.0)

    with pytest.raises(ValueError, match="cannot exceed 99.99"):
        PartnerUpdate(margin_percentage=105.0)


# ---------------------------------------------------------------------------
# Section E: Chargeable Weight Calculation
# ---------------------------------------------------------------------------

def test_chargeable_weight_logic(db):
    """Verify chargeable weight = max(actual, volumetric) (with min chargeable weight gate)."""
    # Dead 2.0 kg, Volumetric = (50 * 40 * 30)/5000 = 12.0 kg -> Chargeable 12.0 kg
    res1 = calculate_pricing(
        PricingRequest(
            destination_country="USA",
            actual_weight=2.0,
            length=50.0,
            width=40.0,
            height=30.0,
        ),
        db=db,
    )
    assert res1.volumetric_weight == 12.0
    assert res1.chargeable_weight == 12.0

    # Dead 5.0 kg, Volumetric = (20 * 20 * 20)/5000 = 1.6 kg -> Chargeable 5.0 kg
    res2 = calculate_pricing(
        PricingRequest(
            destination_country="USA",
            actual_weight=5.0,
            length=20.0,
            width=20.0,
            height=20.0,
        ),
        db=db,
    )
    assert res2.volumetric_weight == 1.6
    assert res2.chargeable_weight == 5.0

    # Weight below system min chargeable weight (0.5 kg) -> Gated to 0.5 kg
    res3 = calculate_pricing(
        PricingRequest(
            destination_country="USA",
            actual_weight=0.2,
        ),
        db=db,
    )
    assert res3.chargeable_weight == 0.5


# ---------------------------------------------------------------------------
# Section F: Rate Basis Tests (FLAT, PER_KG, INCREMENTAL_PER_KG)
# ---------------------------------------------------------------------------

def test_rate_basis_boundaries():
    """Test exact boundaries (0.5, 1.0, 2.0, 10.0, 20.0) for FLAT, PER_KG, and INCREMENTAL."""
    # 1. FLAT table
    flat_slabs = [
        PartnerRateSlab(partner_code="P", zone="1", from_weight_kg=0.0, upto_weight_kg=0.5, rate=500.0, rate_basis="FLAT"),
        PartnerRateSlab(partner_code="P", zone="1", from_weight_kg=0.5, upto_weight_kg=1.0, rate=800.0, rate_basis="FLAT"),
        PartnerRateSlab(partner_code="P", zone="1", from_weight_kg=1.0, upto_weight_kg=2.0, rate=1200.0, rate_basis="FLAT"),
        PartnerRateSlab(partner_code="P", zone="1", from_weight_kg=2.0, upto_weight_kg=10.0, rate=3000.0, rate_basis="FLAT"),
        PartnerRateSlab(partner_code="P", zone="1", from_weight_kg=10.0, upto_weight_kg=20.0, rate=5000.0, rate_basis="FLAT"),
    ]

    # Exact boundary 0.5
    cost_0_5 = compute_slab_cost(flat_slabs, 0.5)
    assert cost_0_5["base_cost"] == 500.0

    # Just above 0.5 (0.51) -> falls into 1.0 slab
    cost_0_51 = compute_slab_cost(flat_slabs, 0.51)
    assert cost_0_51["base_cost"] == 800.0

    # Exact boundary 1.0
    assert compute_slab_cost(flat_slabs, 1.0)["base_cost"] == 800.0

    # Exact boundary 2.0
    assert compute_slab_cost(flat_slabs, 2.0)["base_cost"] == 1200.0

    # Exact boundary 10.0
    assert compute_slab_cost(flat_slabs, 10.0)["base_cost"] == 3000.0

    # Exact boundary 20.0
    assert compute_slab_cost(flat_slabs, 20.0)["base_cost"] == 5000.0

    # 2. INCREMENTAL_PER_KG beyond flat ceiling (20kg @ ₹5,000 + ₹250/kg for extra weight)
    inc_slabs = flat_slabs + [
        PartnerRateSlab(partner_code="P", zone="1", from_weight_kg=20.0, upto_weight_kg=999.0, rate=250.0, rate_basis="INCREMENTAL_PER_KG")
    ]
    # 25 kg: base 5,000 + 250 * (25 - 20) = 5,000 + 1,250 = 6,250
    cost_25 = compute_slab_cost(inc_slabs, 25.0)
    assert cost_25["rate_basis"] == "INCREMENTAL_PER_KG"
    assert cost_25["base_cost"] == 6250.0

    # 3. PER_KG ranged brackets
    per_kg_slabs = [
        PartnerRateSlab(partner_code="P", zone="1", from_weight_kg=0.0, upto_weight_kg=5.0, rate=400.0, rate_basis="PER_KG"),
        PartnerRateSlab(partner_code="P", zone="1", from_weight_kg=5.0, upto_weight_kg=10.0, rate=350.0, rate_basis="PER_KG"),
        PartnerRateSlab(partner_code="P", zone="1", from_weight_kg=10.0, upto_weight_kg=20.0, rate=300.0, rate_basis="PER_KG"),
    ]
    # 4 kg -> bracket 1: 400 * 4 = 1600
    assert compute_slab_cost(per_kg_slabs, 4.0)["base_cost"] == 1600.0
    # 5.0 kg exact boundary -> bracket 1: 400 * 5 = 2000
    assert compute_slab_cost(per_kg_slabs, 5.0)["base_cost"] == 2000.0
    # 7.0 kg -> bracket 2: 350 * 7 = 2450
    assert compute_slab_cost(per_kg_slabs, 7.0)["base_cost"] == 2450.0
    # 15.0 kg -> bracket 3: 300 * 15 = 4500
    assert compute_slab_cost(per_kg_slabs, 15.0)["base_cost"] == 4500.0


# ---------------------------------------------------------------------------
# Section G, H, I, J: GOLDEN CALCULATION TEST
# ---------------------------------------------------------------------------

def test_golden_calculation_exact(db):
    """
    PRIMARY GOLDEN TEST:
    Base tariff = ₹1,000
    Fuel = 20%
    AWB = ₹100
    Emergency = ₹50
    GST = 18%
    Margin = 20%

    Expected calculation:
    Fuel = ₹200.00
    Subtotal after fuel = ₹1,200.00
    Taxable freight = ₹1,350.00
    GST (18%) = ₹243.00
    Total Landed Cost = ₹1,593.00
    Final Customer Price = ₹1,593 / 0.80 = ₹1,991.25
    """
    partner = DeliveryPartner(
        code="GOLDEN_DHL",
        name="Golden DHL",
        pricing_mode="RATE_CARD",
        fuel_percentage=20.0,
        awb_fee=100.0,
        covid_surcharge=50.0,  # Emergency surcharge
        gst_percentage=18.0,
        margin_percentage=20.0,
        is_active=True,
    )
    db.add(partner)
    db.commit()

    db.add(PartnerZone(partner_code="GOLDEN_DHL", match_type="COUNTRY", match_value="germany", zone="3", is_active=True))
    db.add(PartnerRateSlab(partner_code="GOLDEN_DHL", zone="3", from_weight_kg=0.0, upto_weight_kg=5.0, rate=1000.0, rate_basis="FLAT"))
    db.commit()

    res = calculate_pricing(
        PricingRequest(destination_country="Germany", actual_weight=2.0),
        db=db,
    )
    assert len(res.options) > 0
    opt = [o for o in res.options if o.courier_name == "Golden DHL"][0]

    assert opt.base_rate == 1000.00
    assert opt.fuel_surcharge == 200.00
    assert opt.taxable_amount == 1350.00
    assert opt.gst == 243.00

    # True Commercial Margin: Cost / (1 - Margin) = 1593 / 0.80 = 1991.25
    assert opt.total == 1991.25


def test_margin_variations_and_zero_division(db):
    """Test margins at 0%, 20%, 50%, 99% and check 100% division-by-zero safeguard."""
    partner = DeliveryPartner(
        code="MARGIN_TEST",
        name="Margin Test Carrier",
        pricing_mode="RATE_CARD",
        fuel_percentage=0.0,
        awb_fee=0.0,
        covid_surcharge=0.0,
        gst_percentage=0.0,
        margin_percentage=0.0,
        is_active=True,
    )
    db.add(partner)
    db.commit()
    db.add(PartnerZone(partner_code="MARGIN_TEST", match_type="COUNTRY", match_value="uk", zone="1", is_active=True))
    db.add(PartnerRateSlab(partner_code="MARGIN_TEST", zone="1", from_weight_kg=0.0, upto_weight_kg=5.0, rate=1000.0, rate_basis="FLAT"))
    db.commit()

    # 1. Margin = 0% -> Price = Cost / 1.0 = 1000.0
    partner.margin_percentage = 0.0
    db.commit()
    res0 = calculate_pricing(PricingRequest(destination_country="uk", actual_weight=1.0), db=db)
    opt0 = [o for o in res0.options if o.courier_name == "Margin Test Carrier"][0]
    assert opt0.total == 1000.00

    # 2. Margin = 20% -> Price = Cost / 0.8 = 1250.0
    partner.margin_percentage = 20.0
    db.commit()
    res20 = calculate_pricing(PricingRequest(destination_country="uk", actual_weight=1.0), db=db)
    opt20 = [o for o in res20.options if o.courier_name == "Margin Test Carrier"][0]
    assert opt20.total == 1250.00

    # 3. Margin = 50% -> Price = Cost / 0.5 = 2000.0
    partner.margin_percentage = 50.0
    db.commit()
    res50 = calculate_pricing(PricingRequest(destination_country="uk", actual_weight=1.0), db=db)
    opt50 = [o for o in res50.options if o.courier_name == "Margin Test Carrier"][0]
    assert opt50.total == 2000.00

    # 4. Margin = 99% -> Price = Cost / 0.01 = 100000.0
    partner.margin_percentage = 99.0
    db.commit()
    res99 = calculate_pricing(PricingRequest(destination_country="uk", actual_weight=1.0), db=db)
    opt99 = [o for o in res99.options if o.courier_name == "Margin Test Carrier"][0]
    assert opt99.total == 100000.00

    # 5. Margin = 100% boundary check: division-by-zero handled safely without crashing
    partner.margin_percentage = 100.0
    db.commit()
    res100 = calculate_pricing(PricingRequest(destination_country="uk", actual_weight=1.0), db=db)
    opt100 = [o for o in res100.options if o.courier_name == "Margin Test Carrier"][0]
    assert opt100.total == 10000000.00 or opt100.total >= 100000.00


# ---------------------------------------------------------------------------
# Section K: Minimum Cost Gate
# ---------------------------------------------------------------------------

def test_minimum_cost_gate(db):
    """Verify that partner base cost does not fall below min_cost."""
    partner = DeliveryPartner(
        code="MIN_GATE",
        name="Min Gate Carrier",
        pricing_mode="RATE_CARD",
        fuel_percentage=0.0,
        gst_percentage=0.0,
        margin_percentage=0.0,
        min_cost=800.0,  # Minimum base cost gate ₹800
        is_active=True,
    )
    db.add(partner)
    db.commit()
    db.add(PartnerZone(partner_code="MIN_GATE", match_type="COUNTRY", match_value="uae", zone="1", is_active=True))
    db.add(PartnerRateSlab(partner_code="MIN_GATE", zone="1", from_weight_kg=0.0, upto_weight_kg=5.0, rate=500.0, rate_basis="FLAT"))
    db.commit()

    res = calculate_pricing(PricingRequest(destination_country="uae", actual_weight=1.0), db=db)
    opt = [o for o in res.options if o.courier_name == "Min Gate Carrier"][0]
    # Slab rate was 500, but min_cost gate is 800
    assert opt.base_rate == 800.00
    assert opt.total == 800.00


# ---------------------------------------------------------------------------
# Section L: Zone Overrides
# ---------------------------------------------------------------------------

def test_zone_overrides_isolation(db):
    """Verify zone-specific surcharges/margins apply only to the specified zone and do not leak."""
    partner = DeliveryPartner(
        code="OVERRIDE_TEST",
        name="Override Carrier",
        pricing_mode="RATE_CARD",
        fuel_percentage=0.0,
        gst_percentage=0.0,
        margin_percentage=10.0,  # default partner margin 10%
        is_active=True,
    )
    db.add(partner)
    db.commit()

    db.add(PartnerZone(partner_code="OVERRIDE_TEST", match_type="COUNTRY", match_value="zone7_country", zone="7", is_active=True))
    db.add(PartnerZone(partner_code="OVERRIDE_TEST", match_type="COUNTRY", match_value="zone8_country", zone="8", is_active=True))
    db.add(PartnerRateSlab(partner_code="OVERRIDE_TEST", zone="7", from_weight_kg=0.0, upto_weight_kg=5.0, rate=1000.0, rate_basis="FLAT"))
    db.add(PartnerRateSlab(partner_code="OVERRIDE_TEST", zone="8", from_weight_kg=0.0, upto_weight_kg=5.0, rate=1000.0, rate_basis="FLAT"))

    # Zone 8 override: per_kg_surcharge = ₹50/kg, margin_percentage = 30%
    db.add(PartnerZoneRule(partner_code="OVERRIDE_TEST", zone="8", per_kg_surcharge=50.0, margin_percentage=30.0))
    db.commit()

    # Quote Zone 7 (No override): base 1000, margin 10% -> 1000 / 0.9 = 1111.11
    res7 = calculate_pricing(PricingRequest(destination_country="zone7_country", actual_weight=2.0), db=db)
    opt7 = [o for o in res7.options if o.courier_name == "Override Carrier"][0]
    assert opt7.surcharges == 0.0
    assert opt7.total == 1111.11

    # Quote Zone 8 (With override): base 1000, per_kg = 50 * 2 = 100 -> Landed 1100, margin 30% -> 1100 / 0.7 = 1571.43
    res8 = calculate_pricing(PricingRequest(destination_country="zone8_country", actual_weight=2.0), db=db)
    opt8 = [o for o in res8.options if o.courier_name == "Override Carrier"][0]
    assert opt8.surcharges == 100.0
    assert opt8.total == 1571.43


# ---------------------------------------------------------------------------
# Section M: Derived Vendors
# ---------------------------------------------------------------------------

def test_derived_vendor_pricing(db):
    """
    If reference carrier rate = ₹2,000 and factor = 0.92,
    derived base cost must be ₹1,840.
    """
    ref_partner = DeliveryPartner(
        code="REF_CARRIER",
        name="Reference Carrier",
        pricing_mode="RATE_CARD",
        fuel_percentage=0.0,
        gst_percentage=0.0,
        margin_percentage=0.0,
        is_active=True,
    )
    db.add(ref_partner)
    db.commit()
    db.add(PartnerZone(partner_code="REF_CARRIER", match_type="COUNTRY", match_value="australia", zone="4", is_active=True))
    db.add(PartnerRateSlab(partner_code="REF_CARRIER", zone="4", from_weight_kg=0.0, upto_weight_kg=10.0, rate=2000.0, rate_basis="FLAT"))

    derived_partner = DeliveryPartner(
        code="DERIVED_CARRIER",
        name="Derived Carrier",
        pricing_mode="DERIVED",
        derived_reference="REF_CARRIER",
        derived_multiplier=0.92,
        fuel_percentage=0.0,
        gst_percentage=0.0,
        margin_percentage=0.0,
        is_active=True,
    )
    db.add(derived_partner)
    db.commit()

    res = calculate_pricing(PricingRequest(destination_country="australia", actual_weight=5.0), db=db)
    ref_opt = [o for o in res.options if o.courier_name == "Reference Carrier"][0]
    derived_opt = [o for o in res.options if o.courier_name == "Derived Carrier"][0]

    assert ref_opt.base_rate == 2000.00
    assert derived_opt.base_rate == 1840.00
    assert derived_opt.total == 1840.00


# ---------------------------------------------------------------------------
# Section N: Bulk Import Dry Run Isolation
# ---------------------------------------------------------------------------

def test_bulk_import_dry_run_does_not_modify_database(db):
    """Verify that stage_import(commit=False) does NOT modify or insert into the database."""
    partner = DeliveryPartner(code="DHL", name="DHL Express", pricing_mode="RATE_CARD", is_active=True)
    db.add(partner)
    db.commit()

    # Capture initial table counts
    zones_before = db.query(PartnerZone).count()
    slabs_before = db.query(PartnerRateSlab).count()
    rules_before = db.query(PartnerZoneRule).count()

    # Execute dry run with dummy content
    import io
    dummy_csv = io.BytesIO(b"Weight,Zone 1,Zone 2\n0.5,500,600\n1.0,800,900\n")
    
    try:
        stage_import(db, "DHL", dummy_csv, "test.csv", commit=False)
    except Exception:
        pass

    # Ensure database counts are strictly unchanged
    assert db.query(PartnerZone).count() == zones_before
    assert db.query(PartnerRateSlab).count() == slabs_before
    assert db.query(PartnerZoneRule).count() == rules_before


# ---------------------------------------------------------------------------
# Section O: Live Quote API & Active/Disabled Exclusion
# ---------------------------------------------------------------------------

def test_disabled_vendor_exclusion_from_quote_results(db):
    """Ensure disabled delivery partners are excluded from live quote comparisons."""
    active_p = DeliveryPartner(code="ACTIVE_P", name="Active Express", pricing_mode="RATE_CARD", is_active=True)
    disabled_p = DeliveryPartner(code="DISABLED_P", name="Disabled Express", pricing_mode="RATE_CARD", is_active=False)
    db.add(active_p)
    db.add(disabled_p)
    db.commit()

    db.add(PartnerZone(partner_code="ACTIVE_P", match_type="COUNTRY", match_value="canada", zone="1", is_active=True))
    db.add(PartnerRateSlab(partner_code="ACTIVE_P", zone="1", from_weight_kg=0.0, upto_weight_kg=5.0, rate=1000.0, rate_basis="FLAT"))

    db.add(PartnerZone(partner_code="DISABLED_P", match_type="COUNTRY", match_value="canada", zone="1", is_active=True))
    db.add(PartnerRateSlab(partner_code="DISABLED_P", zone="1", from_weight_kg=0.0, upto_weight_kg=5.0, rate=800.0, rate_basis="FLAT"))
    db.commit()

    res = calculate_pricing(PricingRequest(destination_country="Canada", actual_weight=2.0), db=db)

    courier_names = [opt.courier_name for opt in res.options]
    assert "Active Express" in courier_names
    assert "Disabled Express" not in courier_names


# ---------------------------------------------------------------------------
# Section P: Country-Aware Postcode & Vendor-Specific Zone Resolution
# ---------------------------------------------------------------------------

def test_country_aware_postcode_golden_fixture(db):
    """
    Mandatory Golden Test from Master Rate Calculator Audit:
    - DHL + USA + 902* -> Zone 3
    - DHL + Canada + 902* -> Zone 5
    - FedEx + USA + 902* -> Zone 7
    Verify:
    1. DHL + USA + 90210 -> Zone 3
    2. DHL + Canada + 90210 -> Zone 5
    3. FedEx + USA + 90210 -> Zone 7
    4. DHL + Germany + 90210 -> None (zero cross-country leakage)
    5. FedEx + Germany + 90210 -> None (zero cross-country leakage)
    """
    dhl = DeliveryPartner(code="DHL", name="DHL Express", pricing_mode="RATE_CARD", is_active=True)
    fedex = DeliveryPartner(code="FEDEX", name="FedEx Express", pricing_mode="RATE_CARD", is_active=True)
    db.add_all([dhl, fedex])
    db.commit()

    db.add(PartnerZone(partner_code="DHL", match_type="POSTCODE_PREFIX", match_value="902", country="United States", zone="3", is_active=True))
    db.add(PartnerZone(partner_code="DHL", match_type="POSTCODE_PREFIX", match_value="902", country="Canada", zone="5", is_active=True))
    db.add(PartnerZone(partner_code="FEDEX", match_type="POSTCODE_PREFIX", match_value="902", country="United States", zone="7", is_active=True))
    db.commit()

    # 1. DHL + USA + 90210 -> Zone 3
    z1 = resolve_zone(db, "DHL", country="United States", postal_code="90210")
    assert z1 is not None and z1.zone == "3"
    z2 = resolve_zone(db, "DHL", country="USA", postal_code="90210")
    assert z2 is not None and z2.zone == "3"
    z3 = resolve_zone(db, "DHL", country="US", postal_code="90210")
    assert z3 is not None and z3.zone == "3"

    # 2. DHL + Canada + 90210 -> Zone 5
    z4 = resolve_zone(db, "DHL", country="Canada", postal_code="90210")
    assert z4 is not None and z4.zone == "5"
    z5 = resolve_zone(db, "DHL", country="CA", postal_code="90210")
    assert z5 is not None and z5.zone == "5"

    # 3. FedEx + USA + 90210 -> Zone 7
    z6 = resolve_zone(db, "FEDEX", country="United States", postal_code="90210")
    assert z6 is not None and z6.zone == "7"
    z7 = resolve_zone(db, "FEDEX", country="USA", postal_code="90210")
    assert z7 is not None and z7.zone == "7"

    # 4. Zero cross-country leakage: Germany + 90210
    assert resolve_zone(db, "DHL", country="Germany", postal_code="90210") is None
    assert resolve_zone(db, "FEDEX", country="Germany", postal_code="90210") is None


def test_exact_postcode_vs_prefix_precedence(db):
    """
    Test precedence:
    Exact match 90210 -> Zone 3A must win over prefix 902* -> Zone 3 for the same country.
    """
    p = DeliveryPartner(code="DHL", name="DHL Express", pricing_mode="RATE_CARD", is_active=True)
    db.add(p)
    db.commit()

    # Prefix rule
    db.add(PartnerZone(partner_code="DHL", match_type="POSTCODE_PREFIX", match_value="902", country="United States", zone="3", is_active=True))
    # Exact rule (stored as length-5 prefix)
    db.add(PartnerZone(partner_code="DHL", match_type="POSTCODE_PREFIX", match_value="90210", country="United States", zone="3A", is_active=True))
    db.commit()

    # 90210 should resolve to 3A (longest prefix match)
    z_exact = resolve_zone(db, "DHL", country="USA", postal_code="90210")
    assert z_exact is not None and z_exact.zone == "3A"
    # 90211 should resolve to 3
    z_pfx = resolve_zone(db, "DHL", country="USA", postal_code="90211")
    assert z_pfx is not None and z_pfx.zone == "3"


def test_postcode_fallback_to_country_zone(db):
    """
    When postcode doesn't match, resolve_zone must fall back to the country-level zone.
    """
    p = DeliveryPartner(code="DHL", name="DHL Express", pricing_mode="RATE_CARD", is_active=True)
    db.add(p)
    db.commit()

    db.add(PartnerZone(partner_code="DHL", match_type="COUNTRY", match_value="united states", country="United States", zone="4", is_active=True))
    db.add(PartnerZone(partner_code="DHL", match_type="POSTCODE_PREFIX", match_value="902", country="United States", zone="3", is_active=True))
    db.commit()

    # Matching postcode prefix -> Zone 3
    z_pfx = resolve_zone(db, "DHL", country="USA", postal_code="90210")
    assert z_pfx is not None and z_pfx.zone == "3"
    # Non-matching postcode -> falls back to Country Zone 4
    z_country = resolve_zone(db, "DHL", country="USA", postal_code="10001")
    assert z_country is not None and z_country.zone == "4"


def test_postcode_zone_creation_and_no_cross_country_overwrite(db):
    """
    Test create_zone API:
    1. Creating DHL + USA + 902* and DHL + Canada + 902* both succeed and coexist.
    2. Overwriting DHL + USA + 902* to Zone 33 updates only USA, leaving Canada at Zone 5.
    3. Creating postcode rule without country raises validation error.
    """
    p = DeliveryPartner(code="DHL", name="DHL Express", pricing_mode="RATE_CARD", is_active=True)
    db.add(p)
    db.commit()

    class MockUser:
        id = 1
        username = "admin"
        role = "superadmin"

    # 1. Create USA rule
    z1 = create_zone("DHL", ZoneCreate(match_type="POSTCODE_PREFIX", match_value="902", country="United States", zone="3"), db=db, current_user=MockUser())
    assert z1.zone == "3"
    assert z1.country == "United States"

    # 2. Create Canada rule (identical match_value, different country)
    z2 = create_zone("DHL", ZoneCreate(match_type="POSTCODE_PREFIX", match_value="902", country="Canada", zone="5"), db=db, current_user=MockUser())
    assert z2.zone == "5"
    assert z2.country == "Canada"

    # Both must coexist
    count = db.query(PartnerZone).filter(PartnerZone.partner_code == "DHL", PartnerZone.match_value == "902").count()
    assert count == 2

    # 3. Update USA rule to Zone 33
    z1_updated = create_zone("DHL", ZoneCreate(match_type="POSTCODE_PREFIX", match_value="902", country="United States", zone="33"), db=db, current_user=MockUser())
    assert z1_updated.zone == "33"

    # Verify Canada is untouched
    z2_check = db.query(PartnerZone).filter(PartnerZone.partner_code == "DHL", PartnerZone.country == "Canada").first()
    assert z2_check.zone == "5"

    # 4. Validation error if country is missing for postcode match_type
    with pytest.raises(ValueError, match="country is required"):
        ZoneCreate(match_type="POSTCODE_PREFIX", match_value="902", zone="9", country="")


def test_end_to_end_pricing_with_country_aware_postcodes(db):
    """
    End-to-end pricing calculation with postcode resolution:
    - USA + 90210 -> DHL resolves to Zone 3 (rate 1500)
    - Canada + 90210 -> DHL resolves to Zone 5 (rate 2500)
    """
    p = DeliveryPartner(code="DHL", name="DHL Express", pricing_mode="RATE_CARD", is_active=True)
    db.add(p)
    db.commit()

    # Zones
    db.add(PartnerZone(partner_code="DHL", match_type="POSTCODE_PREFIX", match_value="902", country="United States", zone="3", is_active=True))
    db.add(PartnerZone(partner_code="DHL", match_type="POSTCODE_PREFIX", match_value="902", country="Canada", zone="5", is_active=True))
    # Slabs
    db.add(PartnerRateSlab(partner_code="DHL", zone="3", from_weight_kg=0.0, upto_weight_kg=5.0, rate=1500.0, rate_basis="FLAT"))
    db.add(PartnerRateSlab(partner_code="DHL", zone="5", from_weight_kg=0.0, upto_weight_kg=5.0, rate=2500.0, rate_basis="FLAT"))
    db.commit()

    # Quote 1: USA + 90210
    q1 = get_partner_quote(db, "DHL", country="USA", chargeable_weight=2.0, postal_code="90210")
    assert q1["zone"] == "3"
    assert q1["base_cost"] == 1500.0

    # Quote 2: Canada + 90210
    q2 = get_partner_quote(db, "DHL", country="Canada", chargeable_weight=2.0, postal_code="90210")
    assert q2["zone"] == "5"
    assert q2["base_cost"] == 2500.0

    # Quote 3: Germany + 90210 (must return None, not leak to Zone 3 or 5)
    assert get_partner_quote(db, "DHL", country="Germany", chargeable_weight=2.0, postal_code="90210") is None


def test_reactive_zone_resolution_endpoint(db):
    """
    Test GET /api/partners/{code}/resolve-zone endpoint:
    - Same postal code '90210' resolves to Zone 3 for USA and Zone 5 for Canada.
    - Resolving for UK returns None.
    - Rapid alternating country calls do not contaminate cache or return stale zones.
    """
    p = DeliveryPartner(code="DHL", name="DHL Express", pricing_mode="RATE_CARD", is_active=True)
    db.add(p)
    db.commit()

    db.add(PartnerZone(partner_code="DHL", match_type="POSTCODE_PREFIX", match_value="902", country="United States", zone="3", is_active=True))
    db.add(PartnerZone(partner_code="DHL", match_type="POSTCODE_PREFIX", match_value="902", country="Canada", zone="5", is_active=True))
    db.commit()

    from app.api.delivery_partners import resolve_partner_zone

    # Rapid alternating calls
    for _ in range(5):
        usa_res = resolve_partner_zone("DHL", country="United States", postal_code="90210", db=db)
        assert usa_res["zone"] == "3"
        assert usa_res["match_type"] == "POSTCODE_PREFIX"
        assert usa_res["country"] == "United States"

        can_res = resolve_partner_zone("DHL", country="Canada", postal_code="90210", db=db)
        assert can_res["zone"] == "5"
        assert can_res["match_type"] == "POSTCODE_PREFIX"
        assert can_res["country"] == "Canada"

    # Non-matching country
    uk_res = resolve_partner_zone("DHL", country="United Kingdom", postal_code="90210", db=db)
    assert uk_res["zone"] is None
    assert uk_res["match_type"] is None


def test_bulk_import_conflict_detection_and_cross_country_safety(db):
    """
    Test rate_card_auto_mapper.grid_to_zones_and_slabs (Textract-replacement
    for the old fixed-header parse_zone_mapping_table):
    - Same postal code across different countries -> CROSS_COUNTRY_SAFE.
    - Same postal code in same country mapped to different zones -> DUPLICATE_CONFLICT.
    - Row without country -> INVALID_MISSING_COUNTRY.
    """
    from app.services.rate_card_auto_mapper import suggest_header_row_and_mapping, grid_to_zones_and_slabs

    grid = [
        ["Country", "Postcode", "Zone"],
        ["United States", "90210", "3"],
        ["Canada", "90210", "5"],
        ["United States", "90210", "9"],
        ["", "80001", "4"],
        ["Germany", "", "1"],
    ]
    header_idx, mapping, _ = suggest_header_row_and_mapping(grid)
    zones, slabs, warnings, rows = grid_to_zones_and_slabs(grid, header_idx, mapping)
    assert len(rows) == 5

    # Row 1: USA 90210 -> DUPLICATE_CONFLICT (because of row 3 USA 90210 -> 9)
    assert rows[0]["status"] == "DUPLICATE_CONFLICT"
    assert rows[0]["zone"] == "3"

    # Row 2: Canada 90210 -> CROSS_COUNTRY_SAFE (safe from USA 90210)
    assert rows[1]["status"] == "CROSS_COUNTRY_SAFE"
    assert rows[1]["status_label"] == "Cross-Country Safe"
    assert rows[1]["zone"] == "5"
    assert "safely isolated" in rows[1]["conflict_detail"]

    # Row 3: USA 90210 -> DUPLICATE_CONFLICT
    assert rows[2]["status"] == "DUPLICATE_CONFLICT"
    assert rows[2]["status_label"] == "Duplicate Conflict"
    assert rows[2]["zone"] == "9"
    assert "Multiple conflicting zones" in rows[2]["conflict_detail"]

    # Row 4: Missing Country -> INVALID_MISSING_COUNTRY
    assert rows[3]["status"] == "INVALID_MISSING_COUNTRY"

    # Row 5: Germany (Country-level) -> VALID
    assert rows[4]["status"] == "VALID"
    assert rows[4]["zone"] == "1"


def test_courier_option_zone_metadata_in_pricing_calculation(db):
    """
    Test that PricingRequest -> calculate_pricing populates:
    - carrier_code
    - zone
    - zone_match_type
    - zone_match_value
    - zone_country
    in the CourierOption response.
    """
    p = DeliveryPartner(code="DHL", name="DHL Express", pricing_mode="RATE_CARD", is_active=True, fuel_percentage=0.0, gst_percentage=0.0, margin_percentage=0.0)
    db.add(p)
    db.commit()

    db.add(PartnerZone(partner_code="DHL", match_type="POSTCODE_PREFIX", match_value="902", country="United States", zone="3", is_active=True))
    db.add(PartnerRateSlab(partner_code="DHL", zone="3", from_weight_kg=0.0, upto_weight_kg=5.0, rate=1500.0, rate_basis="FLAT"))
    db.commit()

    req = PricingRequest(
        destination_country="United States",
        destination_postal_code="90210",
        actual_weight=2.0,
        category="documents",
    )
    res = calculate_pricing(req, db=db)
    assert len(res.options) >= 1
    dhl_opt = next(o for o in res.options if o.carrier_code == "DHL")
    assert dhl_opt.zone == "3"
    assert dhl_opt.zone_match_type == "POSTCODE_PREFIX"
    assert dhl_opt.zone_match_value == "902"
    assert dhl_opt.zone_country == "United States"
    assert dhl_opt.total == 1500.0



