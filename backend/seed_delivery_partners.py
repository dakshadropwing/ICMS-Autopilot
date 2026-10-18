"""Seed delivery-partner rate cards (DHL, Atlantic, FedEx, UPS, Aramex).

Usage:  python seed_delivery_partners.py [path-to-fedex-pdf]

DHL and Atlantic are seeded from `app.core.carrier_data_raw` — the data
already extracted from "DHL ALL IN RATES 2026ABROAD.xlsx" and
"atlantic of Gros Rate 15th July 2026.xlsx" by the legacy hardcoded engine —
so this is a lossless migration into the database, not a re-parse. FedEx has
no prior hardcoded table, so its PDF rate card is parsed fresh via
`partner_import_service.parse_fedex_pdf`. UPS and Aramex have no rate card of
their own; they stay DERIVED off DHL until their own sheets arrive.

Idempotent: re-running replaces each partner's zones/slabs.
"""
import os
import sys

from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.core.carrier_data import CARRIER_FUEL_PERCENT, _COMMON_ALIASES
from app.core.carrier_data_raw import (
    DHL_COUNTRIES_RAW, DHL_DOCS_SLABS, DHL_NONDOCS_SLABS, ATLANTIC_RATES,
)
from app.models.delivery_partner import DeliveryPartner, PartnerZone, PartnerRateSlab
from app.services.partner_import_service import parse_fedex_pdf, commit_import, _clean_country, _paren_code

FEDEX_PDF_DEFAULT = os.path.join(
    os.path.expanduser("~"), "Downloads",
    "WhatsApp Unknown 2026-09-06 at 12.43.26 AM", "FedEx South WHJune 16, 2026.pdf",
)


def find_fedex_pdf() -> str:
    candidates = [
        "/app/fedex.pdf",
        "/app/docs/rates/FedEx South WHJune 16, 2026.pdf",
        os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "docs", "rates", "FedEx South WHJune 16, 2026.pdf"),
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "docs", "rates", "FedEx South WHJune 16, 2026.pdf"),
        FEDEX_PDF_DEFAULT,
    ]
    for c in candidates:
        if c and os.path.isfile(c):
            return c
    return FEDEX_PDF_DEFAULT


def _get_or_create_partner(db: Session, **kwargs) -> DeliveryPartner:
    code = kwargs["code"]
    partner = db.query(DeliveryPartner).filter(DeliveryPartner.code == code).first()
    if not partner:
        partner = DeliveryPartner(**kwargs)
        db.add(partner)
    else:
        for k, v in kwargs.items():
            setattr(partner, k, v)
    db.commit()
    db.refresh(partner)
    return partner


def _clear_partner_data(db: Session, code: str):
    db.query(PartnerZone).filter(PartnerZone.partner_code == code).delete()
    db.query(PartnerRateSlab).filter(PartnerRateSlab.partner_code == code).delete()
    db.commit()


def seed_dhl(db: Session):
    partner = _get_or_create_partner(
        db, code="DHL", name="DHL Express Worldwide", pricing_mode="RATE_CARD",
        fuel_percentage=CARRIER_FUEL_PERCENT.get("DHL", 0.0),
        estimated_days="3-5 Business Days", default_service="",
    )
    _clear_partner_data(db, "DHL")

    for country, zone in DHL_COUNTRIES_RAW.items():
        clean = _clean_country(country)
        db.add(PartnerZone(partner_code="DHL", match_type="COUNTRY",
                            match_value=clean, zone=str(int(zone)),
                            source="carrier_data_raw.DHL_COUNTRIES_RAW"))
        code = _paren_code(country)
        if code:
            db.add(PartnerZone(partner_code="DHL", match_type="COUNTRY",
                                match_value=code, zone=str(int(zone)),
                                source="carrier_data_raw.DHL_COUNTRIES_RAW (code)"))

    # Common customer-facing aliases (usa/us/uk/dubai/holland/...) resolved
    # against the SAME zone map the legacy `get_dhl_zone()` used, so "United
    # States" or "UAE" keep working even though the zone-list sheet spells
    # them "USA (US)" / "United Arab Emirates (AE)".
    for alias, zone_num in _COMMON_ALIASES.items():
        db.add(PartnerZone(partner_code="DHL", match_type="COUNTRY",
                            match_value=alias, zone=str(int(zone_num)),
                            source="carrier_data.py common aliases"))

    per_zone_points = {}
    for weight, zmap in DHL_DOCS_SLABS.items():
        for zone, rate in zmap.items():
            if rate is None:
                continue
            db.add(PartnerRateSlab(partner_code="DHL", service="", category="DOC",
                                    zone=str(int(zone)), upto_weight_kg=float(weight),
                                    rate=float(rate), rate_basis="FLAT",
                                    source="carrier_data_raw.DHL_DOCS_SLABS"))
    for weight, zmap in DHL_NONDOCS_SLABS.items():
        for zone, rate in zmap.items():
            if rate is None:
                continue
            db.add(PartnerRateSlab(partner_code="DHL", service="", category="PARCEL",
                                    zone=str(int(zone)), upto_weight_kg=float(weight),
                                    rate=float(rate), rate_basis="FLAT",
                                    source="carrier_data_raw.DHL_NONDOCS_SLABS"))
            per_zone_points.setdefault(int(zone), []).append((float(weight), float(rate)))

    for zone, points in per_zone_points.items():
        points.sort()
        if len(points) >= 2:
            (w1, r1), (w2, r2) = points[-2], points[-1]
            if w2 > w1:
                per_kg = (r2 - r1) / (w2 - w1)
                db.add(PartnerRateSlab(partner_code="DHL", service="", category="PARCEL",
                                        zone=str(zone), upto_weight_kg=w2 + 0.5,
                                        rate=round(per_kg, 4), rate_basis="INCREMENTAL_PER_KG",
                                        source="carrier_data_raw (extrapolated beyond 30kg)"))
    db.commit()
    print("DHL seeded:", db.query(PartnerZone).filter(PartnerZone.partner_code == "DHL").count(), "zones,",
          db.query(PartnerRateSlab).filter(PartnerRateSlab.partner_code == "DHL").count(), "slabs")


def seed_atlantic(db: Session):
    partner = _get_or_create_partner(
        db, code="ATLANTIC", name="Atlantic Courier", pricing_mode="RATE_CARD",
        fuel_percentage=CARRIER_FUEL_PERCENT.get("ATLANTIC", 0.0),
        awb_fee=100.0,
        estimated_days="4-7 Business Days", default_service="SELF",
    )
    _clear_partner_data(db, "ATLANTIC")

    for key, cfg in ATLANTIC_RATES.items():
        country = cfg["country"]
        service = str(cfg["mode"]).strip().upper().replace(" ", "_")
        zone_label = key.upper()
        db.add(PartnerZone(partner_code="ATLANTIC", match_type="COUNTRY",
                            match_value=country.strip().lower(), zone=zone_label,
                            service=service, source="carrier_data_raw.ATLANTIC_RATES"))
        for threshold, rate in cfg["slabs"].items():
            db.add(PartnerRateSlab(partner_code="ATLANTIC", service=service, category="PARCEL",
                                    zone=zone_label, upto_weight_kg=float(threshold),
                                    rate=float(rate), rate_basis="PER_KG",
                                    source="carrier_data_raw.ATLANTIC_RATES"))
    db.commit()
    print("Atlantic seeded:", db.query(PartnerZone).filter(PartnerZone.partner_code == "ATLANTIC").count(), "zones,",
          db.query(PartnerRateSlab).filter(PartnerRateSlab.partner_code == "ATLANTIC").count(), "slabs")


def seed_fedex(db: Session, pdf_path: str):
    partner = _get_or_create_partner(
        db, code="FEDEX", name="FedEx International Priority", pricing_mode="RATE_CARD",
        fuel_percentage=CARRIER_FUEL_PERCENT.get("FEDEX", 24.5),
        estimated_days="3-6 Business Days", default_service="PACKAGE",
    )
    _clear_partner_data(db, "FEDEX")

    if not os.path.exists(pdf_path):
        print(f"FedEx PDF not found at {pdf_path} — skipping FedEx seed.")
        return

    with open(pdf_path, "rb") as f:
        content = f.read()
    zones, slabs, warnings = parse_fedex_pdf(content)
    for w in warnings:
        print("FedEx import warning:", w)
    summary = commit_import(db, "FEDEX", zones, slabs)
    print("FedEx seeded:", summary)


def seed_derived_partners(db: Session):
    _get_or_create_partner(
        db, code="UPS", name="UPS Express Saver", pricing_mode="DERIVED",
        derived_multiplier=0.92, derived_reference="DHL",
        fuel_percentage=CARRIER_FUEL_PERCENT.get("UPS", 26.0),
        estimated_days="4-7 Business Days", default_service="",
    )
    _get_or_create_partner(
        db, code="ARAMEX", name="Aramex Priority Express", pricing_mode="DERIVED",
        derived_multiplier=0.88, derived_reference="DHL",
        fuel_percentage=CARRIER_FUEL_PERCENT.get("ARAMEX", 22.0),
        estimated_days="4-8 Business Days", default_service="",
    )
    print("UPS / Aramex seeded as DERIVED (off DHL).")


def main():
    pdf_path = sys.argv[1] if len(sys.argv) > 1 else find_fedex_pdf()
    db = SessionLocal()
    try:
        seed_dhl(db)
        seed_atlantic(db)
        seed_fedex(db, pdf_path)
        seed_derived_partners(db)
    finally:
        db.close()


if __name__ == "__main__":
    main()
