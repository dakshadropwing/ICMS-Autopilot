"""Admin API for delivery-partner rate cards: config, manual zone/slab entry,
AWS Textract-backed file import, and legacy lane-rate management.
"""
import datetime
import math
import uuid
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from pydantic import BaseModel, model_validator
from sqlalchemy.orm import Session

from app.core.deps import get_db, require_role, get_current_user_optional
from app.core.redis_cache import cache_get, cache_set
from app.models.delivery_partner import DeliveryPartner, PartnerZone, PartnerRateSlab, PartnerZoneRule
from app.models.lane_rate import DestinationLane, LaneCountry, LaneRate
from app.models.user import User
from app.services import audit_service, partner_rate_service
from app.services.partner_import_service import (
    stage_import, verify_sample_quotes, validate_parsed_data, sync_markdown_rate_guide,
)
from app.services.textract_import_service import extract_tables_from_upload
from app.services.rate_card_auto_mapper import suggest_header_row_and_mapping, grid_to_zones_and_slabs
from app.services.pricing_service import get_pricing_config

_IMPORT_CACHE_PREFIX = "rate_card_import:"
_IMPORT_CACHE_TTL_SECONDS = 900

router = APIRouter(prefix="/partners", tags=["delivery-partners"])

_STAFF = ("superadmin", "admin", "finance", "operations")
# Rate-card master data (partner configs, zones, slabs) is platform-wide —
# only superadmins may mutate it, since a change affects every tenant.
_WRITE = ("superadmin",)


def _check_num(v: Optional[float], name: str, min_val: Optional[float] = 0.0, max_val: Optional[float] = None) -> Optional[float]:
    if v is not None:
        if math.isnan(v) or math.isinf(v):
            raise ValueError(f"{name} cannot be NaN or Infinity")
        if min_val is not None and v < min_val:
            raise ValueError(f"{name} cannot be less than {min_val}")
        if max_val is not None and v > max_val:
            raise ValueError(f"{name} cannot exceed {max_val}")
    return v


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

    @model_validator(mode="after")
    def _validate_fields(self):
        if self.pricing_mode and self.pricing_mode not in ("RATE_CARD", "DERIVED", "LEGACY_ZONE"):
            raise ValueError(f"Invalid pricing_mode: {self.pricing_mode}")
        _check_num(self.derived_multiplier, "derived_multiplier", min_val=0.001)
        _check_num(self.fuel_percentage, "fuel_percentage", min_val=0.0, max_val=500.0)
        _check_num(self.gst_percentage, "gst_percentage", min_val=0.0, max_val=100.0)
        _check_num(self.awb_fee, "awb_fee", min_val=0.0)
        _check_num(self.covid_surcharge, "covid_surcharge", min_val=0.0)
        _check_num(self.percentage_surcharge, "percentage_surcharge", min_val=0.0, max_val=500.0)
        _check_num(self.per_kg_surcharge, "per_kg_surcharge", min_val=0.0)
        _check_num(self.margin_percentage, "margin_percentage", min_val=0.0, max_val=99.99)
        _check_num(self.margin_flat_inr, "margin_flat_inr", min_val=0.0)
        _check_num(self.margin_per_kg_inr, "margin_per_kg_inr", min_val=0.0)
        _check_num(self.min_chargeable_weight_kg, "min_chargeable_weight_kg", min_val=0.0)
        _check_num(self.min_cost, "min_cost", min_val=0.0)
        return self


class PartnerZoneRuleCreate(BaseModel):
    partner_code: Optional[str] = None
    zone: str
    percentage_surcharge: Optional[float] = None
    per_kg_surcharge: Optional[float] = None
    min_cost: Optional[float] = None
    margin_percentage: Optional[float] = None
    margin_flat_inr: Optional[float] = None
    margin_per_kg_inr: Optional[float] = None

    @model_validator(mode="after")
    def _validate_fields(self):
        if not self.zone or not self.zone.strip():
            raise ValueError("zone is required")
        _check_num(self.percentage_surcharge, "percentage_surcharge", min_val=0.0, max_val=500.0)
        _check_num(self.per_kg_surcharge, "per_kg_surcharge", min_val=0.0)
        _check_num(self.min_cost, "min_cost", min_val=0.0)
        _check_num(self.margin_percentage, "margin_percentage", min_val=0.0, max_val=99.99)
        _check_num(self.margin_flat_inr, "margin_flat_inr", min_val=0.0)
        _check_num(self.margin_per_kg_inr, "margin_per_kg_inr", min_val=0.0)
        return self


class PartnerZoneRuleUpdate(BaseModel):
    percentage_surcharge: Optional[float] = None
    per_kg_surcharge: Optional[float] = None
    min_cost: Optional[float] = None
    margin_percentage: Optional[float] = None
    margin_flat_inr: Optional[float] = None
    margin_per_kg_inr: Optional[float] = None

    @model_validator(mode="after")
    def _validate_fields(self):
        _check_num(self.percentage_surcharge, "percentage_surcharge", min_val=0.0, max_val=500.0)
        _check_num(self.per_kg_surcharge, "per_kg_surcharge", min_val=0.0)
        _check_num(self.min_cost, "min_cost", min_val=0.0)
        _check_num(self.margin_percentage, "margin_percentage", min_val=0.0, max_val=99.99)
        _check_num(self.margin_flat_inr, "margin_flat_inr", min_val=0.0)
        _check_num(self.margin_per_kg_inr, "margin_per_kg_inr", min_val=0.0)
        return self


class ZoneCreate(BaseModel):
    match_type: str = "COUNTRY"
    match_value: str
    country: Optional[str] = None
    zone: str
    service: Optional[str] = None

    @model_validator(mode="after")
    def _validate_fields(self):
        if self.match_type not in ("COUNTRY", "POSTCODE_PREFIX", "POSTCODE_RANGE"):
            raise ValueError(f"Invalid match_type: {self.match_type}")
        if not self.match_value or not self.match_value.strip():
            raise ValueError("match_value cannot be empty")
        if not self.zone or not self.zone.strip():
            raise ValueError("zone cannot be empty")
        if self.match_type in ("POSTCODE_PREFIX", "POSTCODE_RANGE") and (not self.country or not self.country.strip()):
            raise ValueError("country is required when match_type is POSTCODE_PREFIX or POSTCODE_RANGE")
        return self


class SlabCreate(BaseModel):
    service: str = ""
    category: str = "PARCEL"
    zone: str
    from_weight_kg: float = 0.0
    upto_weight_kg: float
    rate: float
    rate_basis: str = "FLAT"
    base_rate: Optional[float] = None
    base_weight_kg: Optional[float] = None
    increment_step_kg: Optional[float] = 1.0
    min_charge: Optional[float] = None
    min_weight_kg: Optional[float] = None
    effective_from: Optional[datetime.datetime] = None
    effective_to: Optional[datetime.datetime] = None

    @model_validator(mode="after")
    def _check_bounds(self):
        _check_num(self.from_weight_kg, "from_weight_kg", min_val=0.0)
        _check_num(self.upto_weight_kg, "upto_weight_kg", min_val=0.0001)
        _check_num(self.rate, "rate", min_val=0.0)
        _check_num(self.base_rate, "base_rate", min_val=0.0)
        _check_num(self.base_weight_kg, "base_weight_kg", min_val=0.0)
        _check_num(self.increment_step_kg, "increment_step_kg", min_val=0.0001)
        _check_num(self.min_charge, "min_charge", min_val=0.0)
        _check_num(self.min_weight_kg, "min_weight_kg", min_val=0.0)
        if self.rate_basis not in ("FLAT", "PER_KG", "INCREMENTAL_PER_KG"):
            raise ValueError(f"Invalid rate_basis: {self.rate_basis}")
        if not self.zone or not self.zone.strip():
            raise ValueError("zone cannot be empty")
        if self.upto_weight_kg <= self.from_weight_kg:
            raise ValueError("upto_weight_kg must be greater than from_weight_kg")
        if self.base_weight_kg is not None and self.base_weight_kg > self.upto_weight_kg:
            raise ValueError("base_weight_kg cannot exceed upto_weight_kg")
        if self.effective_from and self.effective_to and self.effective_to <= self.effective_from:
            raise ValueError("effective_to must be after effective_from")
        return self


class SlabUpdate(BaseModel):
    service: Optional[str] = None
    category: Optional[str] = None
    zone: Optional[str] = None
    from_weight_kg: Optional[float] = None
    upto_weight_kg: Optional[float] = None
    rate: Optional[float] = None
    rate_basis: Optional[str] = None
    base_rate: Optional[float] = None
    base_weight_kg: Optional[float] = None
    increment_step_kg: Optional[float] = None
    min_charge: Optional[float] = None
    min_weight_kg: Optional[float] = None
    effective_from: Optional[datetime.datetime] = None
    effective_to: Optional[datetime.datetime] = None

    @model_validator(mode="after")
    def _check_bounds(self):
        _check_num(self.from_weight_kg, "from_weight_kg", min_val=0.0)
        _check_num(self.upto_weight_kg, "upto_weight_kg", min_val=0.0001)
        _check_num(self.rate, "rate", min_val=0.0)
        _check_num(self.base_rate, "base_rate", min_val=0.0)
        _check_num(self.base_weight_kg, "base_weight_kg", min_val=0.0)
        _check_num(self.increment_step_kg, "increment_step_kg", min_val=0.0001)
        _check_num(self.min_charge, "min_charge", min_val=0.0)
        _check_num(self.min_weight_kg, "min_weight_kg", min_val=0.0)
        if self.rate_basis is not None and self.rate_basis not in ("FLAT", "PER_KG", "INCREMENTAL_PER_KG"):
            raise ValueError(f"Invalid rate_basis: {self.rate_basis}")
        if self.from_weight_kg is not None and self.upto_weight_kg is not None and self.upto_weight_kg <= self.from_weight_kg:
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
    current_user: User = Depends(require_role(*_WRITE)),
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
    db: Session = Depends(get_db), current_user: User = Depends(require_role(*_WRITE)),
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
    current_user: User = Depends(require_role(*_WRITE)),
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
    code: str, db: Session = Depends(get_db), current_user: User = Depends(require_role(*_WRITE)),
):
    partner = db.query(DeliveryPartner).filter(DeliveryPartner.code == code.upper()).first()
    if not partner:
        raise HTTPException(404, "Partner not found")

    # Clean up associated child records to prevent orphaned rates and zones
    db.query(PartnerRateSlab).filter(PartnerRateSlab.partner_code == partner.code).delete()
    db.query(PartnerZone).filter(PartnerZone.partner_code == partner.code).delete()
    db.query(PartnerZoneRule).filter(PartnerZoneRule.partner_code == partner.code).delete()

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
    current_user: User = Depends(require_role(*_WRITE)),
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

    # Upsert if existing mapping exists for this partner + country + match_type + match_value + service
    filter_args = [
        PartnerZone.partner_code == code.upper(),
        PartnerZone.match_type == match_type,
        PartnerZone.match_value == match_val,
        PartnerZone.service == svc,
    ]
    if country_val:
        filter_args.append(PartnerZone.country == country_val)
    else:
        filter_args.append(PartnerZone.country.is_(None))

    existing = db.query(PartnerZone).filter(*filter_args).first()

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
    current_user: User = Depends(require_role(*_WRITE)),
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
def delete_zone(zone_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_role(*_WRITE))):
    zone = db.query(PartnerZone).filter(PartnerZone.id == zone_id).first()
    if not zone:
        raise HTTPException(404, "Zone not found")
    db.delete(zone)
    db.commit()
    return {"deleted": True}


class ResolveZoneRequest(BaseModel):
    country: str
    postal_code: Optional[str] = None
    partner_code: Optional[str] = None
    service: Optional[str] = None


@router.get("/{code}/resolve-zone")
def resolve_partner_zone(
    code: str,
    country: Optional[str] = "",
    postal_code: Optional[str] = None,
    service: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Reactive Zone Resolution endpoint for frontend UI.
    Resolves country + optional postal code -> zone for this specific partner/vendor.
    Enforces country-scoped matching (postcodes never leak across countries).
    """
    code_upper = code.upper()
    partner = db.query(DeliveryPartner).filter(DeliveryPartner.code == code_upper).first()
    if not partner:
        raise HTTPException(404, f"Partner '{code}' not found")

    target_code = (
        partner.derived_reference.upper()
        if partner.pricing_mode == "DERIVED" and partner.derived_reference
        else code_upper
    )

    clean_country = (country or "").strip()
    clean_postal = (postal_code or "").strip() if postal_code else None

    if not clean_country:
        return {
            "partner_code": code_upper,
            "target_partner_code": target_code,
            "country": "",
            "postal_code": clean_postal,
            "zone": None,
            "match_type": None,
            "match_value": None,
            "is_matched": False,
            "message": "Please select a destination country",
        }

    zone_row = partner_rate_service.resolve_zone(
        db, target_code, country=clean_country, postal_code=clean_postal, service=service
    )
    if not zone_row:
        return {
            "partner_code": code_upper,
            "target_partner_code": target_code,
            "country": clean_country,
            "postal_code": clean_postal,
            "zone": None,
            "match_type": None,
            "match_value": None,
            "is_matched": False,
            "message": f"No matching zone found for {clean_country}" + (f" / {clean_postal}" if clean_postal else ""),
        }

    match_desc = "country fallback"
    if zone_row.match_type == "POSTCODE_PREFIX":
        match_desc = f"postcode prefix '{zone_row.match_value}'"
    elif zone_row.match_type == "POSTCODE_RANGE":
        match_desc = f"postcode range '{zone_row.match_value}'"

    return {
        "partner_code": code_upper,
        "target_partner_code": target_code,
        "country": clean_country,
        "postal_code": clean_postal,
        "zone": zone_row.zone,
        "match_type": zone_row.match_type,
        "match_value": zone_row.match_value,
        "service": zone_row.service,
        "is_matched": True,
        "message": f"Zone {zone_row.zone} — matched by {match_desc}",
    }


@router.post("/resolve-zone")
def resolve_zone_multi(
    req: ResolveZoneRequest,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """POST wrapper for reactive zone resolution."""
    code = (req.partner_code or "DHL").upper()
    return resolve_partner_zone(
        code=code,
        country=req.country,
        postal_code=req.postal_code,
        service=req.service,
        db=db,
        current_user=current_user,
    )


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
    current_user: User = Depends(require_role(*_WRITE)),
):
    partner = db.query(DeliveryPartner).filter(DeliveryPartner.code == code.upper()).first()
    if not partner:
        raise HTTPException(404, f"Partner '{code}' not found")

    # Check for exact duplicate
    existing_exact = db.query(PartnerRateSlab).filter(
        PartnerRateSlab.partner_code == code.upper(),
        PartnerRateSlab.zone == req.zone,
        PartnerRateSlab.category == req.category,
        PartnerRateSlab.service == req.service,
        PartnerRateSlab.from_weight_kg == req.from_weight_kg,
        PartnerRateSlab.upto_weight_kg == req.upto_weight_kg,
        PartnerRateSlab.is_active.is_(True),
    ).first()
    if existing_exact:
        raise HTTPException(400, "A slab with this exact weight range already exists for this zone and category")

    # Check for overlapping slabs within the same partner, zone, category, and service
    existing_overlapping = db.query(PartnerRateSlab).filter(
        PartnerRateSlab.partner_code == code.upper(),
        PartnerRateSlab.zone == req.zone,
        PartnerRateSlab.category == req.category,
        PartnerRateSlab.service == req.service,
        PartnerRateSlab.is_active.is_(True),
        PartnerRateSlab.from_weight_kg < req.upto_weight_kg,
        PartnerRateSlab.upto_weight_kg > req.from_weight_kg,
    ).first()
    if existing_overlapping:
        raise HTTPException(400, f"Slab ({req.from_weight_kg}-{req.upto_weight_kg}kg) overlaps with existing slab ({existing_overlapping.from_weight_kg}-{existing_overlapping.upto_weight_kg}kg)")

    slab = PartnerRateSlab(
        partner_code=code.upper(), service=req.service, category=req.category,
        zone=req.zone, from_weight_kg=req.from_weight_kg, upto_weight_kg=req.upto_weight_kg,
        rate=req.rate, rate_basis=req.rate_basis,
        base_rate=req.base_rate, base_weight_kg=req.base_weight_kg,
        increment_step_kg=req.increment_step_kg or 1.0,
        min_charge=req.min_charge, min_weight_kg=req.min_weight_kg,
        source="manual entry",
        effective_from=req.effective_from, effective_to=req.effective_to,
    )
    db.add(slab)
    db.commit()
    db.refresh(slab)
    return slab


def _perform_update_slab(slab_id: int, req: SlabUpdate, db: Session, current_user: User) -> PartnerRateSlab:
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


@router.put("/{code}/slabs/{slab_id}")
@router.patch("/{code}/slabs/{slab_id}")
def update_partner_slab(
    code: str, slab_id: int, req: SlabUpdate, db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_WRITE)),
):
    return _perform_update_slab(slab_id, req, db, current_user)


@router.put("/slabs/{slab_id}")
@router.patch("/slabs/{slab_id}")
def update_slab(
    slab_id: int, req: SlabUpdate, code: Optional[str] = None, db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_WRITE)),
):
    return _perform_update_slab(slab_id, req, db, current_user)


@router.delete("/{code}/slabs/{slab_id}")
def delete_partner_slab(
    code: str, slab_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_role(*_WRITE))
):
    slab = db.query(PartnerRateSlab).filter(PartnerRateSlab.id == slab_id).first()
    if not slab:
        raise HTTPException(404, "Slab not found")
    db.delete(slab)
    db.commit()
    return {"deleted": True}


@router.delete("/slabs/{slab_id}")
def delete_slab(
    slab_id: int, code: Optional[str] = None, db: Session = Depends(get_db), current_user: User = Depends(require_role(*_WRITE))
):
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
    current_user: User = Depends(require_role(*_WRITE)),
):
    existing = db.query(PartnerZoneRule).filter(
        PartnerZoneRule.partner_code == code.upper(),
        PartnerZoneRule.zone == req.zone,
    ).first()
    if existing:
        existing.percentage_surcharge = req.percentage_surcharge
        existing.per_kg_surcharge = req.per_kg_surcharge
        existing.min_cost = req.min_cost
        existing.margin_percentage = req.margin_percentage
        existing.margin_flat_inr = req.margin_flat_inr
        existing.margin_per_kg_inr = req.margin_per_kg_inr
        db.commit()
        db.refresh(existing)
        return existing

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
    current_user: User = Depends(require_role(*_WRITE)),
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
    rule_id: int, db: Session = Depends(get_db), current_user: User = Depends(require_role(*_WRITE))
):
    rule = db.query(PartnerZoneRule).filter(PartnerZoneRule.id == rule_id).first()
    if not rule:
        raise HTTPException(404, "Rule not found")
    db.delete(rule)
    db.commit()
    return {"deleted": True}


@router.post("/{code}/import")
def import_master_rate_guide(
    code: str,
    file: UploadFile = File(...),
    dry_run: bool = Form(False),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_WRITE)),
):
    """Import a hand-authored Markdown master rate guide (.md/.markdown, an
    'ALL'/'MASTER' target code, or content starting with '# '). This is a
    distinct, unambiguous authoring format — not a vendor-file parsing
    problem — so it keeps its own single-step endpoint. For uploading a
    vendor's own rate card (Excel/CSV/PDF/image, any layout), use
    `/{code}/import/preview` + `/{code}/import/commit` instead.
    """
    code_upper = code.upper()
    filename_lower = (file.filename or "").lower()
    content = file.file.read()

    is_markdown = (
        filename_lower.endswith((".md", ".markdown"))
        or code_upper in ("ALL", "MASTER")
        or content[:200].lstrip().startswith(b"# ")
    )
    if not is_markdown:
        raise HTTPException(
            400,
            "This endpoint only accepts a Markdown master rate guide. "
            "Use /{code}/import/preview and /{code}/import/commit to upload a vendor's rate card.",
        )

    get_pricing_config(db)
    result = sync_markdown_rate_guide(db, content, target_partner=code_upper, dry_run=dry_run)
    if not dry_run:
        audit_service.record(
            db, action="delivery_partner.import_master_guide", actor=current_user,
            entity_type="delivery_partner", entity_id=None,
            new_value={"partner_code": code_upper, "filename": file.filename, **result},
        )
    return result


@router.post("/{code}/import/preview")
def preview_rate_card_import(
    code: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_WRITE)),
):
    """Step 1 of the rate-card import wizard: extract every table AWS
    Textract can find in the uploaded file (any vendor, any layout — Excel/
    CSV are converted to PDF first, see `textract_import_service`) and
    auto-suggest a column mapping for each. Nothing is written to the
    database here; the extracted grids are cached under a short-lived token
    so `/import/commit` doesn't need to re-run Textract (billed per call).
    """
    code_upper = code.upper()
    content = file.file.read()
    if not content:
        raise HTTPException(422, "Uploaded file is empty.")

    tables = extract_tables_from_upload(content, file.filename or "")
    if not tables:
        raise HTTPException(422, "No tables were detected in this file — check it actually contains a rate grid.")

    import_token = uuid.uuid4().hex
    cache_set(
        f"{_IMPORT_CACHE_PREFIX}{import_token}",
        {"code": code_upper, "filename": file.filename, "tables": tables},
        ttl_seconds=_IMPORT_CACHE_TTL_SECONDS,
    )

    table_previews = []
    for idx, grid in enumerate(tables):
        header_row_idx, mapping, confidence = suggest_header_row_and_mapping(grid)
        table_previews.append({
            "table_index": idx,
            "header_row_index": header_row_idx,
            "suggested_mapping": mapping,
            "confidence": confidence,
            "row_count": len(grid),
            "sample_rows": grid[:10],
        })

    return {"import_token": import_token, "filename": file.filename, "tables": table_previews}


class RateCardImportCommitRequest(BaseModel):
    import_token: str
    table_index: int = 0
    header_row_index: int
    column_mapping: Dict[str, Any]
    dry_run: bool = False


@router.post("/{code}/import/commit")
def commit_rate_card_import(
    code: str,
    body: RateCardImportCommitRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_WRITE)),
):
    """Step 2: apply an admin-confirmed column mapping against the grids
    cached by `/import/preview`, then run the exact same verification/
    staging/commit pipeline the import flow always has — parsing is the
    only thing that changed.
    """
    code_upper = code.upper()
    cached = cache_get(f"{_IMPORT_CACHE_PREFIX}{body.import_token}")
    if not cached:
        raise HTTPException(410, "This import preview has expired — please re-upload the file.")

    tables = cached.get("tables") or []
    if body.table_index < 0 or body.table_index >= len(tables):
        raise HTTPException(422, f"Invalid table_index {body.table_index} — this file had {len(tables)} table(s).")
    grid = tables[body.table_index]

    zones, slabs, warnings, preview_rows = grid_to_zones_and_slabs(
        grid, body.header_row_index, body.column_mapping,
        source_label=cached.get("filename") or "textract import",
    )

    if not zones and not slabs:
        raise HTTPException(422, "Nothing recognisable with this column mapping — adjust it and try again.")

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
        if body.dry_run:
            db.rollback()

    if body.dry_run:
        return {
            "dry_run": True, "zones_found": len(zones), "slabs_found": len(slabs),
            "warnings": warnings, "preview_rows": preview_rows,
            "sample_zones": zones[:10], "sample_slabs": slabs[:10],
            "sample_quotes": sample_quotes,
        }

    audit_service.record(
        db, action="delivery_partner.import", actor=current_user,
        entity_type="delivery_partner", entity_id=None,
        new_value={"partner_code": code_upper, "filename": cached.get("filename"), **staged},
    )
    db.commit()
    return {"dry_run": False, "warnings": warnings, "preview_rows": preview_rows, "sample_quotes": sample_quotes, **staged}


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
    current_user: User = Depends(require_role(*_WRITE)),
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
    current_user: User = Depends(require_role(*_WRITE)),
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
    current_user: User = Depends(require_role(*_WRITE)),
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
    current_user: User = Depends(require_role(*_WRITE)),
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
    current_user: User = Depends(require_role(*_WRITE)),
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
    current_user: User = Depends(require_role(*_WRITE)),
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
    current_user: User = Depends(require_role(*_WRITE)),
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
    current_user: User = Depends(require_role(*_WRITE)),
):
    slab = db.query(LaneRate).filter(LaneRate.id == slab_id).first()
    if not slab:
        raise HTTPException(404, "Lane slab not found")
    db.delete(slab)
    db.commit()
    return {"deleted": True}


class ZoneResolveRequest(BaseModel):
    country: str
    postal_code: Optional[str] = None
    service: Optional[str] = None


@router.get("/{code}/resolve-zone")
def resolve_partner_zone(
    code: str,
    country: str,
    postal_code: Optional[str] = None,
    service: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """
    Reactive endpoint to resolve the applicable zone for a given partner + destination country + optional postal code.
    Returns matched zone, match_type, match_value, and resolved canonical country.
    """
    from app.services.partner_rate_service import resolve_zone

    code_upper = code.upper()
    partner = db.query(DeliveryPartner).filter(DeliveryPartner.code == code_upper).first()
    if not partner:
        raise HTTPException(404, f"Delivery partner '{code}' not found")

    target_code = partner.derived_reference if partner.pricing_mode == "DERIVED" and partner.derived_reference else code_upper

    matched_zone = resolve_zone(db, target_code, country=country, postal_code=postal_code, service=service)
    if matched_zone:
        return {
            "partner_code": code_upper,
            "zone": str(matched_zone.zone),
            "match_type": matched_zone.match_type,
            "match_value": matched_zone.match_value,
            "country": matched_zone.country or country,
        }

    return {
        "partner_code": code_upper,
        "zone": None,
        "match_type": None,
        "match_value": None,
        "country": country,
    }


@router.post("/resolve-zone")
def resolve_multi_partner_zone(
    country: str = "",
    postal_code: Optional[str] = None,
    service: Optional[str] = None,
    req: Optional[ZoneResolveRequest] = None,
    db: Session = Depends(get_db),
):
    """
    Resolves destination zone across all active delivery partners for given country + postal code.
    """
    target_country = req.country if req and req.country else country
    target_pc = req.postal_code if req and req.postal_code else postal_code
    target_svc = req.service if req and req.service else service

    if not target_country:
        raise HTTPException(400, "Destination country is required")

    partners = db.query(DeliveryPartner).filter(DeliveryPartner.is_active == True).all()
    results = {}
    for p in partners:
        results[p.code] = resolve_partner_zone(
            p.code,
            country=target_country,
            postal_code=target_pc,
            service=target_svc,
            db=db,
        )
    return results

