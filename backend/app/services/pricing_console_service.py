"""Pricing Console Prompt 5 Service:
- Part A: Unified multi-type rate directory with strict tenant isolation & approvals
- Part B: Interactive Logistics Rate Calculator & multi-carrier comparison (no invented rates)
- Part C: Native Spreadsheet Rate Sheet Importer (CSV/XLSX/XLS), validation, error CSV, versioning
- Part D: Pricing Automation alerts, expiry/renewal monitoring & policy enforcement
- Part E: Authoritative Quotation Engine rate lookup (with rate source & expiry filtering)
"""
import csv
import datetime
import io
import json
import math
import os
import re
import uuid
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session

from app.core.redis_cache import cache_get, cache_set
from app.models.delivery_partner import DeliveryPartner
from app.models.pricing_console import (
    PricingAutomationAlert,
    PricingAutomationPolicy,
    PricingRateRecord,
    RateSheetVersion,
)
from app.models.user import User
from app.schemas.pricing import PricingRequest
from app.schemas.pricing_console import (
    ConsoleRateCalculatorRequest,
    PricingAutomationPolicyUpdate,
    PricingRateRecordCreate,
    PricingRateRecordUpdate,
    RateSheetCommitPayload,
)
from app.services import audit_service
from app.services.pricing_service import (
    build_admin_breakdown,
    calculate_pricing,
    compute_currency_conversions,
    get_pricing_config,
)

SUPPORTED_CURRENCIES = {"INR", "USD", "EUR", "GBP", "AED", "SGD"}
VALID_RATE_TYPES = {
    "carrier",
    "transport",
    "freight",
    "pickup",
    "delivery",
    "handling",
    "fuel",
    "distance",
    "weight",
    "volume",
    "additional_service",
    "customer_specific",
    "contract",
}
VALID_CHARGE_BASES = {"fixed", "per_km", "per_kg", "weight_slab", "volume_cbm", "percentage"}
APPROVER_ROLES = {"superadmin", "admin", "finance"}
_IMPORT_CACHE_PREFIX = "pricing_console_sheet:"
_IMPORT_TTL = 1800
_LOCAL_IMPORT_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}


def _put_import_preview(token: str, data: Dict[str, Any]) -> None:
    import time as _time
    cache_set(f"{_IMPORT_CACHE_PREFIX}{token}", data, ttl_seconds=_IMPORT_TTL)
    # Also retain in-process fallback when Redis is unset or unreachable
    now_ts = _time.time()
    for k, (exp, _) in list(_LOCAL_IMPORT_CACHE.items()):
        if exp < now_ts:
            _LOCAL_IMPORT_CACHE.pop(k, None)
    if len(_LOCAL_IMPORT_CACHE) > 50:
        _LOCAL_IMPORT_CACHE.pop(next(iter(_LOCAL_IMPORT_CACHE)))
    _LOCAL_IMPORT_CACHE[token] = (now_ts + _IMPORT_TTL, data)


def _get_import_preview(token: str) -> Optional[Dict[str, Any]]:
    import time as _time
    cached = cache_get(f"{_IMPORT_CACHE_PREFIX}{token}")
    if cached:
        return cached
    entry = _LOCAL_IMPORT_CACHE.get(token)
    if entry and entry[0] >= _time.time():
        return entry[1]
    return None

_FX_PER_INR = {
    "INR": 1.0,
    "USD": 1.0 / 84.0,
    "EUR": 1.0 / 91.0,
    "GBP": 1.0 / 106.0,
    "AED": 1.0 / 22.87,
    "SGD": 1.0 / 62.5,
}


def _to_inr(amount: float, currency: str) -> float:
    cur = (currency or "INR").upper()
    factor = _FX_PER_INR.get(cur)
    if not factor:
        return float(amount)
    return float(amount) / factor


def _from_inr(amount_inr: float, target_currency: str) -> float:
    cur = (target_currency or "INR").upper()
    if cur == "INR":
        return round(float(amount_inr), 2)
    convs = compute_currency_conversions(amount_inr)
    if cur in convs:
        return round(float(convs[cur]["amount"]), 2)
    factor = _FX_PER_INR.get(cur, 1.0)
    return round(float(amount_inr) * factor, 2)


def _convert_amount(amount: float, src_currency: str, dst_currency: str) -> float:
    s = (src_currency or "INR").upper()
    d = (dst_currency or "INR").upper()
    if s == d:
        return round(float(amount), 2)
    inr = _to_inr(float(amount), s)
    return _from_inr(inr, d)


def _safe_json_loads(raw: Optional[str], default: Any = None) -> Any:
    if not raw:
        return default
    try:
        return json.loads(raw)
    except Exception:
        return default


def _normalize_dt(dt: Optional[datetime.datetime]) -> Optional[datetime.datetime]:
    if dt is None:
        return None
    if dt.tzinfo is not None:
        return dt.replace(tzinfo=None)
    return dt


def _parse_date_value(raw: Any) -> Optional[datetime.datetime]:
    if raw is None:
        return None
    if isinstance(raw, datetime.datetime):
        return _normalize_dt(raw)
    if isinstance(raw, datetime.date):
        return datetime.datetime(raw.year, raw.month, raw.day)
    text = str(raw).strip()
    if not text:
        return None
    for fmt in ("%Y-%m-%d", "%Y/%m/%d", "%d-%m-%Y", "%d/%m/%Y", "%Y-%m-%dT%H:%M:%S"):
        try:
            return datetime.datetime.strptime(text[:19], fmt)
        except ValueError:
            continue
    try:
        return _normalize_dt(datetime.datetime.fromisoformat(text.replace("Z", "+00:00")))
    except ValueError:
        return None


def _parse_float(raw: Any) -> Optional[float]:
    if raw is None:
        return None
    if isinstance(raw, (int, float)):
        if math.isnan(float(raw)):
            return None
        return float(raw)
    s = str(raw).strip()
    if not s or s in ("-", "—", "N/A", "na", "null"):
        return None
    cleaned = re.sub(r"[^\d.\-]", "", s)
    if not cleaned or cleaned in ("-", "."):
        return None
    try:
        return float(cleaned)
    except ValueError:
        return None


def _parse_weight_slab(raw: Any) -> Tuple[Optional[float], Optional[float]]:
    if raw is None:
        return None, None
    s = str(raw).strip().lower()
    if not s:
        return None, None
    m = re.match(r"(\d+(?:\.\d+)?)\s*(?:-|to|–)\s*(\d+(?:\.\d+)?)", s)
    if m:
        return float(m.group(1)), float(m.group(2))
    m_up = re.match(r"(?:up\s*to|<=|<)\s*(\d+(?:\.\d+)?)", s)
    if m_up:
        return 0.0, float(m_up.group(1))
    val = _parse_float(s)
    if val is not None:
        return 0.0, val
    return None, None


# ---------------------------------------------------------------------------
# Policy & Expiry Maintenance
# ---------------------------------------------------------------------------

def get_or_create_automation_policy(db: Session, tenant_id: int) -> PricingAutomationPolicy:
    policy = db.query(PricingAutomationPolicy).filter(PricingAutomationPolicy.tenant_id == tenant_id).first()
    if not policy:
        policy = PricingAutomationPolicy(tenant_id=tenant_id)
        db.add(policy)
        db.commit()
        db.refresh(policy)
    return policy


def update_automation_policy(
    db: Session,
    tenant_id: int,
    patch: PricingAutomationPolicyUpdate,
    actor: User,
) -> PricingAutomationPolicy:
    policy = get_or_create_automation_policy(db, tenant_id)
    before = {
        "expiry_reminder_days": policy.expiry_reminder_days,
        "renewal_alert_days": policy.renewal_alert_days,
        "unusual_change_threshold_pct": policy.unusual_change_threshold_pct,
        "require_approval_for_new_rates": policy.require_approval_for_new_rates,
        "require_approval_for_rate_overwrite": policy.require_approval_for_rate_overwrite,
        "auto_expire_elapsed_rates": policy.auto_expire_elapsed_rates,
        "block_duplicate_imports": policy.block_duplicate_imports,
        "default_chargeable_weight_rule": policy.default_chargeable_weight_rule,
    }
    data = patch.model_dump(exclude_none=True)
    for k, v in data.items():
        setattr(policy, k, v)
    policy.updated_by_user_id = actor.id
    audit_service.record(
        db,
        action="pricing_automation_policy.update",
        actor=actor,
        entity_type="pricing_automation_policy",
        entity_id=policy.id,
        old_value=before,
        new_value=data,
    )
    db.commit()
    db.refresh(policy)
    return policy


def _expire_elapsed_rates(db: Session, tenant_id: int) -> int:
    now = datetime.datetime.utcnow()
    elapsed = (
        db.query(PricingRateRecord)
        .filter(
            PricingRateRecord.tenant_id == tenant_id,
            PricingRateRecord.status == "active",
            PricingRateRecord.effective_to.isnot(None),
            PricingRateRecord.effective_to < now,
        )
        .all()
    )
    for row in elapsed:
        row.status = "expired"
    if elapsed:
        db.flush()
    return len(elapsed)


# ---------------------------------------------------------------------------
# Part A: Rate Records Directory & Governance
# ---------------------------------------------------------------------------

def serialize_rate_record(row: PricingRateRecord, version_map: Optional[Dict[int, str]] = None) -> Dict[str, Any]:
    now = datetime.datetime.utcnow()
    is_expired = bool(row.effective_to and row.effective_to < now)
    eff_status = "expired" if (row.status == "active" and is_expired) else row.status
    return {
        "id": row.id,
        "tenant_id": row.tenant_id,
        "carrier_code": row.carrier_code,
        "carrier_name": row.carrier_name,
        "rate_type": row.rate_type,
        "service_type": row.service_type,
        "transport_mode": row.transport_mode,
        "origin": row.origin,
        "destination": row.destination,
        "zone": row.zone,
        "charge_basis": row.charge_basis,
        "weight_from_kg": row.weight_from_kg,
        "weight_to_kg": row.weight_to_kg,
        "volume_from_cbm": row.volume_from_cbm,
        "volume_to_cbm": row.volume_to_cbm,
        "distance_from_km": row.distance_from_km,
        "distance_to_km": row.distance_to_km,
        "base_rate": row.base_rate,
        "per_unit_rate": row.per_unit_rate,
        "min_charge": row.min_charge,
        "fuel_surcharge_pct": row.fuel_surcharge_pct,
        "pickup_charge": row.pickup_charge,
        "delivery_charge": row.delivery_charge,
        "handling_charge": row.handling_charge,
        "additional_charges": row.additional_charges,
        "tax_pct": row.tax_pct,
        "transit_days": row.transit_days,
        "currency": row.currency,
        "customer_id": row.customer_id,
        "contract_ref": row.contract_ref,
        "effective_from": row.effective_from.isoformat() if row.effective_from else None,
        "effective_to": row.effective_to.isoformat() if row.effective_to else None,
        "status": eff_status,
        "approval_status": row.approval_status,
        "approved_by_user_id": row.approved_by_user_id,
        "approved_at": row.approved_at.isoformat() if row.approved_at else None,
        "unusual_change_pct": row.unusual_change_pct,
        "rate_sheet_version_id": row.rate_sheet_version_id,
        "rate_sheet_version": version_map.get(row.rate_sheet_version_id) if (version_map and row.rate_sheet_version_id) else None,
        "source": row.source,
        "notes": row.notes,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def list_rate_records(
    db: Session,
    tenant_id: int,
    carrier: Optional[str] = None,
    service_type: Optional[str] = None,
    origin: Optional[str] = None,
    destination: Optional[str] = None,
    rate_type: Optional[str] = None,
    effective_date: Optional[str] = None,
    status: Optional[str] = None,
    customer_id: Optional[int] = None,
    search: Optional[str] = None,
    limit: int = 100,
    offset: int = 0,
) -> Dict[str, Any]:
    policy = get_or_create_automation_policy(db, tenant_id)
    if policy.auto_expire_elapsed_rates:
        if _expire_elapsed_rates(db, tenant_id):
            db.commit()

    q = db.query(PricingRateRecord).filter(PricingRateRecord.tenant_id == tenant_id)
    if carrier and carrier.upper() != "ALL":
        q = q.filter(PricingRateRecord.carrier_code == carrier.strip().upper())
    if service_type and service_type.lower() != "all":
        q = q.filter(PricingRateRecord.service_type.ilike(f"%{service_type.strip()}%"))
    if origin:
        q = q.filter(PricingRateRecord.origin.ilike(f"%{origin.strip()}%"))
    if destination:
        q = q.filter(PricingRateRecord.destination.ilike(f"%{destination.strip()}%"))
    if rate_type and rate_type.lower() != "all":
        q = q.filter(PricingRateRecord.rate_type == rate_type.strip().lower())
    if status and status.lower() != "all":
        q = q.filter(PricingRateRecord.status == status.strip().lower())
    if customer_id is not None:
        q = q.filter(PricingRateRecord.customer_id == customer_id)
    if effective_date:
        dt = _parse_date_value(effective_date)
        if dt:
            q = q.filter(
                or_(PricingRateRecord.effective_from.is_(None), PricingRateRecord.effective_from <= dt),
                or_(PricingRateRecord.effective_to.is_(None), PricingRateRecord.effective_to >= dt),
            )
    if search:
        term = f"%{search.strip()}%"
        q = q.filter(
            or_(
                PricingRateRecord.carrier_code.ilike(term),
                PricingRateRecord.carrier_name.ilike(term),
                PricingRateRecord.origin.ilike(term),
                PricingRateRecord.destination.ilike(term),
                PricingRateRecord.service_type.ilike(term),
                PricingRateRecord.contract_ref.ilike(term),
                PricingRateRecord.zone.ilike(term),
            )
        )

    total = q.count()
    rows = (
        q.order_by(PricingRateRecord.updated_at.desc(), PricingRateRecord.id.desc())
        .offset(max(0, offset))
        .limit(min(500, max(1, limit)))
        .all()
    )
    version_ids = {r.rate_sheet_version_id for r in rows if r.rate_sheet_version_id}
    version_map: Dict[int, str] = {}
    if version_ids:
        for v in db.query(RateSheetVersion).filter(RateSheetVersion.id.in_(version_ids)).all():
            version_map[v.id] = v.version_number

    return {
        "total": total,
        "rows": [serialize_rate_record(r, version_map) for r in rows],
    }


def _detect_unusual_change(
    db: Session,
    tenant_id: int,
    carrier_code: str,
    rate_type: str,
    destination: str,
    service_type: str,
    new_base_or_unit: float,
    exclude_id: Optional[int] = None,
) -> Optional[float]:
    q = db.query(PricingRateRecord).filter(
        PricingRateRecord.tenant_id == tenant_id,
        PricingRateRecord.carrier_code == carrier_code,
        PricingRateRecord.rate_type == rate_type,
        PricingRateRecord.destination.ilike(destination),
        PricingRateRecord.service_type.ilike(service_type),
        PricingRateRecord.status == "active",
    )
    if exclude_id:
        q = q.filter(PricingRateRecord.id != exclude_id)
    prev = q.order_by(PricingRateRecord.updated_at.desc()).first()
    if not prev:
        return None
    prev_val = prev.base_rate if prev.base_rate > 0 else prev.per_unit_rate
    if prev_val <= 0 or new_base_or_unit <= 0:
        return None
    return round(((new_base_or_unit - prev_val) / prev_val) * 100.0, 2)


def create_rate_record(
    db: Session,
    tenant_id: int,
    payload: PricingRateRecordCreate,
    actor: User,
) -> PricingRateRecord:
    carrier_code = payload.carrier_code.strip().upper()
    rate_type = payload.rate_type.strip().lower()
    charge_basis = payload.charge_basis.strip().lower()
    currency = payload.currency.strip().upper()
    if rate_type not in VALID_RATE_TYPES:
        raise HTTPException(422, f"Unsupported rate_type '{rate_type}'.")
    if charge_basis not in VALID_CHARGE_BASES:
        raise HTTPException(422, f"Unsupported charge_basis '{charge_basis}'.")
    if currency not in SUPPORTED_CURRENCIES:
        raise HTTPException(422, f"Unsupported currency '{currency}'.")
    if payload.base_rate == 0 and payload.per_unit_rate == 0 and payload.pickup_charge == 0 and payload.delivery_charge == 0 and payload.handling_charge == 0 and payload.additional_charges == 0:
        raise HTTPException(422, "At least one rate or charge value must be greater than zero.")
    eff_from = _normalize_dt(payload.effective_from)
    eff_to = _normalize_dt(payload.effective_to)
    if eff_from and eff_to and eff_to < eff_from:
        raise HTTPException(422, "Expiry date (effective_to) cannot precede effective_from.")

    if payload.customer_id is not None:
        cust = db.query(User).filter(User.id == payload.customer_id, User.tenant_id == tenant_id).first()
        if not cust:
            raise HTTPException(404, "Customer not found in this tenant.")

    partner = db.query(DeliveryPartner).filter(DeliveryPartner.code == carrier_code).first()
    carrier_name = payload.carrier_name or (partner.name if partner else carrier_code)

    policy = get_or_create_automation_policy(db, tenant_id)
    new_amt = payload.base_rate if payload.base_rate > 0 else payload.per_unit_rate
    delta_pct = _detect_unusual_change(db, tenant_id, carrier_code, rate_type, payload.destination, payload.service_type, new_amt)

    is_unusual = delta_pct is not None and abs(delta_pct) >= policy.unusual_change_threshold_pct
    needs_approval = policy.require_approval_for_new_rates or is_unusual
    status = "draft" if payload.status == "draft" else ("pending_approval" if needs_approval else (payload.status or "active"))
    approval_status = "pending_approval" if needs_approval else "approved"

    row = PricingRateRecord(
        tenant_id=tenant_id,
        carrier_code=carrier_code,
        carrier_name=carrier_name,
        rate_type=rate_type,
        service_type=payload.service_type.strip(),
        transport_mode=payload.transport_mode.strip().lower(),
        origin=payload.origin.strip() if payload.origin else None,
        destination=payload.destination.strip(),
        zone=payload.zone.strip() if payload.zone else None,
        charge_basis=charge_basis,
        weight_from_kg=payload.weight_from_kg,
        weight_to_kg=payload.weight_to_kg,
        volume_from_cbm=payload.volume_from_cbm,
        volume_to_cbm=payload.volume_to_cbm,
        distance_from_km=payload.distance_from_km,
        distance_to_km=payload.distance_to_km,
        base_rate=payload.base_rate,
        per_unit_rate=payload.per_unit_rate,
        min_charge=payload.min_charge,
        fuel_surcharge_pct=payload.fuel_surcharge_pct,
        pickup_charge=payload.pickup_charge,
        delivery_charge=payload.delivery_charge,
        handling_charge=payload.handling_charge,
        additional_charges=payload.additional_charges,
        tax_pct=payload.tax_pct,
        transit_days=payload.transit_days,
        currency=currency,
        customer_id=payload.customer_id,
        contract_ref=payload.contract_ref,
        effective_from=eff_from,
        effective_to=eff_to,
        status=status,
        approval_status=approval_status,
        approved_by_user_id=actor.id if approval_status == "approved" else None,
        approved_at=datetime.datetime.utcnow() if approval_status == "approved" else None,
        unusual_change_pct=delta_pct,
        source=payload.source or "Manual Pricing Console",
        notes=payload.notes,
        created_by_user_id=actor.id,
    )
    db.add(row)
    db.flush()

    if is_unusual:
        _ensure_alert(
            db,
            tenant_id=tenant_id,
            alert_type="unusual_rate_change",
            severity="high",
            carrier_code=carrier_code,
            rate_record_id=row.id,
            title=f"Unusual Rate Change Detected ({delta_pct:+.1f}%)",
            message=f"{carrier_code} {rate_type} rate to {row.destination} deviates {delta_pct:+.1f}% from baseline; held for approval.",
        )

    audit_service.record(
        db,
        action="pricing_rate.create",
        actor=actor,
        entity_type="pricing_rate_record",
        entity_id=row.id,
        new_value={"carrier_code": carrier_code, "destination": row.destination, "rate_type": rate_type, "status": status, "unusual_change_pct": delta_pct},
    )
    db.commit()
    db.refresh(row)
    return row


def update_rate_record(
    db: Session,
    tenant_id: int,
    rate_id: int,
    patch: PricingRateRecordUpdate,
    actor: User,
) -> PricingRateRecord:
    row = db.query(PricingRateRecord).filter(PricingRateRecord.id == rate_id, PricingRateRecord.tenant_id == tenant_id).first()
    if not row:
        raise HTTPException(404, "Rate record not found.")
    before = {"base_rate": row.base_rate, "per_unit_rate": row.per_unit_rate, "status": row.status}
    data = patch.model_dump(exclude_none=True)
    for k, v in data.items():
        if k in ("effective_from", "effective_to"):
            v = _normalize_dt(v)
        elif k == "currency":
            v = v.upper()
            if v not in SUPPORTED_CURRENCIES:
                raise HTTPException(422, f"Unsupported currency '{v}'.")
        setattr(row, k, v)

    if row.effective_from and row.effective_to and row.effective_to < row.effective_from:
        raise HTTPException(422, "Expiry date cannot precede effective_from.")

    policy = get_or_create_automation_policy(db, tenant_id)
    new_amt = row.base_rate if row.base_rate > 0 else row.per_unit_rate
    old_amt = before["base_rate"] if before["base_rate"] > 0 else before["per_unit_rate"]
    if old_amt > 0 and new_amt != old_amt:
        delta_pct = round(((new_amt - old_amt) / old_amt) * 100.0, 2)
        row.unusual_change_pct = delta_pct
        if abs(delta_pct) >= policy.unusual_change_threshold_pct:
            row.status = "pending_approval"
            row.approval_status = "pending_approval"
            _ensure_alert(
                db,
                tenant_id=tenant_id,
                alert_type="unusual_rate_change",
                severity="high",
                carrier_code=row.carrier_code,
                rate_record_id=row.id,
                title=f"Unusual Rate Edit ({delta_pct:+.1f}%)",
                message=f"Updated {row.carrier_code} rate #{row.id} changed by {delta_pct:+.1f}%; approval required.",
            )

    audit_service.record(
        db,
        action="pricing_rate.update",
        actor=actor,
        entity_type="pricing_rate_record",
        entity_id=row.id,
        old_value=before,
        new_value={"base_rate": row.base_rate, "per_unit_rate": row.per_unit_rate, "status": row.status},
    )
    db.commit()
    db.refresh(row)
    return row


def decide_rate_record_approval(
    db: Session,
    tenant_id: int,
    rate_id: int,
    action: str,
    reason: Optional[str],
    actor: User,
) -> PricingRateRecord:
    if (actor.role or "").lower() not in APPROVER_ROLES:
        raise HTTPException(403, "Only superadmin, admin, or finance can approve or reject pricing rates.")
    row = db.query(PricingRateRecord).filter(PricingRateRecord.id == rate_id, PricingRateRecord.tenant_id == tenant_id).first()
    if not row:
        raise HTTPException(404, "Rate record not found.")
    old = {"status": row.status, "approval_status": row.approval_status}
    if action == "approve":
        row.status = "active"
        row.approval_status = "approved"
        row.approved_by_user_id = actor.id
        row.approved_at = datetime.datetime.utcnow()
        # Resolve pending alerts on this rate
        for alert in db.query(PricingAutomationAlert).filter(
            PricingAutomationAlert.tenant_id == tenant_id,
            PricingAutomationAlert.rate_record_id == row.id,
            PricingAutomationAlert.is_resolved.is_(False),
        ).all():
            alert.is_resolved = True
            alert.resolved_by_user_id = actor.id
            alert.resolved_at = datetime.datetime.utcnow()
    else:
        row.status = "rejected"
        row.approval_status = "rejected"
        if reason:
            row.notes = f"{row.notes or ''}\nRejection reason: {reason}".strip()

    audit_service.record(
        db,
        action=f"pricing_rate.{action}",
        actor=actor,
        entity_type="pricing_rate_record",
        entity_id=row.id,
        old_value=old,
        new_value={"status": row.status, "approval_status": row.approval_status, "reason": reason},
    )
    db.commit()
    db.refresh(row)
    return row


# ---------------------------------------------------------------------------
# Part B: Interactive Logistics Rate Calculator
# ---------------------------------------------------------------------------

def _matches_range(val: Optional[float], low: Optional[float], high: Optional[float]) -> bool:
    if low is None and high is None:
        return True
    v = val if val is not None else 0.0
    if low is not None and v < low:
        return False
    if high is not None and v > high:
        return False
    return True


def _rate_record_base_cost(rec: PricingRateRecord, chargeable_kg: float, volume_cbm: float, distance_km: float) -> float:
    basis = (rec.charge_basis or "fixed").lower()
    if basis == "fixed":
        amt = float(rec.base_rate or rec.per_unit_rate or 0.0)
    elif basis == "per_km":
        amt = float(rec.base_rate or 0.0) + float(rec.per_unit_rate or 0.0) * max(distance_km, 0.0)
    elif basis in ("per_kg", "weight_slab"):
        amt = float(rec.base_rate or 0.0) + float(rec.per_unit_rate or 0.0) * chargeable_kg
        if rec.base_rate > 0 and rec.per_unit_rate == 0:
            amt = float(rec.base_rate)
    elif basis == "volume_cbm":
        amt = float(rec.base_rate or 0.0) + float(rec.per_unit_rate or 0.0) * max(volume_cbm, 0.0)
    elif basis == "percentage":
        amt = float(rec.base_rate or 0.0)
    else:
        amt = float(rec.base_rate or 0.0)
    return round(max(amt, float(rec.min_charge or 0.0)), 2)


def _addon_charge_from_records(
    db: Session,
    tenant_id: int,
    carrier_code: str,
    rate_type: str,
    destination: str,
    chargeable_kg: float,
    target_currency: str,
    now: datetime.datetime,
) -> float:
    rows = (
        db.query(PricingRateRecord)
        .filter(
            PricingRateRecord.tenant_id == tenant_id,
            PricingRateRecord.rate_type == rate_type,
            PricingRateRecord.status == "active",
            or_(PricingRateRecord.carrier_code == carrier_code, PricingRateRecord.carrier_code == "ALL"),
            or_(PricingRateRecord.effective_from.is_(None), PricingRateRecord.effective_from <= now),
            or_(PricingRateRecord.effective_to.is_(None), PricingRateRecord.effective_to >= now),
        )
        .all()
    )
    matched = [r for r in rows if r.destination.strip().lower() in (destination.strip().lower(), "all", "*")]
    if not matched:
        return 0.0
    specific = [r for r in matched if r.carrier_code == carrier_code] or matched
    rec = specific[0]
    raw = _rate_record_base_cost(rec, chargeable_kg, 0.0, 0.0)
    return _convert_amount(raw, rec.currency, target_currency)


def calculate_console_rate(
    db: Session,
    tenant_id: int,
    req: ConsoleRateCalculatorRequest,
) -> Dict[str, Any]:
    config = get_pricing_config(db, tenant_id=tenant_id)
    divisor = float(config.volumetric_divisor or 5000.0)
    min_chargeable = float(config.min_chargeable_weight_kg or 0.5)
    gst_pct_default = float(config.gst_percentage or 18.0)
    target_currency = (req.currency or "INR").upper()
    if target_currency not in SUPPORTED_CURRENCIES:
        raise HTTPException(422, f"Unsupported currency '{target_currency}'.")

    as_of = _normalize_dt(req.as_of_date) or datetime.datetime.utcnow()

    # Volumetric & Volume calculations
    single_actual = float(req.shipment_weight_kg)
    actual_weight = round(single_actual * req.num_packages, 2)
    if req.volumetric_weight_kg is not None and req.volumetric_weight_kg > 0:
        volumetric_weight = round(float(req.volumetric_weight_kg), 2)
    elif req.length_cm and req.width_cm and req.height_cm:
        volumetric_weight = round(((req.length_cm * req.width_cm * req.height_cm) / divisor) * req.num_packages, 2)
    else:
        volumetric_weight = 0.0

    if req.shipment_volume_cbm is not None and req.shipment_volume_cbm > 0:
        volume_cbm = round(float(req.shipment_volume_cbm), 4)
    elif req.length_cm and req.width_cm and req.height_cm:
        volume_cbm = round(((req.length_cm * req.width_cm * req.height_cm) / 1_000_000.0) * req.num_packages, 4)
    else:
        volume_cbm = 0.0

    rule = (req.chargeable_weight_rule or "max_actual_volumetric").lower()
    if rule == "actual_only":
        raw_cw = actual_weight
    elif rule == "volumetric_only" and volumetric_weight > 0:
        raw_cw = volumetric_weight
    else:
        raw_cw = max(actual_weight, volumetric_weight)
    raw_cw = max(raw_cw, min_chargeable)
    if rule == "round_up_half_kg":
        chargeable_weight = round(math.ceil(raw_cw * 2.0) / 2.0, 2)
    elif rule == "round_up_1kg":
        chargeable_weight = round(float(math.ceil(raw_cw)), 2)
    else:
        chargeable_weight = round(raw_cw, 2)

    wanted_carrier = (req.carrier_code or "ALL").strip().upper()
    distance_km = float(req.distance_km or 0.0)
    origin_clean = (req.origin or "").strip().lower()
    dest_clean = req.destination.strip().lower()

    options: List[Dict[str, Any]] = []
    missing_rates: List[str] = []

    # 1. Tenant-scoped PricingRateRecord matches (carrier, transport, freight, distance, weight, volume, customer_specific, contract)
    primary_types = ("carrier", "transport", "freight", "distance", "weight", "volume", "customer_specific", "contract")
    q = db.query(PricingRateRecord).filter(
        PricingRateRecord.tenant_id == tenant_id,
        PricingRateRecord.status == "active",
        PricingRateRecord.rate_type.in_(primary_types),
        or_(PricingRateRecord.effective_from.is_(None), PricingRateRecord.effective_from <= as_of),
        or_(PricingRateRecord.effective_to.is_(None), PricingRateRecord.effective_to >= as_of),
    )
    if wanted_carrier != "ALL":
        q = q.filter(PricingRateRecord.carrier_code == wanted_carrier)
    if req.transport_mode and req.transport_mode.lower() != "all":
        q = q.filter(PricingRateRecord.transport_mode == req.transport_mode.strip().lower())
    if req.service_type and req.service_type.lower() != "all":
        q = q.filter(PricingRateRecord.service_type.ilike(f"%{req.service_type.strip()}%"))

    version_map = {
        v.id: v.version_number
        for v in db.query(RateSheetVersion).filter(RateSheetVersion.tenant_id == tenant_id).all()
    }

    matched_records: List[PricingRateRecord] = []
    for rec in q.all():
        rec_dest = rec.destination.strip().lower()
        if rec_dest not in (dest_clean, "all", "*") and rec_dest not in dest_clean and dest_clean not in rec_dest:
            continue
        if rec.origin and origin_clean and rec.origin.strip().lower() not in (origin_clean, "all", "*") and rec.origin.strip().lower() not in origin_clean:
            continue
        if rec.customer_id is not None and req.customer_id != rec.customer_id:
            continue
        if not _matches_range(chargeable_weight, rec.weight_from_kg, rec.weight_to_kg):
            continue
        if not _matches_range(volume_cbm, rec.volume_from_cbm, rec.volume_to_cbm):
            continue
        if not _matches_range(distance_km, rec.distance_from_km, rec.distance_to_km):
            continue
        if rec.charge_basis == "per_km" and distance_km <= 0 and rec.base_rate <= 0:
            continue
        matched_records.append(rec)

    seen_keys = set()
    for rec in matched_records:
        raw_base = _rate_record_base_cost(rec, chargeable_weight, volume_cbm, distance_km)
        base_conv = _convert_amount(raw_base, rec.currency, target_currency)
        transport_charge = base_conv if rec.rate_type in ("transport", "freight", "distance", "volume") else 0.0
        base_rate_val = 0.0 if transport_charge > 0 else base_conv
        fuel_pct = req.fuel_surcharge_override_pct if req.fuel_surcharge_override_pct is not None else float(rec.fuel_surcharge_pct or 0.0)
        fuel_amt = round(base_conv * (fuel_pct / 100.0), 2)

        pickup_amt = _convert_amount(rec.pickup_charge, rec.currency, target_currency) if req.pickup_required else 0.0
        if req.pickup_required and pickup_amt == 0:
            pickup_amt = _addon_charge_from_records(db, tenant_id, rec.carrier_code, "pickup", req.destination, chargeable_weight, target_currency, as_of)

        delivery_amt = _convert_amount(rec.delivery_charge, rec.currency, target_currency) if req.delivery_required else 0.0
        if req.delivery_required and delivery_amt == 0:
            delivery_amt = _addon_charge_from_records(db, tenant_id, rec.carrier_code, "delivery", req.destination, chargeable_weight, target_currency, as_of)

        handling_amt = _convert_amount(rec.handling_charge, rec.currency, target_currency) if req.handling_required else 0.0
        if req.handling_required and handling_amt == 0:
            handling_amt = _addon_charge_from_records(db, tenant_id, rec.carrier_code, "handling", req.destination, chargeable_weight, target_currency, as_of)

        addl_amt = _convert_amount(rec.additional_charges, rec.currency, target_currency) + float(req.extra_surcharge_amount or 0.0)
        if req.additional_services:
            for svc in req.additional_services:
                svc_clean = svc.strip().lower()
                if svc_clean == "commercial":
                    addl_amt += _from_inr(min(chargeable_weight * float(config.commercial_per_kg_inr or 25.0), float(config.commercial_cap_inr or 1500.0)), target_currency)
                elif svc_clean == "food_herbal":
                    addl_amt += _from_inr(float(config.food_herbal_flat_inr or 450.0), target_currency)
                elif svc_clean == "insurance" and req.declared_value > 0:
                    addl_amt += round(req.declared_value * (float(config.insurance_percentage or 1.5) / 100.0), 2)
                else:
                    addl_amt += _addon_charge_from_records(db, tenant_id, rec.carrier_code, "additional_service", req.destination, chargeable_weight, target_currency, as_of)
        addl_amt = round(addl_amt, 2)

        pre_tax = round(base_conv + fuel_amt + pickup_amt + delivery_amt + handling_amt + addl_amt, 2)
        tax_pct = float(rec.tax_pct if rec.tax_pct is not None else gst_pct_default)
        tax_amt = round(pre_tax * (tax_pct / 100.0), 2)
        final_amt = round(pre_tax + tax_amt, 2)

        src_tag = "CONTRACT_RATE" if rec.rate_type in ("contract", "customer_specific") else "PRICING_RATE_RECORD"
        key = (rec.carrier_code, rec.service_type, rec.transport_mode, src_tag, rec.id)
        seen_keys.add((rec.carrier_code, rec.service_type.lower()))
        options.append({
            "rate_record_id": rec.id,
            "carrier_code": rec.carrier_code,
            "carrier_name": rec.carrier_name,
            "service_name": rec.service_type,
            "transport_mode": rec.transport_mode,
            "zone": rec.zone,
            "transit_time": rec.transit_days,  # None if unavailable; never invented
            "rate_source": src_tag,
            "rate_sheet_version": version_map.get(rec.rate_sheet_version_id) if rec.rate_sheet_version_id else None,
            "valid_until": rec.effective_to.isoformat() if rec.effective_to else None,
            "contract_ref": rec.contract_ref,
            "base_rate": base_rate_val if base_rate_val > 0 else base_conv,
            "transportation_charge": transport_charge,
            "fuel_surcharge": fuel_amt,
            "pickup_charge": pickup_amt,
            "delivery_charge": delivery_amt,
            "handling_charge": handling_amt,
            "additional_charges": addl_amt,
            "tax": tax_amt,
            "tax_pct": tax_pct,
            "final_amount": final_amt,
            "currency": target_currency,
        })

    # 2. Also query authoritative DeliveryPartner/PartnerRateSlab/CountryOverride engine
    # (International matrix engine) when destination is not domestic or matches partner zones.
    if dest_clean not in ("india", "in", "bharat"):
        try:
            p_req = PricingRequest(
                origin_country=req.origin or "India",
                destination_country=req.destination,
                destination_postal_code=req.destination_postal_code,
                customer_id=req.customer_id,
                actual_weight=actual_weight,
                length=req.length_cm,
                width=req.width_cm,
                height=req.height_cm,
                category=req.category or "parcel",
                is_commercial=("commercial" in req.additional_services),
                is_food_herbal=("food_herbal" in req.additional_services),
                is_medicine=("medicine" in req.additional_services),
                is_electronics=("electronics" in req.additional_services),
                declared_value=req.declared_value,
                preferred_currency=target_currency,
            )
            p_res = calculate_pricing(p_req, db, tenant_id=tenant_id)
            breakdowns = build_admin_breakdown(p_res, db, tenant_id=tenant_id)
            for idx, opt in enumerate(p_res.options):
                c_code = (opt.carrier_code or opt.courier_code or opt.courier_name or "").upper()
                if wanted_carrier != "ALL" and c_code != wanted_carrier:
                    continue
                if req.service_type and req.service_type.lower() != "all" and req.service_type.lower() not in (opt.service_name or "").lower():
                    continue
                if req.transport_mode and req.transport_mode.lower() not in ("all", "air"):
                    continue
                # Avoid duplicate line if same carrier+service was already overridden via PricingRateRecord
                if (c_code, (opt.service_name or "").lower()) in seen_keys:
                    continue
                pickup_amt = _addon_charge_from_records(db, tenant_id, c_code, "pickup", req.destination, chargeable_weight, target_currency, as_of) if req.pickup_required else 0.0
                delivery_amt = _addon_charge_from_records(db, tenant_id, c_code, "delivery", req.destination, chargeable_weight, target_currency, as_of) if req.delivery_required else 0.0
                handling_amt = _addon_charge_from_records(db, tenant_id, c_code, "handling", req.destination, chargeable_weight, target_currency, as_of) if req.handling_required else 0.0

                base_inr = float(opt.protected_price or opt.base_rate or 0.0)
                fuel_inr = float(opt.fuel_surcharge or 0.0)
                if req.fuel_surcharge_override_pct is not None:
                    fuel_inr = round(base_inr * (req.fuel_surcharge_override_pct / 100.0), 2)
                surcharges_inr = float(opt.surcharges or 0.0)
                gst_inr = float(opt.gst or 0.0)
                total_inr = float(opt.total or (base_inr + fuel_inr + surcharges_inr + gst_inr))

                base_conv = _from_inr(base_inr, target_currency)
                fuel_conv = _from_inr(fuel_inr, target_currency)
                addl_conv = round(_from_inr(surcharges_inr, target_currency) + float(req.extra_surcharge_amount or 0.0), 2)
                tax_conv = _from_inr(gst_inr, target_currency)
                final_conv = round(_from_inr(total_inr, target_currency) + pickup_amt + delivery_amt + handling_amt + float(req.extra_surcharge_amount or 0.0), 2)

                options.append({
                    "rate_record_id": None,
                    "carrier_code": c_code,
                    "carrier_name": opt.courier_name,
                    "service_name": opt.service_name,
                    "transport_mode": "air",
                    "zone": opt.zone,
                    "transit_time": opt.estimated_days or None,
                    "rate_source": "COUNTRY_OVERRIDE" if "Custom Direct" in (opt.service_name or "") else "PARTNER_RATE_CARD",
                    "rate_sheet_version": None,
                    "valid_until": None,
                    "contract_ref": None,
                    "base_rate": base_conv,
                    "transportation_charge": 0.0,
                    "fuel_surcharge": fuel_conv,
                    "pickup_charge": pickup_amt,
                    "delivery_charge": delivery_amt,
                    "handling_charge": handling_amt,
                    "additional_charges": addl_conv,
                    "tax": tax_conv,
                    "tax_pct": gst_pct_default,
                    "final_amount": final_conv,
                    "currency": target_currency,
                    "vendor_wholesale_cost": breakdowns[idx].get("vendor_cost") if idx < len(breakdowns) else None,
                    "margin_pct": breakdowns[idx].get("margin_percentage") if idx < len(breakdowns) else opt.gross_margin_percentage,
                })
        except Exception:
            pass

    options.sort(key=lambda o: o["final_amount"])
    if not options:
        scope_label = f"carrier {wanted_carrier}" if wanted_carrier != "ALL" else "any active carrier"
        missing_rates.append(
            f"No valid active/unexpired tariff available for {scope_label} to '{req.destination}' at {chargeable_weight} kg ({req.service_type or 'any service'})."
        )

    return {
        "status": "ok" if options else "no_valid_rate",
        "origin": req.origin,
        "destination": req.destination,
        "actual_weight_kg": actual_weight,
        "volumetric_weight_kg": volumetric_weight,
        "volume_cbm": volume_cbm,
        "chargeable_weight_kg": chargeable_weight,
        "chargeable_weight_rule": rule,
        "volumetric_divisor": divisor,
        "currency": target_currency,
        "options": options,
        "missing_rates": missing_rates,
    }


# ---------------------------------------------------------------------------
# Part C: Native Spreadsheet Rate Sheet Importer & Versioning
# ---------------------------------------------------------------------------

_FIELD_SYNONYMS = {
    "carrier": ("carrier", "vendor", "partner", "courier", "carrier_code"),
    "origin": ("origin", "from_city", "origin_city", "source", "hub"),
    "destination": ("destination", "country", "dest", "to_city", "destination_country", "lane"),
    "zone": ("zone", "zone_code", "region"),
    "service_type": ("service", "service_type", "service_name", "tier"),
    "transport_mode": ("mode", "transport_mode", "shipping_mode"),
    "rate_type": ("rate_type", "type", "charge_type"),
    "charge_basis": ("basis", "charge_basis", "rate_basis", "unit"),
    "weight_slab": ("weight_slab", "slab", "weight_bracket", "wt_slab"),
    "weight_from": ("weight_from", "from_kg", "min_kg", "min_weight"),
    "weight_to": ("weight_to", "to_kg", "upto_kg", "max_kg", "max_weight"),
    "base_rate": ("base_rate", "base_price", "rate", "freight_rate", "amount", "price"),
    "per_unit_rate": ("per_unit_rate", "per_kg", "rate_per_kg", "per_km", "unit_rate"),
    "min_charge": ("min_charge", "minimum_charge", "min_cost"),
    "fuel_surcharge": ("fuel", "fuel_surcharge", "fsc", "fuel_pct"),
    "pickup_charge": ("pickup", "pickup_charge", "pickup_fee"),
    "delivery_charge": ("delivery", "delivery_charge", "delivery_fee"),
    "handling_charge": ("handling", "handling_charge", "handling_fee"),
    "additional_charges": ("additional", "additional_charges", "surcharge", "other_charges"),
    "currency": ("currency", "curr"),
    "effective_date": ("effective_date", "effective_from", "valid_from", "start_date"),
    "expiry_date": ("expiry_date", "effective_to", "valid_to", "end_date"),
    "transit_days": ("transit", "transit_days", "eta", "delivery_days"),
    "contract_ref": ("contract", "contract_ref", "agreement"),
}


def _read_spreadsheet_rows(content: bytes, filename: str) -> Tuple[List[List[str]], str]:
    ext = os.path.splitext((filename or "").lower())[1].lstrip(".")
    if ext in ("csv", "tsv"):
        delimiter = "\t" if ext == "tsv" else ","
        text = content.decode("utf-8-sig", errors="replace")
        reader = csv.reader(io.StringIO(text), delimiter=delimiter)
        rows = [[str(c or "").strip() for c in r] for r in reader if any(str(c or "").strip() for c in r)]
        return rows, ext
    if ext == "xlsx":
        import openpyxl
        wb = openpyxl.load_workbook(io.BytesIO(content), data_only=True)
        ws = wb.active
        rows = []
        for row in ws.iter_rows(values_only=True):
            str_row = [str(c).strip() if c is not None else "" for c in row]
            if any(str_row):
                rows.append(str_row)
        return rows, "xlsx"
    if ext == "xls":
        try:
            import xlrd  # type: ignore
            book = xlrd.open_workbook(file_contents=content)
            sheet = book.sheet_by_index(0)
            rows = []
            for r in range(sheet.nrows):
                str_row = [str(sheet.cell_value(r, c)).strip() for c in range(sheet.ncols)]
                if any(str_row):
                    rows.append(str_row)
            return rows, "xls"
        except ImportError:
            raise HTTPException(422, "Legacy binary .xls requires xlrd; please save as .xlsx or .csv and re-upload.")
    raise HTTPException(422, f"Unsupported spreadsheet format '.{ext}'. Upload .csv, .tsv, or .xlsx.")


def _suggest_column_mapping(headers: List[str]) -> Dict[str, Optional[int]]:
    mapping: Dict[str, Optional[int]] = {k: None for k in _FIELD_SYNONYMS}
    norm_headers = [re.sub(r"[^a-z0-9]+", "_", h.strip().lower()).strip("_") for h in headers]
    for field, synonyms in _FIELD_SYNONYMS.items():
        for idx, h in enumerate(norm_headers):
            if h in synonyms:
                mapping[field] = idx
                break
        if mapping[field] is None:
            for idx, h in enumerate(norm_headers):
                if any(syn in h for syn in synonyms):
                    mapping[field] = idx
                    break
    return mapping


def preview_rate_sheet_upload(
    db: Session,
    tenant_id: int,
    carrier_code: str,
    file_bytes: bytes,
    filename: str,
) -> Dict[str, Any]:
    rows, file_format = _read_spreadsheet_rows(file_bytes, filename)
    if len(rows) < 2:
        raise HTTPException(422, "Rate sheet must include a header row and at least one data row.")

    headers = rows[0]
    suggested = _suggest_column_mapping(headers)
    token = uuid.uuid4().hex
    _put_import_preview(
        token,
        {
            "tenant_id": tenant_id,
            "carrier_code": carrier_code.strip().upper(),
            "filename": filename,
            "file_format": file_format,
            "rows": rows,
        },
    )
    active_sheet = (
        db.query(RateSheetVersion)
        .filter(
            RateSheetVersion.tenant_id == tenant_id,
            RateSheetVersion.carrier_code == carrier_code.strip().upper(),
            RateSheetVersion.is_active_sheet.is_(True),
        )
        .first()
    )
    return {
        "import_token": token,
        "carrier_code": carrier_code.strip().upper(),
        "filename": filename,
        "file_format": file_format,
        "total_data_rows": len(rows) - 1,
        "headers": headers,
        "suggested_mapping": suggested,
        "sample_rows": rows[1:11],
        "has_existing_active_sheet": active_sheet is not None,
        "existing_active_version": active_sheet.version_number if active_sheet else None,
    }


def _cell(row: List[str], mapping: Dict[str, Optional[int]], field: str) -> str:
    idx = mapping.get(field)
    if idx is None or idx < 0 or idx >= len(row):
        return ""
    return (row[idx] or "").strip()


def commit_rate_sheet_import(
    db: Session,
    tenant_id: int,
    payload: RateSheetCommitPayload,
    actor: User,
) -> Dict[str, Any]:
    cached = _get_import_preview(payload.import_token)
    if not cached or cached.get("tenant_id") != tenant_id:
        raise HTTPException(410, "Rate sheet import preview has expired; please upload the file again.")

    rows: List[List[str]] = cached["rows"]
    data_rows = rows[1:]
    carrier_code = payload.carrier_code.strip().upper()
    partner = db.query(DeliveryPartner).filter(DeliveryPartner.code == carrier_code).first()
    carrier_name = payload.carrier_name or (partner.name if partner else carrier_code)
    policy = get_or_create_automation_policy(db, tenant_id)
    default_currency = payload.currency.strip().upper()
    if default_currency not in SUPPORTED_CURRENCIES:
        raise HTTPException(422, f"Unsupported currency '{default_currency}'.")

    # Preload existing active rates for duplicate & unusual-delta detection
    existing_active = (
        db.query(PricingRateRecord)
        .filter(
            PricingRateRecord.tenant_id == tenant_id,
            PricingRateRecord.carrier_code == carrier_code,
            PricingRateRecord.status == "active",
        )
        .all()
    )
    existing_keys = {
        (
            r.carrier_code,
            (r.origin or "").lower(),
            r.destination.lower(),
            (r.zone or "").lower(),
            r.service_type.lower(),
            r.weight_from_kg,
            r.weight_to_kg,
        ): r
        for r in existing_active
    }

    parsed_valid: List[Dict[str, Any]] = []
    preview_rows: List[Dict[str, Any]] = []
    error_rows: List[Dict[str, Any]] = []
    seen_in_file = set()
    dup_count = 0
    invalid_count = 0
    unusual_count = 0

    for row_num, raw in enumerate(data_rows, start=2):
        row_carrier = (_cell(raw, payload.column_mapping, "carrier") or carrier_code).upper()
        origin = _cell(raw, payload.column_mapping, "origin") or None
        destination = _cell(raw, payload.column_mapping, "destination")
        zone = _cell(raw, payload.column_mapping, "zone") or None
        service_type = _cell(raw, payload.column_mapping, "service_type") or payload.service_type_default
        transport_mode = (_cell(raw, payload.column_mapping, "transport_mode") or payload.transport_mode_default).lower()
        rate_type = (_cell(raw, payload.column_mapping, "rate_type") or payload.rate_type_default).lower()
        if rate_type not in VALID_RATE_TYPES:
            rate_type = payload.rate_type_default

        w_from = _parse_float(_cell(raw, payload.column_mapping, "weight_from"))
        w_to = _parse_float(_cell(raw, payload.column_mapping, "weight_to"))
        slab_raw = _cell(raw, payload.column_mapping, "weight_slab")
        if slab_raw and (w_from is None and w_to is None):
            w_from, w_to = _parse_weight_slab(slab_raw)

        base_rate = _parse_float(_cell(raw, payload.column_mapping, "base_rate"))
        per_unit_rate = _parse_float(_cell(raw, payload.column_mapping, "per_unit_rate")) or 0.0
        min_charge = _parse_float(_cell(raw, payload.column_mapping, "min_charge")) or 0.0
        fuel_pct = _parse_float(_cell(raw, payload.column_mapping, "fuel_surcharge")) or 0.0
        pickup_chg = _parse_float(_cell(raw, payload.column_mapping, "pickup_charge")) or 0.0
        delivery_chg = _parse_float(_cell(raw, payload.column_mapping, "delivery_charge")) or 0.0
        handling_chg = _parse_float(_cell(raw, payload.column_mapping, "handling_charge")) or 0.0
        addl_chg = _parse_float(_cell(raw, payload.column_mapping, "additional_charges")) or 0.0
        row_currency = (_cell(raw, payload.column_mapping, "currency") or default_currency).upper()
        eff_from = _parse_date_value(_cell(raw, payload.column_mapping, "effective_date")) or _normalize_dt(payload.effective_from)
        eff_to = _parse_date_value(_cell(raw, payload.column_mapping, "expiry_date")) or _normalize_dt(payload.effective_to)
        transit_days = _cell(raw, payload.column_mapping, "transit_days") or None
        contract_ref = _cell(raw, payload.column_mapping, "contract_ref") or None
        basis = (_cell(raw, payload.column_mapping, "charge_basis") or ("per_kg" if (per_unit_rate > 0 and (base_rate is None or base_rate == 0)) else "fixed")).lower()
        if basis not in VALID_CHARGE_BASES:
            basis = "fixed"

        reasons: List[str] = []
        if not destination and not zone:
            reasons.append("Missing required destination or zone")
        effective_dest = destination or f"Zone {zone}"
        if (base_rate is None or base_rate < 0) and per_unit_rate <= 0:
            reasons.append("Missing or negative base_rate / per_unit_rate")
        if w_from is not None and w_to is not None and w_from > w_to:
            reasons.append(f"Invalid weight slab: from ({w_from}) > to ({w_to})")
        if eff_from and eff_to and eff_to < eff_from:
            reasons.append("Expiry date is earlier than effective date")
        if row_currency not in SUPPORTED_CURRENCIES:
            reasons.append(f"Unsupported currency '{row_currency}'")

        if reasons:
            invalid_count += 1
            err_msg = "; ".join(reasons)
            error_rows.append({"row_number": row_num, "destination": effective_dest, "zone": zone, "error": err_msg, "raw": raw})
            preview_rows.append({"row_number": row_num, "status": "INVALID", "destination": effective_dest, "zone": zone, "base_rate": base_rate, "per_unit_rate": per_unit_rate, "detail": err_msg})
            continue

        row_key = (
            row_carrier,
            (origin or "").lower(),
            effective_dest.lower(),
            (zone or "").lower(),
            service_type.lower(),
            w_from,
            w_to,
        )
        is_dup = row_key in seen_in_file or row_key in existing_keys
        seen_in_file.add(row_key)

        prev_rec = existing_keys.get(row_key)
        delta_pct = None
        is_unusual = False
        if prev_rec:
            old_v = prev_rec.base_rate if prev_rec.base_rate > 0 else prev_rec.per_unit_rate
            new_v = float(base_rate or 0.0) if (base_rate or 0.0) > 0 else per_unit_rate
            if old_v > 0 and new_v > 0:
                delta_pct = round(((new_v - old_v) / old_v) * 100.0, 2)
                is_unusual = abs(delta_pct) >= policy.unusual_change_threshold_pct
                if is_unusual:
                    unusual_count += 1

        if is_dup:
            dup_count += 1
            if payload.skip_duplicates and policy.block_duplicate_imports:
                error_rows.append({"row_number": row_num, "destination": effective_dest, "zone": zone, "error": "Duplicate rate row (already exists in file or active sheet)", "raw": raw})
                preview_rows.append({"row_number": row_num, "status": "DUPLICATE", "destination": effective_dest, "zone": zone, "base_rate": base_rate or 0.0, "per_unit_rate": per_unit_rate, "delta_pct": delta_pct, "detail": "Skipped duplicate rate"})
                continue

        item = {
            "carrier_code": row_carrier,
            "carrier_name": carrier_name,
            "rate_type": rate_type,
            "service_type": service_type,
            "transport_mode": transport_mode,
            "origin": origin,
            "destination": effective_dest,
            "zone": zone,
            "charge_basis": basis,
            "weight_from_kg": w_from,
            "weight_to_kg": w_to,
            "base_rate": float(base_rate or 0.0),
            "per_unit_rate": per_unit_rate,
            "min_charge": min_charge,
            "fuel_surcharge_pct": fuel_pct,
            "pickup_charge": pickup_chg,
            "delivery_charge": delivery_chg,
            "handling_charge": handling_chg,
            "additional_charges": addl_chg,
            "currency": row_currency,
            "effective_from": eff_from,
            "effective_to": eff_to,
            "transit_days": transit_days,
            "contract_ref": contract_ref,
            "unusual_change_pct": delta_pct,
        }
        parsed_valid.append(item)
        preview_rows.append({
            "row_number": row_num,
            "status": "UNUSUAL_CHANGE" if is_unusual else ("DUPLICATE" if is_dup else "VALID"),
            "destination": effective_dest,
            "zone": zone,
            "service_type": service_type,
            "base_rate": item["base_rate"],
            "per_unit_rate": item["per_unit_rate"],
            "currency": row_currency,
            "delta_pct": delta_pct,
            "detail": f"Rate change {delta_pct:+.1f}% vs active sheet" if is_unusual and delta_pct is not None else "Ready",
        })

    if payload.dry_run:
        return {
            "dry_run": True,
            "carrier_code": carrier_code,
            "filename": cached["filename"],
            "total_rows": len(data_rows),
            "valid_rows": len(parsed_valid),
            "duplicate_rows": dup_count,
            "invalid_rows": invalid_count,
            "unusual_change_rows": unusual_count,
            "preview_rows": preview_rows[:100],
            "error_rows": error_rows,
        }

    if not parsed_valid:
        raise HTTPException(422, f"0 valid rate rows to import ({invalid_count} invalid, {dup_count} duplicate).")

    existing_versions_count = (
        db.query(RateSheetVersion)
        .filter(RateSheetVersion.tenant_id == tenant_id, RateSheetVersion.carrier_code == carrier_code)
        .count()
    )
    active_sheet = (
        db.query(RateSheetVersion)
        .filter(
            RateSheetVersion.tenant_id == tenant_id,
            RateSheetVersion.carrier_code == carrier_code,
            RateSheetVersion.is_active_sheet.is_(True),
        )
        .first()
    )
    requires_approval = bool((active_sheet and policy.require_approval_for_rate_overwrite) or unusual_count > 0 or policy.require_approval_for_new_rates)
    import_status = "pending_approval" if requires_approval else "active"
    is_active_sheet = not requires_approval
    approval_reasons = []
    if active_sheet and policy.require_approval_for_rate_overwrite:
        approval_reasons.append(f"Overwrites active sheet {active_sheet.version_number}")
    if unusual_count > 0:
        approval_reasons.append(f"{unusual_count} unusual rate change(s) >= {policy.unusual_change_threshold_pct}%")

    version = RateSheetVersion(
        tenant_id=tenant_id,
        carrier_code=carrier_code,
        carrier_name=carrier_name,
        version_number=f"v{existing_versions_count + 1}",
        original_filename=cached["filename"],
        file_format=cached["file_format"],
        file_reference=f"upload://{tenant_id}/{carrier_code}/v{existing_versions_count + 1}/{cached['filename']}",
        column_mapping_json=json.dumps(payload.column_mapping),
        total_rows=len(data_rows),
        valid_rows=len(parsed_valid),
        duplicate_rows=dup_count,
        invalid_rows=invalid_count,
        unusual_change_rows=unusual_count,
        error_report_json=json.dumps(error_rows) if error_rows else None,
        import_status=import_status,
        is_active_sheet=is_active_sheet,
        requires_approval=requires_approval,
        approval_reason="; ".join(approval_reasons) if approval_reasons else None,
        approved_by_user_id=actor.id if is_active_sheet else None,
        approved_at=datetime.datetime.utcnow() if is_active_sheet else None,
        currency=default_currency,
        effective_from=_normalize_dt(payload.effective_from),
        effective_to=_normalize_dt(payload.effective_to),
        imported_by_user_id=actor.id,
    )
    db.add(version)
    db.flush()

    row_status = "active" if is_active_sheet else "pending_approval"
    row_approval = "approved" if is_active_sheet else "pending_approval"
    for item in parsed_valid:
        db.add(PricingRateRecord(
            tenant_id=tenant_id,
            carrier_code=item["carrier_code"],
            carrier_name=item["carrier_name"],
            rate_type=item["rate_type"],
            service_type=item["service_type"],
            transport_mode=item["transport_mode"],
            origin=item["origin"],
            destination=item["destination"],
            zone=item["zone"],
            charge_basis=item["charge_basis"],
            weight_from_kg=item["weight_from_kg"],
            weight_to_kg=item["weight_to_kg"],
            base_rate=item["base_rate"],
            per_unit_rate=item["per_unit_rate"],
            min_charge=item["min_charge"],
            fuel_surcharge_pct=item["fuel_surcharge_pct"],
            pickup_charge=item["pickup_charge"],
            delivery_charge=item["delivery_charge"],
            handling_charge=item["handling_charge"],
            additional_charges=item["additional_charges"],
            currency=item["currency"],
            effective_from=item["effective_from"],
            effective_to=item["effective_to"],
            transit_days=item["transit_days"],
            contract_ref=item["contract_ref"],
            status=row_status,
            approval_status=row_approval,
            approved_by_user_id=actor.id if is_active_sheet else None,
            approved_at=datetime.datetime.utcnow() if is_active_sheet else None,
            unusual_change_pct=item["unusual_change_pct"],
            rate_sheet_version_id=version.id,
            source=f"{cached['filename']} ({version.version_number})",
            created_by_user_id=actor.id,
        ))

    if requires_approval:
        _ensure_alert(
            db,
            tenant_id=tenant_id,
            alert_type="rate_approval_pending",
            severity="high",
            carrier_code=carrier_code,
            rate_sheet_version_id=version.id,
            title=f"Rate Sheet {version.version_number} Pending Approval ({carrier_code})",
            message="; ".join(approval_reasons) or f"Imported {len(parsed_valid)} rows from {cached['filename']}.",
        )

    audit_service.record(
        db,
        action="rate_sheet.import",
        actor=actor,
        entity_type="rate_sheet_version",
        entity_id=version.id,
        new_value={
            "carrier_code": carrier_code,
            "version_number": version.version_number,
            "filename": cached["filename"],
            "valid_rows": len(parsed_valid),
            "duplicate_rows": dup_count,
            "invalid_rows": invalid_count,
            "import_status": import_status,
        },
    )
    db.commit()
    db.refresh(version)
    return {
        "dry_run": False,
        "version": serialize_rate_sheet_version(version),
        "total_rows": len(data_rows),
        "valid_rows": len(parsed_valid),
        "duplicate_rows": dup_count,
        "invalid_rows": invalid_count,
        "unusual_change_rows": unusual_count,
        "import_status": import_status,
        "requires_approval": requires_approval,
        "preview_rows": preview_rows[:100],
        "error_rows": error_rows,
    }


def serialize_rate_sheet_version(v: RateSheetVersion) -> Dict[str, Any]:
    return {
        "id": v.id,
        "tenant_id": v.tenant_id,
        "carrier_code": v.carrier_code,
        "carrier_name": v.carrier_name,
        "version_number": v.version_number,
        "original_filename": v.original_filename,
        "file_format": v.file_format,
        "file_reference": v.file_reference,
        "total_rows": v.total_rows,
        "valid_rows": v.valid_rows,
        "duplicate_rows": v.duplicate_rows,
        "invalid_rows": v.invalid_rows,
        "unusual_change_rows": v.unusual_change_rows,
        "import_status": v.import_status,
        "is_active_sheet": v.is_active_sheet,
        "requires_approval": v.requires_approval,
        "approval_reason": v.approval_reason,
        "approved_by_user_id": v.approved_by_user_id,
        "approved_at": v.approved_at.isoformat() if v.approved_at else None,
        "currency": v.currency,
        "effective_from": v.effective_from.isoformat() if v.effective_from else None,
        "effective_to": v.effective_to.isoformat() if v.effective_to else None,
        "imported_by_user_id": v.imported_by_user_id,
        "imported_at": v.imported_at.isoformat() if v.imported_at else None,
        "has_error_report": bool(v.error_report_json),
    }


def list_rate_sheet_versions(db: Session, tenant_id: int, carrier_code: Optional[str] = None) -> List[Dict[str, Any]]:
    q = db.query(RateSheetVersion).filter(RateSheetVersion.tenant_id == tenant_id)
    if carrier_code and carrier_code.upper() != "ALL":
        q = q.filter(RateSheetVersion.carrier_code == carrier_code.strip().upper())
    rows = q.order_by(RateSheetVersion.imported_at.desc(), RateSheetVersion.id.desc()).all()
    return [serialize_rate_sheet_version(v) for v in rows]


def approve_or_reject_rate_sheet_version(
    db: Session,
    tenant_id: int,
    version_id: int,
    action: str,
    reason: Optional[str],
    actor: User,
) -> RateSheetVersion:
    if (actor.role or "").lower() not in APPROVER_ROLES:
        raise HTTPException(403, "Only superadmin, admin, or finance can approve or reject rate sheets.")
    version = db.query(RateSheetVersion).filter(RateSheetVersion.id == version_id, RateSheetVersion.tenant_id == tenant_id).first()
    if not version:
        raise HTTPException(404, "Rate sheet version not found.")

    old = {"import_status": version.import_status, "is_active_sheet": version.is_active_sheet}
    now = datetime.datetime.utcnow()
    if action == "approve":
        # Supersede prior active sheets for this carrier and archive their rates
        prior_sheets = (
            db.query(RateSheetVersion)
            .filter(
                RateSheetVersion.tenant_id == tenant_id,
                RateSheetVersion.carrier_code == version.carrier_code,
                RateSheetVersion.id != version.id,
                RateSheetVersion.is_active_sheet.is_(True),
            )
            .all()
        )
        prior_ids = [s.id for s in prior_sheets]
        for ps in prior_sheets:
            ps.is_active_sheet = False
            ps.import_status = "superseded"
        if prior_ids:
            for old_rate in db.query(PricingRateRecord).filter(
                PricingRateRecord.tenant_id == tenant_id,
                PricingRateRecord.rate_sheet_version_id.in_(prior_ids),
                PricingRateRecord.status == "active",
            ).all():
                old_rate.status = "archived"

        version.import_status = "active"
        version.is_active_sheet = True
        version.requires_approval = False
        version.approved_by_user_id = actor.id
        version.approved_at = now

        for rec in db.query(PricingRateRecord).filter(
            PricingRateRecord.tenant_id == tenant_id,
            PricingRateRecord.rate_sheet_version_id == version.id,
        ).all():
            rec.status = "active"
            rec.approval_status = "approved"
            rec.approved_by_user_id = actor.id
            rec.approved_at = now
    else:
        version.import_status = "rejected"
        version.is_active_sheet = False
        version.rejected_by_user_id = actor.id
        version.rejected_at = now
        version.rejection_reason = reason
        for rec in db.query(PricingRateRecord).filter(
            PricingRateRecord.tenant_id == tenant_id,
            PricingRateRecord.rate_sheet_version_id == version.id,
        ).all():
            rec.status = "rejected"
            rec.approval_status = "rejected"

    for alert in db.query(PricingAutomationAlert).filter(
        PricingAutomationAlert.tenant_id == tenant_id,
        PricingAutomationAlert.rate_sheet_version_id == version.id,
        PricingAutomationAlert.is_resolved.is_(False),
    ).all():
        alert.is_resolved = True
        alert.resolved_by_user_id = actor.id
        alert.resolved_at = now

    audit_service.record(
        db,
        action=f"rate_sheet.{action}",
        actor=actor,
        entity_type="rate_sheet_version",
        entity_id=version.id,
        old_value=old,
        new_value={"import_status": version.import_status, "is_active_sheet": version.is_active_sheet, "reason": reason},
    )
    db.commit()
    db.refresh(version)
    return version


def build_version_error_csv(db: Session, tenant_id: int, version_id: int) -> str:
    version = db.query(RateSheetVersion).filter(RateSheetVersion.id == version_id, RateSheetVersion.tenant_id == tenant_id).first()
    if not version:
        raise HTTPException(404, "Rate sheet version not found.")
    errors = _safe_json_loads(version.error_report_json, []) or []
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["row_number", "destination", "zone", "error", "raw_row"])
    for err in errors:
        writer.writerow([
            err.get("row_number", ""),
            err.get("destination", ""),
            err.get("zone", ""),
            err.get("error", ""),
            json.dumps(err.get("raw", [])),
        ])
    return buf.getvalue()


# ---------------------------------------------------------------------------
# Part D: Pricing Automation & Governance Alerts
# ---------------------------------------------------------------------------

def _ensure_alert(
    db: Session,
    *,
    tenant_id: int,
    alert_type: str,
    severity: str,
    title: str,
    message: str,
    carrier_code: Optional[str] = None,
    rate_record_id: Optional[int] = None,
    rate_sheet_version_id: Optional[int] = None,
) -> Optional[PricingAutomationAlert]:
    existing = db.query(PricingAutomationAlert).filter(
        PricingAutomationAlert.tenant_id == tenant_id,
        PricingAutomationAlert.alert_type == alert_type,
        PricingAutomationAlert.is_resolved.is_(False),
        PricingAutomationAlert.rate_record_id == rate_record_id,
        PricingAutomationAlert.rate_sheet_version_id == rate_sheet_version_id,
        PricingAutomationAlert.title == title,
    ).first()
    if existing:
        return None
    alert = PricingAutomationAlert(
        tenant_id=tenant_id,
        alert_type=alert_type,
        severity=severity,
        carrier_code=carrier_code,
        rate_record_id=rate_record_id,
        rate_sheet_version_id=rate_sheet_version_id,
        title=title,
        message=message,
    )
    db.add(alert)
    return alert


def run_pricing_automation_scan(db: Session, tenant_id: int, actor: Optional[User] = None) -> Dict[str, Any]:
    policy = get_or_create_automation_policy(db, tenant_id)
    now = datetime.datetime.utcnow()
    expiry_cutoff = now + datetime.timedelta(days=policy.expiry_reminder_days)
    renewal_cutoff = now + datetime.timedelta(days=policy.renewal_alert_days)
    created = 0

    expired_count = _expire_elapsed_rates(db, tenant_id) if policy.auto_expire_elapsed_rates else 0

    active_rates = (
        db.query(PricingRateRecord)
        .filter(PricingRateRecord.tenant_id == tenant_id, PricingRateRecord.status == "active")
        .all()
    )
    for rec in active_rates:
        if rec.effective_to and now <= rec.effective_to <= expiry_cutoff:
            days_left = max(0, (rec.effective_to - now).days)
            if _ensure_alert(
                db,
                tenant_id=tenant_id,
                alert_type="rate_expiry",
                severity="high" if days_left <= 3 else "medium",
                carrier_code=rec.carrier_code,
                rate_record_id=rec.id,
                title=f"Rate Expiring Soon: {rec.carrier_code} -> {rec.destination}",
                message=f"Rate #{rec.id} ({rec.service_type}) expires in {days_left} day(s) on {rec.effective_to.date().isoformat()}.",
            ):
                created += 1

    active_sheets = (
        db.query(RateSheetVersion)
        .filter(RateSheetVersion.tenant_id == tenant_id, RateSheetVersion.is_active_sheet.is_(True))
        .all()
    )
    for sheet in active_sheets:
        if sheet.effective_to and now <= sheet.effective_to <= renewal_cutoff:
            days_left = max(0, (sheet.effective_to - now).days)
            if _ensure_alert(
                db,
                tenant_id=tenant_id,
                alert_type="renewal_upcoming",
                severity="medium",
                carrier_code=sheet.carrier_code,
                rate_sheet_version_id=sheet.id,
                title=f"Rate Sheet Renewal Due: {sheet.carrier_code} {sheet.version_number}",
                message=f"{sheet.original_filename} expires in {days_left} day(s); prepare updated tariff.",
            ):
                created += 1

    pending_sheets = (
        db.query(RateSheetVersion)
        .filter(RateSheetVersion.tenant_id == tenant_id, RateSheetVersion.import_status == "pending_approval")
        .all()
    )
    for sheet in pending_sheets:
        if _ensure_alert(
            db,
            tenant_id=tenant_id,
            alert_type="rate_approval_pending",
            severity="high",
            carrier_code=sheet.carrier_code,
            rate_sheet_version_id=sheet.id,
            title=f"Pending Sheet Approval: {sheet.carrier_code} {sheet.version_number}",
            message=sheet.approval_reason or "New imported rate sheet awaiting finance/admin approval.",
        ):
            created += 1

    if actor:
        audit_service.record(
            db,
            action="pricing_automation.scan",
            actor=actor,
            entity_type="pricing_automation_policy",
            entity_id=policy.id,
            new_value={"expired_count": expired_count, "alerts_created": created},
        )
    db.commit()
    return {
        "expired_rates_marked": expired_count,
        "alerts_created": created,
        "scanned_at": now.isoformat(),
    }


def list_automation_alerts(db: Session, tenant_id: int, include_resolved: bool = False) -> List[Dict[str, Any]]:
    q = db.query(PricingAutomationAlert).filter(PricingAutomationAlert.tenant_id == tenant_id)
    if not include_resolved:
        q = q.filter(PricingAutomationAlert.is_resolved.is_(False))
    rows = q.order_by(PricingAutomationAlert.created_at.desc(), PricingAutomationAlert.id.desc()).all()
    return [
        {
            "id": a.id,
            "alert_type": a.alert_type,
            "severity": a.severity,
            "carrier_code": a.carrier_code,
            "rate_record_id": a.rate_record_id,
            "rate_sheet_version_id": a.rate_sheet_version_id,
            "title": a.title,
            "message": a.message,
            "is_resolved": a.is_resolved,
            "created_at": a.created_at.isoformat() if a.created_at else None,
        }
        for a in rows
    ]


def resolve_automation_alert(db: Session, tenant_id: int, alert_id: int, actor: User) -> PricingAutomationAlert:
    alert = db.query(PricingAutomationAlert).filter(PricingAutomationAlert.id == alert_id, PricingAutomationAlert.tenant_id == tenant_id).first()
    if not alert:
        raise HTTPException(404, "Alert not found.")
    alert.is_resolved = True
    alert.resolved_by_user_id = actor.id
    alert.resolved_at = datetime.datetime.utcnow()
    audit_service.record(
        db,
        action="pricing_automation_alert.resolve",
        actor=actor,
        entity_type="pricing_automation_alert",
        entity_id=alert.id,
    )
    db.commit()
    db.refresh(alert)
    return alert


# ---------------------------------------------------------------------------
# Part E: Quotation Authoritative Lookup Helper
# ---------------------------------------------------------------------------

def lookup_authoritative_pricing_for_quote(
    db: Session,
    tenant_id: int,
    *,
    origin: Optional[str] = None,
    destination: str,
    actual_weight: float,
    length: float = 10.0,
    width: float = 10.0,
    height: float = 10.0,
    currency: str = "INR",
    courier_name: Optional[str] = None,
    service_type: Optional[str] = None,
    pickup_required: bool = False,
    delivery_required: bool = False,
    distance_km: Optional[float] = None,
    customer_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Retrieve valid, non-expired Pricing Console rates & international carrier tariffs
    with transparent provenance and breakdown for Quotations & Quote Generation Agent."""
    req = ConsoleRateCalculatorRequest(
        origin=origin,
        destination=destination,
        distance_km=distance_km,
        carrier_code=courier_name.strip().upper() if courier_name else "ALL",
        service_type=service_type,
        shipment_weight_kg=max(0.1, float(actual_weight or 0.5)),
        length_cm=length or 10.0,
        width_cm=width or 10.0,
        height_cm=height or 10.0,
        pickup_required=pickup_required,
        delivery_required=delivery_required,
        currency=currency or "INR",
        customer_id=customer_id,
    )
    return calculate_console_rate(db, tenant_id, req)
