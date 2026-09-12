"""Admin API for delivery-partner rate cards: config, manual zone/slab entry,
rule-based file import, and legacy lane-rate management.
"""
import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from pydantic import BaseModel, model_validator
from sqlalchemy.orm import Session

from app.core.deps import get_db, require_role
from app.models.delivery_partner import DeliveryPartner, PartnerZone, PartnerRateSlab, PartnerZoneRule
from app.models.lane_rate import DestinationLane, LaneCountry, LaneRate
from app.models.user import User
from app.services import audit_service
from app.services.partner_import_service import (
    PARSERS, stage_import, verify_sample_quotes, validate_parsed_data,
    sync_markdown_rate_guide,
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
    percentage_surcharge: Optional[float] = None
    per_kg_surcharge: Optional[float] = None
    margin_percentage: Optional[float] = None
    margin_flat_inr: Optional[float] = None
    margin_per_kg_inr: Optional[float] = None
    min_chargeable_weight_kg: Optional[float] = None
    min_cost: Optional[float] = None
    estimated_days: Optional[str] = None
    default_service: Optional[str] = None


class PartnerZoneRuleCreate(BaseModel):
    partner_code: str
    zone: str
    percentage_surcharge: Optional[float] = None
    per_kg_surcharge: Optional[float] = None
    min_cost: Optional[float] = None
    margin_percentage: Optional[float] = None
    margin_flat_inr: Optional[float] = None
    margin_per_kg_inr: Optional[float] = None

class PartnerZoneRuleUpdate(BaseModel):
    percentage_surcharge: Optional[float] = None
    per_kg_surcharge: Optional[float] = None
    min_cost: Optional[float] = None
    margin_percentage: Optional[float] = None
    margin_flat_inr: Optional[float] = None
    margin_per_kg_inr: Optional[float] = None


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


class ZoneUpdate(BaseModel):
    """All fields optional — only supplied ones are changed. Previously an
    admin had to delete + recreate a zone row to fix a typo'd target zone,
    which briefly left the destination unmapped for that partner."""
    match_type: Optional[str] = None
    match_value: Optional[str] = None
    country: Optional[str] = None
    zone: Optional[str] = None
    service: Optional[str] = None
    is_active: Optional[bool] = None


class SlabUpdate(BaseModel):
    """All fields optional — only supplied ones are changed. Previously an
    admin had to delete + recreate a slab to correct a mistyped rate, which
    briefly left that weight bracket with no rate at all."""
    service: Optional[str] = None
    category: Optional[str] = None
    zone: Optional[str] = None
    from_weight_kg: Optional[float] = None
    upto_weight_kg: Optional[float] = None
    rate: Optional[float] = None
    rate_basis: Optional[str] = None
    effective_from: Optional[datetime.datetime] = None
    effective_to: Optional[datetime.datetime] = None

    @model_validator(mode="after")
    def _check_bounds(self):
        # Bounds only make sense to check when both sides of a comparison are
        # actually being set/known — a partial update might only touch `rate`.
        if self.from_weight_kg is not None and self.from_weight_kg < 0:
            raise ValueError("from_weight_kg cannot be negative")
        if self.upto_weight_kg is not None and self.from_weight_kg is not None and self.upto_weight_kg <= self.from_weight_kg:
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
            "covid_surcharge": p.covid_surcharge, "percentage_surcharge": p.percentage_surcharge,
            "per_kg_surcharge": p.per_kg_surcharge, "margin_percentage": p.margin_percentage,
            "margin_flat_inr": p.margin_flat_inr, "margin_per_kg_inr": p.margin_per_kg_inr,
            "min_chargeable_weight_kg": p.min_chargeable_weight_kg, "min_cost": p.min_cost,
            "estimated_days": p.estimated_days, "default_service": p.default_service,
            "zone_count": db.query(PartnerZone).filter(PartnerZone.partner_code == p.code).count(),
            "slab_count": db.query(PartnerRateSlab).filter(PartnerRateSlab.partner_code == p.code).count(),
        })
    return result


@router.post("/seed-from-doc")
def seed_partners_from_doc(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF)),
):
    """Seed / re-import rate sheets directly from `/home/ashwin/Beyawned/Uniex/doc`."""
    import os
    import seed_delivery_partners

    doc_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))), "doc")
    fedex_pdf = os.path.join(doc_dir, "FedEx South WHJune 16, 2026.pdf")

    try:
        seed_delivery_partners.seed_dhl(db)
        seed_delivery_partners.seed_atlantic(db)
        seed_delivery_partners.seed_fedex(db, fedex_pdf)
        seed_delivery_partners.seed_derived_partners(db)

        partners = db.query(DeliveryPartner).all()
        summary = []
        for p in partners:
            summary.append({
                "code": p.code,
                "name": p.name,
                "pricing_mode": p.pricing_mode,
                "zone_count": db.query(PartnerZone).filter(PartnerZone.partner_code == p.code).count(),
                "slab_count": db.query(PartnerRateSlab).filter(PartnerRateSlab.partner_code == p.code).count(),
            })

        audit_service.record(
            db, action="delivery_partner.seed_from_doc", actor=current_user,
            entity_type="delivery_partner", entity_id=None,
            new_value={"doc_dir": doc_dir, "summary": summary},
        )
        return {"success": True, "message": "Rate cards successfully seeded from /doc directory", "partners": summary}
    except Exception as e:
        raise HTTPException(500, f"Seeding failed: {str(e)}")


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


@router.delete("/{code}")
def delete_partner(
    code: str, db: Session = Depends(get_db), current_user: User = Depends(require_role(*_STAFF)),
):
    partner = db.query(DeliveryPartner).filter(DeliveryPartner.code == code.upper()).first()
    if not partner:
        raise HTTPException(404, "Partner not found")
    
    # Optional: We could check if shipments are linked to this partner before deleting.
    # For now, we will allow deletion (which might cascade or leave orphans if not properly foreign-keyed).
    # Assuming standard soft-delete isn't implemented on DeliveryPartner, we hard delete.
    db.delete(partner)
    audit_service.record(db, action="delivery_partner.delete", actor=current_user,
                          entity_type="delivery_partner", entity_id=partner.id,
                          old_value={"code": partner.code, "name": partner.name})
    db.commit()
    return {"success": True, "message": "Partner deleted"}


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
    partner = db.query(DeliveryPartner).filter(DeliveryPartner.code == code.upper()).first()
    if not partner:
        raise HTTPException(404, f"Partner '{code}' not found")

    match_type = (req.match_type or "COUNTRY").strip()
    match_val = req.match_value.strip().lower()
    zone_str = req.zone.strip()
    if zone_str.lower().startswith("zone "):
        zone_str = zone_str[5:].strip()

    country_val = req.country.strip() if req.country else (
        req.match_value.strip().title() if match_type == "COUNTRY" else None
    )
    svc = req.service.strip() if req.service else None

    # Upsert if existing mapping exists for this partner + match_type + match_value
    existing = db.query(PartnerZone).filter(
        PartnerZone.partner_code == code.upper(),
        PartnerZone.match_type == match_type,
        PartnerZone.match_value == match_val,
        PartnerZone.service == svc,
    ).first()

    if existing:
        existing.zone = zone_str
        existing.country = country_val
        existing.is_active = True
        existing.source = "manual entry"
        db.commit()
        db.refresh(existing)
        return existing

    zone = PartnerZone(
        partner_code=code.upper(),
        match_type=match_type,
        match_value=match_val,
        country=country_val,
        zone=zone_str,
        service=svc,
        source="manual entry",
        is_active=True,
    )
    db.add(zone)
    db.commit()
    db.refresh(zone)
    return zone


@router.patch("/zones/{zone_id}")
def update_zone(
    zone_id: int, req: ZoneUpdate, db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF)),
):
    zone = db.query(PartnerZone).filter(PartnerZone.id == zone_id).first()
    if not zone:
        raise HTTPException(404, "Zone not found")

    updates = req.model_dump(exclude_unset=True)
    if "match_value" in updates and updates["match_value"] is not None:
        updates["match_value"] = updates["match_value"].strip().lower()
    if "zone" in updates and updates["zone"] is not None:
        z = updates["zone"].strip()
        if z.lower().startswith("zone "):
            z = z[5:].strip()
        updates["zone"] = z

    old_value = {"match_value": zone.match_value, "zone": zone.zone, "service": zone.service}
    for field, val in updates.items():
        setattr(zone, field, val)
    zone.source = "manual edit"

    audit_service.record(db, action="partner_zone.update", actor=current_user,
                          entity_type="partner_zone", entity_id=zone.id,
                          old_value=old_value, new_value=updates, commit=True)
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


@router.patch("/slabs/{slab_id}")
def update_slab(
    slab_id: int, req: SlabUpdate, db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF)),
):
    slab = db.query(PartnerRateSlab).filter(PartnerRateSlab.id == slab_id).first()
    if not slab:
        raise HTTPException(404, "Slab not found")

    updates = req.model_dump(exclude_unset=True)

    # Bounds check against the POST-update state (mixing existing + incoming
    # fields), same rule SlabCreate enforces — a partial update ("just
    # correct the rate") shouldn't be able to end up with an invalid
    # from/upto pair the create path would have rejected outright.
    new_from = updates.get("from_weight_kg", slab.from_weight_kg)
    new_upto = updates.get("upto_weight_kg", slab.upto_weight_kg)
    if new_from is not None and new_from < 0:
        raise HTTPException(422, "from_weight_kg cannot be negative")
    if new_upto is not None and new_from is not None and new_upto <= new_from:
        raise HTTPException(422, "upto_weight_kg must be greater than from_weight_kg")

    old_value = {"zone": slab.zone, "rate": slab.rate, "upto_weight_kg": slab.upto_weight_kg}
    for field, val in updates.items():
        setattr(slab, field, val)
    slab.source = "manual edit"

    audit_service.record(db, action="partner_rate_slab.update", actor=current_user,
                          entity_type="partner_rate_slab", entity_id=slab.id,
                          old_value=old_value, new_value=updates, commit=True)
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


@router.get("/{code}/zone-rules")
def list_zone_rules(
    code: str, db: Session = Depends(get_db), current_user: User = Depends(require_role(*_STAFF)),
):
    rules = db.query(PartnerZoneRule).filter(PartnerZoneRule.partner_code == code.upper()).all()
    return rules


@router.post("/{code}/zone-rules")
def create_zone_rule(
    code: str, req: PartnerZoneRuleCreate, db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF)),
):
    rule = PartnerZoneRule(
        partner_code=code.upper(), zone=req.zone,
        percentage_surcharge=req.percentage_surcharge,
        per_kg_surcharge=req.per_kg_surcharge,
        min_cost=req.min_cost,
        margin_percentage=req.margin_percentage,
        margin_flat_inr=req.margin_flat_inr,
        margin_per_kg_inr=req.margin_per_kg_inr,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return rule


@router.patch("/zone-rules/{rule_id}")
def update_zone_rule(
    rule_id: int, req: PartnerZoneRuleUpdate, db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF)),
):
    rule = db.query(PartnerZoneRule).filter(PartnerZoneRule.id == rule_id).first()
    if not rule:
        raise HTTPException(404, "Rule not found")
    changes = req.model_dump(exclude_unset=True)
    for field, val in changes.items():
        setattr(rule, field, val)
    db.commit()
    db.refresh(rule)
    return rule


@router.delete("/zone-rules/{rule_id}")
def delete_zone_rule(
    rule_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_role(*_STAFF))
):
    rule = db.query(PartnerZoneRule).filter(PartnerZoneRule.id == rule_id).first()
    if not rule:
        raise HTTPException(404, "Rule not found")
    db.delete(rule)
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
    filename_lower = (file.filename or "").lower()
    content = file.file.read()

    # If the file is a Markdown rate guide (.md / .markdown / ALL target / begins with #)
    is_markdown = (
        filename_lower.endswith((".md", ".markdown"))
        or code_upper in ("ALL", "MASTER")
        or content[:200].lstrip().startswith(b"# ")
    )
    if is_markdown:
        get_pricing_config(db)
        result = sync_markdown_rate_guide(db, content, target_partner=code_upper, dry_run=dry_run)
        if not dry_run:
            audit_service.record(
                db, action="delivery_partner.import_master_guide", actor=current_user,
                entity_type="delivery_partner", entity_id=None,
                new_value={"partner_code": code_upper, "filename": file.filename, **result},
            )
        return result

    parser = PARSERS.get(code_upper)
    if not parser:
        raise HTTPException(400, f"No import rule for partner '{code}'. Supported: {list(PARSERS)} or Master Rate Guide (.md)")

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


# ---------------------------------------------------------------------------
# Legacy Lane Rate CRUD  (DestinationLane / LaneCountry / LaneRate)
# ---------------------------------------------------------------------------

class LaneCreate(BaseModel):
    code: str
    name: str
    carrier: Optional[str] = None
    service_name: Optional[str] = None
    transit_days: Optional[str] = None
    default_zone: Optional[str] = None
    is_active: bool = True


class LaneUpdate(BaseModel):
    name: Optional[str] = None
    carrier: Optional[str] = None
    service_name: Optional[str] = None
    transit_days: Optional[str] = None
    default_zone: Optional[str] = None
    is_active: Optional[bool] = None


class LaneCountryCreate(BaseModel):
    country_name: str
    lane_code: str


class LaneRateCreate(BaseModel):
    zone: str = "DEFAULT"
    upto_weight_kg: float
    rate_per_kg: float
    source: Optional[str] = None
    is_active: bool = True


class LaneRateUpdate(BaseModel):
    zone: Optional[str] = None
    upto_weight_kg: Optional[float] = None
    rate_per_kg: Optional[float] = None
    source: Optional[str] = None
    is_active: Optional[bool] = None


@router.get("/lanes")
def list_lanes(
    q: Optional[str] = None,
    limit: int = 100,
    offset: int = 0,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF)),
):
    """List all destination lanes with their country and slab counts."""
    query = db.query(DestinationLane)
    if q:
        query = query.filter(
            (DestinationLane.name.ilike(f"%{q}%")) |
            (DestinationLane.code.ilike(f"%{q}%")) |
            (DestinationLane.carrier.ilike(f"%{q}%"))
        )
    total = query.count()
    lanes = query.order_by(DestinationLane.code).offset(offset).limit(limit).all()
    result = []
    for lane in lanes:
        country_count = db.query(LaneCountry).filter(LaneCountry.lane_code == lane.code).count()
        slab_count = db.query(LaneRate).filter(LaneRate.lane_code == lane.code).count()
        result.append({
            "id": lane.id,
            "code": lane.code,
            "name": lane.name,
            "carrier": lane.carrier,
            "service_name": lane.service_name,
            "transit_days": lane.transit_days,
            "default_zone": lane.default_zone,
            "is_active": lane.is_active,
            "country_count": country_count,
            "slab_count": slab_count,
        })
    return {"total": total, "rows": result}


@router.post("/lanes")
def create_lane(
    req: LaneCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF)),
):
    existing = db.query(DestinationLane).filter(DestinationLane.code == req.code.upper()).first()
    if existing:
        raise HTTPException(400, f"Lane '{req.code}' already exists")
    lane = DestinationLane(
        code=req.code.upper(), name=req.name, carrier=req.carrier,
        service_name=req.service_name, transit_days=req.transit_days,
        default_zone=req.default_zone, is_active=req.is_active,
    )
    db.add(lane)
    db.commit()
    db.refresh(lane)
    audit_service.record(db, action="lane.create", actor=current_user,
                         entity_type="destination_lane", entity_id=lane.id,
                         new_value={"code": lane.code})
    return lane


@router.patch("/lanes/{lane_id}")
def update_lane(
    lane_id: int,
    req: LaneUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF)),
):
    lane = db.query(DestinationLane).filter(DestinationLane.id == lane_id).first()
    if not lane:
        raise HTTPException(404, "Lane not found")
    changes = req.model_dump(exclude_unset=True)
    for field, val in changes.items():
        setattr(lane, field, val)
    db.commit()
    db.refresh(lane)
    return lane


@router.delete("/lanes/{lane_id}")
def delete_lane(
    lane_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF)),
):
    lane = db.query(DestinationLane).filter(DestinationLane.id == lane_id).first()
    if not lane:
        raise HTTPException(404, "Lane not found")
    db.delete(lane)
    db.commit()
    return {"deleted": True}


@router.get("/lanes/{lane_code}/countries")
def list_lane_countries(
    lane_code: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF)),
):
    rows = db.query(LaneCountry).filter(LaneCountry.lane_code == lane_code.upper()).order_by(LaneCountry.country_name).all()
    return rows


@router.post("/lanes/{lane_code}/countries")
def create_lane_country(
    lane_code: str,
    req: LaneCountryCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF)),
):
    existing = db.query(LaneCountry).filter(LaneCountry.country_name == req.country_name.strip().lower()).first()
    if existing:
        raise HTTPException(400, f"Country '{req.country_name}' already mapped to lane '{existing.lane_code}'")
    lc = LaneCountry(country_name=req.country_name.strip().lower(), lane_code=lane_code.upper())
    db.add(lc)
    db.commit()
    db.refresh(lc)
    return lc


@router.delete("/lanes/countries/{country_id}")
def delete_lane_country(
    country_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF)),
):
    lc = db.query(LaneCountry).filter(LaneCountry.id == country_id).first()
    if not lc:
        raise HTTPException(404, "Lane country not found")
    db.delete(lc)
    db.commit()
    return {"deleted": True}


@router.get("/lanes/{lane_code}/slabs")
def list_lane_slabs(
    lane_code: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF)),
):
    slabs = (
        db.query(LaneRate)
        .filter(LaneRate.lane_code == lane_code.upper())
        .order_by(LaneRate.zone, LaneRate.upto_weight_kg)
        .all()
    )
    return slabs


@router.post("/lanes/{lane_code}/slabs")
def create_lane_slab(
    lane_code: str,
    req: LaneRateCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF)),
):
    slab = LaneRate(
        lane_code=lane_code.upper(), zone=req.zone,
        upto_weight_kg=req.upto_weight_kg, rate_per_kg=req.rate_per_kg,
        source=req.source or "manual entry", is_active=req.is_active,
    )
    db.add(slab)
    db.commit()
    db.refresh(slab)
    return slab


@router.patch("/lanes/slabs/{slab_id}")
def update_lane_slab(
    slab_id: int,
    req: LaneRateUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF)),
):
    slab = db.query(LaneRate).filter(LaneRate.id == slab_id).first()
    if not slab:
        raise HTTPException(404, "Lane slab not found")
    changes = req.model_dump(exclude_unset=True)
    for field, val in changes.items():
        setattr(slab, field, val)
    db.commit()
    db.refresh(slab)
    return slab


@router.delete("/lanes/slabs/{slab_id}")
def delete_lane_slab(
    slab_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_STAFF)),
):
    slab = db.query(LaneRate).filter(LaneRate.id == slab_id).first()
    if not slab:
        raise HTTPException(404, "Lane slab not found")
    db.delete(slab)
    db.commit()
    return {"deleted": True}
