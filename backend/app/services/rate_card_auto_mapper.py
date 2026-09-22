"""Universal column auto-mapper for rate-card imports.

Whatever produced the raw table — AWS Textract's table extraction, or (in
the future) a direct structured read — the shape handed to this module is
always the same: a 2D grid of string cells. This scores which column best
matches each target rate-card field using keyword matching plus a light
numeric-content fallback, then turns a confirmed mapping into the exact
`zones`/`slabs` dict shapes `stage_import`/`validate_parsed_data` already
expect (see `partner_import_service.py`), so those stay untouched.

The header-detection and zone-conflict logic here is a generalization of
what `parse_zone_mapping_table` used to do for a fixed 5-column layout —
extended to the full slab schema (weight range, rate, basis, category) so a
confirmed mapping can also emit rate slabs, not just zone mappings.
"""
from typing import Dict, List, Optional, Tuple

TARGET_FIELDS = [
    "zone", "country", "match_type", "postcode", "weight_from", "weight_to",
    "rate", "rate_basis", "category", "service",
]

# Ordered by how confidently a keyword identifies the field — assigned in
# this order so e.g. "rate" claims an unambiguous column before "weight_to"
# (whose own keyword list intentionally includes the generic "weight"/"kg")
# gets a chance to misclaim it.
_ASSIGNMENT_PRIORITY = [
    "zone", "rate", "country", "postcode", "weight_from", "weight_to",
    "rate_basis", "category", "match_type", "service",
]

FIELD_KEYWORDS: Dict[str, Tuple[str, ...]] = {
    "zone": ("zone_id", "zone_no", "zone no", "zone"),
    "country": ("dest_country", "destination", "country"),
    "match_type": ("match_type", "match type", "type"),
    "postcode": ("postcode", "postal", "prefix", "pincode", "zip"),
    "weight_from": ("weight from", "from weight", "min weight", "starting weight", "from"),
    "weight_to": ("up to weight", "upto weight", "weight to", "max weight", "upto", "up to", "weight", "kg"),
    "rate": ("rate per kg", "rate", "price", "charge", "amount", "tariff", "cost", "inr"),
    "rate_basis": ("rate_basis", "rate basis", "basis"),
    "category": ("category", "product", "mode", "service type"),
    "service": ("service", "product name"),
}

_CORE_FIELDS = ("zone", "rate", "country", "weight_to")


def _to_float(v) -> Optional[float]:
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip().replace(",", "")
    if not s:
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
    """Score every (field, column) pair, then assign the highest-scoring
    pairs first, globally, so a more specific match (e.g. "rate basis"
    matching `rate_basis`) wins a column over a weaker generic substring
    match on the same column (e.g. "rate" matching `rate` inside "Rate
    Basis") — a fixed per-field priority order can't express that, since it
    commits to whichever field goes first regardless of match quality."""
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
    """If no column matched `weight_to` by keyword, guess it from data-row
    content — a column of mostly small decimals (<100) that isn't already
    claimed by another field is very likely a weight-in-kg column."""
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


def suggest_header_row_and_mapping(grid: List[List[str]]) -> Tuple[int, Dict[str, Optional[int]], float]:
    """Scan the first ~10 rows for the row that looks most like a header,
    scored by how many core fields (zone/rate/country/weight_to) get a
    confident keyword match. Returns (header_row_index, column_mapping,
    confidence 0..1)."""
    if not grid:
        return 0, {f: None for f in TARGET_FIELDS}, 0.0

    best_row_idx = 0
    best_mapping: Dict[str, Optional[int]] = {f: None for f in TARGET_FIELDS}
    best_hits = -1

    for row_idx, row in enumerate(grid[: min(10, len(grid))]):
        mapping = _guess_mapping_for_row(row)
        core_hits = sum(1 for f in _CORE_FIELDS if mapping[f] is not None)
        if core_hits > best_hits:
            best_hits, best_row_idx, best_mapping = core_hits, row_idx, mapping

    _numeric_fallback_for_weight(grid, best_row_idx, best_mapping)

    confidence = max(0.0, min(1.0, best_hits / len(_CORE_FIELDS))) if best_hits >= 0 else 0.0
    return best_row_idx, best_mapping, confidence


def grid_to_zones_and_slabs(
    grid: List[List[str]],
    header_row_idx: int,
    column_mapping: Dict[str, Optional[int]],
    source_label: str = "textract import",
) -> Tuple[List[Dict], List[Dict], List[str], List[Dict]]:
    """Given a confirmed mapping, build `zones`/`slabs` in the exact shapes
    `stage_import`/`validate_parsed_data` expect, plus `warnings` and
    `preview_rows` for the confirmation UI."""
    warnings: List[str] = []
    data_rows = grid[header_row_idx + 1 :]

    def cell(row: List[str], field: str) -> str:
        idx = column_mapping.get(field)
        if idx is None or idx < 0 or idx >= len(row):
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

    # Same cross-country / duplicate-zone conflict analysis as the old
    # fixed-layout parser (parse_zone_mapping_table), unchanged.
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
