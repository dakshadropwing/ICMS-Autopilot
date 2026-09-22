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
