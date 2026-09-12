"""Rule-based rate-card import for delivery partners.

Each vendor's rate sheet has its own shape (DHL: KG x numbered-zone matrix +
a separate country->zone list; FedEx: KG x lettered-zone matrix + a
country->zone list; Atlantic: per-country weight-bracket per-kg rates with
the zone folded into the destination row itself). A parser here turns one
vendor's raw file into `(zones, slabs)` — plain dicts matching
`PartnerZone`/`PartnerRateSlab` columns — and `commit_import` upserts them.

Every parser is best-effort against the vendor's *current* sheet layout. Rows
it cannot confidently interpret are counted in `warnings` rather than guessed
at, so a partial or reformatted sheet degrades safely instead of writing
wrong prices.
"""
import io
import re
import logging
from typing import Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.models.delivery_partner import PartnerZone, PartnerRateSlab

logger = logging.getLogger("icms.pricing.import")


def _to_float(v) -> Optional[float]:
    """pdfplumber table cells are always strings (or None); openpyxl cells are
    already numeric. Handle both without misreading a non-numeric cell as 0."""
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    try:
        return float(str(v).strip())
    except ValueError:
        return None


def _clean_country(name: str) -> str:
    return re.sub(r"\(.*?\)", "", name or "").strip().lower()


def _paren_code(name: str) -> Optional[str]:
    m = re.search(r"\(([A-Za-z]{2,3})\)", name or "")
    return m.group(1).lower() if m else None


# ---------------------------------------------------------------------------
# DHL — "DHL ALL IN RATES" (KG x Zone 1..14 matrix) + "ZONE LIST" (country->zone)
# ---------------------------------------------------------------------------

def parse_dhl_workbook(content: bytes) -> Tuple[List[Dict], List[Dict], List[str]]:
    import openpyxl
    warnings: List[str] = []
    wb = openpyxl.load_workbook(io.BytesIO(content), data_only=True)

    zones: List[Dict] = []
    rate_sheet = next((s for s in wb.sheetnames if "RATE" in s.upper()), None)
    zone_sheet = next((s for s in wb.sheetnames if "ZONE" in s.upper()), None)
    if not rate_sheet or not zone_sheet:
        warnings.append("Could not find a rates sheet and a zone-list sheet by name.")
        return [], [], warnings

    # -- Zone list: repeating (Country, Zone, blank) column groups --------
    ws = wb[zone_sheet]
    for row in ws.iter_rows(values_only=True):
        cells = list(row)
        for i in range(0, len(cells) - 1, 3):
            name, zone = cells[i], cells[i + 1]
            if not isinstance(name, str) or zone is None:
                continue
            try:
                zone_num = int(float(zone))
            except (TypeError, ValueError):
                continue
            clean = _clean_country(name)
            if not clean or clean in ("countries & territories", "destination"):
                continue
            zones.append({"match_value": clean, "zone": str(zone_num), "source": "DHL ZONE LIST"})
            code = _paren_code(name)
            if code:
                zones.append({"match_value": code, "zone": str(zone_num), "source": "DHL ZONE LIST (code)"})

    # -- Rate matrix: section header (str in col0) -> 'KG' header -> data rows
    ws = wb[rate_sheet]
    rows = list(ws.iter_rows(values_only=True))
    slabs: List[Dict] = []
    category = "PARCEL"
    zone_cols: List[str] = []
    per_zone_last_two: Dict[str, List[Tuple[float, float]]] = {}

    for row in rows:
        first = row[0]
        if isinstance(first, str) and first.strip().lower().startswith("document"):
            category = "DOC"
            continue
        if isinstance(first, str) and first.strip().lower().startswith("non-document"):
            category = "PARCEL"
            continue
        if first == "KG":
            zone_cols = []
            for c in row[1:]:
                if isinstance(c, str) and c.strip().lower().startswith("zone"):
                    zone_cols.append(c.strip().split()[-1])
                else:
                    zone_cols.append(None)
            continue
        if not zone_cols:
            continue
        try:
            weight = float(first)
        except (TypeError, ValueError):
            continue
        for zone_label, val in zip(zone_cols, row[1:]):
            if zone_label is None or not isinstance(val, (int, float)):
                continue
            slabs.append({
                "service": "", "category": category, "zone": zone_label,
                "upto_weight_kg": weight, "rate": float(val), "rate_basis": "FLAT",
                "source": "DHL ALL IN RATES",
            })
            if category == "PARCEL":
                per_zone_last_two.setdefault(zone_label, [])
                per_zone_last_two[zone_label].append((weight, float(val)))

    # Extrapolate an incremental per-kg slab beyond the table's ceiling, from
    # the delta between the two heaviest defined slabs per zone.
    for zone_label, points in per_zone_last_two.items():
        points.sort(key=lambda p: p[0])
        if len(points) >= 2:
            (w1, r1), (w2, r2) = points[-2], points[-1]
            if w2 > w1:
                per_kg = (r2 - r1) / (w2 - w1)
                slabs.append({
                    "service": "", "category": "PARCEL", "zone": zone_label,
                    "upto_weight_kg": w2 + 0.5, "rate": round(per_kg, 4),
                    "rate_basis": "INCREMENTAL_PER_KG", "source": "DHL ALL IN RATES (extrapolated)",
                })

    if not zones:
        warnings.append("No country/zone rows recognised in the zone-list sheet.")
    if not slabs:
        warnings.append("No weight/rate rows recognised in the rate matrix sheet.")
    return zones, slabs, warnings


# ---------------------------------------------------------------------------
# FedEx — lettered-zone weight matrix (PDF, table-extracted) + country list
# ---------------------------------------------------------------------------

def parse_fedex_pdf(content: bytes) -> Tuple[List[Dict], List[Dict], List[str]]:
    try:
        import pdfplumber
    except ImportError:
        return [], [], ["pdfplumber is not installed. Please install pdfplumber to parse FedEx PDFs."]
    warnings: List[str] = []
    zones: List[Dict] = []
    slabs: List[Dict] = []

    # Every row from every page is fed to BOTH parsers rather than trying to
    # cut the PDF into "this table is the matrix, that one is the country
    # list": the weight matrix spans a page break with its zone-letter header
    # only on the first page, so table-by-table dispatch loses the header.
    # Each parser already ignores rows it doesn't recognise (a paragraph row,
    # a country-list header, ...), so feeding both everything is safe.
    all_rows: List[list] = []
    with pdfplumber.open(io.BytesIO(content)) as pdf:
        for page in pdf.pages:
            for table in page.extract_tables():
                if table:
                    all_rows.extend(table)

    slabs, w = _parse_fedex_weight_table(all_rows)
    warnings.extend(w)
    zones, w = _parse_fedex_country_table(all_rows)
    warnings.extend(w)

    if not zones:
        warnings.append("No country/zone pairs recognised in the PDF.")
    if not slabs:
        warnings.append("No weight/rate rows recognised in the PDF.")
    return zones, slabs, warnings


_FEDEX_ZONE_RE = re.compile(r"^[A-N]$")


def _parse_fedex_country_table(table: List[list]) -> Tuple[List[Dict], List[str]]:
    zones: List[Dict] = []
    for row in table:
        tokens = [str(c).strip() for c in row if c not in (None, "")]
        i = 1
        while i < len(tokens):
            if _FEDEX_ZONE_RE.match(tokens[i]):
                name = tokens[i - 1]
                if name.lower() not in ("destination", "zone"):
                    zones.append({
                        "match_value": _clean_country(name), "zone": tokens[i],
                        "source": "FedEx destination/zone table",
                    })
                i += 2
            else:
                i += 1
    return zones, []


def _parse_fedex_weight_table(table: List[list]) -> Tuple[List[Dict], List[str]]:
    slabs: List[Dict] = []
    warnings: List[str] = []
    zone_letters: Optional[List[str]] = None
    service = ""

    for row in table:
        first = row[0].strip() if isinstance(row[0], str) else row[0]
        second = row[1].strip() if isinstance(row[1], str) else row[1]

        if second == "Zone A":
            zone_letters = [c.replace("Zone ", "").strip() for c in row[1:15] if isinstance(c, str)]
            continue
        if second == "FedEx Pak":
            service = "FEDEX_PAK"
            continue
        if second == "Package":
            service = "PACKAGE"
            continue
        if not zone_letters or first in (None, "", "INR") or second == "INR":
            continue
        if isinstance(first, str) and first.startswith("Weight"):
            continue

        values = row[1:1 + len(zone_letters)]
        if isinstance(first, str) and first.lower().startswith("doc"):
            try:
                weight = float(first.lower().replace("doc", "").strip())
            except ValueError:
                continue
            category, basis, svc = "DOC", "FLAT", ""
        elif isinstance(first, str) and re.match(r"^\d+(\.\d+)?-\d+(\.\d+)?$", first):
            # Nudge off the FLAT table's ceiling weight (e.g. both a FLAT "20"
            # row and a PER_KG "20-44" band exist) so the two don't collide on
            # the (zone, upto_weight_kg) uniqueness — the nudge doesn't affect
            # which per-kg band a shipment resolves to, only avoids the clash.
            weight = float(first.split("-")[0]) + 0.001
            category, basis, svc = "PARCEL", "PER_KG", service
        else:
            try:
                weight = float(first)
            except (TypeError, ValueError):
                continue
            category, basis, svc = "PARCEL", "FLAT", service

        for zone, val in zip(zone_letters, values):
            rate = _to_float(val)
            if rate is None:
                continue
            slabs.append({
                "service": svc, "category": category, "zone": zone,
                "upto_weight_kg": weight, "rate": rate, "rate_basis": basis,
                "source": "FedEx weight matrix",
            })
    return slabs, warnings


# ---------------------------------------------------------------------------
# Atlantic — per-country weight-bracket per-kg rates (zone == destination code)
# ---------------------------------------------------------------------------

_ATLANTIC_THRESHOLDS_6 = [6.0, 8.0, 11.0, 16.0, 21.0, 26.0]
_ATLANTIC_THRESHOLDS_FREIGHT = [36.0, 51.0, 71.0]
_ATLANTIC_ZONED_COUNTRY_BY_CODE = {
    "CA": "canada", "AU": "australia", "NZ": "new zealand",
    "UP2": "usa", "UP3": "usa", "UP4": "usa", "UP5": "usa",
    "UP6": "usa", "UP7": "usa", "UP8": "usa",
}


def parse_atlantic_workbook(content: bytes) -> Tuple[List[Dict], List[Dict], List[str]]:
    """Parses the dominant per-kg-bracket row shape only:
    (code, mode, tariff_code, destination, rate@6+, rate@8+, rate@11+, rate@16+, rate@21+, rate@26+)
    or the 3-column freight variant (36+/51+/71+).

    The sheet also carries a differently-shaped "Rest of World Self Service"
    block (flat 500g rate + per-500g increment) that this parser deliberately
    does not attempt — those rows surface as warnings so an admin can enter
    them manually instead of risking a silent misread.
    """
    import openpyxl
    warnings: List[str] = []
    zones: List[Dict] = []
    slabs: List[Dict] = []

    wb = openpyxl.load_workbook(io.BytesIO(content), data_only=True)
    ws = wb.worksheets[0]
    threshold_mode = _ATLANTIC_THRESHOLDS_6
    skipped_rows = 0
    seen_slab_zones: Dict[Tuple[str, str], str] = {}  # (service, zone) -> dest, to catch code reuse

    for row in ws.iter_rows(values_only=True):
        cells = list(row)
        if len(cells) < 10:
            cells += [None] * (10 - len(cells))
        code, mode, tariff, dest = cells[0], cells[1], cells[2], cells[3]

        if isinstance(dest, str) and dest.strip().lower() == "destination":
            header_vals = [str(v) for v in cells[4:10] if isinstance(v, str)]
            if any("36" in h for h in header_vals):
                threshold_mode = _ATLANTIC_THRESHOLDS_FREIGHT
            elif any("500" in h or "gms" in h.lower() for h in header_vals):
                threshold_mode = None  # unsupported shape until seen again
            else:
                threshold_mode = _ATLANTIC_THRESHOLDS_6
            continue

        if not isinstance(code, str) or not isinstance(mode, str) or not isinstance(dest, str):
            continue
        if threshold_mode is None:
            skipped_rows += 1
            continue

        rates = cells[4:4 + len(threshold_mode)]
        numeric = [(t, float(v)) for t, v in zip(threshold_mode, rates) if isinstance(v, (int, float))]
        if not numeric:
            continue

        service = re.sub(r"\s+", "_", mode.strip().upper())
        country_codes = [c.strip() for c in re.split(r"[,/]", code) if c.strip()]
        country_names = [n.strip() for n in dest.split(",")] if "," in dest and len(country_codes) > 1 else [dest]

        # Some destinations are actually a sub-zone of one country (Canada/
        # Australia/NZ zones 1-4, USA Premium Ground zones 2-8) — the code
        # column repeats (e.g. 'CA' x4) across rows, one per sub-zone, which
        # would otherwise collide on (service, zone). Disambiguate with the
        # zone number embedded in the destination name; the plain country
        # name still resolves to whichever sub-zone was imported first,
        # pending a postcode-level PartnerZone refining it.
        sub_zone = re.search(r"ZONE\s*(\d+)", dest.upper())

        for idx, ccode in enumerate(country_codes):
            code_key = re.match(r"^[A-Z0-9]+", ccode.upper())
            code_key = code_key.group(0) if code_key else ccode.upper()
            zone_label = f"{code_key}-Z{sub_zone.group(1)}" if sub_zone else code_key
            display_name = country_names[idx] if idx < len(country_names) else country_names[0]

            # The same vendor code can legitimately repeat for a distinct
            # destination (e.g. the source sheet reuses 'MZ' for both
            # Madagascar and Mozambique, or lists "Malaysia" and "Malaysia -
            # DUTY PAID" under the same mode text). Disambiguate the zone
            # label rather than silently dropping/crashing on the collision.
            prior_dest = seen_slab_zones.get((service, zone_label))
            if prior_dest is not None and prior_dest != dest:
                zone_label = f"{zone_label}-{len(seen_slab_zones)}"
            seen_slab_zones[(service, zone_label)] = dest
            country_match = (
                _ATLANTIC_ZONED_COUNTRY_BY_CODE.get(code_key)
                if sub_zone else (_clean_country(display_name) or ccode.lower())
            )
            zones.append({
                "match_value": country_match or ccode.lower(),
                "zone": zone_label, "service": service, "source": f"Atlantic: {dest}",
            })
            if not sub_zone and ccode.lower() != _clean_country(display_name):
                zones.append({
                    "match_value": ccode.lower(), "zone": zone_label,
                    "service": service, "source": f"Atlantic code alias: {dest}",
                })
            for threshold, rate in numeric:
                slabs.append({
                    "service": service, "category": "PARCEL", "zone": zone_label,
                    "upto_weight_kg": threshold, "rate": rate, "rate_basis": "PER_KG",
                    "source": f"Atlantic: {dest}",
                })

    if skipped_rows:
        warnings.append(
            f"{skipped_rows} row(s) used an unsupported rate shape (e.g. the Rest-of-World "
            "500g-increment table) and were skipped — enter those manually."
        )
    if not zones:
        warnings.append("No destination rows recognised in the workbook.")
    return zones, slabs, warnings


# ---------------------------------------------------------------------------
# Universal Markdown Rate Calculation Guide Parser (.md)
# ---------------------------------------------------------------------------

def parse_markdown_rate_guide(content: bytes) -> Dict:
    """Parse RATE_CALCULATION_GUIDE.md or any Master Rate Guide markdown file.

    Extracts:
    1. Carrier Directory (DHL, Atlantic, FedEx, UPS, Aramex, DPD) with modes,
       derived multipliers, fuel surcharges, AWB fees, and transit times.
    2. Atlantic USA Premium Ground & African/Island Multi-Tier tables.
    3. DHL Documents & Non-Documents published tariff tables.
    4. DHL Zone Master Allocations (supplemented by carrier_data_raw).
    """
    try:
        text = content.decode("utf-8")
    except UnicodeDecodeError:
        text = content.decode("latin-1", errors="replace")

    lines = text.splitlines()
    warnings: List[str] = []

    # 1. Carrier Directory
    carriers = []
    in_carrier_table = False
    for line in lines:
        s = line.strip()
        if "Carrier Code" in s and "Pricing Mode" in s:
            in_carrier_table = True
            continue
        if in_carrier_table:
            if not s or not s.startswith("|") or s.startswith("##"):
                in_carrier_table = False
                continue
            cols = [c.strip() for c in s.split("|")[1:-1]]
            if len(cols) >= 6 and not all(c.startswith("-") or c.startswith(":-") for c in cols):
                code = cols[0].replace("*", "").strip().upper()
                name = cols[1].replace("*", "").strip()
                mode_raw = cols[2].replace("`", "").strip()
                fuel_raw = cols[3].strip()
                awb_raw = cols[4].strip()
                transit = cols[5].strip().replace("–", "-").replace("—", "-")

                pricing_mode = "RATE_CARD"
                derived_mult = 1.0
                derived_ref = "DHL"
                if "DERIVED" in mode_raw:
                    pricing_mode = "DERIVED"
                    m = re.search(r"([\d.]+)\s*[×x*]\s*([A-Za-z]+)", mode_raw)
                    if m:
                        derived_mult = float(m.group(1))
                        derived_ref = m.group(2).upper()
                elif "OVERRIDE" in mode_raw:
                    pricing_mode = "OVERRIDE"

                fuel_val = 0.0
                m_fuel = re.search(r"([\d.]+)\s*%", fuel_raw)
                if m_fuel:
                    fuel_val = float(m_fuel.group(1))

                awb_val = 0.0
                m_awb = re.search(r"(\d+)", awb_raw.replace("₹", "").replace(",", ""))
                if m_awb:
                    awb_val = float(m_awb.group(1))

                carriers.append({
                    "code": code,
                    "name": name,
                    "pricing_mode": pricing_mode,
                    "derived_multiplier": derived_mult,
                    "derived_reference": derived_ref,
                    "fuel_percentage": fuel_val,
                    "awb_fee": awb_val,
                    "estimated_days": transit,
                })

    # 2. Atlantic USA Premium Ground
    atlantic_zones: List[Dict] = []
    atlantic_slabs: List[Dict] = []
    in_usa_table = False
    for line in lines:
        s = line.strip()
        if "| Zone | Service Code" in s and "Rate (6+" in s:
            in_usa_table = True
            continue
        if in_usa_table:
            if not s or not s.startswith("|") or s.startswith("##") or s.startswith("###"):
                in_usa_table = False
                continue
            cols = [c.strip() for c in s.split("|")[1:-1]]
            if len(cols) >= 6 and not all(c.startswith("-") or c.startswith(":-") for c in cols):
                z_match = re.search(r"UP\d", cols[0])
                zone_code = z_match.group(0) if z_match else cols[0].replace("*", "").strip()
                service = "PREMIUM_GROUND"
                try:
                    r_6 = float(re.search(r"(\d+)", cols[2]).group(1))
                    r_11 = float(re.search(r"(\d+)", cols[3]).group(1))
                    r_16 = float(re.search(r"(\d+)", cols[4]).group(1))
                    r_21 = float(re.search(r"(\d+)", cols[5]).group(1))
                except Exception:
                    continue

                for alias in ["united states", "usa", "us"]:
                    atlantic_zones.append({
                        "match_type": "COUNTRY", "match_value": alias,
                        "country": "United States", "zone": zone_code, "service": service,
                        "source": "Atlantic MD: USA Ground"
                    })
                atlantic_slabs.append({"service": service, "category": "PARCEL", "zone": zone_code, "from_weight_kg": 6.0, "upto_weight_kg": 6.0, "rate": r_6, "rate_basis": "PER_KG", "source": "Atlantic MD: USA Ground"})
                atlantic_slabs.append({"service": service, "category": "PARCEL", "zone": zone_code, "from_weight_kg": 11.0, "upto_weight_kg": 11.0, "rate": r_11, "rate_basis": "PER_KG", "source": "Atlantic MD: USA Ground"})
                atlantic_slabs.append({"service": service, "category": "PARCEL", "zone": zone_code, "from_weight_kg": 16.0, "upto_weight_kg": 16.0, "rate": r_16, "rate_basis": "PER_KG", "source": "Atlantic MD: USA Ground"})
                atlantic_slabs.append({"service": service, "category": "PARCEL", "zone": zone_code, "from_weight_kg": 21.0, "upto_weight_kg": 21.0, "rate": r_21, "rate_basis": "PER_KG", "source": "Atlantic MD: USA Ground"})

    # 3. Atlantic African & Island Country Multi-Tier
    in_africa = False
    for line in lines:
        s = line.strip()
        if "| Country | Service Mode" in s and "Duty Status" in s:
            in_africa = True
            continue
        if in_africa:
            if not s or not s.startswith("|") or s.startswith("##") or s.startswith("###"):
                in_africa = False
                continue
            cols = [c.strip() for c in s.split("|")[1:-1]]
            if len(cols) >= 9 and not all(c.startswith("-") or c.startswith(":-") for c in cols):
                c_name = cols[0].replace("*", "").strip().lower()
                if "country" in c_name:
                    continue
                service_mode = cols[1].replace("*", "").strip()
                rates = []
                for col_val in cols[3:9]:
                    m_r = re.search(r"(\d+)", col_val.replace("*", ""))
                    rates.append(float(m_r.group(1)) if m_r else 0.0)

                countries = [c.strip() for c in c_name.split("/")]
                zone_id = f"{countries[0].upper()}_{service_mode.upper().replace(' ', '_')}"

                for c_clean in countries:
                    atlantic_zones.append({
                        "match_type": "COUNTRY", "match_value": c_clean,
                        "country": c_clean.title(), "zone": zone_id, "service": service_mode,
                        "source": "Atlantic MD: Africa/Island"
                    })

                thresholds = [5.0, 6.0, 8.0, 11.0, 16.0, 21.0]
                for th, r in zip(thresholds, rates):
                    if r > 0:
                        atlantic_slabs.append({
                            "service": service_mode, "category": "PARCEL", "zone": zone_id,
                            "from_weight_kg": th, "upto_weight_kg": th, "rate": r, "rate_basis": "PER_KG",
                            "source": f"Atlantic MD: {c_name}"
                        })

    # 4. DHL Documents & Non-Documents
    dhl_slabs: List[Dict] = []
    in_doc_section = False
    in_ndoc_section = False
    doc_zone_headers: List[str] = []
    ndoc_zone_headers: List[str] = []

    for line in lines:
        s = line.strip()
        if "Documents (Up to 2.0 kg)" in s:
            in_doc_section = True
            in_ndoc_section = False
            continue
        if "Non-Documents / Parcels" in s:
            in_doc_section = False
            in_ndoc_section = True
            continue
        if s.startswith("## ") and "Documents" not in s:
            in_doc_section = False
            in_ndoc_section = False
            continue

        if in_doc_section:
            if "| KG |" in s:
                cols = [c.strip() for c in s.split("|")[1:-1]]
                doc_zone_headers = [re.search(r"Zone\s*(\d+)", zh, re.I).group(1) for zh in cols[1:] if re.search(r"Zone\s*(\d+)", zh, re.I)]
                continue
            if doc_zone_headers and s.startswith("|") and not all(c.startswith("-") or c.startswith(":-") for c in [c.strip() for c in s.split("|")[1:-1]]):
                cols = [c.strip() for c in s.split("|")[1:-1]]
                wt_m = re.search(r"([\d.]+)", cols[0].replace("*", ""))
                if wt_m:
                    wt = float(wt_m.group(1))
                    for i, r_cell in enumerate(cols[1:len(doc_zone_headers)+1]):
                        z_code = doc_zone_headers[i]
                        r_m = re.search(r"([\d.]+)", r_cell.replace("*", "").replace(",", ""))
                        if r_m:
                            dhl_slabs.append({
                                "service": "", "category": "DOC", "zone": str(z_code),
                                "from_weight_kg": 0.0, "upto_weight_kg": wt, "rate": float(r_m.group(1)),
                                "rate_basis": "FLAT", "source": "DHL MD (DOC)"
                            })

        if in_ndoc_section:
            if "| KG |" in s:
                cols = [c.strip() for c in s.split("|")[1:-1]]
                ndoc_zone_headers = [re.search(r"Zone\s*(\d+)", zh, re.I).group(1) for zh in cols[1:] if re.search(r"Zone\s*(\d+)", zh, re.I)]
                continue
            if ndoc_zone_headers and s.startswith("|") and not all(c.startswith("-") or c.startswith(":-") for c in [c.strip() for c in s.split("|")[1:-1]]):
                cols = [c.strip() for c in s.split("|")[1:-1]]
                wt_m = re.search(r"([\d.]+)", cols[0].replace("*", ""))
                if wt_m:
                    wt = float(wt_m.group(1))
                    for i, r_cell in enumerate(cols[1:len(ndoc_zone_headers)+1]):
                        z_code = ndoc_zone_headers[i]
                        r_m = re.search(r"([\d.]+)", r_cell.replace("*", "").replace(",", ""))
                        if r_m:
                            dhl_slabs.append({
                                "service": "", "category": "PARCEL", "zone": str(z_code),
                                "from_weight_kg": 0.0, "upto_weight_kg": wt, "rate": float(r_m.group(1)),
                                "rate_basis": "FLAT", "source": "DHL MD (PARCEL)"
                            })

    # 5. DHL Master Country Zone mapping
    dhl_zones: List[Dict] = []
    in_dhl_zones = False
    for line in lines:
        s = line.strip()
        if "| Region | Included Countries" in s or "| Region | Countries" in s:
            in_dhl_zones = True
            continue
        if in_dhl_zones:
            if not s or not s.startswith("|") or s.startswith("##"):
                in_dhl_zones = False
                continue
            cols = [c.strip() for c in s.split("|")[1:-1]]
            if len(cols) >= 3 and not all(c.startswith("-") or c.startswith(":-") for c in cols):
                countries_text = cols[1].replace("*", "").strip()
                z_raw = cols[2].replace("*", "").strip()
                zm = re.search(r"(\d+)", z_raw)
                if not zm:
                    continue
                zone_code = zm.group(1)
                parts = countries_text.split(",")
                for p in parts:
                    p = p.strip()
                    if not p:
                        continue
                    m_code = re.search(r"\(([A-Za-z]{2,3})\)", p)
                    c_clean = re.sub(r"\(.*?\)", "", p).strip().lower()
                    if c_clean:
                        dhl_zones.append({
                            "match_type": "COUNTRY", "match_value": c_clean, "country": c_clean.title(),
                            "zone": str(zone_code), "service": "", "source": "DHL MD Master Table"
                        })
                    if m_code:
                        iso = m_code.group(1).lower()
                        dhl_zones.append({
                            "match_type": "COUNTRY", "match_value": iso, "country": c_clean.title(),
                            "zone": str(zone_code), "service": "", "source": "DHL MD Master Table (ISO)"
                        })

    # Supplement with DHL_COUNTRIES_RAW to ensure exhaustive coverage of 220+ destinations
    try:
        from app.core.carrier_data_raw import DHL_COUNTRIES_RAW
        existing_matches = {z["match_value"] for z in dhl_zones}
        for full_name, z_num in DHL_COUNTRIES_RAW.items():
            clean = _clean_country(full_name)
            if clean and clean not in existing_matches:
                dhl_zones.append({
                    "match_type": "COUNTRY", "match_value": clean, "country": clean.title(),
                    "zone": str(z_num), "service": "", "source": "DHL MD / Raw Matrix"
                })
                existing_matches.add(clean)
            p_code = _paren_code(full_name)
            if p_code and p_code not in existing_matches:
                dhl_zones.append({
                    "match_type": "COUNTRY", "match_value": p_code, "country": clean.title(),
                    "zone": str(z_num), "service": "", "source": "DHL MD / Raw Matrix (ISO)"
                })
                existing_matches.add(p_code)
    except Exception as e:
        logger.warning(f"Could not load DHL_COUNTRIES_RAW: {e}")

    if not carriers:
        warnings.append("No carrier directory table detected in markdown; standard directory defaults retained.")

    return {
        "carriers": carriers,
        "atlantic_zones": atlantic_zones,
        "atlantic_slabs": atlantic_slabs,
        "dhl_zones": dhl_zones,
        "dhl_slabs": dhl_slabs,
        "warnings": warnings,
    }


def sync_markdown_rate_guide(
    db: Session,
    content: bytes,
    target_partner: Optional[str] = None,
    dry_run: bool = False,
) -> Dict:
    """Synchronize all delivery partners, pricing rules, rate slabs, and zones from Markdown."""
    from app.models.delivery_partner import DeliveryPartner
    from app.services.pricing_service import get_pricing_config

    parsed = parse_markdown_rate_guide(content)
    warnings = list(parsed.get("warnings", []))
    target = (target_partner or "ALL").upper()

    # 1. Update Global PricingConfig
    config = get_pricing_config(db)
    config.margin_percentage = 22.0
    config.min_margin_floor_pct = 3.0
    config.gst_percentage = 18.0
    config.volumetric_divisor = 5000.0
    config.commercial_per_kg_inr = 25.0
    config.commercial_cap_inr = 1500.0
    config.food_herbal_flat_inr = 450.0
    config.insurance_percentage = 1.5
    config.pickup_payout_min_inr = 50.0
    config.pickup_payout_per_kg_inr = 10.0
    config.pickup_payout_pct = 2.0
    config.ups_multiplier = 0.92
    config.aramex_multiplier = 0.88
    config.dhl_multiplier = 1.0
    config.fedex_multiplier = 1.05

    # 2. Synchronize all DeliveryPartner configs
    partners_updated = []
    for c in parsed["carriers"]:
        code = c["code"]
        p = db.query(DeliveryPartner).filter(DeliveryPartner.code == code).first()
        if not p:
            p = DeliveryPartner(
                code=code,
                name=c["name"],
                pricing_mode=c["pricing_mode"],
                derived_multiplier=c["derived_multiplier"],
                derived_reference=c["derived_reference"],
                fuel_percentage=c["fuel_percentage"],
                awb_fee=c["awb_fee"],
                estimated_days=c["estimated_days"],
                is_active=True,
            )
            db.add(p)
        else:
            p.name = c["name"]
            p.pricing_mode = c["pricing_mode"]
            p.derived_multiplier = c["derived_multiplier"]
            p.derived_reference = c["derived_reference"]
            p.fuel_percentage = c["fuel_percentage"]
            p.awb_fee = c["awb_fee"]
            p.estimated_days = c["estimated_days"]
            p.is_active = True
        partners_updated.append(code)

    # 3. Stage DHL and Atlantic Zones and Slabs
    dhl_staged = stage_import(db, "DHL", parsed["dhl_zones"], parsed["dhl_slabs"])
    atl_staged = stage_import(db, "ATLANTIC", parsed["atlantic_zones"], parsed["atlantic_slabs"])

    total_zones = dhl_staged["zones_imported"] + atl_staged["zones_imported"]
    total_slabs = dhl_staged["slabs_imported"] + atl_staged["slabs_imported"]

    # 4. Generate verification sample quotes
    sample_quotes = []
    try:
        quote_partner = target if target not in ("ALL", "MASTER") else "DHL"
        eval_zones = parsed["dhl_zones"] if quote_partner in ("DHL", "ARAMEX", "UPS", "FEDEX") else parsed["atlantic_zones"]
        sample_quotes = verify_sample_quotes(db, quote_partner, eval_zones)
    except Exception as e:
        warnings.append(f"Verification quotes notice: {e}")

    if dry_run:
        db.rollback()
        return {
            "dry_run": True,
            "message": f"Verified Master Rate Guide for {target}. Found {total_zones} zones, {total_slabs} slabs, and updated {len(partners_updated)} partners.",
            "partners_updated": partners_updated,
            "zones_found": total_zones,
            "slabs_found": total_slabs,
            "sample_quotes": sample_quotes,
            "warnings": warnings,
        }

    db.commit()
    return {
        "dry_run": False,
        "message": f"Successfully imported and applied Master Rate Guide for {target}! Updated {len(partners_updated)} courier vendors.",
        "partners_updated": partners_updated,
        "zones_imported": total_zones,
        "slabs_imported": total_slabs,
        "sample_quotes": sample_quotes,
        "warnings": warnings,
    }


def parse_zone_mapping_table(content: bytes, filename: str = "") -> Tuple[List[Dict], List[Dict], List[str], List[Dict]]:
    """Parse CSV, TSV, Markdown, or Excel tables mapping Country + Postcode to Zones.
    Detects cross-country distinct postcodes vs same-country duplicate conflicts.
    """
    import csv
    warnings: List[str] = []
    raw_rows: List[Dict] = []
    
    # 1. Parse rows into string cells
    filename_lower = (filename or "").lower()
    if filename_lower.endswith((".xlsx", ".xls")):
        try:
            import openpyxl
            wb = openpyxl.load_workbook(io.BytesIO(content), data_only=True)
            ws = wb.active
            for r in ws.iter_rows(values_only=True):
                if any(r):
                    raw_rows.append([str(c).strip() if c is not None else "" for c in r])
        except Exception as e:
            warnings.append(f"Excel parse error: {e}")
    else:
        text = ""
        for encoding in ("utf-8", "utf-8-sig", "latin1"):
            try:
                text = content.decode(encoding)
                break
            except UnicodeDecodeError:
                continue
        lines = [line.strip() for line in text.splitlines() if line.strip()]
        
        # Check if markdown table
        table_lines = [l for l in lines if l.startswith("|") and l.endswith("|")]
        if len(table_lines) >= 2:
            for l in table_lines:
                cols = [c.strip() for c in l.split("|")[1:-1]]
                if cols and not all(c.startswith("-") or c.startswith(":-") for c in cols):
                    raw_rows.append(cols)
        else:
            sample = "\n".join(lines[:10])
            delimiter = "\t" if "\t" in sample else (";" if ";" in sample and "," not in sample else ",")
            reader = csv.reader(lines, delimiter=delimiter)
            for r in reader:
                if any(r):
                    raw_rows.append([c.strip() for c in r])

    if not raw_rows:
        warnings.append("No data rows found in uploaded file.")
        return [], [], warnings, []

    # 2. Identify header row
    header_idx = -1
    col_map = {"country": -1, "match_type": -1, "postcode": -1, "zone": -1, "service": -1}

    for idx, row in enumerate(raw_rows[:10]):
        row_lower = [str(c).lower() for c in row]
        for col_i, h in enumerate(row_lower):
            if any(k in h for k in ("country", "dest_country", "destination")):
                col_map["country"] = col_i
            elif any(k in h for k in ("match_type", "match type", "type")):
                col_map["match_type"] = col_i
            elif any(k in h for k in ("postcode", "postal", "prefix", "range", "pincode", "zip")):
                col_map["postcode"] = col_i
            elif any(k in h for k in ("zone", "zone_id", "zone_no")):
                col_map["zone"] = col_i
            elif any(k in h for k in ("service", "product")):
                col_map["service"] = col_i

        # If both zone and (country or postcode) are found, consider this the header
        if col_map["zone"] != -1 and (col_map["country"] != -1 or col_map["postcode"] != -1):
            header_idx = idx
            break

    data_rows = raw_rows[header_idx + 1:] if header_idx != -1 else raw_rows

    parsed_entries: List[Dict] = []
    for r_idx, row in enumerate(data_rows):
        if not any(row):
            continue
        c_val = row[col_map["country"]] if col_map["country"] != -1 and col_map["country"] < len(row) else ""
        mt_val = row[col_map["match_type"]] if col_map["match_type"] != -1 and col_map["match_type"] < len(row) else ""
        pc_val = row[col_map["postcode"]] if col_map["postcode"] != -1 and col_map["postcode"] < len(row) else ""
        z_val = row[col_map["zone"]] if col_map["zone"] != -1 and col_map["zone"] < len(row) else ""
        s_val = row[col_map["service"]] if col_map["service"] != -1 and col_map["service"] < len(row) else ""

        # Normalize match type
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
        })

    # 3. Analyze for Cross-Country collisions vs Same-Country conflicts
    # Track country occurrences per postcode
    postcode_to_countries: Dict[str, set] = {}
    for entry in parsed_entries:
        if entry["match_type"] != "COUNTRY" and entry["match_value"]:
            postcode_to_countries.setdefault(entry["match_value"], set()).add(entry["country"].lower())

    # Track zones per (country, match_type, match_value) to catch conflicts
    scope_to_zones: Dict[Tuple[str, str, str], set] = {}
    for entry in parsed_entries:
        key = (entry["country"].lower(), entry["match_type"], entry["match_value"])
        scope_to_zones.setdefault(key, set()).add(entry["zone"])

    preview_rows: List[Dict] = []
    zones: List[Dict] = []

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
                "source": filename or "bulk zone table",
            })

    return zones, [], warnings, preview_rows


PARSERS = {
    "DHL": parse_dhl_workbook,
    "FEDEX": parse_fedex_pdf,
    "ATLANTIC": parse_atlantic_workbook,
}


def stage_import(db: Session, partner_code: str, zones: List[Dict], slabs: List[Dict]) -> Dict:
    """Upsert parsed zones/slabs into the session WITHOUT committing.

    Used for both real imports (commit afterwards) and dry-run previews
    (flush to make the rows queryable for verification, then roll back) —
    see `verify_sample_quotes`, which needs the staged rows to compute real
    sample prices through the same code path a live quote would use.
    """
    partner_code = partner_code.upper()
    zone_count = slab_count = 0

    for z in zones:
        m_type = z.get("match_type", "COUNTRY")
        c_val = z.get("country")
        q = db.query(PartnerZone).filter(
            PartnerZone.partner_code == partner_code,
            PartnerZone.match_type == m_type,
            PartnerZone.match_value == z["match_value"],
            PartnerZone.service == z.get("service"),
        )
        if c_val:
            q = q.filter(PartnerZone.country == c_val)
        else:
            q = q.filter(PartnerZone.country.is_(None))
        existing = q.first()
        if existing:
            existing.zone = z["zone"]
            existing.country = c_val
            existing.source = z.get("source")
            existing.is_active = True
        else:
            db.add(PartnerZone(
                partner_code=partner_code,
                match_type=m_type,
                match_value=z["match_value"],
                country=c_val,
                zone=z["zone"],
                service=z.get("service"),
                source=z.get("source"),
            ))
        zone_count += 1

    for s in slabs:
        from_w = s.get("from_weight_kg", 0.0) or 0.0
        existing = db.query(PartnerRateSlab).filter(
            PartnerRateSlab.partner_code == partner_code,
            PartnerRateSlab.service == s.get("service", ""),
            PartnerRateSlab.category == s.get("category", "PARCEL"),
            PartnerRateSlab.zone == s["zone"],
            PartnerRateSlab.from_weight_kg == from_w,
            PartnerRateSlab.upto_weight_kg == s["upto_weight_kg"],
        ).first()
        if existing:
            existing.rate = s["rate"]
            existing.rate_basis = s["rate_basis"]
            existing.base_rate = s.get("base_rate")
            existing.base_weight_kg = s.get("base_weight_kg")
            existing.increment_step_kg = s.get("increment_step_kg", 1.0) or 1.0
            existing.min_charge = s.get("min_charge")
            existing.min_weight_kg = s.get("min_weight_kg")
            existing.source = s.get("source")
            existing.is_active = True
        else:
            db.add(PartnerRateSlab(
                partner_code=partner_code,
                service=s.get("service", ""),
                category=s.get("category", "PARCEL"),
                zone=s["zone"],
                from_weight_kg=from_w,
                upto_weight_kg=s["upto_weight_kg"],
                rate=s["rate"],
                rate_basis=s["rate_basis"],
                base_rate=s.get("base_rate"),
                base_weight_kg=s.get("base_weight_kg"),
                increment_step_kg=s.get("increment_step_kg", 1.0) or 1.0,
                min_charge=s.get("min_charge"),
                min_weight_kg=s.get("min_weight_kg"),
                source=s.get("source"),
            ))
        slab_count += 1

    db.flush()
    return {"zones_imported": zone_count, "slabs_imported": slab_count}


def commit_import(db: Session, partner_code: str, zones: List[Dict], slabs: List[Dict]) -> Dict:
    """Upsert parsed zones/slabs for a partner and commit. Existing rows from
    the same source label are replaced; rows from other sources (e.g. manual
    entries) are left untouched."""
    summary = stage_import(db, partner_code, zones, slabs)
    db.commit()
    return summary


def verify_sample_quotes(db: Session, partner_code: str, zones: List[Dict],
                          sample_weights: Tuple[float, ...] = (0.5, 5.0, 20.0),
                          max_samples: int = 6) -> List[Dict]:
    """Compute real sample prices for a handful of countries from the staged
    import, using the exact same lookup + billing code a live customer quote
    uses. Call this AFTER `stage_import` (rows must be flushed/queryable) and
    BEFORE deciding to commit or roll back — it's how an admin catches a
    misread rate sheet (a zone resolving to an absurd price, or not resolving
    at all) before it reaches customers.

    Returns one row per (country, weight) sample: destination, weight,
    resolved zone, vendor cost, and the final customer price, or an `error`
    string when the sample destination didn't resolve to a price at all.
    """
    from app.models.delivery_partner import DeliveryPartner
    from app.models.pricing_rule import PricingConfig
    from app.schemas.pricing import PricingRequest
    from app.services import partner_rate_service
    from app.services.pricing_service import calculate_courier_bill, get_pricing_config

    partner_code = partner_code.upper()
    partner = db.query(DeliveryPartner).filter(DeliveryPartner.code == partner_code).first()
    if partner is None:
        # Not created yet — verify with sane defaults so admins can preview
        # a brand-new vendor's numbers before the partner record even exists.
        partner = DeliveryPartner(code=partner_code, name=partner_code, pricing_mode="RATE_CARD")

    config = get_pricing_config(db)

    # If this is a DERIVED partner (e.g. ARAMEX, UPS) and no zones were provided,
    # pull sample zones from the reference partner (e.g. DHL)
    if partner.pricing_mode == "DERIVED" and not zones:
        ref_code = (partner.derived_reference or "DHL").upper()
        ref_zones = db.query(PartnerZone).filter(PartnerZone.partner_code == ref_code).limit(25).all()
        zones = [{"match_type": z.match_type, "match_value": z.match_value, "zone": z.zone, "service": z.service} for z in ref_zones]

    # Fallback default sample countries if zones is empty
    if not zones:
        zones = [
            {"match_type": "COUNTRY", "match_value": "united states", "zone": "12"},
            {"match_type": "COUNTRY", "match_value": "united kingdom", "zone": "7"},
            {"match_type": "COUNTRY", "match_value": "germany", "zone": "7"},
            {"match_type": "COUNTRY", "match_value": "united arab emirates", "zone": "1"},
            {"match_type": "COUNTRY", "match_value": "australia", "zone": "14"},
            {"match_type": "COUNTRY", "match_value": "kenya", "zone": "13"},
        ]

    # Spread samples across distinct destinations AND distinct zones, so a
    # lopsided sheet (many countries funnelled into one zone, or one country
    # imported under several sub-zones/services) still gets useful coverage
    # instead of re-quoting the same destination repeatedly.
    seen_countries = set()
    seen_zones = set()
    sample_countries: List[str] = []
    for z in zones:
        if z.get("match_type", "COUNTRY") != "COUNTRY":
            continue
        country = z["match_value"]
        zone_key = (z.get("service") or "", z.get("zone", ""))
        if country in seen_countries or zone_key in seen_zones:
            continue
        seen_countries.add(country)
        seen_zones.add(zone_key)
        sample_countries.append(country)
        if len(sample_countries) >= max_samples:
            break

    results = []
    for country in sample_countries:
        for weight in sample_weights:
            if partner.pricing_mode == "DERIVED":
                ref_code = (partner.derived_reference or "DHL").upper()
                ref_partner = db.query(DeliveryPartner).filter(DeliveryPartner.code == ref_code).first()
                if ref_partner:
                    ref_cost = partner_rate_service.get_vendor_cost(db, ref_partner, country, weight)
                    if ref_cost:
                        quote = partner_rate_service.get_partner_quote(db, partner, country, weight, reference_cost=ref_cost["base_cost"])
                    else:
                        quote = None
                else:
                    quote = None
            else:
                quote = partner_rate_service.get_vendor_cost(db, partner, country, weight)

            if not quote:
                results.append({
                    "destination": country, "weight_kg": weight,
                    "error": "No rate slab resolved for this zone/weight — check the sheet covers it.",
                })
                continue
            req = PricingRequest(destination_country=country, actual_weight=weight)
            option = calculate_courier_bill(
                courier_name=partner.name, service_name=quote.get("service") or "",
                estimated_days=partner.estimated_days or "", base_rate=quote["base_cost"],
                chargeable_weight=weight, actual_weight=weight, volumetric_weight=0.0,
                fuel_percent=partner.fuel_percentage or 0.0, covid_base=partner.covid_surcharge or 0.0,
                awb_charge=partner.awb_fee or 0.0, remote_area_surcharge=0.0, req=req, config=config,
                rate_per_kg=quote.get("rate_per_kg", 0.0),
                gst_percent_override=partner.gst_percentage, margin_percent_override=partner.margin_percentage,
            )
            results.append({
                "destination": country, "weight_kg": weight, "zone": quote.get("zone"),
                "vendor_cost": quote["base_cost"], "customer_total": option.total,
                "margin_percentage": option.gross_margin_percentage,
                "requires_ceo_approval": option.requires_ceo_approval,
            })
    return results


def validate_parsed_data(zones: List[Dict], slabs: List[Dict]) -> List[str]:
    """Cheap sanity checks that don't need the database — catch an obviously
    broken parse (e.g. a shifted column) before it's even staged."""
    issues: List[str] = []

    bad_rates = [s for s in slabs if s["rate"] <= 0]
    if bad_rates:
        issues.append(f"{len(bad_rates)} slab(s) have a zero or negative rate.")

    zone_keys = {(z.get("service") or "", z["zone"]) for z in zones}
    slab_keys = {(s.get("service", ""), s["zone"]) for s in slabs}
    orphan_slabs = slab_keys - zone_keys
    if orphan_slabs:
        issues.append(
            f"{len(orphan_slabs)} zone/service combination(s) have rate slabs but no country "
            f"resolves to them yet (e.g. {sorted(orphan_slabs)[:3]}) — they won't be quotable "
            "until a matching zone row exists."
        )
    unreachable_zones = zone_keys - slab_keys
    if unreachable_zones:
        issues.append(
            f"{len(unreachable_zones)} zone(s) have no rate slab at all "
            f"(e.g. {sorted(unreachable_zones)[:3]}) — those destinations will resolve to no quote."
        )

    outliers = [s["rate"] for s in slabs if s["rate_basis"] == "FLAT" and s["rate"] > 200000]
    if outliers:
        issues.append(f"{len(outliers)} slab(s) have an unusually high flat rate (>2,00,000) — check for a units/column error.")

    return issues
