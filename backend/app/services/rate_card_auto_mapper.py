"""Universal column auto-mapper for rate-card imports.

Whatever produced the raw table — AWS Textract's table extraction, or a direct
structured read — the shape handed to this module is always a 2D grid of string cells.

Supported Layout Archetypes:
1. LAYOUT_TABULAR:
   Each row is a single record with explicit column bindings (zone, country,
   weight_to, rate, rate_basis, category, service).
2. LAYOUT_COUNTRY_MATRIX:
   Rows are destinations / countries (e.g. UAE, Bahrain, Kuwait, UK).
   Columns are weight slab brackets (e.g. 500 Gms, Addl 500 Gms, 6kg++, 11 Kg++, etc.).
   Grid cells are rates (INR).
3. LAYOUT_ZONE_MATRIX:
   Rows are weights (e.g. 0.5, 1.0, 1.5, ..., 30.0 kg).
   Columns are Zones (e.g. Zone 1, Zone 2, ..., Zone 14, or UP2, UP3).
   Grid cells are rates (INR).

This module auto-detects the layout, maps headers, and decomposes matrices into
the exact `zones`/`slabs` dict shapes expected by `stage_import`/`validate_parsed_data`
in `partner_import_service.py`.
"""
import re
from typing import Any, Dict, List, Optional, Set, Tuple

LAYOUT_TABULAR = "TABULAR"
LAYOUT_COUNTRY_MATRIX = "COUNTRY_MATRIX"
LAYOUT_ZONE_MATRIX = "ZONE_MATRIX"

TARGET_FIELDS = [
    "zone", "country", "match_type", "postcode", "weight_from", "weight_to",
    "rate", "rate_basis", "category", "service",
]

_ASSIGNMENT_PRIORITY = [
    "zone", "rate", "country", "postcode", "weight_from", "weight_to",
    "rate_basis", "category", "match_type", "service",
]

FIELD_KEYWORDS: Dict[str, Tuple[str, ...]] = {
    "zone": ("zone_id", "zone_no", "zone no", "zone"),
    "country": ("dest_country", "destination", "country", "countries & territories", "countries"),
    "match_type": ("match_type", "match type", "type"),
    "postcode": ("postcode", "postal", "prefix", "pincode", "zip", "zipcode"),
    "weight_from": ("weight from", "from weight", "min weight", "starting weight", "from"),
    "weight_to": ("up to weight", "upto weight", "weight to", "max weight", "upto", "up to", "weight", "kg"),
    "rate": ("rate per kg", "rate", "price", "charge", "amount", "tariff", "cost", "inr"),
    "rate_basis": ("rate_basis", "rate basis", "basis"),
    "category": ("category", "product", "mode", "service type"),
    "service": ("service", "product name", "service code", "service mode"),
}

_CORE_FIELDS = ("zone", "rate", "country", "weight_to")

# Country normalization mappings
COUNTRY_NAME_NORMALIZATION: Dict[str, str] = {
    "u.a.e.": "United Arab Emirates",
    "uae": "United Arab Emirates",
    "united arab emirates": "United Arab Emirates",
    "emirates": "United Arab Emirates",
    "dubai": "United Arab Emirates",
    "u.k.": "United Kingdom",
    "uk": "United Kingdom",
    "united kingdom": "United Kingdom",
    "great britain": "United Kingdom",
    "england": "United Kingdom",
    "scotland": "United Kingdom",
    "northern ireland": "United Kingdom",
    "isle of man": "United Kingdom",
    "isle of wight": "United Kingdom",
    "guernsey": "United Kingdom",
    "jersey": "United Kingdom",
    "u.s.a.": "United States",
    "usa": "United States",
    "united states": "United States",
    "united states of america": "United States",
    "america": "United States",
    "germany": "Germany",
    "deutschland": "Germany",
    "france": "France",
    "australia": "Australia",
    "canada": "Canada",
    "new zealand": "New Zealand",
    "bahrain": "Bahrain",
    "kuwait": "Kuwait",
    "oman": "Oman",
    "qatar": "Qatar",
    "saudi arabia": "Saudi Arabia",
    "iran": "Iran",
    "singapore": "Singapore",
    "malaysia": "Malaysia",
    "hong kong": "Hong Kong",
    "thailand": "Thailand",
    "china": "China",
    "japan": "Japan",
    "mauritius": "Mauritius",
    "ghana": "Ghana",
    "kenya": "Kenya",
    "nigeria": "Nigeria",
    "south africa": "South Africa",
}

# Standard country aliases for zone resolution fallback
COUNTRY_ALIASES: Dict[str, List[str]] = {
    "united arab emirates": ["uae", "emirates", "dubai"],
    "united kingdom": ["uk", "great britain", "gb"],
    "united states": ["usa", "us", "america"],
    "germany": ["de", "deutschland"],
    "france": ["fr"],
    "canada": ["ca"],
    "australia": ["au"],
    "new zealand": ["nz"],
    "saudi arabia": ["sa"],
    "kuwait": ["kw"],
    "bahrain": ["bh"],
    "oman": ["om"],
    "qatar": ["qa"],
}

# Standard courier destination routing directory (DHL / Global Carrier Zones)
DHL_STANDARD_ZONE_COUNTRIES: Dict[str, List[Tuple[str, str]]] = {
    "1": [("United Arab Emirates", "AE"), ("Bangladesh", "BD"), ("Bhutan", "BT"), ("Maldives", "MV"), ("Nepal", "NP"), ("Sri Lanka", "LK"), ("India", "IN")],
    "2": [("Singapore", "SG"), ("Malaysia", "MY"), ("Hong Kong", "HK"), ("Thailand", "TH")],
    "3": [("China", "CN")],
    "4": [("Bahrain", "BH"), ("Jordan", "JO"), ("Kuwait", "KW"), ("Oman", "OM"), ("Pakistan", "PK"), ("Qatar", "QA"), ("Saudi Arabia", "SA")],
    "5": [("Japan", "JP"), ("Indonesia", "ID"), ("Philippines", "PH"), ("Vietnam", "VN"), ("Taiwan", "TW"), ("Brunei", "BN"), ("Cambodia", "KH"), ("Laos", "LA"), ("Macau", "MO"), ("Myanmar", "MM")],
    "6": [("South Korea", "KR")],
    "7": [("United Kingdom", "GB"), ("Germany", "DE"), ("France", "FR"), ("Italy", "IT"), ("Netherlands", "NL"), ("Spain", "ES"), ("Switzerland", "CH"), ("Austria", "AT"), ("Belgium", "BE")],
    "8": [("Sweden", "SE"), ("Norway", "NO"), ("Denmark", "DK"), ("Finland", "FI"), ("Poland", "PL"), ("Greece", "GR"), ("Portugal", "PT"), ("Czech Republic", "CZ")],
    "9": [("Canada", "CA"), ("Mexico", "MX")],
    "10": [("Brazil", "BR"), ("Argentina", "AR"), ("Chile", "CL"), ("Colombia", "CO"), ("Peru", "PE"), ("Ecuador", "EC")],
    "11": [("Afghanistan", "AF"), ("Libya", "LY"), ("Nigeria", "NG"), ("Albania", "AL"), ("Algeria", "DZ"), ("Armenia", "AM"), ("Azerbaijan", "AZ"), ("Georgia", "GE")],
    "12": [("United States", "US")],
    "13": [("South Africa", "ZA"), ("Egypt", "EG"), ("Kenya", "KE"), ("Mauritius", "MU"), ("Ghana", "GH")],
    "14": [("Australia", "AU"), ("New Zealand", "NZ"), ("Fiji", "FJ")],
}


def _to_float(v) -> Optional[float]:
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip().replace(",", "")
    if not s or s in ("-", "**", "na", "n/a", "nil", "null"):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _score_header_cell(text: str, field: str) -> int:
    text = (text or "").strip().lower()
    if not text:
        return 0
    best = 0
    for kw in FIELD_KEYWORDS[field]:
        if kw in text:
            best = max(best, len(kw))
    return best


def _guess_mapping_for_row(row: List[str]) -> Dict[str, Optional[int]]:
    """Score every (field, column) pair globally to match tabular fields."""
    priority_rank = {f: i for i, f in enumerate(_ASSIGNMENT_PRIORITY)}
    candidates = []
    for field in TARGET_FIELDS:
        for col_i, cell_text in enumerate(row):
            score = _score_header_cell(str(cell_text), field)
            if score > 0:
                candidates.append((score, col_i, field))
    candidates.sort(key=lambda c: (-c[0], priority_rank[c[2]]))

    mapping: Dict[str, Optional[int]] = {f: None for f in TARGET_FIELDS}
    used_cols: set = set()
    for score, col_i, field in candidates:
        if mapping[field] is not None or col_i in used_cols:
            continue
        mapping[field] = col_i
        used_cols.add(col_i)
    return mapping


def _numeric_fallback_for_weight(grid: List[List[str]], header_row_idx: int, mapping: Dict[str, Optional[int]]) -> None:
    if mapping.get("weight_to") is not None:
        return
    sample_rows = grid[header_row_idx + 1 : header_row_idx + 6]
    if not sample_rows:
        return
    used = {v for v in mapping.values() if v is not None}
    num_cols = max((len(r) for r in sample_rows), default=0)
    best_col, best_frac = None, 0.0
    for col_i in range(num_cols):
        if col_i in used:
            continue
        vals = [_to_float(r[col_i]) for r in sample_rows if col_i < len(r)]
        vals = [v for v in vals if v is not None]
        if not vals:
            continue
        frac_small = sum(1 for v in vals if 0 < v < 100) / len(vals)
        if frac_small > best_frac:
            best_frac, best_col = frac_small, col_i
    if best_col is not None and best_frac > 0.5:
        mapping["weight_to"] = best_col


# ---------------------------------------------------------------------------
# Matrix Header Parsers & Utilities
# ---------------------------------------------------------------------------

def parse_weight_slab_header(cell: str) -> Optional[Dict[str, Any]]:
    """Parse a column header representing a weight slab into a structured spec."""
    s = (cell or "").strip()
    if not s:
        return None

    # Exclude common non-slab headings
    if re.search(r"\b(service|destination|country|transit|zone|carrier|mode|code|note)\b", s, re.IGNORECASE):
        return None

    # 1. Addl 500 Gms / Add 500g / Addl 0.5 kg
    m_inc = re.search(r"addl?\s*(\d+(?:\.\d+)?)\s*(?:gms?|g|kg)?", s, re.IGNORECASE)
    if m_inc:
        val = float(m_inc.group(1))
        step = val / 1000.0 if ("g" in s.lower() and val > 10) else val
        return {"type": "INCREMENTAL", "step": step, "raw": s}

    # 2. 500 Gms / 500g / 500 grams (in grams)
    m_flat_g = re.search(r"^(\d+(?:\.\d+)?)\s*(?:gms?|g|grams?)$", s, re.IGNORECASE)
    if m_flat_g:
        wt = float(m_flat_g.group(1)) / 1000.0
        return {"type": "FLAT", "weight": wt, "raw": s}

    # 3. 6kg++ / 11 Kg++ / 6++ / 6+ / 6+ kg
    m_per_kg = re.search(r"^(\d+(?:\.\d+)?)\s*(?:kg|kgs)?\s*(?:\+{1,2})$", s, re.IGNORECASE)
    if m_per_kg:
        return {"type": "PER_KG", "weight": float(m_per_kg.group(1)), "raw": s}

    # 4. Rate (6+ to 10.9 kg) or Rate (6+ to 10.9)
    m_bracket = re.search(r"rate\s*\(\s*(\d+(?:\.\d+)?)\+?\s*(?:to\s*(\d+(?:\.\d+)?)\s*(?:kg)?)?\s*\)", s, re.IGNORECASE)
    if m_bracket:
        return {"type": "PER_KG", "weight": float(m_bracket.group(1)), "raw": s}

    # 5. Up to 5 kg / Upto 5kg
    m_upto = re.search(r"^up\s*to\s*(\d+(?:\.\d+)?)\s*(?:kg|kgs)?$", s, re.IGNORECASE)
    if m_upto:
        return {"type": "FLAT", "weight": float(m_upto.group(1)), "raw": s}

    # 6. Standalone 6+ or 8+ or 11+
    m_plus = re.search(r"^(\d+(?:\.\d+)?)\s*\+$", s)
    if m_plus:
        return {"type": "PER_KG", "weight": float(m_plus.group(1)), "raw": s}

    # 7. Explicit weight notation like '0.5 kg' or '1 Kg'
    m_pure_kg = re.search(r"^(\d+(?:\.\d+)?)\s*(?:kg|kgs)$", s, re.IGNORECASE)
    if m_pure_kg:
        wt = float(m_pure_kg.group(1))
        return {"type": "FLAT" if wt <= 5.0 else "PER_KG", "weight": wt, "raw": s}

    return None


def parse_zone_header(cell: str) -> Optional[str]:
    """Parse a column header representing a Zone into a clean zone identifier."""
    s = (cell or "").strip()
    if not s:
        return None
    if re.search(r"\b(directory|notes|list|rules|code|name|profile|countries)\b", s, re.IGNORECASE):
        return None

    # Matches 'Zone 1', 'Zone 7 (UK/EU)', 'Zone 14', 'Z1'
    m = re.search(r"^(?:zone|z)\s*([0-9a-z_-]+)", s, re.IGNORECASE)
    if m:
        z = m.group(1).strip()
        m_num = re.search(r"^(\d+)", z)
        return m_num.group(1) if m_num else z

    # Matches 'UP2', 'UP2 (Zone 2)'
    m2 = re.search(r"^(up\d+)", s, re.IGNORECASE)
    if m2:
        return m2.group(1).upper()

    return None


def clean_destination(raw: str) -> Dict[str, Any]:
    """Clean destination strings, normalizing country name, postal range, and zone hints."""
    s = (raw or "").strip()
    if not s:
        return {"country": "", "match_type": "COUNTRY", "match_value": "", "zone_hint": None, "service_hint": None}

    # Extract postcode range or prefix if in parens e.g. '(BT1 to BT99)'
    pc_match = re.search(r"\(([a-z0-9]+)\s+to\s+([a-z0-9]+)\)", s, re.IGNORECASE)
    pc_val = None
    if pc_match:
        pc_val = f"{pc_match.group(1).upper()}-{pc_match.group(2).upper()}"
    else:
        pc_single = re.search(r"\(([a-z]{2}\d*)\)", s, re.IGNORECASE)
        if pc_single and pc_single.group(1).upper() not in ("SELF", "EXPRESS"):
            pc_val = pc_single.group(1).upper()

    # Extract zone code hint e.g. '(UKO)', 'Zone 2', 'UP2'
    zone_match = re.search(r"\b(UKO|UP\d+|TC\d+|Zone\s*\d+)\b", s, re.IGNORECASE)
    zone_hint = None
    if zone_match:
        zh = zone_match.group(1).upper()
        m_num = re.search(r"ZONE\s*(\d+)", zh)
        zone_hint = m_num.group(1) if m_num else zh

    # Extract service hint e.g. '(EXPRESS)', '(Single Package)'
    svc_match = re.search(r"\b(EXPRESS|Single Package|PREMIUM GROUND|ECONOMY)\b", s, re.IGNORECASE)
    service_hint = svc_match.group(1).upper() if svc_match else None

    # Strip parentheticals and hyphens for clean country base
    clean = re.sub(r"\(.*?\)", "", s)
    clean = re.sub(r"[-–—].*$", "", clean).strip()

    clean_lower = clean.lower().replace(".", "").strip()
    if "usa" in clean_lower or "united states" in clean_lower:
        country = "United States"
    elif "u.a.e." in clean_lower or "uae" in clean_lower or "emirates" in clean_lower:
        country = "United Arab Emirates"
    elif "u.k." in clean_lower or "uk" in clean_lower or "united kingdom" in clean_lower or "great britain" in clean_lower:
        country = "United Kingdom"
    else:
        country = COUNTRY_NAME_NORMALIZATION.get(clean.lower(), COUNTRY_NAME_NORMALIZATION.get(clean_lower, clean.title()))

    if pc_val:
        m_type = "POSTCODE_RANGE" if "-" in pc_val else "POSTCODE_PREFIX"
        m_val = pc_val
    else:
        m_type = "COUNTRY"
        m_val = country.lower()

    return {
        "country": country,
        "match_type": m_type,
        "match_value": m_val,
        "zone_hint": zone_hint,
        "service_hint": service_hint,
    }


def _country_to_zone_code(country: str) -> str:
    c_clean = (country or "").strip().lower()
    mapping = {
        "united arab emirates": "UAE",
        "united kingdom": "UK",
        "united states": "USA",
        "saudi arabia": "SAUDI_ARABIA",
        "south africa": "SOUTH_AFRICA",
        "new zealand": "NEW_ZEALAND",
        "hong kong": "HONG_KONG",
    }
    if c_clean in mapping:
        return mapping[c_clean]
    return re.sub(r"[^A-Z0-9_]+", "_", country.upper().strip()).strip("_")


def detect_grid_layout(grid: List[List[str]], row_idx: int) -> Tuple[str, Dict[str, Any]]:
    """Determine whether a candidate row in grid represents a Country Matrix,
    a Zone Matrix, or a standard Tabular layout."""
    if row_idx < 0 or row_idx >= len(grid):
        return LAYOUT_TABULAR, {}
    row = grid[row_idx]

    slab_cols: Dict[int, Dict[str, Any]] = {}
    dest_col = None
    zone_col = None
    svc_col = None
    weight_col = None
    zone_cols: Dict[int, str] = {}

    for c_i, cell in enumerate(row):
        txt = (cell or "").strip().lower()
        if not txt:
            continue

        parsed_slab = parse_weight_slab_header(cell)
        if parsed_slab:
            slab_cols[c_i] = parsed_slab
            continue

        z_code = parse_zone_header(cell)
        if z_code:
            zone_cols[c_i] = z_code
            continue

        if any(kw in txt for kw in ("destination", "dest_country", "country", "countries")):
            if dest_col is None:
                dest_col = c_i
            continue

        if txt in ("kg", "weight", "weight (kg)", "weight to", "wgt", "weight (kgs)"):
            if weight_col is None:
                weight_col = c_i
            continue

        if txt in ("zone", "state zone", "zone no", "zone_id") and not z_code:
            if zone_col is None:
                zone_col = c_i
            continue

        if any(kw in txt for kw in ("service code", "service mode", "service")):
            if svc_col is None:
                svc_col = c_i
            continue

    # A. Country Matrix: Destination column + at least 2 weight slab columns
    if dest_col is not None and len(slab_cols) >= 2:
        return LAYOUT_COUNTRY_MATRIX, {
            "dest_col": dest_col,
            "slab_cols": slab_cols,
            "zone_col": zone_col,
            "svc_col": svc_col,
        }

    # B. Zone Matrix: Weight column (or numeric data col 0) + at least 2 zone columns
    has_numeric_col0 = False
    if len(grid) > row_idx + 1 and len(grid[row_idx + 1]) > 0:
        has_numeric_col0 = _to_float(grid[row_idx + 1][0]) is not None

    if (weight_col is not None or has_numeric_col0) and len(zone_cols) >= 2:
        return LAYOUT_ZONE_MATRIX, {
            "weight_col": weight_col if weight_col is not None else 0,
            "zone_cols": zone_cols,
            "svc_col": svc_col,
        }

    return LAYOUT_TABULAR, {}


# ---------------------------------------------------------------------------
# Header Row & Layout Suggestion Engine
# ---------------------------------------------------------------------------

def suggest_header_row_and_mapping(grid: List[List[str]]) -> Tuple[int, Dict[str, Any], float]:
    """Scan the first ~15 rows for the row that best represents a rate table header.
    Accurately classifies and maps Tabular, Country Matrix, and Zone Matrix layouts."""
    if not grid:
        return 0, {f: None for f in TARGET_FIELDS}, 0.0

    best_row_idx = 0
    best_layout = LAYOUT_TABULAR
    best_meta: Dict[str, Any] = {}
    best_score = -1

    for row_idx, row in enumerate(grid[: min(15, len(grid))]):
        layout_type, layout_meta = detect_grid_layout(grid, row_idx)

        if layout_type == LAYOUT_COUNTRY_MATRIX:
            score = len(layout_meta["slab_cols"]) * 3 + 10
            if score > best_score:
                best_score = score
                best_row_idx = row_idx
                best_layout = layout_type
                best_meta = layout_meta
        elif layout_type == LAYOUT_ZONE_MATRIX:
            score = len(layout_meta["zone_cols"]) * 3 + 10
            if score > best_score:
                best_score = score
                best_row_idx = row_idx
                best_layout = layout_type
                best_meta = layout_meta
        else:
            mapping = _guess_mapping_for_row(row)
            core_hits = sum(1 for f in _CORE_FIELDS if mapping[f] is not None)
            score = core_hits * 2
            if score > best_score:
                best_score = score
                best_row_idx = row_idx
                best_layout = layout_type
                best_meta = mapping

    if best_layout == LAYOUT_COUNTRY_MATRIX:
        dest_col = best_meta["dest_col"]
        zone_col = best_meta.get("zone_col")
        svc_col = best_meta.get("svc_col")
        slab_cols = best_meta["slab_cols"]
        mapping = {f: None for f in TARGET_FIELDS}
        mapping["country"] = dest_col
        mapping["zone"] = zone_col if zone_col is not None else dest_col
        mapping["service"] = svc_col
        mapping["rate"] = min(slab_cols.keys()) if slab_cols else None
        mapping["layout"] = LAYOUT_COUNTRY_MATRIX
        return best_row_idx, mapping, 1.0

    if best_layout == LAYOUT_ZONE_MATRIX:
        weight_col = best_meta["weight_col"]
        zone_cols = best_meta["zone_cols"]
        first_zone_col = min(zone_cols.keys()) if zone_cols else 1
        mapping = {f: None for f in TARGET_FIELDS}
        mapping["weight_to"] = weight_col
        mapping["zone"] = first_zone_col
        mapping["rate"] = first_zone_col
        mapping["service"] = best_meta.get("svc_col")
        mapping["layout"] = LAYOUT_ZONE_MATRIX
        return best_row_idx, mapping, 1.0

    # Fallback to standard Tabular layout
    best_mapping = _guess_mapping_for_row(grid[best_row_idx])
    _numeric_fallback_for_weight(grid, best_row_idx, best_mapping)
    best_mapping["layout"] = LAYOUT_TABULAR
    core_hits = sum(1 for f in _CORE_FIELDS if best_mapping[f] is not None)
    confidence = max(0.0, min(1.0, core_hits / len(_CORE_FIELDS))) if core_hits >= 0 else 0.0
    return best_row_idx, best_mapping, confidence


# ---------------------------------------------------------------------------
# Grid to Zones and Slabs Transformation
# ---------------------------------------------------------------------------

def grid_to_zones_and_slabs(
    grid: List[List[str]],
    header_row_idx: int,
    column_mapping: Dict[str, Any],
    source_label: str = "textract import",
) -> Tuple[List[Dict], List[Dict], List[str], List[Dict]]:
    """Convert a confirmed mapping and table grid into valid `PartnerZone` and
    `PartnerRateSlab` records."""
    layout = column_mapping.get("layout")
    detected_layout, detected_meta = detect_grid_layout(grid, header_row_idx)

    if not layout or layout not in (LAYOUT_COUNTRY_MATRIX, LAYOUT_ZONE_MATRIX, LAYOUT_TABULAR):
        layout = detected_layout

    if layout == LAYOUT_COUNTRY_MATRIX or (detected_layout == LAYOUT_COUNTRY_MATRIX and len(detected_meta.get("slab_cols", {})) >= 2):
        return _parse_country_matrix(grid, header_row_idx, column_mapping, detected_meta, source_label)

    if layout == LAYOUT_ZONE_MATRIX or (detected_layout == LAYOUT_ZONE_MATRIX and len(detected_meta.get("zone_cols", {})) >= 2):
        return _parse_zone_matrix(grid, header_row_idx, column_mapping, detected_meta, source_label)

    return _parse_tabular_layout(grid, header_row_idx, column_mapping, source_label)


def _parse_country_matrix(
    grid: List[List[str]],
    header_row_idx: int,
    column_mapping: Dict[str, Any],
    detected_meta: Dict[str, Any],
    source_label: str,
) -> Tuple[List[Dict], List[Dict], List[str], List[Dict]]:
    warnings: List[str] = []
    zones: List[Dict] = []
    slabs: List[Dict] = []
    preview_rows: List[Dict] = []

    header_row = grid[header_row_idx]
    dest_col = column_mapping.get("country")
    if dest_col is None:
        dest_col = detected_meta.get("dest_col", 1)

    zone_col = column_mapping.get("zone")
    if zone_col == dest_col:
        zone_col = detected_meta.get("zone_col")

    svc_col = column_mapping.get("service")
    if svc_col is None:
        svc_col = detected_meta.get("svc_col")

    # Detect all slab columns in the active header row
    active_slab_cols = detected_meta.get("slab_cols") or {}
    if not active_slab_cols:
        for c_i, cell in enumerate(header_row):
            parsed_slab = parse_weight_slab_header(cell)
            if parsed_slab:
                active_slab_cols[c_i] = parsed_slab

    data_rows = grid[header_row_idx + 1 :]
    seen_zone_keys: Set[Tuple[str, str]] = set()

    for r_idx, row in enumerate(data_rows):
        text_cells = [c for c in row if (c or "").strip()]
        if not text_cells:
            continue

        # Skip explanatory notes, conditions, or terms
        first_cell = text_cells[0].strip()
        if (
            len(text_cells) <= 2
            and (first_cell.startswith(("*", "1)", "2)", "3)", "4)", "Note", "NOTE", "***")) or len(first_cell) > 45)
        ):
            continue

        # Check for repeated sub-header row
        if dest_col < len(row) and row[dest_col].strip().lower() in ("destination", "country", "dest"):
            new_slabs = {c_i: parse_weight_slab_header(cell) for c_i, cell in enumerate(row) if parse_weight_slab_header(cell)}
            if len(new_slabs) >= 2:
                active_slab_cols = new_slabs
            continue

        dest_raw = row[dest_col].strip() if dest_col < len(row) else ""
        if not dest_raw:
            continue

        cleaned = clean_destination(dest_raw)
        country = cleaned["country"]
        m_type = cleaned["match_type"]
        m_val = cleaned["match_value"]

        # Resolve Zone Code
        if zone_col is not None and zone_col < len(row) and row[zone_col].strip():
            z_parsed = parse_zone_header(row[zone_col].strip())
            zone_code = z_parsed if z_parsed else row[zone_col].strip()
        elif cleaned.get("zone_hint"):
            zone_code = cleaned["zone_hint"]
        else:
            zone_code = _country_to_zone_code(country)

        # Resolve Service Code
        svc_val = ""
        if svc_col is not None and svc_col < len(row) and row[svc_col].strip():
            svc_val = row[svc_col].strip()
        elif cleaned.get("service_hint"):
            svc_val = cleaned["service_hint"]
        if svc_val.startswith("(") and svc_val.endswith(")"):
            svc_val = svc_val[1:-1].strip()

        # Emit Zone Mapping
        zone_key = (svc_val or "", zone_code)
        if zone_key not in seen_zone_keys:
            seen_zone_keys.add(zone_key)
            zones.append({
                "country": country,
                "match_type": m_type,
                "match_value": m_val,
                "zone": zone_code,
                "service": svc_val or None,
                "source": source_label,
            })
            if m_type == "COUNTRY":
                for alias in COUNTRY_ALIASES.get(country.lower(), []):
                    if alias != m_val:
                        zones.append({
                            "country": country,
                            "match_type": "COUNTRY",
                            "match_value": alias,
                            "zone": zone_code,
                            "service": svc_val or None,
                            "source": source_label,
                        })

        preview_rows.append({
            "row_index": r_idx + 1,
            "country": country,
            "match_type": m_type,
            "match_value": m_val,
            "zone": zone_code,
            "service": svc_val or "—",
            "status": "VALID",
            "status_label": "Valid Mapping",
            "notes": f"Mapped to Zone {zone_code}",
            "conflict_detail": "",
        })

        # Locate base flat rate for 500g (needed to compute additional 500g increments)
        base_500g_rate = None
        for c_i, s_info in active_slab_cols.items():
            if s_info["type"] == "FLAT" and s_info.get("weight") == 0.5:
                if c_i < len(row):
                    r_val = _to_float(row[c_i])
                    if r_val and r_val > 0:
                        base_500g_rate = r_val
                        break

        # Emit Slabs
        for c_i, s_info in sorted(active_slab_cols.items(), key=lambda x: (x[1].get("weight") or 0.0)):
            if c_i >= len(row):
                continue
            rate = _to_float(row[c_i])
            if rate is None or rate <= 0:
                continue

            s_type = s_info["type"]
            if s_type == "FLAT":
                wt = s_info["weight"]
                slabs.append({
                    "zone": zone_code,
                    "service": svc_val or "",
                    "category": "PARCEL",
                    "from_weight_kg": 0.0,
                    "upto_weight_kg": wt,
                    "rate": rate,
                    "rate_basis": "FLAT",
                    "source": source_label,
                })
            elif s_type == "INCREMENTAL":
                if base_500g_rate is not None:
                    for step_i in range(1, 11):
                        step_wt = round(0.5 + step_i * 0.5, 1)
                        step_cost = round(base_500g_rate + step_i * rate, 2)
                        slabs.append({
                            "zone": zone_code,
                            "service": svc_val or "",
                            "category": "PARCEL",
                            "from_weight_kg": 0.0,
                            "upto_weight_kg": step_wt,
                            "rate": step_cost,
                            "rate_basis": "FLAT",
                            "source": source_label,
                        })
            elif s_type == "PER_KG":
                wt = s_info["weight"]
                slabs.append({
                    "zone": zone_code,
                    "service": svc_val or "",
                    "category": "PARCEL",
                    "from_weight_kg": wt,
                    "upto_weight_kg": wt,
                    "rate": rate,
                    "rate_basis": "PER_KG",
                    "source": source_label,
                })

    slabs.sort(key=lambda s: (s["zone"], s.get("service") or "", s["from_weight_kg"], s["upto_weight_kg"]))

    if not zones and not slabs:
        warnings.append("No destination matrix rows recognised — please verify the header row and column layout.")

    return zones, slabs, warnings, preview_rows


def _parse_zone_matrix(
    grid: List[List[str]],
    header_row_idx: int,
    column_mapping: Dict[str, Any],
    detected_meta: Dict[str, Any],
    source_label: str,
) -> Tuple[List[Dict], List[Dict], List[str], List[Dict]]:
    warnings: List[str] = []
    zones: List[Dict] = []
    slabs: List[Dict] = []
    preview_rows: List[Dict] = []

    header_row = grid[header_row_idx]
    weight_col = column_mapping.get("weight_to")
    if weight_col is None:
        weight_col = detected_meta.get("weight_col", 0)

    active_zone_cols: Dict[int, str] = detected_meta.get("zone_cols") or {}
    if not active_zone_cols:
        for c_i, cell in enumerate(header_row):
            z_code = parse_zone_header(cell)
            if z_code:
                active_zone_cols[c_i] = z_code

    service_name = ""
    for r in grid[:header_row_idx]:
        for cell in r:
            if "dhl express" in (cell or "").lower():
                service_name = "DHL EXPRESS WORLDWIDE"
                break

    current_category = "PARCEL"
    for r in grid[:header_row_idx]:
        r_txt = " ".join(c for c in r if c).lower()
        if "document" in r_txt and "non-document" not in r_txt:
            current_category = "DOC"
            break
    data_rows = grid[header_row_idx + 1 :]

    for r_idx, row in enumerate(data_rows):
        if weight_col >= len(row):
            continue
        w_val = _to_float(row[weight_col])

        if w_val is None or w_val <= 0:
            row_text = " ".join(c for c in row if c).lower()
            if "document" in row_text and ("non-document" in row_text or "from 2.5" in row_text):
                current_category = "PARCEL"
            elif "document" in row_text:
                current_category = "DOC"
            continue

        cat = "DOC" if (current_category == "DOC" and w_val <= 2.0) else "PARCEL"

        for c_i, z_name in active_zone_cols.items():
            if c_i >= len(row):
                continue
            rate = _to_float(row[c_i])
            if rate is None or rate <= 0:
                continue

            slabs.append({
                "zone": z_name,
                "service": service_name or "",
                "category": cat,
                "from_weight_kg": 0.0,
                "upto_weight_kg": w_val,
                "rate": round(rate, 2),
                "rate_basis": "FLAT",
                "source": source_label,
            })

    # Emit standard routing zones and countries for all active zones
    distinct_zones = sorted(set(active_zone_cols.values()), key=lambda x: (int(x) if x.isdigit() else 999, x))
    for z in distinct_zones:
        countries = DHL_STANDARD_ZONE_COUNTRIES.get(z, [])
        if countries:
            for c_name, iso in countries:
                zones.append({
                    "country": c_name,
                    "match_type": "COUNTRY",
                    "match_value": c_name.lower(),
                    "zone": z,
                    "service": service_name or None,
                    "source": source_label,
                })
                if iso:
                    zones.append({
                        "country": c_name,
                        "match_type": "COUNTRY",
                        "match_value": iso.lower(),
                        "zone": z,
                        "service": service_name or None,
                        "source": source_label,
                    })
        else:
            zones.append({
                "country": f"Zone {z}",
                "match_type": "COUNTRY",
                "match_value": f"zone_{z.lower()}",
                "zone": z,
                "service": service_name or None,
                "source": source_label,
            })

        preview_rows.append({
            "row_index": len(preview_rows) + 1,
            "country": f"Zone {z}",
            "match_type": "COUNTRY",
            "match_value": f"zone_{z.lower()}",
            "zone": z,
            "service": service_name or "—",
            "status": "VALID",
            "status_label": "Valid Zone",
            "notes": f"Zone {z} rate matrix with {len([s for s in slabs if s['zone'] == z])} weight slabs",
            "conflict_detail": "",
        })

    slabs.sort(key=lambda s: (s["zone"], s.get("service") or "", s.get("category") or "", s["upto_weight_kg"]))

    if not slabs:
        warnings.append("No valid rate rows recognised in this zone matrix.")

    return zones, slabs, warnings, preview_rows


def _parse_tabular_layout(
    grid: List[List[str]],
    header_row_idx: int,
    column_mapping: Dict[str, Any],
    source_label: str,
) -> Tuple[List[Dict], List[Dict], List[str], List[Dict]]:
    """Existing tabular parser for 1-to-1 mapped columns."""
    warnings: List[str] = []
    data_rows = grid[header_row_idx + 1 :]

    def cell(row: List[str], field: str) -> str:
        idx = column_mapping.get(field)
        if idx is None or not isinstance(idx, int) or idx < 0 or idx >= len(row):
            return ""
        val = row[idx]
        return str(val).strip() if val is not None else ""

    parsed_entries: List[Dict] = []
    for r_idx, row in enumerate(data_rows):
        if not any((c or "").strip() if isinstance(c, str) else c is not None for c in row):
            continue

        c_val = cell(row, "country")
        mt_val = cell(row, "match_type")
        pc_val = cell(row, "postcode")
        z_val = cell(row, "zone")
        s_val = cell(row, "service")

        mt_upper = mt_val.strip().upper()
        if "PREFIX" in mt_upper:
            norm_type = "POSTCODE_PREFIX"
        elif "RANGE" in mt_upper:
            norm_type = "POSTCODE_RANGE"
        elif "COUNTRY" in mt_upper:
            norm_type = "COUNTRY"
        elif pc_val:
            norm_type = "POSTCODE_RANGE" if "-" in pc_val else "POSTCODE_PREFIX"
        else:
            norm_type = "COUNTRY"

        match_val = pc_val.strip() if norm_type != "COUNTRY" else (c_val.strip().lower() if c_val else "")
        zone_str = z_val.strip()
        if zone_str.lower().startswith("zone "):
            zone_str = zone_str[5:].strip()

        if not zone_str and not match_val:
            continue

        parsed_entries.append({
            "row_index": r_idx + 1,
            "country": c_val.strip(),
            "match_type": norm_type,
            "match_value": match_val,
            "zone": zone_str,
            "service": s_val.strip(),
            "weight_from": _to_float(cell(row, "weight_from")),
            "weight_to": _to_float(cell(row, "weight_to")),
            "rate": _to_float(cell(row, "rate")),
            "rate_basis": cell(row, "rate_basis").strip().upper(),
            "category": cell(row, "category").strip(),
        })

    postcode_to_countries: Dict[str, set] = {}
    for entry in parsed_entries:
        if entry["match_type"] != "COUNTRY" and entry["match_value"]:
            postcode_to_countries.setdefault(entry["match_value"], set()).add(entry["country"].lower())

    scope_to_zones: Dict[Tuple[str, str, str], set] = {}
    for entry in parsed_entries:
        key = (entry["country"].lower(), entry["match_type"], entry["match_value"])
        scope_to_zones.setdefault(key, set()).add(entry["zone"])

    preview_rows: List[Dict] = []
    zones: List[Dict] = []
    slabs: List[Dict] = []

    for entry in parsed_entries:
        country = entry["country"]
        m_type = entry["match_type"]
        m_val = entry["match_value"]
        zone = entry["zone"]
        svc = entry["service"]

        status = "VALID"
        status_label = "Valid Mapping"
        notes = f"Mapped to Zone {zone}"

        if m_type != "COUNTRY" and not country:
            status = "INVALID_MISSING_COUNTRY"
            status_label = "Missing Country"
            notes = "Postcode mappings require destination country scope"
        else:
            scope_key = (country.lower(), m_type, m_val)
            distinct_zones = scope_to_zones.get(scope_key, set())
            if len(distinct_zones) > 1:
                status = "DUPLICATE_CONFLICT"
                status_label = "Duplicate Conflict"
                notes = f"Conflict: Multiple conflicting zones ({', '.join(sorted(distinct_zones))}) defined for {country or 'Global'} / {m_val}"
            elif m_type != "COUNTRY" and len(postcode_to_countries.get(m_val, set())) > 1:
                status = "CROSS_COUNTRY_SAFE"
                status_label = "Cross-Country Safe"
                other_countries = [c.title() for c in postcode_to_countries[m_val] if c != country.lower()]
                notes = f"Shared postcode '{m_val}' safely isolated to {country} (also used in {', '.join(other_countries)})"

        preview_rows.append({
            "row_index": entry["row_index"],
            "country": country or "—",
            "match_type": m_type,
            "match_value": m_val,
            "zone": zone,
            "service": svc or "—",
            "status": status,
            "status_label": status_label,
            "notes": notes,
            "conflict_detail": notes if status != "VALID" else "",
        })

        if status in ("VALID", "CROSS_COUNTRY_SAFE") and zone:
            zones.append({
                "country": country.title() if country else None,
                "match_type": m_type,
                "match_value": m_val.lower() if m_type == "COUNTRY" else m_val,
                "zone": zone,
                "service": svc or None,
                "source": source_label,
            })

            if entry["rate"] is not None and entry["weight_to"] is not None:
                basis = entry["rate_basis"] or "FLAT"
                if basis not in ("FLAT", "PER_KG", "INCREMENTAL_PER_KG"):
                    basis = "FLAT"
                slabs.append({
                    "zone": zone,
                    "service": svc or "",
                    "category": entry["category"] or "PARCEL",
                    "from_weight_kg": entry["weight_from"] or 0.0,
                    "upto_weight_kg": entry["weight_to"],
                    "rate": entry["rate"],
                    "rate_basis": basis,
                    "source": source_label,
                })

    if not zones and not slabs:
        warnings.append("No zone or rate rows recognised with the current column mapping — try adjusting it.")

    return zones, slabs, warnings, preview_rows
