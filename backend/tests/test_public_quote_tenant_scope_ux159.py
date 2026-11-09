"""UX-159: public (unauthenticated) quotes are priced with the calling
storefront's tenant config, not the shared API host's tenant.

Every portal calls one API host (apiuniex.<root>), which is itself mapped to
tenant 1. The storefront is only identifiable from the browser Origin (or an
explicit tenant header), so the public quote must resolve the tenant the same
way the public tenant config/branding endpoint does.
"""
import pytest

from app.models.delivery_partner import DeliveryPartner, PartnerRateSlab, PartnerZone
from app.models.pricing_rule import PricingConfig
from app.models.tenant import Plan, Tenant, TenantDomain
from app.services.pricing_service import invalidate_pricing_cache

API_HOST = "apiuniex.ux159.test"
UNIEX_SITE = "https://uniex.ux159.test"
SHIPPY_SITE = "https://shippysoft.ux159.test"

QUOTE = {
    "destination_country": "United States",
    "actual_weight": 1.0,
    "length": 40,
    "width": 30,
    "height": 30,
    "category": "PARCEL",
}


@pytest.fixture(scope="module")
def _storefronts(_schema):
    """Create the two tenants once; the suite shares one database."""
    from app.database import SessionLocal

    s = SessionLocal()
    plan = Plan(name="UX-159 plan", code="ux159-plan")
    s.add(plan)
    s.flush()
    uniex = Tenant(company_name="UniEx", slug="ux159-uniex", plan=plan, status="active", is_active=True)
    shippy = Tenant(company_name="Shippy Soft", slug="ux159-shippy", plan=plan, status="active", is_active=True)
    s.add_all([uniex, shippy])
    s.flush()
    if not s.query(PricingConfig).filter(PricingConfig.tenant_id.is_(None)).first():
        s.add(PricingConfig(tenant_id=None))
    rows = [
        TenantDomain(tenant_id=uniex.id, domain="uniex.ux159.test"),
        TenantDomain(tenant_id=uniex.id, domain=API_HOST),  # shared API host, as in prod
        TenantDomain(tenant_id=shippy.id, domain="shippysoft.ux159.test"),
        PricingConfig(tenant_id=uniex.id, volumetric_divisor=5000.0, margin_percentage=22.0),
        PricingConfig(tenant_id=shippy.id, volumetric_divisor=4000.0, margin_percentage=30.0),
        DeliveryPartner(code="UX159", name="UX159 Air", pricing_mode="RATE_CARD", is_active=True),
        PartnerZone(partner_code="UX159", match_type="COUNTRY", match_value="united states", zone="5", is_active=True),
        PartnerRateSlab(partner_code="UX159", zone="5", category="PARCEL", service="", from_weight_kg=0.0,
                        upto_weight_kg=50.0, rate=400.0, rate_basis="PER_KG", is_active=True),
    ]
    s.add_all(rows)
    s.commit()
    ids = (uniex.id, shippy.id)
    yield ids

    for row in reversed(rows):
        s.delete(row)
    s.delete(shippy)
    s.delete(uniex)
    s.delete(plan)
    s.commit()
    s.close()
    invalidate_pricing_cache()


@pytest.fixture
def two_storefronts(db, _storefronts):
    """Reset divisors before each test (tests mutate them)."""
    uniex_id, shippy_id = _storefronts
    platform = db.query(PricingConfig).filter(PricingConfig.tenant_id.is_(None)).first()
    original_platform_divisor = platform.volumetric_divisor
    db.query(PricingConfig).filter(PricingConfig.tenant_id == uniex_id).update({"volumetric_divisor": 5000.0})
    db.query(PricingConfig).filter(PricingConfig.tenant_id == shippy_id).update({"volumetric_divisor": 4000.0})
    db.commit()
    invalidate_pricing_cache()
    yield uniex_id, shippy_id
    db.query(PricingConfig).filter(PricingConfig.tenant_id.is_(None)).update(
        {"volumetric_divisor": original_platform_divisor})
    db.commit()
    invalidate_pricing_cache()


def _quote(client, **headers):
    resp = client.post("/api/pricing/calculate", json=QUOTE, headers={"Host": API_HOST, **headers})
    assert resp.status_code == 200, resp.text
    return resp.json()


def test_storefront_origin_selects_its_own_tenant_config(client, two_storefronts):
    shippy = _quote(client, Origin=SHIPPY_SITE)
    uniex = _quote(client, Origin=UNIEX_SITE)

    # 40x30x30 cm: /4000 = 9.0 kg for Shippy Soft, /5000 = 7.2 kg for UniEx.
    assert shippy["volumetric_divisor"] == 4000.0
    assert shippy["chargeable_weight"] == 9.0
    assert uniex["volumetric_divisor"] == 5000.0
    assert uniex["chargeable_weight"] == 7.2
    assert shippy["options"][0]["total"] > uniex["options"][0]["total"]


def test_tenant_header_selects_tenant_without_origin(client, two_storefronts):
    _, shippy_id = two_storefronts
    assert _quote(client, **{"X-Tenant-ID": str(shippy_id)})["volumetric_divisor"] == 4000.0


def test_unmapped_origin_gets_platform_default_not_api_host_tenant(client, db, two_storefronts):
    # Make the platform default distinguishable from UniEx's own row.
    db.query(PricingConfig).filter(PricingConfig.tenant_id.is_(None)).update({"volumetric_divisor": 6000.0})
    db.commit()
    invalidate_pricing_cache()
    assert _quote(client, Origin="https://unknown.example")["volumetric_divisor"] == 6000.0


def test_config_change_on_one_tenant_does_not_move_the_other(client, db, two_storefronts):
    _, shippy_id = two_storefronts
    db.query(PricingConfig).filter(PricingConfig.tenant_id == shippy_id).update({"volumetric_divisor": 3000.0})
    db.commit()
    invalidate_pricing_cache(tenant_id=shippy_id)  # what PATCH /api/pricing/config does

    assert _quote(client, Origin=SHIPPY_SITE)["chargeable_weight"] == 12.0
    assert _quote(client, Origin=UNIEX_SITE)["chargeable_weight"] == 7.2


def test_public_quote_hides_internal_cost_and_margin_signals(client, two_storefronts):
    data = _quote(client, Origin=SHIPPY_SITE)
    assert data["internal_recommended_tier"] is None
    for row in data["options"] + data["service_tiers"]:
        assert row["internal_recommended"] is False
        for key in ("base_rate", "fuel_surcharge", "rate_per_kg", "margin_amount",
                    "gross_margin_amount", "gross_margin_percentage", "profit_score", "protected_price"):
            assert row[key] == 0.0, key
        assert row["vendor_options"] is None
        assert row["requires_ceo_approval"] is False
        assert row["total"] > 0
