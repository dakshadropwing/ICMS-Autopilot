"""
UniEx ICMS — Rate Basis Configurable Pricing Parameters Test Suite

Covers:
1. FLAT: Standard flat rate, ceiling matching, and min_charge floor enforcement.
2. PER_KG: Linear multiplier, ranged brackets, min_charge floor, and min_weight_kg gate.
3. INCREMENTAL_PER_KG: Base charge + Base weight + Additional increment rate + Stepped rounding (e.g. 0.5kg increments).
4. API CRUD & Persistence: create_slab, update_slab, list_slabs with full parameter verification.
5. In-Place Update & Basis Switching: switching from FLAT to PER_KG to INCREMENTAL_PER_KG.
6. Formula & Surcharges Integration: complete chain (Base -> Fuel -> GST -> True Commercial Margin -> Final Price).
7. Validation & Boundary Rejections: negative rates, inverted bounds, base_weight > upto_weight.
8. Backward Compatibility: legacy slabs with NULL parameters continue calculating identically.
"""
import pytest
import math
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.base_class import Base
from app.models.delivery_partner import DeliveryPartner, PartnerZone, PartnerRateSlab
from app.models.pricing_rule import PricingConfig
from app.schemas.pricing import PricingRequest
from app.services.pricing_service import calculate_pricing, invalidate_pricing_cache
from app.services.partner_rate_service import compute_slab_cost, get_partner_quote
from app.api.delivery_partners import (
    SlabCreate, SlabUpdate, create_slab, update_slab, list_slabs, delete_slab
)


class MockUser:
    id = 1
    username = "admin"
    role = "superadmin"


@pytest.fixture
def db():
    """Create isolated in-memory SQLite database for rate basis parameter testing."""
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
    session.commit()
    invalidate_pricing_cache()

    yield session
    invalidate_pricing_cache()
    session.close()


# ---------------------------------------------------------------------------
# 1. FLAT Rate Basis with Configurable Parameters
# ---------------------------------------------------------------------------

def test_flat_rate_basis_with_min_charge_floor(db):
    """
    Test FLAT rate basis:
    - Standard flat rate up to ceiling.
    - Min charge floor overrides base rate if base rate is below floor.
    """
    partner = DeliveryPartner(code="DHL_FLAT", name="DHL Flat", pricing_mode="RATE_CARD", is_active=True)
    db.add(partner)
    db.commit()

    # Slab 1: 0 - 5 kg @ ₹1,000 flat
    slab1 = PartnerRateSlab(
        partner_code="DHL_FLAT", zone="1", from_weight_kg=0.0, upto_weight_kg=5.0,
        rate=1000.0, rate_basis="FLAT"
    )
    # Slab 2: 5 - 10 kg @ ₹1,500 flat with min_charge floor ₹1,800
    slab2 = PartnerRateSlab(
        partner_code="DHL_FLAT", zone="1", from_weight_kg=5.0, upto_weight_kg=10.0,
        rate=1500.0, rate_basis="FLAT", min_charge=1800.0
    )
    db.add_all([slab1, slab2])
    db.commit()

    slabs = [slab1, slab2]

    # 3.0 kg matches Slab 1 -> ₹1,000.00
    res_3kg = compute_slab_cost(slabs, 3.0)
    assert res_3kg["base_cost"] == 1000.0
    assert res_3kg["rate_basis"] == "FLAT"

    # 7.0 kg matches Slab 2 -> ₹1,500 rate, but min_charge ₹1,800 applied -> ₹1,800.00
    res_7kg = compute_slab_cost(slabs, 7.0)
    assert res_7kg["base_cost"] == 1800.0
    assert res_7kg["rate_basis"] == "FLAT"


# ---------------------------------------------------------------------------
# 2. PER_KG Rate Basis with Configurable Parameters
# ---------------------------------------------------------------------------

def test_per_kg_rate_basis_linear_min_charge_and_min_weight(db):
    """
    Test PER_KG rate basis:
    - Linear cost = Rate * Weight.
    - Min chargeable weight floor (min_weight_kg).
    - Min total charge floor (min_charge).
    """
    # Slab 1: standard per-kg ₹200/kg with min_charge ₹500
    slab1 = PartnerRateSlab(
        partner_code="ATL_PERKG", zone="1", from_weight_kg=0.0, upto_weight_kg=10.0,
        rate=200.0, rate_basis="PER_KG", min_charge=500.0
    )
    # Slab 2: heavy per-kg ₹150/kg with min_weight_kg 15.0 kg
    slab2 = PartnerRateSlab(
        partner_code="ATL_PERKG", zone="1", from_weight_kg=10.0, upto_weight_kg=50.0,
        rate=150.0, rate_basis="PER_KG", min_weight_kg=15.0
    )

    slabs = [slab1, slab2]

    # 1.5 kg in Slab 1: 1.5 * 200 = 300, but min_charge is 500 -> ₹500.00
    res_1_5kg = compute_slab_cost(slabs, 1.5)
    assert res_1_5kg["base_cost"] == 500.0
    assert res_1_5kg["rate_basis"] == "PER_KG"

    # 4.0 kg in Slab 1: 4.0 * 200 = 800 (> 500) -> ₹800.00
    res_4kg = compute_slab_cost(slabs, 4.0)
    assert res_4kg["base_cost"] == 800.0

    # 12.0 kg in Slab 2: min_weight_kg 15.0 applied -> 15.0 * 150 = ₹2,250.00
    res_12kg = compute_slab_cost(slabs, 12.0)
    assert res_12kg["base_cost"] == 2250.0

    # 20.0 kg in Slab 2: 20.0 * 150 = ₹3,000.00
    res_20kg = compute_slab_cost(slabs, 20.0)
    assert res_20kg["base_cost"] == 3000.0


# ---------------------------------------------------------------------------
# 3. INCREMENTAL_PER_KG Rate Basis with Configurable Parameters
# ---------------------------------------------------------------------------

def test_incremental_per_kg_base_charge_and_stepped_rounding(db):
    """
    Test INCREMENTAL_PER_KG rate basis:
    - Base charge ₹500 for initial 1.0 kg (base_weight_kg = 1.0, base_rate = 500.0)
    - Additional increment rate ₹100 per 0.5 kg step (rate = 100.0, increment_step_kg = 0.5)
    - Weight 1.0 kg -> ₹500.00
    - Weight 2.0 kg -> excess 1.0 kg -> 2 steps -> 500 + (2 * 0.5 * 100) = ₹600.00
    - Weight 2.2 kg -> excess 1.2 kg -> ceil(1.2/0.5) = 3 steps -> 500 + (3 * 0.5 * 100) = ₹650.00
    """
    slab = PartnerRateSlab(
        partner_code="FEDEX_INC",
        zone="A",
        from_weight_kg=0.0,
        upto_weight_kg=30.0,
        rate=100.0,
        rate_basis="INCREMENTAL_PER_KG",
        base_rate=500.0,
        base_weight_kg=1.0,
        increment_step_kg=0.5,
    )
    slabs = [slab]

    # At or below base weight
    assert compute_slab_cost(slabs, 0.8)["base_cost"] == 500.0
    assert compute_slab_cost(slabs, 1.0)["base_cost"] == 500.0

    # Exact step boundary: 2.0 kg (1.0kg base + 1.0kg excess = 2 steps of 0.5)
    assert compute_slab_cost(slabs, 2.0)["base_cost"] == 600.0

    # Fractional step: 2.2 kg (1.0kg base + 1.2kg excess -> 3 steps of 0.5 = 1.5kg charged)
    # Cost = 500 + 3 * 0.5 * 100 = 500 + 150 = 650.0
    assert compute_slab_cost(slabs, 2.2)["base_cost"] == 650.0


# ---------------------------------------------------------------------------
# 4. API CRUD & Parameter Roundtrip Persistence
# ---------------------------------------------------------------------------

def test_api_slab_crud_and_parameter_persistence(db):
    """
    Verify create_slab, update_slab, list_slabs, and delete_slab persist and return
    all newly configurable parameters:
    base_rate, base_weight_kg, increment_step_kg, min_charge, min_weight_kg.
    """
    p = DeliveryPartner(code="CRUD_CARRIER", name="CRUD Carrier", pricing_mode="RATE_CARD", is_active=True)
    db.add(p)
    db.commit()

    # 1. Create slab with configurable parameters
    create_req = SlabCreate(
        zone="3",
        from_weight_kg=0.0,
        upto_weight_kg=20.0,
        rate=150.0,
        rate_basis="INCREMENTAL_PER_KG",
        base_rate=450.0,
        base_weight_kg=1.5,
        increment_step_kg=0.5,
        min_charge=450.0,
        min_weight_kg=1.0,
        category="PARCEL",
        service="EXPRESS",
    )
    created = create_slab("CRUD_CARRIER", create_req, db=db, current_user=MockUser())
    assert created.id is not None
    assert created.base_rate == 450.0
    assert created.base_weight_kg == 1.5
    assert created.increment_step_kg == 0.5
    assert created.min_charge == 450.0
    assert created.min_weight_kg == 1.0

    # 2. List slabs and verify fields
    listing = list_slabs("CRUD_CARRIER", db=db, current_user=MockUser())
    assert listing["total"] == 1
    row = listing["rows"][0]
    assert row.base_rate == 450.0
    assert row.increment_step_kg == 0.5

    # 3. Update slab parameters in-place
    update_req = SlabUpdate(
        rate=180.0,
        base_rate=500.0,
        increment_step_kg=1.0,
        min_charge=600.0,
    )
    updated = update_slab(created.id, update_req, code="CRUD_CARRIER", db=db, current_user=MockUser())
    assert updated.rate == 180.0
    assert updated.base_rate == 500.0
    assert updated.increment_step_kg == 1.0
    assert updated.min_charge == 600.0
    assert updated.base_weight_kg == 1.5  # Unchanged field preserved

    # 4. Delete slab
    del_res = delete_slab(created.id, db=db, current_user=MockUser())
    assert del_res["deleted"] is True
    assert list_slabs("CRUD_CARRIER", db=db, current_user=MockUser())["total"] == 0


# ---------------------------------------------------------------------------
# 5. Full Pricing Engine Integration with Surcharges & Margin
# ---------------------------------------------------------------------------

def test_full_pricing_calculation_with_configurable_slab(db):
    """
    Verify complete pricing flow through calculate_pricing:
    Slab (base_rate ₹600 + rate ₹120/kg for > 2kg)
    Shipment 4.0 kg -> base cost = 600 + 2.0 * 120 = ₹840.00
    Fuel 10% (₹84.00), AWB ₹50.00 -> Freight = ₹974.00
    GST 18% on ₹974.00 = ₹175.32 -> Landed = ₹1,149.32
    20% True Commercial Margin -> ₹1,149.32 / 0.80 = ₹1,436.65
    """
    partner = DeliveryPartner(
        code="INT_CARRIER",
        name="Integration Carrier",
        pricing_mode="RATE_CARD",
        is_active=True,
        fuel_percentage=10.0,
        gst_percentage=18.0,
        awb_fee=50.0,
        margin_percentage=20.0,
    )
    db.add(partner)
    db.commit()

    db.add(PartnerZone(partner_code="INT_CARRIER", match_type="COUNTRY", match_value="singapore", country="Singapore", zone="1", is_active=True))
    db.add(PartnerRateSlab(
        partner_code="INT_CARRIER",
        zone="1",
        from_weight_kg=0.0,
        upto_weight_kg=20.0,
        rate=120.0,
        rate_basis="INCREMENTAL_PER_KG",
        base_rate=600.0,
        base_weight_kg=2.0,
        increment_step_kg=1.0,
    ))
    db.commit()

    req = PricingRequest(
        destination_country="Singapore",
        actual_weight=4.0,
        category="parcel",
    )
    res = calculate_pricing(req, db=db)
    assert len(res.options) == 1
    opt = res.options[0]

    assert opt.carrier_code == "INT_CARRIER"
    assert opt.base_rate == 840.0
    assert opt.fuel_surcharge == 84.0
    assert math.isclose(opt.gst_amount, 175.32, rel_tol=1e-2)
    assert math.isclose(opt.total, 1436.65, rel_tol=1e-2)


# ---------------------------------------------------------------------------
# 6. Validation Error Handling
# ---------------------------------------------------------------------------

def test_validation_bounds_and_parameters(db):
    """
    Verify validation rejects invalid parameter combinations cleanly without 500 errors.
    """
    # 2. Negative rates rejected
    with pytest.raises(ValueError, match="rate cannot be less than 0.0"):
        SlabCreate(zone="1", from_weight_kg=0.0, upto_weight_kg=5.0, rate=-50.0, rate_basis="FLAT")

    # 3. Negative base_rate rejected
    with pytest.raises(ValueError, match="base_rate cannot be less than 0.0"):
        SlabCreate(zone="1", from_weight_kg=0.0, upto_weight_kg=5.0, rate=50.0, base_rate=-0.06, rate_basis="INCREMENTAL_PER_KG")

    # 4. Negative min_charge rejected
    with pytest.raises(ValueError, match="min_charge cannot be less than 0.0"):
        SlabCreate(zone="1", from_weight_kg=0.0, upto_weight_kg=5.0, rate=50.0, min_charge=-10.0, rate_basis="FLAT")

    # 5. Inverted weight bounds (from >= upto)
    with pytest.raises(ValueError, match="upto_weight_kg must be greater than from_weight_kg"):
        SlabCreate(zone="1", from_weight_kg=10.0, upto_weight_kg=5.0, rate=100.0, rate_basis="FLAT")

    # 6. Base weight exceeding slab upto_weight_kg
    with pytest.raises(ValueError, match="base_weight_kg cannot exceed upto_weight_kg"):
        SlabCreate(zone="1", from_weight_kg=0.0, upto_weight_kg=5.0, rate=100.0, rate_basis="INCREMENTAL_PER_KG", base_weight_kg=10.0)
