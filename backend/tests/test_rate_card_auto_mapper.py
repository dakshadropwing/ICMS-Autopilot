"""Tests for the universal rate-card column auto-mapper (Textract-backed
import replacement). Grids here stand in for what
`textract_import_service.extract_tables_from_upload` would return — plain
2D lists of strings — so these tests never touch AWS."""
from app.services.rate_card_auto_mapper import (
    grid_to_zones_and_slabs,
    suggest_header_row_and_mapping,
)
from app.services.partner_import_service import stage_import, validate_parsed_data


CLEAN_GRID = [
    ["Rate Card - Test Vendor", "", "", "", "", ""],
    ["Zone", "Country", "Weight To (Kg)", "Rate Basis", "Rate (INR)", "Category"],
    ["1", "United States", "0.5", "FLAT", "1200", "PARCEL"],
    ["1", "United States", "1.0", "FLAT", "1800", "PARCEL"],
    ["2", "United Kingdom", "0.5", "FLAT", "900", "PARCEL"],
    ["2", "Germany", "1.0", "FLAT", "1400", "PARCEL"],
]


def test_header_row_detection_skips_title_row():
    header_idx, mapping, confidence = suggest_header_row_and_mapping(CLEAN_GRID)
    assert header_idx == 1
    assert confidence == 1.0


def test_rate_and_rate_basis_columns_are_not_confused():
    """Regression test: 'Rate Basis' and 'Rate (INR)' both contain the
    substring 'rate', which previously made the generic `rate` field
    greedily claim the leftmost column ('Rate Basis') instead of the
    correct one."""
    _, mapping, _ = suggest_header_row_and_mapping(CLEAN_GRID)
    assert mapping["rate"] == 4
    assert mapping["rate_basis"] == 3


def test_grid_to_zones_and_slabs_produces_expected_shapes():
    header_idx, mapping, _ = suggest_header_row_and_mapping(CLEAN_GRID)
    zones, slabs, warnings, preview_rows = grid_to_zones_and_slabs(CLEAN_GRID, header_idx, mapping)

    assert len(zones) == 4
    assert len(slabs) == 4
    assert warnings == []

    z = zones[0]
    assert z["match_type"] == "COUNTRY"
    assert z["match_value"] == "united states"
    assert z["zone"] == "1"

    s = slabs[0]
    assert s["zone"] == "1"
    assert s["upto_weight_kg"] == 0.5
    assert s["rate"] == 1200.0
    assert s["rate_basis"] == "FLAT"


def test_weight_column_falls_back_to_numeric_heuristic():
    """No keyword hits weight_to ('Up To' does match, but this grid removes
    even that to exercise the numeric fallback in isolation)."""
    grid = [
        ["Zone", "Country", "Max", "Price"],
        ["1", "India", "0.5", "100"],
        ["1", "India", "1.0", "150"],
        ["1", "India", "2.0", "200"],
    ]
    header_idx, mapping, _ = suggest_header_row_and_mapping(grid)
    assert mapping["weight_to"] == 2


def test_cross_country_postcode_is_marked_safe_not_conflicting():
    grid = [
        ["Zone", "Destination", "Postal Code", "Up To", "Price"],
        ["A", "India", "400001", "0.5", "100"],
        ["B", "India", "500-599", "0.5", "120"],
        ["B", "Nepal", "500-599", "0.5", "110"],
    ]
    header_idx, mapping, _ = suggest_header_row_and_mapping(grid)
    zones, slabs, warnings, preview_rows = grid_to_zones_and_slabs(grid, header_idx, mapping)

    statuses = {p["match_value"]: p["status"] for p in preview_rows}
    assert statuses["500-599"] == "CROSS_COUNTRY_SAFE"
    assert len(zones) == 3  # all three rows still valid — no genuine conflict


def test_duplicate_conflict_is_flagged():
    grid = [
        ["Zone", "Country", "Weight To", "Rate"],
        ["1", "France", "0.5", "100"],
        ["2", "France", "0.5", "150"],  # same country+weight scope, different zone => conflict
    ]
    header_idx, mapping, _ = suggest_header_row_and_mapping(grid)
    zones, slabs, warnings, preview_rows = grid_to_zones_and_slabs(grid, header_idx, mapping)
    assert any(p["status"] == "DUPLICATE_CONFLICT" for p in preview_rows)


def test_empty_mapping_yields_no_zones_and_a_warning():
    grid = [["a", "b"], ["c", "d"]]
    zones, slabs, warnings, preview_rows = grid_to_zones_and_slabs(grid, 0, {})
    assert zones == []
    assert slabs == []
    assert warnings


def test_output_feeds_stage_import_and_validate_parsed_data(db):
    """The whole point of matching stage_import's expected shapes: this
    should just work, unchanged, against the auto-mapper's output."""
    header_idx, mapping, _ = suggest_header_row_and_mapping(CLEAN_GRID)
    zones, slabs, warnings, _ = grid_to_zones_and_slabs(CLEAN_GRID, header_idx, mapping)

    issues = validate_parsed_data(zones, slabs)
    assert issues == []

    summary = stage_import(db, "TESTVENDORXYZ", zones, slabs)
    db.rollback()
    assert summary == {"zones_imported": 4, "slabs_imported": 4}


WHOLESALE_TARIFF_GRID = [
    ["Rate Card - Wholesale Tariff", "", "", "", "", "", "", "", "", "", ""],
    ["SERVICE CODE", "Destination", "500 Gms", "Addl 500 Gms", "6kg++", "11 Kg++", "21 Kg++", "31 Kg++", "51 Kg++", "71 Kg++", "Service"],
    ["PXC-SELF", "U.A.E.", "360", "165", "285", "285", "285", "285", "285", "285", "(Self)"],
    ["PXC-SELF", "Bahrain", "850", "210", "450", "450", "450", "450", "450", "450", "(Self)"],
    ["PXC-SELF", "Kuwait (SUSPENDED)", "850", "210", "450", "450", "450", "450", "450", "450", "(Self)"],
    ["PXC-SELF", "Northern Ireland(BT1 to BT99) - UK OTHERS(UKO)", "1700", "300", "600", "595", "590", "550", "535", "535", "(LHR - DPD)"],
    ["1) For shipments to Kuwait - Maximum Weight per AWB should not exceed 30 kgs.", "", "", "", "", "", "", "", "", "", ""],
]


def test_country_matrix_wholesale_tariff_detection_and_parsing():
    header_idx, mapping, confidence = suggest_header_row_and_mapping(WHOLESALE_TARIFF_GRID)
    assert header_idx == 1
    assert mapping["layout"] == "COUNTRY_MATRIX"
    assert confidence == 1.0

    zones, slabs, warnings, preview_rows = grid_to_zones_and_slabs(WHOLESALE_TARIFF_GRID, header_idx, mapping)
    assert len(zones) >= 4
    assert len(slabs) > 0

    # UAE country & aliases
    uae_zones = [z for z in zones if z["country"] == "United Arab Emirates"]
    assert len(uae_zones) >= 1
    assert any(z["match_value"] == "united arab emirates" for z in uae_zones)
    assert any(z["match_value"] == "uae" for z in uae_zones)
    uae_zone_code = uae_zones[0]["zone"]

    # UAE slabs: flat 0.5kg @ 360, increments 1.0kg @ 525, per-kg 6kg++ @ 285
    uae_slabs = [s for s in slabs if s["zone"] == uae_zone_code]
    s_500g = next(s for s in uae_slabs if s["upto_weight_kg"] == 0.5)
    assert s_500g["rate"] == 360.0
    assert s_500g["rate_basis"] == "FLAT"

    s_1kg = next(s for s in uae_slabs if s["upto_weight_kg"] == 1.0)
    assert s_1kg["rate"] == 525.0
    assert s_1kg["rate_basis"] == "FLAT"

    s_6kg = next(s for s in uae_slabs if s["upto_weight_kg"] == 6.0 and s["rate_basis"] == "PER_KG")
    assert s_6kg["rate"] == 285.0

    # Postcode range mapping for Northern Ireland
    ni_zone = next(z for z in zones if z["match_type"] == "POSTCODE_RANGE")
    assert ni_zone["match_value"] == "BT1-BT99"
    assert ni_zone["zone"] == "UKO"
    assert ni_zone["country"] == "United Kingdom"

    # Validate against partner_import_service rules
    issues = validate_parsed_data(zones, slabs)
    assert issues == []


def test_country_matrix_feeds_stage_import(db):
    header_idx, mapping, _ = suggest_header_row_and_mapping(WHOLESALE_TARIFF_GRID)
    zones, slabs, _, _ = grid_to_zones_and_slabs(WHOLESALE_TARIFF_GRID, header_idx, mapping)

    summary = stage_import(db, "TESTWHOLESALE", zones, slabs)
    db.rollback()
    assert summary["zones_imported"] >= 4
    assert summary["slabs_imported"] >= 10


DHL_ZONE_MATRIX_GRID = [
    ["DHL EXPRESS WORLDWIDE", "", "", "", ""],
    ["Documents up to 2.0 KG", "", "", "", ""],
    ["KG", "Zone 1", "Zone 2", "Zone 3", "Zone 4"],
    ["0.5", "2190.95", "2073.19", "2549.56", "2267.67"],
    ["1.0", "2742.25", "2727.98", "3009.88", "2738.69"],
    ["2.0", "3564.75", "3636.12", "4192.78", "3559.40"],
    ["Non-documents from 0.5 KG & Documents from 2.5 KG", "", "", "", ""],
    ["KG", "Zone 1", "Zone 2", "Zone 3", "Zone 4"],
    ["2.5", "4221.32", "4194.56", "4488.95", "3575.46"],
    ["5.0", "6042.95", "6182.11", "7002.83", "5884.16"],
    ["10.0", "14510.57", "14913.79", "15677.41", "10738.86"],
]


def test_zone_matrix_dhl_detection_and_parsing():
    header_idx, mapping, confidence = suggest_header_row_and_mapping(DHL_ZONE_MATRIX_GRID)
    assert header_idx == 2
    assert mapping["layout"] == "ZONE_MATRIX"
    assert confidence == 1.0

    zones, slabs, warnings, preview_rows = grid_to_zones_and_slabs(DHL_ZONE_MATRIX_GRID, header_idx, mapping)
    assert len(zones) >= 4
    assert len(slabs) > 0

    # Zone 1 slabs: doc category for 0.5, parcel for 2.5
    z1_slabs = [s for s in slabs if s["zone"] == "1"]
    z1_doc = next(s for s in z1_slabs if s["upto_weight_kg"] == 0.5)
    assert z1_doc["rate"] == 2190.95
    assert z1_doc["category"] == "DOC"

    z1_parcel = next(s for s in z1_slabs if s["upto_weight_kg"] == 2.5)
    assert z1_parcel["rate"] == 4221.32
    assert z1_parcel["category"] == "PARCEL"

    # Zone countries for Zone 1 should include UAE, Bangladesh, etc.
    z1_countries = [z["country"] for z in zones if z["zone"] == "1"]
    assert "United Arab Emirates" in z1_countries
    assert "Bangladesh" in z1_countries

    issues = validate_parsed_data(zones, slabs)
    assert issues == []

