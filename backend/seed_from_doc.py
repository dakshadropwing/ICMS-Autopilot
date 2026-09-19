"""Seed DHL / Atlantic / FedEx rate cards straight from the current files in
the repo's doc/ folder, using the same parsers the admin rate-card import UI
uses (app.services.partner_import_service), instead of the hardcoded
carrier_data_raw.py snapshot that seed_delivery_partners.py relies on.

Usage:  python seed_from_doc.py [path-to-doc-folder]

Idempotent: existing zones/slabs for each partner are cleared before the
fresh parse is committed, so re-running replaces stale data rather than
accumulating duplicates.
"""
import os
import sys

from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.core.carrier_data import CARRIER_FUEL_PERCENT
from app.models.delivery_partner import DeliveryPartner, PartnerZone, PartnerRateSlab
from app.services.partner_import_service import (
    parse_dhl_workbook, parse_atlantic_workbook, parse_fedex_pdf, commit_import,
)

DOC_DIR_DEFAULT = os.path.join(os.path.dirname(__file__), "..", "doc")

FILES = {
    "DHL": "DHL ALL IN RATES 2026ABROAD.xlsx",
    "ATLANTIC": "atlantic of Gros Rate 15th July 2026.xlsx",
    "FEDEX": "FedEx South WHJune 16, 2026.pdf",
}

PARSERS = {
    "DHL": parse_dhl_workbook,
    "ATLANTIC": parse_atlantic_workbook,
    "FEDEX": parse_fedex_pdf,
}

PARTNER_DEFAULTS = {
    "DHL": dict(name="DHL Express Worldwide", pricing_mode="RATE_CARD",
                fuel_percentage=CARRIER_FUEL_PERCENT.get("DHL", 0.0),
                estimated_days="3-5 Business Days", default_service=""),
    "ATLANTIC": dict(name="Atlantic Courier", pricing_mode="RATE_CARD",
                      fuel_percentage=CARRIER_FUEL_PERCENT.get("ATLANTIC", 0.0),
                      awb_fee=100.0, estimated_days="4-7 Business Days", default_service="SELF"),
    "FEDEX": dict(name="FedEx International Priority", pricing_mode="RATE_CARD",
                  fuel_percentage=CARRIER_FUEL_PERCENT.get("FEDEX", 24.5),
                  estimated_days="3-6 Business Days", default_service="PACKAGE"),
}


def _get_or_create_partner(db: Session, code: str, **kwargs) -> DeliveryPartner:
    partner = db.query(DeliveryPartner).filter(DeliveryPartner.code == code).first()
    if not partner:
        partner = DeliveryPartner(code=code, **kwargs)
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


def main():
    doc_dir = sys.argv[1] if len(sys.argv) > 1 else DOC_DIR_DEFAULT
    db = SessionLocal()
    try:
        for code, filename in FILES.items():
            path = os.path.join(doc_dir, filename)
            if not os.path.exists(path):
                print(f"[{code}] SKIPPED — file not found: {path}")
                continue

            _get_or_create_partner(db, code, **PARTNER_DEFAULTS[code])
            _clear_partner_data(db, code)

            with open(path, "rb") as f:
                content = f.read()

            zones, slabs, warnings = PARSERS[code](content)
            for w in warnings:
                print(f"[{code}] warning: {w}")

            summary = commit_import(db, code, zones, slabs)
            print(f"[{code}] seeded from '{filename}': {summary}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
