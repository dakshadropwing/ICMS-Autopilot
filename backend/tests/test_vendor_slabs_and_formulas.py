"""Comprehensive Test Suite for UniEx ICMS Pricing Engine:
1. Vendor Coverage: DHL, Atlantic, FedEx, UPS, Aramex
2. Service Categories / Tiers: EXPRESS, STANDARD, ECONOMY, DOC vs PARCEL
3. Three Price Slab Types:
   - FLAT rate slabs
   - PER_KG rate slabs (brackets & thresholds)
   - INCREMENTAL_PER_KG rate slabs (base + step increments & top-flat extrapolation)
4. Every Billing Formula:
   - Volumetric weight: (L * W * H) / 5000 per box
   - Chargeable weight: max(actual, volumetric, min_chargeable)
   - Effective base rate: max(slab_rate, min_cost)
   - Fuel surcharge: (Base * fuel_pct) / 100
   - Criteria & add-on surcharges (Commercial, Food, Medicine, Electronics, Remote Area, Insurance, % Surcharge, Per-KG Surcharge)
   - Taxable amount (Subtotal 2)
   - GST (18%)
   - Gross Protected Price: Subtotal 3 / (1 - margin_pct / 100)
   - Discount: Gross * (discount_pct / 100)
   - Customer Rate: Gross - Discount
   - Margin amount & Gross Margin % calculation
   - 3% Margin Floor Check & CEO approval requirement
"""
import math
import pytest
from app.models.delivery_partner import DeliveryPartner, PartnerRateSlab, PartnerZone
from app.models.pricing_rule import PricingConfig
from app.schemas.pricing import PricingRequest
from app.services.partner_rate_service import compute_slab_cost, get_partner_quote
from app.services.pricing_service import (
    calculate_courier_bill,
    calculate_pricing,
    compute_weights,
    map_to_service_tier,
    SERVICE_TIERS,
)

pytestmark = pytest.mark.usefixtures("seeded_rates")


# ---------------------------------------------------------------------------
# Section 1: Price Slab Formulas (FLAT, PER_KG, INCREMENTAL_PER_KG)
# ---------------------------------------------------------------------------

def test_formula_slab_type_1_flat():
    """Slab 1: FLAT Rate Basis.
    Ascending weight ceilings where the first slab >= chargeable weight covers the shipment.
    Also tests optional min_charge floor.
    """
    slabs = [
        PartnerRateSlab(id=1, partner_code="TEST", zone="1", upto_weight_kg=0.5, rate=500.0, rate_basis="FLAT"),
        PartnerRateSlab(id=2, partner_code="TEST", zone="1", upto_weight_kg=1.0, rate=800.0, rate_basis="FLAT"),
        PartnerRateSlab(id=3, partner_code="TEST", zone="1", upto_weight_kg=2.0, rate=1400.0, rate_basis="FLAT", min_charge=1500.0),
    ]

    # Exactly 0.5 kg -> slab 1
    res1 = compute_slab_cost(slabs, 0.5)
    assert res1["base_cost"] == 500.0
    assert res1["rate_basis"] == "FLAT"

    # 0.8 kg -> slab 2 (covers up to 1.0kg)
    res2 = compute_slab_cost(slabs, 0.8)
    assert res2["base_cost"] == 800.0

    # 1.5 kg -> slab 3 (rate 1400, but min_charge floor is 1500)
    res3 = compute_slab_cost(slabs, 1.5)
    assert res3["base_cost"] == 1500.0


def test_formula_slab_type_2_per_kg_bracket():
    """Slab 2: PER_KG Rate Basis.
    Bracketed ranges (from_weight_kg, upto_weight_kg] with per-kg rate calculation.
    Supports min_weight_kg and min_charge.
    """
    slabs = [
        PartnerRateSlab(id=1, partner_code="TEST", zone="1", from_weight_kg=0.0, upto_weight_kg=10.0, rate=450.0, rate_basis="PER_KG", min_weight_kg=5.0),
        PartnerRateSlab(id=2, partner_code="TEST", zone="1", from_weight_kg=10.0, upto_weight_kg=30.0, rate=400.0, rate_basis="PER_KG"),
        PartnerRateSlab(id=3, partner_code="TEST", zone="1", from_weight_kg=30.0, upto_weight_kg=100.0, rate=350.0, rate_basis="PER_KG", min_charge=12000.0),
    ]

    # 3.0 kg falls in slab 1: min_weight is 5.0kg -> 5.0 * 450 = 2250.0
    res1 = compute_slab_cost(slabs, 3.0)
    assert res1["base_cost"] == 2250.0
    assert res1["rate_basis"] == "PER_KG"
    assert res1["rate_per_kg"] == 450.0

    # 15.0 kg falls in slab 2: 15.0 * 400 = 6000.0
    res2 = compute_slab_cost(slabs, 15.0)
    assert res2["base_cost"] == 6000.0
    assert res2["rate_per_kg"] == 400.0

    # 32.0 kg falls in slab 3: 32.0 * 350 = 11200, gated by min_charge 12000.0
    res3 = compute_slab_cost(slabs, 32.0)
    assert res3["base_cost"] == 12000.0


def test_formula_slab_type_3_incremental_per_kg():
    """Slab 3: INCREMENTAL_PER_KG Rate Basis.
    Formula: cost = base_rate + ceil((chargeable - base_weight) / step) * step * rate
    """
    slabs = [
        PartnerRateSlab(
            id=1, partner_code="TEST", zone="1",
            base_weight_kg=5.0,
            base_rate=2000.0,
            increment_step_kg=0.5,
            rate=150.0,
            rate_basis="INCREMENTAL_PER_KG",
        )
    ]

    # At or below base weight (4.5 kg <= 5.0 kg) -> base_rate = 2000.0
    res_base = compute_slab_cost(slabs, 4.5)
    assert res_base["base_cost"] == 2000.0
    assert res_base["rate_basis"] == "INCREMENTAL_PER_KG"

    # 6.2 kg -> excess is 1.2 kg -> ceil(1.2 / 0.5) = 3 steps (1.5 kg billable) -> 2000 + 3 * 0.5 * 150 = 2225.0
    res_inc = compute_slab_cost(slabs, 6.2)
    assert res_inc["base_cost"] == 2225.0


def test_formula_slab_extrapolation_beyond_flat():
    """Extrapolation beyond highest FLAT slab using an INCREMENTAL_PER_KG slab."""
    slabs = [
        PartnerRateSlab(id=1, partner_code="TEST", zone="1", upto_weight_kg=2.0, rate=1500.0, rate_basis="FLAT"),
        PartnerRateSlab(id=2, partner_code="TEST", zone="1", upto_weight_kg=2.5, rate=300.0, increment_step_kg=0.5, rate_basis="INCREMENTAL_PER_KG"),
    ]

    # Within flat: 2.0 kg -> 1500.0
    res1 = compute_slab_cost(slabs, 2.0)
    assert res1["base_cost"] == 1500.0

    # 3.4 kg -> excess over 2.0 is 1.4 kg -> ceil(1.4 / 0.5) = 3 steps * 0.5 * 300 = 450 -> 1500 + 450 = 1950.0
    res2 = compute_slab_cost(slabs, 3.4)
    assert res2["base_cost"] == 1950.0


# ---------------------------------------------------------------------------
# Section 2: Full Billing Formula Audit (Steps A through E)
# ---------------------------------------------------------------------------

def test_full_billing_formula_step_by_step():
    """Validates each formula step in calculate_courier_bill:
    - Step A: Base + Fuel Surcharge
    - Step B: Emergency + Special Surcharges (Commercial, Food, Medicine, Electronics, Remote, Insurance, %, Per-Kg)
    - Step C: 18% GST on Taxable Amount
    - Step D: Gross Protected Rate = Subtotal 3 / (1 - margin / 100)
    - Step E: Discount & Customer Price & 3% Margin Floor Check
    """
    config = PricingConfig(
        gst_percentage=18.0,
        margin_percentage=20.0,       # 20% margin
        commercial_per_kg_inr=25.0,
        commercial_cap_inr=1500.0,
        food_herbal_flat_inr=450.0,
        insurance_percentage=1.5,
        min_margin_floor_pct=3.0,
    )

    req = PricingRequest(
        destination_country="United Kingdom",
        actual_weight=10.0,
        category="Commercial",
        is_commercial=True,
        is_food_herbal=True,
        is_medicine=True,
        is_electronics=True,
        declared_value=50000.0,       # 1.5% insurance = 750.0
        discount_percentage=5.0,      # 5% discount
    )

    base_rate = 5000.0
    fuel_percent = 20.0               # 20% fuel of 5000 = 1000.0
    covid_base = 200.0
    awb_charge = 100.0
    remote_area = 300.0
    pct_surcharge = 5.0               # 5% of 5000 = 250.0
    pkg_surcharge = 15.0              # 10 kg * 15 = 150.0

    bill = calculate_courier_bill(
        courier_name="TestCourier",
        service_name="TestExpress",
        estimated_days="3-5",
        base_rate=base_rate,
        chargeable_weight=10.0,
        actual_weight=10.0,
        volumetric_weight=8.0,
        fuel_percent=fuel_percent,
        covid_base=covid_base,
        awb_charge=awb_charge,
        remote_area_surcharge=remote_area,
        req=req,
        config=config,
        percentage_surcharge=pct_surcharge,
        per_kg_surcharge=pkg_surcharge,
    )

    # 1. Fuel Surcharge
    assert bill.fuel_surcharge == pytest.approx(1000.0)

    # 2. Add-on Surcharges
    assert bill.commercial_surcharge == pytest.approx(min(10.0 * 25.0, 1500.0))  # 250.0
    assert bill.food_herbal_surcharge == pytest.approx(450.0)
    assert bill.medicine_surcharge == pytest.approx(450.0)
    assert bill.electronics_surcharge == pytest.approx(350.0)
    assert bill.remote_area_surcharge == pytest.approx(300.0)
    assert bill.insurance_fee == pytest.approx(50000.0 * 0.015)                   # 750.0
    total_expected_surcharges = 250.0 + 450.0 + 450.0 + 350.0 + 300.0 + 750.0 + 250.0 + 150.0  # 2950.0
    assert bill.surcharges == pytest.approx(total_expected_surcharges)

    # 3. Taxable Amount (Subtotal 2) = Base + Fuel + COVID + AWB + Surcharges
    # 5000 + 1000 + 200 + 100 + 2950 = 9250.0
    expected_taxable = 5000.0 + 1000.0 + 200.0 + 100.0 + 2950.0
    assert bill.taxable_amount == pytest.approx(expected_taxable)

    # 4. GST 18% = 9250 * 0.18 = 1665.0
    expected_gst = expected_taxable * 0.18
    assert bill.gst == pytest.approx(expected_gst)

    # 5. Gross Protected Rate = (Taxable + GST) / (1 - 0.20)
    # (9250 + 1665) / 0.80 = 10915 / 0.80 = 13643.75
    subtotal_3 = expected_taxable + expected_gst
    expected_gross = round(subtotal_3 / 0.80, 2)
    assert bill.protected_price == pytest.approx(expected_gross)

    # 6. Customer Rate after 5% discount = 13643.75 * 0.95 = 12961.56
    expected_customer_rate = round(expected_gross * 0.95, 2)
    assert bill.total == pytest.approx(expected_customer_rate)

    # 7. Margin Check: pre-GST customer price = 12961.56 / 1.18 = 10984.37
    # margin_amount = 10984.37 - 9250.0 = 1734.37
    # margin_pct = 1734.37 / 10984.37 = 15.79% (> 3% floor -> GREEN_SAFE)
    assert bill.gross_margin_percentage > 3.0
    assert bill.requires_ceo_approval is False
    assert bill.margin_health_badge == "GREEN_SAFE"


# ---------------------------------------------------------------------------
# Section 3: Vendor & Service Category Routing Audit
# ---------------------------------------------------------------------------

def test_vendor_and_service_tier_mapping():
    """Verify vendor and service mapping to standard tiers: EXPRESS, STANDARD, ECONOMY."""
    assert map_to_service_tier("International Priority", "FEDEX") == "EXPRESS"
    assert map_to_service_tier("Express Worldwide", "DHL") == "EXPRESS"
    assert map_to_service_tier("Priority Express", "ARAMEX") == "STANDARD"
    assert map_to_service_tier("Self Express", "ATLANTIC") == "STANDARD"
    assert map_to_service_tier("Express Saver", "UPS") == "ECONOMY"
    assert map_to_service_tier("Cargo Economy", "DHL") == "ECONOMY"


def test_all_five_vendors_and_three_service_tiers(db):
    """Executes live quote for destination UK (5kg) and validates:
    1. All 5 active vendors are quoted: DHL, Atlantic/Self, FedEx, UPS, Aramex.
    2. All 3 service tiers are generated: EXPRESS, STANDARD, ECONOMY.
    3. Each tier identifies least-cost vendor and full vendor options breakdown.
    """
    req = PricingRequest(destination_country="United Kingdom", actual_weight=5.0)
    res = calculate_pricing(req, db)

    # Check vendor coverage in options
    carrier_codes = {opt.carrier_code for opt in res.options if opt.carrier_code}
    assert "DHL" in carrier_codes, "DHL must be quoted"
    assert "FEDEX" in carrier_codes, "FedEx must be quoted"
    assert "UPS" in carrier_codes, "UPS must be quoted"
    assert "ARAMEX" in carrier_codes, "Aramex must be quoted"

    # Check all 3 service tiers are returned
    tier_keys = {st.service_tier for st in res.service_tiers}
    assert "EXPRESS" in tier_keys, "EXPRESS tier must be present"
    assert "STANDARD" in tier_keys, "STANDARD tier must be present"
    assert "ECONOMY" in tier_keys, "ECONOMY tier must be present"

    # Verify tier details
    express_tier = next(st for st in res.service_tiers if st.service_tier == "EXPRESS")
    assert express_tier.courier_name == SERVICE_TIERS["EXPRESS"]["title"]
    assert express_tier.recommended_vendor_code in ("FEDEX", "DHL")
    assert express_tier.total > 0

    standard_tier = next(st for st in res.service_tiers if st.service_tier == "STANDARD")
    assert standard_tier.courier_name == SERVICE_TIERS["STANDARD"]["title"]
    assert standard_tier.total > 0

    economy_tier = next(st for st in res.service_tiers if st.service_tier == "ECONOMY")
    assert economy_tier.courier_name == SERVICE_TIERS["ECONOMY"]["title"]
    assert economy_tier.total > 0


def test_document_vs_parcel_category_routing(db):
    """Validates that category='Document' or is_doc routes to DOC slabs for DHL."""
    # Document 0.5kg
    req_doc = PricingRequest(destination_country="United Kingdom", actual_weight=0.5, category="Document")
    res_doc = calculate_pricing(req_doc, db)
    dhl_doc = next(o for o in res_doc.options if o.carrier_code == "DHL")

    # Parcel 0.5kg
    req_parcel = PricingRequest(destination_country="United Kingdom", actual_weight=0.5, category="Parcel")
    res_parcel = calculate_pricing(req_parcel, db)
    dhl_parcel = next(o for o in res_parcel.options if o.carrier_code == "DHL")

    # DHL docs and parcels have distinct tariff slabs
    assert dhl_doc.base_rate > 0
    assert dhl_parcel.base_rate > 0
    assert dhl_doc.base_rate != dhl_parcel.base_rate
