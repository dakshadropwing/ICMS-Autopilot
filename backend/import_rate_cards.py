"""Import EX MUM rate cards into the lane rate tables.

Usage:  python import_rate_cards.py [path-to-xlsx]

Idempotent: re-running replaces the rows it owns for each lane.

Every rate is stamped with its `source`. Where the workbook has no row for a
slab we fall back to the customer app's matrix and say so, because that matrix
is NOT purely EX MUM -- its 0.5 kg UK rate matches the UDS card instead, so the
app blends two carriers' tariffs and the difference must stay visible.
"""
import datetime
import os
import sys

import openpyxl
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models.lane_rate import DestinationLane, LaneCountry, LaneRate

XLSX_DEFAULT = os.path.join(
    r"C:\uniex\uniex_info_doc", "EX MUM NEW Rates\uff085\uff09 (1).xlsx"
)
SRC_XLSX = "EX_MUM_XLSX"
SRC_APP = "APP_MATRIX_FALLBACK"

LANES = [
    ("US", "United States", "UPS", "USA Direct - UPS Ground Premium",
     "4-6 Business Days", "ZONE 2"),
    ("GB", "United Kingdom", "DPD", "UK Express DPD Direct",
     "3-5 Business Days", "UK"),
    ("EU-Z1", "Europe Zone 1", "UPS", "Europe Express UPS Premium",
     "4-7 Business Days", "ZONE 1"),
    ("EU-Z2", "Europe Zone 2", "UPS", "Europe Express UPS Premium",
     "5-8 Business Days", "ZONE 2"),
    ("EU-Z3", "Europe Zone 3", "UPS", "Europe Express UPS Premium",
     "6-9 Business Days", "ZONE 3"),
    ("CA", "Canada", "Purolator / UPS", "Canada DDP Direct YYZ",
     "4-7 Business Days", "D01"),
    ("AU", "Australia", "Australia Post", "Australia Direct Delivery",
     "5-8 Business Days", "ZONE 1"),
    ("NZ", "New Zealand", "NZ Direct", "New Zealand Direct Auckland",
     "6-9 Business Days", "METRO"),
    ("AE", "United Arab Emirates", "PXC-Self", "Gulf Express Network",
     "2-4 Business Days", "UAE"),
]

COUNTRIES = {
    "US": ["united states", "usa", "united states of america"],
    "GB": ["united kingdom", "uk", "great britain", "england", "scotland",
           "wales", "northern ireland"],
    "EU-Z1": ["belgium", "france", "germany", "luxembourg", "luxemberg",
              "netherlands", "ireland", "monaco"],
    "EU-Z2": ["italy", "spain", "sweden", "portugal", "finland", "greece",
              "austria", "czech republic", "czechia", "denmark", "poland"],
    "EU-Z3": ["romania", "bulgaria", "hungary", "slovakia", "slovenia",
              "croatia", "estonia", "latvia", "lithuania"],
    "CA": ["canada"],
    "AU": ["australia"],
    "NZ": ["new zealand"],
    "AE": ["united arab emirates", "uae", "dubai"],
}

# Fallback slabs from packages/uniex_core/lib/rate_engine/excel_rate_matrix.dart.
# Used only where the workbook has no corresponding row.
APP_MATRIX = {
    "US": [(0.5, 3730.0)],
    "GB": [(0.5, 1430.0)],
    "EU-Z1": [(0.5, 3400.0)],
    "EU-Z2": [(0.5, 3700.0)],
    "EU-Z3": [(0.5, 3800.0)],
    "CA": [(0.5, 1600.0), (1, 1310.0), (2, 940.0), (3, 817.0), (5, 760.0),
           (10, 740.0), (20, 680.0), (30, 660.0)],
    "AU": [(0.5, 1300.0), (1, 1048.0), (2, 732.0), (3, 599.0), (5, 540.0),
           (10, 510.0), (20, 460.0), (30, 440.0)],
    "NZ": [(0.5, 1360.0)],
    # The workbook has no AE sheet at all -- this whole lane is app-sourced.
    "AE": [(0.5, 550.0), (1, 385.0), (2, 320.0), (3, 295.0), (5, 280.0),
           (10, 260.0), (20, 260.0), (30, 260.0)],
    # USA sheet is zone-per-service and not parsed yet; seed the app lane rates
    # so the US lane quotes rather than failing.
    "US_FULL": [(1, 2140.0), (2, 1363.0), (3, 1125.0), (5, 905.0),
                (10, 883.0), (20, 730.0), (30, 690.0)],
}


def _num(value):
    try:
        f = float(str(value).strip())
        return f if f > 0 else None
    except (TypeError, ValueError):
        return None


def _find_header(ws, max_scan=40):
    """Locate the row holding the weight-column header and the zone labels."""
    for row in range(1, min(ws.max_row, max_scan) + 1):
        for col in range(1, 8):
            label = str(ws.cell(row=row, column=col).value or "").strip().upper()
            if label in ("WEIGHT", "UP TO (KG)", "WT", "WT(IN KGS)"):
                # Stop at the first blank column. Sheets such as USA EX-MUM
                # place several services side by side, each repeating the same
                # Zone 2..8 headers; scanning past the gap would let a later
                # service's columns overwrite the first one's rates.
                zones = {}
                for zcol in range(col + 1, min(ws.max_column, col + 20) + 1):
                    zlabel = str(ws.cell(row=row, column=zcol).value or "").strip()
                    if not zlabel:
                        break
                    if zlabel.upper() not in zones:
                        zones[zlabel.upper()] = zcol
                if zones:
                    return row, col, zones
    return None, None, {}


def _to_rate_per_kg(weight, value):
    """Rows below 1 kg quote a flat price; everything else is a per-kg rate.

    USA 0.5 kg = 1865 is the price of the parcel, not a per-kg figure - the
    customer app encodes exactly this as `1865.0 * 2`. Storing it verbatim as
    a per-kg rate would under-charge sub-kilo parcels by half.
    """
    return round(value / weight, 4) if weight < 1.0 else round(value, 4)


def _grid(ws, zone_filter=None):
    """Read a weight-rows x zone-columns rate grid."""
    header_row, weight_col, zones = _find_header(ws)
    if not header_row:
        return {}
    if zone_filter:
        zones = {z: c for z, c in zones.items() if z in zone_filter}
    out = {zone: [] for zone in zones}
    for row in range(header_row + 1, ws.max_row + 1):
        weight = _num(ws.cell(row=row, column=weight_col).value)
        if not weight or weight > 40:
            continue
        for zone, col in zones.items():
            rate = _num(ws.cell(row=row, column=col).value)
            if rate:
                out[zone].append((weight, _to_rate_per_kg(weight, rate)))
    return {z: v for z, v in out.items() if v}


def _uk(wb):
    ws = wb["UK DEL"]
    labels = {
        "1 kgs/ pkg": 1, "2kgs/ pkg": 2, "3 kgs/ pkg": 3, "4 kgs/ pkg": 4,
        "5 kgs/ pkg": 5, "06 - 10 Kgs / pkg": 10, "11 - 15 Kgs / pkg": 15,
        "16 - 20 Kgs / pkg": 20, "21 - 25 Kgs / pkg": 25,
        "26 - 30 Kgs / pkg": 30,
    }
    slabs = []
    for row in range(1, ws.max_row + 1):
        label = str(ws.cell(row=row, column=4).value or "").strip()
        if label in labels:
            rate = _num(ws.cell(row=row, column=5).value)
            if rate:
                slabs.append((float(labels[label]), round(rate, 2)))
    return {"UK": slabs}


def _europe(wb):
    """EUROPE sheet: weight labels like '1 KGS' in col 2, zones in cols 3-5."""
    ws = wb["EUROPE"]
    zones = {"ZONE 1": 3, "ZONE 2": 4, "ZONE 3": 5}
    out = {zone: [] for zone in zones}
    for row in range(1, ws.max_row + 1):
        label = str(ws.cell(row=row, column=2).value or "").strip().upper()
        if "KG" not in label:
            continue
        weight = _num(label.replace("KGS", "").replace("KG", "").strip())
        if not weight or weight > 40:
            continue
        for zone, col in zones.items():
            rate = _num(ws.cell(row=row, column=col).value)
            if rate:
                out[zone].append((weight, _to_rate_per_kg(weight, rate)))
    return {z: v for z, v in out.items() if v}


def _newzealand(wb):
    ws = wb["NEWZEALAND"]
    zones = {"METRO": 4, "CAPITAL": 5, "REGIONAL": 6}
    out = {zone: [] for zone in zones}
    for row in range(1, ws.max_row + 1):
        weight = _num(ws.cell(row=row, column=3).value)
        if not weight or weight > 40:
            continue
        for zone, col in zones.items():
            rate = _num(ws.cell(row=row, column=col).value)
            if rate:
                out[zone].append((weight, _to_rate_per_kg(weight, rate)))
    return {z: v for z, v in out.items() if v}


def _australia(wb):
    return _grid(wb["AUSTRALIA"])


def _canada(wb):
    return _grid(wb["Canada YYZ"])


def _usa(wb):
    return _grid(wb["USA EX-MUM"])


EUROPE_LANES = {"EU-Z1": "ZONE 1", "EU-Z2": "ZONE 2", "EU-Z3": "ZONE 3"}


def run(path=None):
    wb = None
    if path and os.path.exists(path):
        try:
            wb = openpyxl.load_workbook(path, data_only=True)
            print("Loaded rate card workbook.")
        except Exception as e:
            print(f"Could not open workbook: {e}. Falling back to default app matrix.")
    else:
        print("Seeding rate cards from default app matrix.")

    db = SessionLocal()
    now = datetime.datetime.utcnow()

    try:
        for code, name, carrier, service, transit, zone in LANES:
            lane = db.query(DestinationLane).filter_by(code=code).first()
            if not lane:
                lane = DestinationLane(code=code)
                db.add(lane)
            lane.name = name
            lane.carrier = carrier
            lane.service_name = service
            lane.transit_days = transit
            lane.default_zone = zone
            lane.is_active = True

        for code, names in COUNTRIES.items():
            for country in names:
                row = db.query(LaneCountry).filter_by(country_name=country).first()
                if row:
                    row.lane_code = code
                else:
                    db.add(LaneCountry(country_name=country, lane_code=code))
        db.commit()

        europe = _europe(wb) if wb else {}
        extractors = {"GB": _uk, "NZ": _newzealand, "AU": _australia,
                      "CA": _canada, "US": _usa} if wb else {}
        totals = {}

        for code, _n, _c, _s, _t, default_zone in LANES:
            by_zone = {}
            if wb and code in extractors:
                by_zone = extractors[code](wb)
            elif wb and code in EUROPE_LANES:
                zone = EUROPE_LANES[code]
                by_zone = {zone: europe.get(zone, [])}

            rows = [
                (zone, weight, rate, SRC_XLSX)
                for zone, slabs in by_zone.items()
                for weight, rate in slabs
            ]

            have = {(zone, weight) for zone, weight, _r, _s in rows}
            fallback = list(APP_MATRIX.get(code, []))
            if code == "US":
                fallback += APP_MATRIX["US_FULL"]
            for weight, rate in fallback:
                if (default_zone, float(weight)) not in have:
                    rows.append((default_zone, float(weight), rate, SRC_APP))
                    have.add((default_zone, float(weight)))

            if not rows:
                print("  {0}: no rates found - skipped".format(code))
                continue

            db.query(LaneRate).filter(LaneRate.lane_code == code).delete()
            for zone, weight, rate, src in rows:
                db.add(LaneRate(
                    lane_code=code, zone=zone, upto_weight_kg=float(weight),
                    rate_per_kg=float(rate), source=src, effective_from=now,
                    is_active=True,
                ))
            totals[code] = (len(rows), sum(1 for r in rows if r[3] == SRC_XLSX))
        db.commit()

        print("\nlane    slabs  from-xlsx  from-app")
        for code in sorted(totals):
            total, xl = totals[code]
            print("  {0:<6} {1:>5}   {2:>7}   {3:>7}".format(
                code, total, xl, total - xl))
        print("\nlanes={0} countries={1} rates={2}".format(
            db.query(DestinationLane).count(),
            db.query(LaneCountry).count(),
            db.query(LaneRate).count()))
    finally:
        db.close()



SEED_JSON = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                         "seed_lane_rates.json")


def run_from_seed(path=SEED_JSON):
    """Seed lanes/countries/rates from the bundled JSON export.

    Used on hosts that don't have the source Excel workbook (e.g. the Docker
    image). Produces the identical data to a fresh EX MUM import.
    """
    import json
    with open(path, encoding="utf-8") as fh:
        seed = json.load(fh)
    db = SessionLocal()
    try:
        for lane in seed["lanes"]:
            row = db.query(DestinationLane).filter_by(code=lane["code"]).first()                 or DestinationLane(code=lane["code"])
            row.name = lane["name"]
            row.carrier = lane.get("carrier")
            row.service_name = lane.get("service_name")
            row.transit_days = lane.get("transit_days")
            row.default_zone = lane.get("default_zone")
            row.is_active = True
            db.add(row)
        for country in seed["countries"]:
            cn = country["country_name"]
            cr = db.query(LaneCountry).filter_by(country_name=cn).first()
            if cr:
                cr.lane_code = country["lane_code"]
            else:
                db.add(LaneCountry(country_name=cn, lane_code=country["lane_code"]))
        db.commit()
        # Replace all rate rows.
        db.query(LaneRate).delete()
        for r in seed["rates"]:
            db.add(LaneRate(
                lane_code=r["lane_code"], zone=r["zone"],
                upto_weight_kg=float(r["upto_weight_kg"]),
                rate_per_kg=float(r["rate_per_kg"]),
                source=r.get("source"), is_active=True,
            ))
        db.commit()
        print("Seeded from JSON: lanes=%d countries=%d rates=%d" % (
            db.query(DestinationLane).count(),
            db.query(LaneCountry).count(),
            db.query(LaneRate).count()))
    finally:
        db.close()

if __name__ == "__main__":
    path = sys.argv[1] if len(sys.argv) > 1 else None
    if path and os.path.isfile(path) and (path.endswith(".xlsx") or path.endswith(".xlsm")):
        run(path)
    elif os.path.isfile(SEED_JSON):
        print("Seeding lane rates from bundled seed_lane_rates.json")
        run_from_seed()
    elif path and os.path.isfile(path):
        run(path)
    else:
        raise SystemExit(
            "No rate source: neither the Excel workbook nor the JSON seed "
            "(%s) is present." % SEED_JSON)
