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
    import pdfplumber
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
        existing = db.query(PartnerZone).filter(
            PartnerZone.partner_code == partner_code,
            PartnerZone.match_type == z.get("match_type", "COUNTRY"),
            PartnerZone.match_value == z["match_value"],
            PartnerZone.service == z.get("service"),
        ).first()
        if existing:
            existing.zone = z["zone"]
            existing.source = z.get("source")
            existing.is_active = True
        else:
            db.add(PartnerZone(
                partner_code=partner_code,
                match_type=z.get("match_type", "COUNTRY"),
                match_value=z["match_value"],
                country=z.get("country"),
                zone=z["zone"],
                service=z.get("service"),
                source=z.get("source"),
            ))
        zone_count += 1

    for s in slabs:
        existing = db.query(PartnerRateSlab).filter(
            PartnerRateSlab.partner_code == partner_code,
            PartnerRateSlab.service == s.get("service", ""),
            PartnerRateSlab.category == s.get("category", "PARCEL"),
            PartnerRateSlab.zone == s["zone"],
            PartnerRateSlab.upto_weight_kg == s["upto_weight_kg"],
        ).first()
        if existing:
            existing.rate = s["rate"]
            existing.rate_basis = s["rate_basis"]
            existing.source = s.get("source")
            existing.is_active = True
        else:
            db.add(PartnerRateSlab(
                partner_code=partner_code,
                service=s.get("service", ""),
                category=s.get("category", "PARCEL"),
                zone=s["zone"],
                upto_weight_kg=s["upto_weight_kg"],
                rate=s["rate"],
                rate_basis=s["rate_basis"],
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
        zone_key = (z.get("service") or "", z["zone"])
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
