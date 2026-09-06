"""Admin API for delivery-partner rate cards: config, manual zone/slab entry,
and rule-based file import (DHL/FedEx/Atlantic sheets today; any vendor whose
sheet fits the same shape can be pointed at the same parser).
"""
import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from pydantic import BaseModel, model_validator
from sqlalchemy.orm import Session

from app.core.deps import get_db, require_role
from app.models.delivery_partner import DeliveryPartner, PartnerZone, PartnerRateSlab
from app.models.user import User
from app.services import audit_service
from app.services.partner_import_service import (
    PARSERS, stage_import, verify_sample_quotes, validate_parsed_data,
)
from app.services.pricing_service import get_pricing_config

router = APIRouter(prefix="/partners", tags=["delivery-partners"])

_STAFF = ("superadmin", "admin", "finance")


class PartnerUpdate(BaseModel):
    name: Optional[str] = None
    is_active: Optional[bool] = None
    pricing_mode: Optional[str] = None
    derived_multiplier: Optional[float] = None
    derived_reference: Optional[str] = None
    fuel_percentage: Optional[float] = None
    gst_percentage: Optional[float] = None
    awb_fee: Optional[float] = None
    covid_surcharge: Optional[float] = None
    margin_percentage: Optional[float] = None
    margin_flat_inr: Optional[float] = None
    margin_per_kg_inr: Optional[float] = None
    min_chargeable_weight_kg: Optional[float] = None
    estimated_days: Optional[str] = None
    default_service: Optional[str] = None


class ZoneCreate(BaseModel):
    match_type: str = "COUNTRY"
    match_value: str
    country: Optional[str] = None
    zone: str
    service: Optional[str] = None


class SlabCreate(BaseModel):
    service: str = ""
    category: str = "PARCEL"
    zone: str
    from_weight_kg: float = 0.0
    upto_weight_kg: float
    rate: float
    rate_basis: str = "FLAT"
    effective_from: Optional[datetime.datetime] = None
    effective_to: Optional[datetime.datetime] = None

    @model_validator(mode="after")
    def _check_bounds(self):
        if self.from_weight_kg < 0:
            raise ValueError("from_weight_kg cannot be negative")
        if self.upto_weight_kg <= self.from_weight_kg:
            raise ValueError("upto_weight_kg must be greater than from_weight_kg")
        if self.effective_from and self.effective_to and self.effective_to <= self.effective_from:
            raise ValueError("effective_to must be after effective_from")
        return self


@router.get("")
def list_partners(db: Session = Depends(get_db), current_user: User = Depends(require_role(*_STAFF))):
    partners = db.query(DeliveryPartner).order_by(DeliveryPartner.code).all()
    result = []
    for p in partners:
        result.append({
            "id": p.id, "code": p.code, "name": p.name, "is_active": p.is_active,
            "pricing_mode": p.pricing_mode, "derived_multiplier": p.derived_multiplier,
            "derived_reference": p.derived_reference, "fuel_percentage": p.fuel_percentage,
            "gst_percentage": p.gst_percentage, "awb_fee": p.awb_fee,
            "covid_surcharge": p.covid_surcharge, "margin_percentage": p.margin_percentage,
            "margin_flat_inr": p.margin_flat_inr, "margin_per_kg_inr": p.margin_per_kg_inr,
            "estimated_days": p.estimated_days, "default_service": p.default_service,
            "zone_count": db.query(PartnerZone).filter(PartnerZone.partner_code == p.code).count(),
            "slab_count": db.query(PartnerRateSlab).filter(PartnerRateSlab.partner_code == p.code).count(),
        })
    return result


@router.post("/{code}")
def create_partner(
    code: str, name: str, pricing_mode: str = "RATE_CARD",
    db: Session = Depends(get_db), current_user: User = Depends(require_role(*_STAFF)),
):
    code = code.upper()
    existing = db.query(DeliveryPartner).filter(DeliveryPartner.code == code).first()
    if existing:
        raise HTTPException(400, "Partner already exists")
    partner = DeliveryPartner(code=code, name=name, pricing_mode=pricing_mode)
    db.add(partner)
    db.commit()
    db.refresh(partner)
    audit_service.record(db, action="delivery_partner.create", actor=current_user,
                          entity_type="delivery_partner", entity_id=partner.id, new_value={"code": code})
    return partner


@router.patch("/{code}")
def update_partner(
    code: str, req: PartnerUpdate, db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF)),
):
    partner = db.query(DeliveryPartner).filter(DeliveryPartner.code == code.upper()).first()
    if not partner:
        raise HTTPException(404, "Partner not found")
    changes = req.model_dump(exclude_unset=True)
    before = {f: getattr(partner, f, None) for f in changes}
    for field, val in changes.items():
        setattr(partner, field, val)
    audit_service.record(db, action="delivery_partner.update", actor=current_user,
                          entity_type="delivery_partner", entity_id=partner.id,
                          old_value=before, new_value=changes)
    db.commit()
    db.refresh(partner)
    return partner


@router.get("/{code}/zones")
def list_zones(
    code: str, db: Session = Depends(get_db), current_user: User = Depends(require_role(*_STAFF)),
    limit: int = 200, offset: int = 0, q: Optional[str] = None,
):
    query = db.query(PartnerZone).filter(PartnerZone.partner_code == code.upper())
    if q:
        query = query.filter(PartnerZone.match_value.ilike(f"%{q.lower()}%"))
    total = query.count()
    rows = query.order_by(PartnerZone.match_value).offset(offset).limit(limit).all()
    return {"total": total, "rows": rows}


@router.post("/{code}/zones")
def create_zone(
    code: str, req: ZoneCreate, db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF)),
):
    zone = PartnerZone(
        partner_code=code.upper(), match_type=req.match_type,
        match_value=req.match_value.strip().lower(), country=req.country,
        zone=req.zone, service=req.service, source="manual entry",
    )
    db.add(zone)
    db.commit()
    db.refresh(zone)
    return zone


@router.delete("/zones/{zone_id}")
def delete_zone(zone_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_role(*_STAFF))):
    zone = db.query(PartnerZone).filter(PartnerZone.id == zone_id).first()
    if not zone:
        raise HTTPException(404, "Zone not found")
    db.delete(zone)
    db.commit()
    return {"deleted": True}


@router.get("/{code}/slabs")
def list_slabs(
    code: str, db: Session = Depends(get_db), current_user: User = Depends(require_role(*_STAFF)),
    zone: Optional[str] = None, limit: int = 200, offset: int = 0,
):
    query = db.query(PartnerRateSlab).filter(PartnerRateSlab.partner_code == code.upper())
    if zone:
        query = query.filter(PartnerRateSlab.zone == zone)
    total = query.count()
    rows = query.order_by(PartnerRateSlab.zone, PartnerRateSlab.upto_weight_kg).offset(offset).limit(limit).all()
    return {"total": total, "rows": rows}


@router.post("/{code}/slabs")
def create_slab(
    code: str, req: SlabCreate, db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF)),
):
    slab = PartnerRateSlab(
        partner_code=code.upper(), service=req.service, category=req.category,
        zone=req.zone, from_weight_kg=req.from_weight_kg, upto_weight_kg=req.upto_weight_kg,
        rate=req.rate, rate_basis=req.rate_basis, source="manual entry",
        effective_from=req.effective_from, effective_to=req.effective_to,
    )
    db.add(slab)
    db.commit()
    db.refresh(slab)
    return slab


@router.delete("/slabs/{slab_id}")
def delete_slab(slab_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_role(*_STAFF))):
    slab = db.query(PartnerRateSlab).filter(PartnerRateSlab.id == slab_id).first()
    if not slab:
        raise HTTPException(404, "Slab not found")
    db.delete(slab)
    db.commit()
    return {"deleted": True}


@router.post("/{code}/import")
def import_rate_card(
    code: str,
    file: UploadFile = File(...),
    dry_run: bool = Form(False),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF)),
):
    """Rule-based import: upload the vendor's own rate sheet.

    Every call — dry-run or real — parses, runs sanity checks, stages the
    rows, and computes sample customer quotes for a spread of the imported
    zones so a misread sheet (shifted column, wrong units, an unresolvable
    zone) surfaces as a wrong-looking price BEFORE it reaches customers, not
    after. `dry_run=true` stops there and rolls back; a real import commits
    only after the same verification has run.
    """
    code_upper = code.upper()
    parser = PARSERS.get(code_upper)
    if not parser:
        raise HTTPException(400, f"No import rule for partner '{code}'. Supported: {list(PARSERS)}")

    content = file.file.read()
    try:
        zones, slabs, warnings = parser(content)
    except Exception as exc:
        raise HTTPException(422, f"Could not parse file: {exc}")

    if not zones and not slabs:
        raise HTTPException(422, "Nothing recognisable in this file — check it's the right vendor's sheet.")

    warnings = list(warnings) + validate_parsed_data(zones, slabs)

    # Bootstrap the global pricing config OUTSIDE the staged-import
    # transaction: get_pricing_config() commits when creating its default row
    # on a fresh DB, and that must not happen inside the block we roll back
    # for a dry-run.
    get_pricing_config(db)

    # Stage into the session (flushed, not committed) so verification queries
    # see the new rows through the exact same lookup code a live quote uses.
    staged = stage_import(db, code_upper, zones, slabs)
    try:
        sample_quotes = verify_sample_quotes(db, code_upper, zones)
    finally:
        if dry_run:
            db.rollback()

    if dry_run:
        return {
            "dry_run": True, "zones_found": len(zones), "slabs_found": len(slabs),
            "warnings": warnings, "sample_zones": zones[:10], "sample_slabs": slabs[:10],
            "sample_quotes": sample_quotes,
        }

    audit_service.record(
        db, action="delivery_partner.import", actor=current_user,
        entity_type="delivery_partner", entity_id=None,
        new_value={"partner_code": code_upper, "filename": file.filename, **staged},
    )
    db.commit()
    return {"dry_run": False, "warnings": warnings, "sample_quotes": sample_quotes, **staged}
