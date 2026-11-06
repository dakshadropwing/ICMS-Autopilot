"""Tariff verification for the three service tiers (Economy Saver / Standard / Express).

Compares what the repository seeds (`seed_delivery_partners`) and what the pricing engine returns
against the vendor rate sheets kept in the repo. Nothing here changes a rate.

Source register (see docs/rates/TARIFF_VERIFICATION_REPORT.md):
  * DHL      docs/rates/DHL ALL IN RATES 2026ABROAD.xlsx        no effective date on the sheet
  * Atlantic docs/rates/atlantic of Gros Rate 15th July 2026.xlsx   dated 15 Jul 2026 (file name)
  * FedEx    docs/rates/FedEx South WHJune 16, 2026.pdf          dated June 16, 2026 (page 1)
  * Wholesale doc/Wholesale Tariff wef  03rd August 2026 ... .xlsx  wef 03 Aug 2026 (not seeded)
None of them is marked "approved" anywhere in the repo, so every check below is "engine vs vendor
sheet", not "engine vs an approved tariff". UPS and Aramex have no sheet at all.

Tests marked xfail(strict=True) record a confirmed difference from the vendor sheet. They flip to
a failure (and must be updated) once the engine or the approved reference changes. Tests named
`*_pins_*` pin current behaviour that has no tariff basis so that a change is noticed.
"""
import os

import pytest
from sqlalchemy.orm import Session

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
XLSX_DHL = os.path.join(REPO_ROOT, "docs", "rates", "DHL ALL IN RATES 2026ABROAD.xlsx")
XLSX_ATLANTIC = os.path.join(REPO_ROOT, "docs", "rates", "atlantic of Gros Rate 15th July 2026.xlsx")
PDF_FEDEX = os.path.join(REPO_ROOT, "docs", "rates", "FedEx South WHJune 16, 2026.pdf")
XLSX_WHOLESALE = os.path.join(REPO_ROOT, "doc", "Wholesale Tariff wef  03rd August 2026 - All Inclusive rate..xlsx")

pytestmark = pytest.mark.skipif(
    not all(os.path.isfile(p) for p in (XLSX_DHL, XLSX_ATLANTIC, PDF_FEDEX)),
    reason="vendor rate sheets under docs/rates are not available in this environment (the backend image does not ship them)",
)

openpyxl = pytest.importorskip("openpyxl")

from app.models.delivery_partner import (  # noqa: E402
    DeliveryPartner, PartnerRateSlab, PartnerZone, PartnerZoneRule,
)
from app.models.pricing_rule import CountryRateOverride, PricingConfig  # noqa: E402
from app.schemas.pricing import PricingRequest  # noqa: E402
from app.services import partner_rate_service as prs  # noqa: E402
from app.services.pricing_service import (  # noqa: E402
    SERVICE_TIERS, calculate_courier_bill, calculate_pricing, calculate_pricing_for_customer,
    get_pricing_config, invalidate_pricing_cache, map_to_service_tier, select_courier_option,
)


# ── fixtures / helpers ───────────────────────────────────────────────────────

@pytest.fixture
def seeded(db: Session):
    """The repository's own rate-card seed (the configuration a fresh deployment gets)."""
    import seed_delivery_partners as seed
    invalidate_pricing_cache()
    for model in (PartnerRateSlab, PartnerZone, PartnerZoneRule, DeliveryPartner, CountryRateOverride, PricingConfig):
        db.query(model).delete()
    db.commit()
    seed.seed_dhl(db)
    seed.seed_atlantic(db)
    seed.seed_fedex(db, PDF_FEDEX)
    seed.seed_derived_partners(db)
    yield db
    # Leave no seeded vendors behind: other suites create partners by code (e.g. FEDEX) and expect their own names.
    db.rollback()
    for model in (PartnerRateSlab, PartnerZone, PartnerZoneRule, DeliveryPartner, CountryRateOverride, PricingConfig):
        db.query(model).delete()
    db.commit()
    invalidate_pricing_cache()


def _partner(db, code):
    return db.query(DeliveryPartner).filter(DeliveryPartner.code == code).first()


def _quote(db, code, country, weight, *, doc=False, service=None, category=None):
    return prs.get_partner_quote(db, _partner(db, code), country, weight, None, doc, service=service, category=category)


def _dhl_tables():
    """{('DOC'|'PARCEL', weight): {zone: rate}} exactly as printed on the DHL sheet."""
    ws = openpyxl.load_workbook(XLSX_DHL, data_only=True)["DHL ALL IN RATES "]
    tables, current = {}, "DOC"
    for row in ws.iter_rows(min_row=1, max_row=60, max_col=15, values_only=True):
        if isinstance(row[0], str) and row[0].startswith("Non-doc"):
            current = "PARCEL"
        if isinstance(row[0], (int, float)):
            tables[(current, float(row[0]))] = {z: row[z] for z in range(1, 15) if row[z] is not None}
    return tables


def _dhl_zone_country(db):
    zones = {}
    for z in db.query(PartnerZone).filter(PartnerZone.partner_code == "DHL", PartnerZone.match_type == "COUNTRY"):
        zones.setdefault(int(z.zone), z.match_value)
    return zones


def _atlantic_row(label):
    """Rates exactly as printed for a destination row, keyed by the printed band header (6+, 8+, ...)."""
    ws = openpyxl.load_workbook(XLSX_ATLANTIC, data_only=True)["Sheet1"]
    header = [ws.cell(3, c).value for c in range(5, 11)]  # '6+', '8+', '11+', '16+', '21+', '26+'
    for r in range(4, 120):
        if (ws.cell(r, 4).value or "").strip() == label:
            return {int(str(h).rstrip("+")): ws.cell(r, 5 + i).value for i, h in enumerate(header)}
    raise AssertionError(f"{label!r} not found on the Atlantic sheet")


def _literal_per_kg(row, weight):
    """Per-kg rate for `weight` if the sheet's 'N+' bands mean 'N kg and above'; None below the first band."""
    eligible = [n for n in sorted(row) if weight >= n and isinstance(row[n], (int, float))]
    return float(row[eligible[-1]]) if eligible else None


# ── 0. source register ───────────────────────────────────────────────────────

def test_source_register_records_versions_and_shows_none_is_marked_approved():
    names = {os.path.basename(p) for p in (XLSX_DHL, XLSX_ATLANTIC, PDF_FEDEX)}
    assert "atlantic of Gros Rate 15th July 2026.xlsx" in names and "FedEx South WHJune 16, 2026.pdf" in names
    assert "03rd August 2026" in os.path.basename(XLSX_WHOLESALE)

    # DHL sheet: no effective-date / version text anywhere on it.
    ws = openpyxl.load_workbook(XLSX_DHL, data_only=True)["DHL ALL IN RATES "]
    text = " ".join(str(c) for row in ws.iter_rows(values_only=True) for c in row if isinstance(c, str)).lower()
    assert not any(k in text for k in ("wef", "w.e.f", "effective", "valid", "version", "approved"))
    assert "all in" in text or "all-in" in text or "all in rates" in os.path.basename(XLSX_DHL).lower()

    import pdfplumber
    with pdfplumber.open(PDF_FEDEX) as pdf:
        first, terms = pdf.pages[0].extract_text(), pdf.pages[1].extract_text()
    assert "June 16, 2026" in first
    assert "Fuel Surcharge charges Asper Website" in terms  # the FedEx sheet gives no fuel percentage
    assert "approved" not in (first + terms).lower()


# ── 1/3. DHL slabs, boundaries and in-between weights ────────────────────────

def test_dhl_every_published_slab_matches_the_sheet(seeded):
    zones = _dhl_zone_country(seeded)
    checked = 0
    for (table, weight), by_zone in _dhl_tables().items():
        for zone, expected in by_zone.items():
            got = _quote(seeded, "DHL", zones[zone], weight, doc=(table == "DOC"), category=table)
            assert got and got["base_cost"] == pytest.approx(expected, abs=0.01), (table, weight, zone, expected, got)
            checked += 1
    assert checked == 14 * (4 + 50)  # 4 document rows + 50 parcel rows (0.5-20 kg by 0.5, 21-30 kg by 1) x 14 zones


def test_dhl_boundaries_just_below_just_above_and_between_slabs(seeded):
    """A weight is billed at the first published slab that covers it (0.5 kg steps to 20 kg, then 1 kg)."""
    zones = _dhl_zone_country(seeded)
    tables = _dhl_tables()
    for table, last in (("DOC", 2.0), ("PARCEL", 30.0)):
        weights = sorted(w for (t, w) in tables if t == table)
        for i, w in enumerate(weights):
            probes = [(w - 0.01, w), (w, w)]
            if w < last:
                nxt = weights[i + 1]
                probes += [(w + 0.01, nxt), (round(w + (nxt - w) / 2, 3), nxt)]
            for probe, billed in probes:
                if probe <= 0:
                    continue
                for zone in (1, 7, 12):
                    expected = tables[(table, billed)][zone]
                    got = _quote(seeded, "DHL", zones[zone], probe, doc=(table == "DOC"), category=table)
                    assert got["base_cost"] == pytest.approx(expected, abs=0.01), (table, probe, zone, expected, got)


@pytest.mark.xfail(strict=True, reason=(
    "DHL sheet: 'Non-documents from 0.5 KG & Documents from 2.5 KG' - a document over 2.0 kg is priced from the "
    "non-document table. Engine extrapolates the document slab instead (UAE/Zone 1: 2.5 kg expected 4221.32 got 4455.94; "
    "3.0 kg expected 4587.08 got 5347.12)."))
def test_dhl_documents_over_2kg_use_the_non_document_table(seeded):
    tables = _dhl_tables()
    for weight in (2.5, 3.0):
        expected = tables[("PARCEL", weight)][1]
        r = calculate_pricing(PricingRequest(destination_country="United Arab Emirates", actual_weight=weight, category="Documents"), seeded)
        dhl = next(o for o in r.options if o.carrier_code == "DHL")
        assert dhl.base_rate == pytest.approx(expected, abs=0.01)


def test_dhl_above_30kg_pins_extrapolated_rates_that_have_no_tariff_basis(seeded):
    """The sheet ends at 30 kg. The seed adds an INCREMENTAL slab from the last two points."""
    tables = _dhl_tables()
    assert max(w for (t, w) in tables if t == "PARCEL") == 30.0
    inc = seeded.query(PartnerRateSlab).filter(PartnerRateSlab.partner_code == "DHL", PartnerRateSlab.rate_basis == "INCREMENTAL_PER_KG").all()
    assert inc and all("extrapolated" in (s.source or "") for s in inc)
    zones = _dhl_zone_country(seeded)
    got = _quote(seeded, "DHL", zones[1], 35.0, category="PARCEL")
    assert got["rate_basis"] == "INCREMENTAL_PER_KG"
    assert got["base_cost"] > tables[("PARCEL", 30.0)][1]  # a number is quoted although the tariff has none


# ── 1/3. Atlantic bands, service mapping, coverage ───────────────────────────

@pytest.mark.xfail(strict=True, reason=(
    "Atlantic sheet header reads '6+, 8+, 11+, 16+, 21+, 26+'. The engine treats the seeded thresholds as 'up to N kg' "
    "brackets, so each band's rate applies one band early (UP2 USA at 12 kg: sheet 760/kg, engine 715/kg; at 10.99 kg: "
    "sheet 875, engine 760). Interpretation needs vendor confirmation - see report."))
def test_atlantic_usa_up2_per_kg_band_at_boundaries(seeded):
    row = _atlantic_row("USA Premium Ground - Zone 2")
    for weight in (6.0, 7.99, 8.0, 10.99, 11.0, 12.0, 15.99, 16.0, 20.99, 21.0):
        expected = _literal_per_kg(row, weight) * weight
        got = _quote(seeded, "ATLANTIC", "United States", weight, service="PREMIUM_GROUND", category="PARCEL")
        assert got["base_cost"] == pytest.approx(expected, abs=0.01), (weight, expected, got["base_cost"])


@pytest.mark.xfail(strict=True, reason=(
    "Same band-offset as UP2, and the African rows are seeded with an extra 'up to 5 kg' threshold (5, 6, 8, 11, 16, 21) "
    "for a sheet that has six bands starting at 6+. Ghana at 11 kg: sheet 500/kg, engine 480/kg."))
def test_atlantic_ghana_per_kg_band_at_boundaries(seeded):
    row = _atlantic_row("Ghana (Duty Extra No Receipt)")
    for weight in (6.0, 8.5, 10.99, 11.0, 12.0, 16.0):
        expected = _literal_per_kg(row, weight) * weight
        got = _quote(seeded, "ATLANTIC", "Ghana", weight, service="SELF", category="PARCEL")
        assert got["base_cost"] == pytest.approx(expected, abs=0.01), (weight, expected, got["base_cost"])


@pytest.mark.xfail(strict=True, reason=(
    "Package-to-tariff mapping: Kenya 'Duty Paid' is 620/kg on the sheet (Kenya Duty Extra is 325/kg), but a DUTY_PAID "
    "request resolves the SELF zone and quotes 325/kg (8 kg: expected 4960, got 2600)."))
def test_atlantic_duty_paid_service_uses_its_own_tariff_row(seeded):
    sheet = _atlantic_row("Kenya (Duty Paid)")
    expected = _literal_per_kg(sheet, 8.0) * 8
    got = _quote(seeded, "ATLANTIC", "Kenya", 8.0, service="DUTY_PAID", category="PARCEL")
    assert got["base_cost"] == pytest.approx(expected, abs=0.01)


@pytest.mark.xfail(strict=True, reason=(
    "Quote lists the same Atlantic option once per configured Atlantic service (SELF, DUTY_PAID, PREMIUM_GROUND), "
    "e.g. Kenya 8 kg returns three identical 'ATLANTIC / SELF' options."))
def test_quote_options_are_unique_per_vendor_and_service(seeded):
    r = calculate_pricing(PricingRequest(destination_country="Kenya", actual_weight=8.0, category="Parcel"), seeded)
    keys = [(o.carrier_code, o.service_name) for o in r.options]
    assert len(keys) == len(set(keys)), keys


def test_atlantic_coverage_pins_the_tariff_destinations_that_are_not_configured(seeded):
    """Serviceability: the sheet prices many more destinations than the 15 seeded rows, and US zones UP3-UP8."""
    ws = openpyxl.load_workbook(XLSX_ATLANTIC, data_only=True)["Sheet1"]
    priced = {(ws.cell(r, 4).value or "").strip() for r in range(4, 120)
              if isinstance(ws.cell(r, 5).value, (int, float)) and ws.cell(r, 4).value}
    configured_countries = {z.match_value for z in seeded.query(PartnerZone).filter(PartnerZone.partner_code == "ATLANTIC")}
    assert configured_countries == {"kenya", "nigeria", "ghana", "mauritius", "zambia", "tanzania", "uganda", "zimbabwe",
                                    "madagascar", "malawi", "mozambique", "seychelles", "united states"}
    for label in ("Singapore - NON FOOD", "Malaysia", "ZONE 1 (CANADA ECO)", "ZONE 1 (AUSTRALIA ECO)", "UAE", "Oman",
                  "USA Premium Ground - Zone 3", "USA Premium Ground - Zone 8"):
        assert label in priced, label  # priced on the sheet ...
    # ... but only one US zone (UP2) exists in the configuration.
    us = seeded.query(PartnerZone).filter(PartnerZone.partner_code == "ATLANTIC", PartnerZone.match_value == "united states").all()
    assert [z.zone for z in us] == ["USA_GROUND"]


# ── FedEx ────────────────────────────────────────────────────────────────────

def _fedex_pdf_rows():
    """Independent parse of the FedEx PDF: {(service, weight): [A..N]} for FedEx Pak / Package / Doc rows."""
    import pdfplumber
    rows, table = {}, None
    with pdfplumber.open(PDF_FEDEX) as pdf:
        for line in "\n".join((p.extract_text() or "") for p in pdf.pages[:1]).split("\n"):
            if "FedEx Pak" in line:
                table = "FEDEX_PAK"
            elif line.strip() == "Package":
                table = "PACKAGE"
            parts = line.split()
            if parts[:1] == ["Doc"] and len(parts) == 16:
                rows[("DOC", float(parts[1]))] = [float(x) for x in parts[2:]]
            elif len(parts) == 15 and parts[0].replace(".", "").isdigit() and table:
                rows[(table, float(parts[0]))] = [float(x) for x in parts[1:]]
    return rows


def test_fedex_seeded_slabs_match_the_pdf_rate_table(seeded):
    rows = _fedex_pdf_rows()
    assert len([k for k in rows if k[0] == "PACKAGE"]) >= 9 and len([k for k in rows if k[0] == "FEDEX_PAK"]) >= 5
    zones = "ABCDEFGHIJKLMN"
    for (service, weight), values in rows.items():
        for letter, expected in zip(zones, values):
            if service == "DOC":
                slab = seeded.query(PartnerRateSlab).filter(
                    PartnerRateSlab.partner_code == "FEDEX", PartnerRateSlab.category == "DOC",
                    PartnerRateSlab.zone == letter, PartnerRateSlab.upto_weight_kg == weight).first()
            else:
                slab = seeded.query(PartnerRateSlab).filter(
                    PartnerRateSlab.partner_code == "FEDEX", PartnerRateSlab.service == service,
                    PartnerRateSlab.zone == letter, PartnerRateSlab.upto_weight_kg == weight).first()
            assert slab is not None and slab.rate == pytest.approx(expected), (service, weight, letter, expected, slab and slab.rate)


@pytest.mark.xfail(strict=True, reason=(
    "FedEx PDF has a single 'Doc 2' row (documents up to 2 kg); heavier documents use FedEx Pak/Package. Engine extrapolates "
    "the document rate by weight (Zone A, 2.5 kg: expected 1737 from FedEx Pak, got 1277.50)."))
def test_fedex_documents_over_2kg_use_the_pak_table(seeded):
    rows = _fedex_pdf_rows()
    r = calculate_pricing(PricingRequest(destination_country="United Arab Emirates", actual_weight=2.5, category="Documents"), seeded)
    fedex = [o for o in r.options if o.carrier_code == "FEDEX" and o.service_name == "FEDEX_PAK"][0]
    assert fedex.base_rate == pytest.approx(rows[("FEDEX_PAK", 2.5)][0])


def test_fedex_fuel_surcharge_pins_a_fixed_percentage_where_the_sheet_gives_none(seeded):
    assert _partner(seeded, "FEDEX").fuel_percentage == 24.5  # sheet: "Fuel Surcharge ... as per website"


# ── 2. package / service -> tariff mapping, no fallback ──────────────────────

@pytest.mark.parametrize("partner,service,tier", [
    ("DHL", "DHL Express Worldwide", "EXPRESS"),
    ("FEDEX", "FEDEX_PAK", "EXPRESS"),
    ("FEDEX", "PACKAGE", "EXPRESS"),
    ("ATLANTIC", "SELF", "STANDARD"),
    ("ATLANTIC", "DUTY_PAID", "STANDARD"),
    ("ATLANTIC", "PREMIUM_GROUND", "ECONOMY"),
    ("ARAMEX", "Aramex Priority Express", "STANDARD"),
    ("UPS", "UPS Express Saver", "ECONOMY"),
])
def test_service_to_tier_mapping_as_configured(partner, service, tier):
    assert map_to_service_tier(service, partner) == tier
    assert SERVICE_TIERS[tier]["title"] in ("Express Priority", "Standard Air", "Economy Saver")


def test_every_quoted_option_is_priced_from_its_own_vendor_tariff_never_another_vendors(seeded):
    """Re-derive each option's vendor cost from ITS OWN partner's slabs (derived partners: DHL x multiplier)."""
    for country in ("United Arab Emirates", "Kenya", "United States", "Singapore", "Canada"):
        for weight in (0.5, 1.0, 2.5, 5.0, 8.0, 12.0):
            r = calculate_pricing(PricingRequest(destination_country=country, actual_weight=weight, category="Parcel"), seeded)
            assert r.options, (country, weight)
            for o in r.options:
                partner = _partner(seeded, o.carrier_code)
                assert partner is not None and o.courier_name == partner.name
                if partner.pricing_mode == "DERIVED":
                    ref = _quote(seeded, partner.derived_reference, country, weight, category="PARCEL")
                    assert o.base_rate == pytest.approx(round(ref["base_cost"] * partner.derived_multiplier, 2), abs=0.02)
                else:
                    own = _quote(seeded, partner.code, country, weight, service=o.service_name, category="PARCEL")
                    assert own and o.base_rate == pytest.approx(own["base_cost"], abs=0.01), (country, weight, o.carrier_code, o.service_name)


def test_explicit_vendor_and_service_selection_never_falls_back_to_another_vendor(seeded):
    r = calculate_pricing(PricingRequest(destination_country="United States", actual_weight=12.0, category="Parcel"), seeded)
    for o in r.options:
        chosen, matched = select_courier_option(r.options, carrier_code=o.carrier_code, service_name=o.service_name)
        assert matched and chosen.carrier_code == o.carrier_code and chosen.service_name == o.service_name
    # A vendor that does not offer the requested service yields no match instead of another vendor's rate.
    assert select_courier_option(r.options, carrier_code="DHL", service_name="PREMIUM_GROUND") == (None, False)


def test_derived_partners_pin_dhl_multiplier_pricing_with_no_tariff_of_their_own(seeded):
    """UPS (Economy Saver) and Aramex (Standard) have no rate sheet; prices are DHL x 0.92 / 0.88."""
    for code, mult in (("UPS", 0.92), ("ARAMEX", 0.88)):
        p = _partner(seeded, code)
        assert (p.pricing_mode, p.derived_reference, p.derived_multiplier) == ("DERIVED", "DHL", mult)
        assert seeded.query(PartnerRateSlab).filter(PartnerRateSlab.partner_code == code).count() == 0
    r = calculate_pricing(PricingRequest(destination_country="United Arab Emirates", actual_weight=1.0, category="Parcel"), seeded)
    ups = next(o for o in r.options if o.carrier_code == "UPS")
    dhl = next(o for o in r.options if o.carrier_code == "DHL")
    assert ups.base_rate == pytest.approx(round(dhl.base_rate * 0.92, 2), abs=0.02)
    # DHL's sheet is "ALL IN" (fuel included, partner fuel 0%) but the derived price then adds UPS fuel 26% on top.
    assert dhl.fuel_surcharge == 0.0 and ups.fuel_surcharge == pytest.approx(ups.base_rate * 0.26, abs=0.02)


@pytest.mark.xfail(strict=True, reason=(
    "Tier ordering: 'Economy Saver' is described as the cost-effective tier, yet the derived UPS option (DHL x 0.92 plus "
    "26% fuel on an all-in base) is dearer than every Express option: UAE 1 kg parcel, Economy 4802.72 vs cheapest Express "
    "2203.65 (FedEx) and 4143.14 (DHL). No approved UPS/Aramex tariff exists to say what the Economy/Standard price should be."))
def test_economy_tier_is_not_dearer_than_express_for_the_same_shipment(seeded):
    r = calculate_pricing(PricingRequest(destination_country="United Arab Emirates", actual_weight=1.0, category="Parcel"), seeded)
    cheapest = {}
    for o in r.options:
        cheapest[o.service_tier] = min(o.total, cheapest.get(o.service_tier, o.total))
    assert cheapest["ECONOMY"] <= cheapest["EXPRESS"]


# ── 1. minimum charge, surcharges, tax arithmetic ────────────────────────────

def test_bill_arithmetic_min_charge_fuel_surcharges_and_gst(seeded):
    cfg = get_pricing_config(seeded)
    req = PricingRequest(destination_country="United Arab Emirates", actual_weight=1.0, category="Medicine", declared_value=10000.0)
    base, min_cost, fuel_pct, awb, covid = 2738.69, 3000.0, 24.5, 100.0, 50.0
    o = calculate_courier_bill(
        courier_name="X", carrier_code="X", service_name="S", estimated_days="3 days", base_rate=base,
        chargeable_weight=1.0, actual_weight=1.0, volumetric_weight=0.0, fuel_percent=fuel_pct, covid_base=covid,
        awb_charge=awb, remote_area_surcharge=0.0, req=req, config=cfg, min_cost=min_cost,
    )
    effective = max(base, min_cost)                       # minimum-charge gate
    fuel = round(effective * fuel_pct / 100, 2)
    insurance = round(10000.0 * cfg.insurance_percentage / 100, 2)
    surcharges = 450.0 + insurance                        # medicine handling + declared-value insurance
    subtotal = round(effective + fuel + covid + awb + surcharges, 2)
    gst_rate = (cfg.gst_percentage if cfg.gst_percentage is not None else 18.0) / 100
    margin = (cfg.margin_percentage if cfg.margin_percentage is not None else 22.0) / 100
    expected_total = round((subtotal + round(subtotal * gst_rate, 2)) / (1 - margin), 2)
    assert o.base_rate == effective == 3000.0
    assert o.fuel_surcharge == fuel
    assert o.medicine_surcharge == 450.0 and o.insurance_fee == insurance
    assert o.taxable_amount == o.total_before_gst == pytest.approx(subtotal, abs=0.01)
    assert o.total == pytest.approx(expected_total, abs=0.02)
    # Tax handling, pinned: the reported GST is 18% of the vendor-cost subtotal. The margin is then added on top of
    # cost + GST, so the GST implied by the total (total - total/1.18, which the margin-floor check also assumes) is
    # larger. Which of the two is the statutory invoice GST is a finance decision - see the report.
    assert o.gst == pytest.approx(round(subtotal * gst_rate, 2), abs=0.01)
    implied = o.total - o.total / (1 + gst_rate)
    assert implied > o.gst + 100


def test_slab_minimum_charge_applies_below_the_floor(seeded):
    seeded.add(DeliveryPartner(code="MINV", name="Min Vendor", pricing_mode="RATE_CARD", is_active=True))
    seeded.add(PartnerZone(partner_code="MINV", match_type="COUNTRY", match_value="narnia", zone="1", is_active=True))
    seeded.add(PartnerRateSlab(partner_code="MINV", zone="1", category="PARCEL", service="", upto_weight_kg=5.0,
                               rate=100.0, rate_basis="FLAT", min_charge=400.0, is_active=True))
    seeded.add(PartnerRateSlab(partner_code="MINV", zone="1", category="PARCEL", service="", from_weight_kg=5.0, upto_weight_kg=20.0,
                               rate=90.0, rate_basis="PER_KG", min_charge=600.0, min_weight_kg=6.0, is_active=True))
    seeded.commit()
    assert _quote(seeded, "MINV", "narnia", 1.0, category="PARCEL")["base_cost"] == 400.0   # flat slab floored
    assert _quote(seeded, "MINV", "narnia", 5.0, category="PARCEL")["base_cost"] == 400.0   # boundary stays on the lower slab
    assert _quote(seeded, "MINV", "narnia", 5.01, category="PARCEL")["base_cost"] == 600.0  # min weight 6 kg x 90 = 540 -> floor 600
    assert _quote(seeded, "MINV", "narnia", 10.0, category="PARCEL")["base_cost"] == 900.0  # 10 x 90


def test_slab_effective_dates_select_the_current_rate_card_only(seeded):
    import datetime
    now = datetime.datetime.utcnow()
    seeded.add(DeliveryPartner(code="DATED", name="Dated Vendor", pricing_mode="RATE_CARD", is_active=True))
    seeded.add(PartnerZone(partner_code="DATED", match_type="COUNTRY", match_value="narnia", zone="1", is_active=True))
    # The slab key ignores dates, so each revision uses its own ceiling; only the current one is in force.
    for rate, ceiling, start, end in ((100.0, 5.0, now - datetime.timedelta(days=60), now - datetime.timedelta(days=1)),
                                      (120.0, 6.0, now - datetime.timedelta(days=1), now + datetime.timedelta(days=30)),
                                      (150.0, 7.0, now + datetime.timedelta(days=1), None)):
        seeded.add(PartnerRateSlab(partner_code="DATED", zone="1", category="PARCEL", service="", upto_weight_kg=ceiling, rate=rate,
                                   rate_basis="FLAT", effective_from=start, effective_to=end, is_active=True))
    seeded.commit()
    assert _quote(seeded, "DATED", "narnia", 2.0, category="PARCEL")["base_cost"] == 120.0   # expired and future rows are ignored


# ── 4. quote -> booking -> persisted amount ──────────────────────────────────

def _book(client, headers, option, country="United States", pincode="10001", weight=12.0):
    import datetime
    return client.post("/api/shipments", headers=headers, json={
        "sender_name": "Rajesh Kumar", "sender_phone": "9876543210", "sender_address": "Anna Salai",
        "sender_city": "Chennai", "sender_pincode": "600032", "receiver_name": "John Smith",
        "receiver_phone": "12125550123", "receiver_address": "742 Evergreen Terrace", "receiver_city": "New York",
        "receiver_pincode": pincode, "receiver_country": country, "actual_weight": weight,
        "length": 30.0, "width": 20.0, "height": 15.0, "category": "Parcel",
        "courier_name": option["courier_name"], "service_name": option["service_name"],
        "service_tier": option["service_tier"], "carrier_code": option["carrier_code"],
        "pickup_date": datetime.date.today().isoformat(), "pickup_slot": "morning", "payment_mode": "cash_on_pickup",
    })


@pytest.mark.parametrize("tier,partner", [("EXPRESS", "DHL"), ("STANDARD", "ARAMEX"), ("ECONOMY", "UPS"), ("ECONOMY", "ATLANTIC")])
def test_quoted_amount_vendor_service_and_tier_are_persisted_on_the_booking(client, make_user, seeded, tier, partner):
    customer = make_user(role="customer")
    quote = client.post("/api/pricing/calculate", headers=customer["headers"], json={
        "destination_country": "United States", "actual_weight": 12.0, "length": 30.0, "width": 20.0, "height": 15.0,
        "category": "Parcel"})
    assert quote.status_code == 200, quote.text
    chosen = next(o for o in quote.json()["options"] if o["carrier_code"] == partner and o["service_tier"] == tier)

    r = _book(client, customer["headers"], chosen)
    assert r.status_code == 201, r.text
    saved = r.json()
    # Amount shown to the customer == amount saved.
    assert saved["total_price"] == pytest.approx(chosen["total"], abs=0.01), (chosen["total"], saved["total_price"])
    assert saved["gst"] == pytest.approx(chosen["gst"], abs=0.01)
    # Package and service honoured exactly; the chosen vendor is kept as the recommendation while the
    # assigned vendor stays pending for an admin (UX-119).
    assert saved["service_name"] == chosen["service_name"] and saved["service_tier"] == tier
    assert saved["recommended_carrier_code"] == partner
    assert saved["carrier_code"] is None and saved["carrier_assignment_status"] == "pending_admin_approval"
    assert saved["estimated_days"] == chosen["estimated_days"]


def test_booking_with_an_unavailable_vendor_service_pair_is_rejected_not_repriced(client, make_user, seeded):
    customer = make_user(role="customer")
    r = _book(client, customer["headers"], {"courier_name": "DHL Express Worldwide", "service_name": "PREMIUM_GROUND",
                                           "service_tier": "ECONOMY", "carrier_code": "DHL"})
    assert r.status_code == 422 and "no longer available" in r.json()["detail"]


def test_client_supplied_price_is_ignored_and_the_server_amount_is_saved(client, make_user, seeded):
    customer = make_user(role="customer")
    quote = client.post("/api/pricing/calculate", headers=customer["headers"], json={
        "destination_country": "United States", "actual_weight": 12.0, "length": 30.0, "width": 20.0, "height": 15.0, "category": "Parcel"})
    chosen = next(o for o in quote.json()["options"] if o["carrier_code"] == "DHL")
    import datetime
    body = {
        "sender_name": "R", "sender_phone": "9876543210", "sender_address": "Anna Salai", "sender_city": "Chennai",
        "sender_pincode": "600032", "receiver_name": "J", "receiver_phone": "12125550123", "receiver_address": "742 Evergreen Terrace",
        "receiver_city": "New York", "receiver_pincode": "10001", "receiver_country": "United States", "actual_weight": 12.0,
        "length": 30.0, "width": 20.0, "height": 15.0, "category": "Parcel", "courier_name": chosen["courier_name"],
        "service_name": chosen["service_name"], "carrier_code": "DHL", "total_price": 1.0, "base_price": 1.0,
        "pickup_date": datetime.date.today().isoformat(), "pickup_slot": "morning", "payment_mode": "cash_on_pickup",
    }
    r = client.post("/api/shipments", headers=customer["headers"], json=body)
    assert r.status_code == 201, r.text
    assert r.json()["total_price"] == pytest.approx(chosen["total"], abs=0.01)


@pytest.mark.xfail(strict=True, reason=(
    "Quote vs booking when the minimum-margin floor applies: the customer quote enforces the 20% floor "
    "(calculate_pricing_for_customer) but the booking re-price (_resolve_pricing -> calculate_pricing) does not, so with a "
    "10% configured margin the saved amount is lower than the amount the customer was shown."))
def test_quote_equals_persisted_amount_when_the_margin_floor_applies(client, make_user, seeded):
    seeded.add(PricingConfig(tenant_id=None, margin_percentage=10.0, gst_percentage=18.0, min_margin_floor_pct=3.0, volumetric_divisor=5000.0))
    seeded.commit()
    invalidate_pricing_cache()
    customer = make_user(role="customer")
    quote = client.post("/api/pricing/calculate", headers=customer["headers"], json={
        "destination_country": "United States", "actual_weight": 12.0, "length": 30.0, "width": 20.0, "height": 15.0, "category": "Parcel"})
    chosen = next(o for o in quote.json()["options"] if o["carrier_code"] == "DHL")
    r = _book(client, customer["headers"], chosen)
    assert r.status_code == 201, r.text
    assert r.json()["total_price"] == pytest.approx(chosen["total"], abs=0.01), (chosen["total"], r.json()["total_price"])
