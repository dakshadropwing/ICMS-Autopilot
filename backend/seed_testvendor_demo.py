"""
DEMO DATA SEED — EXISTING TESTVENDOR (TV)

Seeds realistic DEMO/QA pricing data for the EXISTING vendor:
Vendor Name: Testvendor
Vendor Code: TESTVENDOR (TV)

Idempotent: running multiple times safely replaces only Testvendor/TV records.
"""

import sys
from sqlalchemy.orm import Session
from app.database import SessionLocal
from app.models.delivery_partner import DeliveryPartner, PartnerZone, PartnerRateSlab, PartnerZoneRule


def seed_testvendor(db: Session):
    print("=" * 60)
    print("Seeding DEMO/QA Data for Testvendor (TV)...")
    print("=" * 60)

    # 1. Locate existing Testvendor (TV)
    partner = db.query(DeliveryPartner).filter(
        (DeliveryPartner.code == "TESTVENDOR") | (DeliveryPartner.code == "TV") | (DeliveryPartner.name.ilike("%testvendor%"))
    ).first()

    if not partner:
        raise RuntimeError("Existing Testvendor (TV) not found in database!")

    print(f"[1] Located Vendor: ID={partner.id}, Name='{partner.name}', Code='{partner.code}'")

    # Update TV configuration with demo values
    partner.name = "Testvendor"
    partner.pricing_mode = "RATE_CARD"
    partner.fuel_percentage = 20.0
    partner.gst_percentage = 18.0
    partner.awb_fee = 100.0
    partner.covid_surcharge = 50.0
    partner.margin_percentage = 20.0
    partner.is_active = True
    partner.estimated_days = "3-5 Business Days"
    db.commit()
    db.refresh(partner)
    partner_code = partner.code

    # 2. Clear existing Testvendor data (Idempotent cleanup)
    db.query(PartnerZone).filter(PartnerZone.partner_code == partner_code).delete()
    db.query(PartnerRateSlab).filter(PartnerRateSlab.partner_code == partner_code).delete()
    db.query(PartnerZoneRule).filter(PartnerZoneRule.partner_code == partner_code).delete()
    db.commit()
    print(f"[2] Cleaned old zones, slabs, and surcharge rules for '{partner_code}'.")

    # 3. Seed Country + Zone Mappings (Postcode Prefixes + Country Fallbacks)
    zone_mappings = [
        # USA 902* -> Zone 3
        PartnerZone(partner_code=partner_code, match_type="POSTCODE_PREFIX", match_value="902", country="United States", zone="3", source="demo_seed", is_active=True),
        PartnerZone(partner_code=partner_code, match_type="COUNTRY", match_value="united states", country="United States", zone="3", source="demo_seed", is_active=True),
        PartnerZone(partner_code=partner_code, match_type="COUNTRY", match_value="usa", country="United States", zone="3", source="demo_seed", is_active=True),
        PartnerZone(partner_code=partner_code, match_type="COUNTRY", match_value="us", country="United States", zone="3", source="demo_seed", is_active=True),

        # Canada 902* -> Zone 5
        PartnerZone(partner_code=partner_code, match_type="POSTCODE_PREFIX", match_value="902", country="Canada", zone="5", source="demo_seed", is_active=True),
        PartnerZone(partner_code=partner_code, match_type="COUNTRY", match_value="canada", country="Canada", zone="5", source="demo_seed", is_active=True),
        PartnerZone(partner_code=partner_code, match_type="COUNTRY", match_value="ca", country="Canada", zone="5", source="demo_seed", is_active=True),

        # India 560001 -> Zone 1
        PartnerZone(partner_code=partner_code, match_type="POSTCODE_PREFIX", match_value="560001", country="India", zone="1", source="demo_seed", is_active=True),
        PartnerZone(partner_code=partner_code, match_type="COUNTRY", match_value="india", country="India", zone="1", source="demo_seed", is_active=True),
        PartnerZone(partner_code=partner_code, match_type="COUNTRY", match_value="in", country="India", zone="1", source="demo_seed", is_active=True),

        # UK SW1A 1AA -> Zone 4
        PartnerZone(partner_code=partner_code, match_type="POSTCODE_PREFIX", match_value="SW1A", country="United Kingdom", zone="4", source="demo_seed", is_active=True),
        PartnerZone(partner_code=partner_code, match_type="COUNTRY", match_value="united kingdom", country="United Kingdom", zone="4", source="demo_seed", is_active=True),
        PartnerZone(partner_code=partner_code, match_type="COUNTRY", match_value="uk", country="United Kingdom", zone="4", source="demo_seed", is_active=True),
        PartnerZone(partner_code=partner_code, match_type="COUNTRY", match_value="gb", country="United Kingdom", zone="4", source="demo_seed", is_active=True),

        # UAE 00000 -> Zone 6
        PartnerZone(partner_code=partner_code, match_type="POSTCODE_PREFIX", match_value="00000", country="United Arab Emirates", zone="6", source="demo_seed", is_active=True),
        PartnerZone(partner_code=partner_code, match_type="COUNTRY", match_value="united arab emirates", country="United Arab Emirates", zone="6", source="demo_seed", is_active=True),
        PartnerZone(partner_code=partner_code, match_type="COUNTRY", match_value="uae", country="United Arab Emirates", zone="6", source="demo_seed", is_active=True),
        PartnerZone(partner_code=partner_code, match_type="COUNTRY", match_value="ae", country="United Arab Emirates", zone="6", source="demo_seed", is_active=True),
    ]
    db.add_all(zone_mappings)
    db.commit()
    print(f"[3] Created {len(zone_mappings)} country-aware zone mappings.")

    # 4. Seed Weight Rate Slabs for Zones 1, 3, 5, 4, 6
    slabs = [
        # --- Zone 1 (PARCEL) ---
        PartnerRateSlab(partner_code=partner_code, zone="1", category="PARCEL", service="", from_weight_kg=0.0, upto_weight_kg=0.5, rate=300.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="1", category="PARCEL", service="", from_weight_kg=0.5, upto_weight_kg=1.0, rate=400.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="1", category="PARCEL", service="", from_weight_kg=1.0, upto_weight_kg=2.0, rate=550.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="1", category="PARCEL", service="", from_weight_kg=2.0, upto_weight_kg=5.0, rate=800.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="1", category="PARCEL", service="", from_weight_kg=5.0, upto_weight_kg=10.0, rate=1200.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="1", category="PARCEL", service="", from_weight_kg=10.0, upto_weight_kg=30.0, rate=2500.0, rate_basis="FLAT", source="demo_seed", is_active=True),

        # --- Zone 3 (PARCEL) ---
        PartnerRateSlab(partner_code=partner_code, zone="3", category="PARCEL", service="", from_weight_kg=0.0, upto_weight_kg=0.5, rate=500.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="3", category="PARCEL", service="", from_weight_kg=0.5, upto_weight_kg=1.0, rate=650.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="3", category="PARCEL", service="", from_weight_kg=1.0, upto_weight_kg=2.0, rate=900.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="3", category="PARCEL", service="", from_weight_kg=2.0, upto_weight_kg=5.0, rate=1400.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="3", category="PARCEL", service="", from_weight_kg=5.0, upto_weight_kg=10.0, rate=2000.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="3", category="PARCEL", service="", from_weight_kg=10.0, upto_weight_kg=30.0, rate=3500.0, rate_basis="FLAT", source="demo_seed", is_active=True),

        # --- Zone 5 (PARCEL) ---
        PartnerRateSlab(partner_code=partner_code, zone="5", category="PARCEL", service="", from_weight_kg=0.0, upto_weight_kg=0.5, rate=700.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="5", category="PARCEL", service="", from_weight_kg=0.5, upto_weight_kg=1.0, rate=900.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="5", category="PARCEL", service="", from_weight_kg=1.0, upto_weight_kg=2.0, rate=1200.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="5", category="PARCEL", service="", from_weight_kg=2.0, upto_weight_kg=5.0, rate=1800.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="5", category="PARCEL", service="", from_weight_kg=5.0, upto_weight_kg=10.0, rate=2500.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="5", category="PARCEL", service="", from_weight_kg=10.0, upto_weight_kg=30.0, rate=4500.0, rate_basis="FLAT", source="demo_seed", is_active=True),

        # --- Zone 4 (PARCEL) ---
        PartnerRateSlab(partner_code=partner_code, zone="4", category="PARCEL", service="", from_weight_kg=0.0, upto_weight_kg=1.0, rate=800.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="4", category="PARCEL", service="", from_weight_kg=1.0, upto_weight_kg=5.0, rate=1500.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="4", category="PARCEL", service="", from_weight_kg=5.0, upto_weight_kg=10.0, rate=2500.0, rate_basis="FLAT", source="demo_seed", is_active=True),

        # --- Zone 6 (PARCEL) ---
        PartnerRateSlab(partner_code=partner_code, zone="6", category="PARCEL", service="", from_weight_kg=0.0, upto_weight_kg=1.0, rate=1000.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="6", category="PARCEL", service="", from_weight_kg=1.0, upto_weight_kg=5.0, rate=1800.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="6", category="PARCEL", service="", from_weight_kg=5.0, upto_weight_kg=10.0, rate=3000.0, rate_basis="FLAT", source="demo_seed", is_active=True),

        # --- Rate Basis Demo Slabs ---
        # PER_KG demo slab on Zone 2
        PartnerRateSlab(partner_code=partner_code, zone="2", category="PARCEL", service="", from_weight_kg=0.0, upto_weight_kg=50.0, rate=300.0, rate_basis="PER_KG", min_charge=500.0, source="demo_seed", is_active=True),
        # INCREMENTAL_PER_KG demo slab on Zone 7
        PartnerRateSlab(partner_code=partner_code, zone="7", category="PARCEL", service="", from_weight_kg=0.0, upto_weight_kg=50.0, base_rate=500.0, base_weight_kg=1.0, rate=150.0, increment_step_kg=1.0, min_charge=500.0, rate_basis="INCREMENTAL_PER_KG", source="demo_seed", is_active=True),

        # --- Category-Specific Slabs on Zone 3 ---
        # DOC (Documents)
        PartnerRateSlab(partner_code=partner_code, zone="3", category="DOC", service="", from_weight_kg=0.0, upto_weight_kg=1.0, rate=450.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="3", category="DOC", service="", from_weight_kg=1.0, upto_weight_kg=5.0, rate=1100.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        # CLOTHING
        PartnerRateSlab(partner_code=partner_code, zone="3", category="CLOTHING", service="", from_weight_kg=0.0, upto_weight_kg=1.0, rate=750.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="3", category="CLOTHING", service="", from_weight_kg=1.0, upto_weight_kg=5.0, rate=1600.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        # ELECTRONICS
        PartnerRateSlab(partner_code=partner_code, zone="3", category="ELECTRONICS", service="", from_weight_kg=0.0, upto_weight_kg=1.0, rate=850.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="3", category="ELECTRONICS", service="", from_weight_kg=1.0, upto_weight_kg=5.0, rate=1800.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        # OTHER
        PartnerRateSlab(partner_code=partner_code, zone="3", category="OTHER", service="", from_weight_kg=0.0, upto_weight_kg=1.0, rate=700.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="3", category="OTHER", service="", from_weight_kg=1.0, upto_weight_kg=5.0, rate=1500.0, rate_basis="FLAT", source="demo_seed", is_active=True),

        # --- Service-Specific Slabs on Zone 3 ---
        # EXPRESS
        PartnerRateSlab(partner_code=partner_code, zone="3", category="PARCEL", service="EXPRESS", from_weight_kg=0.0, upto_weight_kg=1.0, rate=950.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="3", category="PARCEL", service="EXPRESS", from_weight_kg=1.0, upto_weight_kg=5.0, rate=1900.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        # STANDARD
        PartnerRateSlab(partner_code=partner_code, zone="3", category="PARCEL", service="STANDARD", from_weight_kg=0.0, upto_weight_kg=1.0, rate=650.0, rate_basis="FLAT", source="demo_seed", is_active=True),
        PartnerRateSlab(partner_code=partner_code, zone="3", category="PARCEL", service="STANDARD", from_weight_kg=1.0, upto_weight_kg=5.0, rate=1400.0, rate_basis="FLAT", source="demo_seed", is_active=True),
    ]
    db.add_all(slabs)
    db.commit()
    print(f"[4] Created {len(slabs)} rate slabs across Zones 1, 2, 3, 4, 5, 6, 7.")

    # 5. Seed Zone Surcharges & Margin Override Rules
    zone_rules = [
        # Zone 1: 0% surcharge, ₹0/kg, default margin
        PartnerZoneRule(
            partner_code=partner_code,
            zone="1",
            percentage_surcharge=0.0,
            per_kg_surcharge=0.0,
            min_cost=None,
            margin_percentage=None,
        ),
        # Zone 3: 10% surcharge, ₹50/kg, default margin
        PartnerZoneRule(
            partner_code=partner_code,
            zone="3",
            percentage_surcharge=10.0,
            per_kg_surcharge=50.0,
            min_cost=None,
            margin_percentage=None,
        ),
        # Zone 5: 15% surcharge, ₹100/kg, 25% margin override
        PartnerZoneRule(
            partner_code=partner_code,
            zone="5",
            percentage_surcharge=15.0,
            per_kg_surcharge=100.0,
            min_cost=None,
            margin_percentage=25.0,
        ),
    ]
    db.add_all(zone_rules)
    db.commit()
    print(f"[5] Created {len(zone_rules)} zone surcharge rules (Zones 1, 3, 5).")

    print("=" * 60)
    print(f"SUCCESS: Testvendor ({partner_code}) Demo Data Seeded Idempotently!")
    print(f"  * Total Zones Mapped: {len(zone_mappings)}")
    print(f"  * Total Weight Slabs: {len(slabs)}")
    print(f"  * Total Surcharge Rules: {len(zone_rules)}")
    print("=" * 60)


if __name__ == "__main__":
    db = SessionLocal()
    try:
        seed_testvendor(db)
    finally:
        db.close()
