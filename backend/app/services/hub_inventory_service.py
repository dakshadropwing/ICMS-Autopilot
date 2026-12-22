"""Physical In-Hub Inventory, Custody Scan, Cycle-Count Reconciliation & Bag Persistence Service.

Enforces Architecture Principle #4 & #5:
- A Shipment row assigned to hub_id is NOT treated as physical parcel custody on its own.
- Physical presence in a hub requires a scan/inward custody record (`HubInventoryRecord`)
  backed by immutable `HubInventoryScan` events.
"""

from __future__ import annotations

import datetime
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from sqlalchemy import and_, case, exists, func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.hub_observability import incr_hub_counter, log_hub_event

from app.models.cash import Exception_
from app.models.hub import Hub
from app.models.hub_operations import HubBag, HubInventoryRecord, HubInventoryScan
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.user import User
from app.services import audit_service
from app.services.release_service import evaluate_release_gate

ACTIVE_IN_HUB_STATES = ("in_hub", "bagged", "staged_dispatch", "damaged")
VALID_SCAN_TYPES = (
    "inward",
    "putaway",
    "cycle_count",
    "bag_seal",
    "dispatch",
    "damage",
    "missing",
)
VALID_CONDITION_STATUSES = ("good", "damaged", "tampered", "missing")


def _resolve_shipment_by_code(
    db: Session,
    *,
    tenant_id: int,
    code: str,
) -> Optional[Shipment]:
    needle = (code or "").strip()
    if not needle:
        return None
    return (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            or_(
                func.upper(Shipment.awb_number) == needle.upper(),
                func.upper(Shipment.booking_number) == needle.upper(),
                func.upper(Shipment.carrier_awb) == needle.upper(),
            ),
        )
        .first()
    )


def record_inward_custody(
    db: Session,
    *,
    tenant_id: int,
    hub_id: int,
    shipment: Shipment,
    scanner: User,
    bin_location: Optional[str] = None,
    bay_code: Optional[str] = None,
    notes: Optional[str] = None,
    scan_type: str = "inward",
    commit: bool = False,
) -> HubInventoryRecord:
    """Create or refresh physical hub custody on verified inward handover / arrival scan."""
    now = datetime.datetime.utcnow()
    savepoint = db.begin_nested()
    rec = (
        db.query(HubInventoryRecord)
        .filter(HubInventoryRecord.shipment_id == shipment.id)
        .first()
    )
    if rec is None:
        rec = HubInventoryRecord(
            tenant_id=tenant_id,
            hub_id=hub_id,
            shipment_id=shipment.id,
            custody_state="in_hub",
            bin_location=bin_location,
            bay_code=bay_code,
            condition_status="good",
            arrived_at=now,
            last_scanned_at=now,
            last_scanned_by_id=scanner.id,
            created_at=now,
            updated_at=now,
        )
        db.add(rec)
        try:
            db.flush()
            savepoint.commit()
        except IntegrityError:
            # Concurrent scan inserted the HubInventoryRecord first; update existing row cleanly.
            savepoint.rollback()
            rec = (
                db.query(HubInventoryRecord)
                .filter(HubInventoryRecord.shipment_id == shipment.id)
                .first()
            )
            if rec is None:
                raise
            rec.hub_id = hub_id
            rec.custody_state = "in_hub"
            if bin_location is not None:
                rec.bin_location = bin_location
            if bay_code is not None:
                rec.bay_code = bay_code
            rec.last_scanned_at = now
            rec.last_scanned_by_id = scanner.id
            rec.updated_at = now
    else:
        savepoint.commit()
        if rec.hub_id != hub_id:
            rec.arrived_at = now
            rec.bag_id = None
        rec.hub_id = hub_id
        rec.custody_state = "in_hub"
        if bin_location is not None:
            rec.bin_location = bin_location
        if bay_code is not None:
            rec.bay_code = bay_code
        if rec.condition_status == "missing":
            rec.condition_status = "good"
        rec.last_scanned_at = now
        rec.last_scanned_by_id = scanner.id
        rec.updated_at = now

    db.add(
        HubInventoryScan(
            tenant_id=tenant_id,
            hub_id=hub_id,
            shipment_id=shipment.id,
            scan_type=scan_type,
            bin_location=bin_location or rec.bin_location,
            scanner_id=scanner.id,
            notes=notes,
            scanned_at=now,
        )
    )
    if commit:
        db.commit()
        db.refresh(rec)
    return rec


def scan_inventory_parcel(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    actor: User,
    code: str,
    scan_type: str = "putaway",
    bin_location: Optional[str] = None,
    bay_code: Optional[str] = None,
    condition_status: Optional[str] = None,
    condition_notes: Optional[str] = None,
    reject_duplicate_inward: bool = False,
) -> Dict[str, Any]:
    s_type = (scan_type or "putaway").strip().lower()
    if s_type not in VALID_SCAN_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid scan_type '{scan_type}'. Allowed: {', '.join(VALID_SCAN_TYPES)}.",
        )

    cond = (condition_status or "").strip().lower() or None
    if cond and cond not in VALID_CONDITION_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid condition_status '{condition_status}'. Allowed: {', '.join(VALID_CONDITION_STATUSES)}.",
        )
    if s_type in ("damage", "missing") and not cond:
        cond = "damaged" if s_type == "damage" else "missing"

    shipment = _resolve_shipment_by_code(db, tenant_id=tenant_id, code=code)
    if not shipment:
        raise HTTPException(
            status_code=404, detail=f"Shipment '{code}' not found in this tenant."
        )
    if shipment.hub_id is not None and shipment.hub_id != hub.id:
        raise HTTPException(
            status_code=409,
            detail=f"Shipment {shipment.booking_number} is currently attributed to Hub #{shipment.hub_id}, not '{hub.name}'.",
        )
    ship_status_low = (shipment.status or "").lower()
    if ship_status_low in ("delivered", "cancelled", "return_to_origin"):
        raise HTTPException(
            status_code=409,
            detail=f"Shipment {shipment.booking_number} is in terminal status '{shipment.status}' and cannot be scanned into hub inventory.",
        )
    if s_type in ("inward", "putaway", "bag_seal", "dispatch_stage") and ship_status_low in (
        "dispatched",
        "in_transit",
        "out_for_delivery",
    ):
        raise HTTPException(
            status_code=409,
            detail=f"Shipment {shipment.booking_number} is currently '{shipment.status}' outside active hub floor custody.",
        )

    now = datetime.datetime.utcnow()
    rec = (
        db.query(HubInventoryRecord)
        .filter(HubInventoryRecord.shipment_id == shipment.id)
        .first()
    )
    duplicate_detected = False
    if rec is None:
        rec = record_inward_custody(
            db,
            tenant_id=tenant_id,
            hub_id=hub.id,
            shipment=shipment,
            scanner=actor,
            bin_location=bin_location,
            bay_code=bay_code,
            notes=condition_notes,
            scan_type=s_type,
            commit=False,
        )
        if shipment.hub_id is None:
            shipment.hub_id = hub.id
    else:
        if rec.hub_id != hub.id:
            raise HTTPException(
                status_code=409,
                detail=f"Physical custody for {shipment.booking_number} is held at Hub #{rec.hub_id}. Transfer via inter-hub handover first.",
            )
        if s_type in ("inward", "putaway", "bag_seal", "dispatch_stage") and rec.custody_state in (
            "released",
            "in_transit_inter_hub",
        ):
            raise HTTPException(
                status_code=409,
                detail=f"Shipment {shipment.booking_number} has custody state '{rec.custody_state}' and cannot be re-inducted without an authorized handover/return.",
            )
        if s_type == "inward" and rec.custody_state == "in_hub" and cond is None:
            duplicate_detected = True
            incr_hub_counter(tenant_id, "duplicate_scans", 1)
            if reject_duplicate_inward:
                log_hub_event(
                    "hub.inventory.scan",
                    tenant_id=tenant_id,
                    hub_id=hub.id,
                    actor_id=getattr(actor, "id", None),
                    result="conflict",
                    level="warning",
                    details={"scan_type": s_type, "shipment_id": shipment.id, "duplicate_scan": True},
                )
                raise HTTPException(
                    status_code=409,
                    detail=f"Duplicate active inward scan detected for {shipment.booking_number} at '{hub.name}'.",
                )
        if bin_location is not None:
            rec.bin_location = bin_location.strip() or None
        if bay_code is not None:
            rec.bay_code = bay_code.strip() or None
        rec.last_scanned_at = now
        rec.last_scanned_by_id = actor.id
        rec.updated_at = now
        db.add(
            HubInventoryScan(
                tenant_id=tenant_id,
                hub_id=hub.id,
                shipment_id=shipment.id,
                scan_type=s_type,
                bin_location=rec.bin_location,
                scanner_id=actor.id,
                notes=condition_notes,
                scanned_at=now,
            )
        )

    if cond:
        rec.condition_status = cond
        if condition_notes:
            rec.condition_notes = condition_notes.strip()
        if cond in ("damaged", "tampered"):
            rec.custody_state = "damaged"
        elif cond == "missing":
            rec.custody_state = "missing"
        elif rec.custody_state in ("damaged", "missing"):
            rec.custody_state = "bagged" if rec.bag_id else "in_hub"

        if cond in ("damaged", "tampered", "missing"):
            exc_type = "parcel_missing" if cond == "missing" else "parcel_damaged"
            existing_exc = (
                db.query(Exception_)
                .filter(
                    Exception_.shipment_id == shipment.id,
                    Exception_.exception_type == exc_type,
                    Exception_.status == "open",
                )
                .first()
            )
            if not existing_exc:
                db.add(
                    Exception_(
                        exception_type=exc_type,
                        severity="high",
                        shipment_id=shipment.id,
                        title=f"Hub {cond.title()} Alert: {shipment.booking_number}",
                        detail=condition_notes
                        or f"Parcel marked '{cond}' during {s_type} scan at {hub.name}.",
                    )
                )
                db.flush()
                evaluate_release_gate(db, shipment)
            db.add(
                TrackingEvent(
                    shipment_id=shipment.id,
                    status=shipment.status,
                    title=f"Hub Exception: Parcel {cond.title()}",
                    source="Hub Inventory",
                    location=f"{hub.name} ({hub.code or 'HUB'})",
                    description=condition_notes
                    or f"Custody flagged as {cond} during {s_type} scan.",
                    timestamp=now,
                )
            )
            audit_service.record(
                db,
                action=f"hub.inventory.{cond}",
                actor=actor,
                entity_type="shipment",
                entity_id=shipment.id,
                new_value={
                    "hub_id": hub.id,
                    "custody_state": rec.custody_state,
                    "condition_status": cond,
                },
                reason=condition_notes,
                tenant_id=tenant_id,
            )

    db.commit()
    db.refresh(rec)
    out = _serialize_inventory_item(rec, shipment, now=now)
    out["duplicate_scan"] = duplicate_detected
    log_hub_event(
        "hub.inventory.scan",
        tenant_id=tenant_id,
        hub_id=hub.id,
        actor_id=getattr(actor, "id", None),
        details={
            "scan_type": s_type,
            "shipment_id": shipment.id,
            "booking_number": shipment.booking_number,
            "condition_status": rec.condition_status,
            "duplicate_scan": duplicate_detected,
        },
    )
    return out


def record_inventory_scan(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    actor: User,
    code: str,
    scan_type: str = "putaway",
    bin_location: Optional[str] = None,
    bay_code: Optional[str] = None,
    condition_status: Optional[str] = None,
    condition_notes: Optional[str] = None,
    reject_duplicate_inward: bool = False,
) -> Dict[str, Any]:
    """Record a physical hub inventory scan with duplicate inward detection & custody update."""
    return scan_inventory_parcel(
        db,
        tenant_id=tenant_id,
        hub=hub,
        actor=actor,
        code=code,
        scan_type=scan_type,
        bin_location=bin_location,
        bay_code=bay_code,
        condition_status=condition_status,
        condition_notes=condition_notes,
        reject_duplicate_inward=reject_duplicate_inward,
    )


def get_hub_inventory(
    db: Session,
    *,
    tenant_id: int,
    hub_id: int,
    custody_state: Optional[str] = None,
    condition_status: Optional[str] = None,
) -> Dict[str, Any]:
    """List verified physical inventory for a hub with optional custody/condition filtering."""
    data = list_hub_inventory(db, tenant_id=tenant_id, hub_id=hub_id)
    items = data["items"]
    if custody_state and custody_state.strip():
        cs = custody_state.strip().lower()
        items = [it for it in items if (it.get("custody_state") or "").lower() == cs]
    if condition_status and condition_status.strip():
        cd = condition_status.strip().lower()
        items = [it for it in items if (it.get("condition_status") or "").lower() == cd]
    data["items"] = items
    return data


def get_inventory_details(
    db: Session,
    *,
    tenant_id: int,
    hub_id: int,
    shipment_id: int,
) -> Dict[str, Any]:
    """Return full physical custody state and immutable scan history for a shipment in this hub."""
    row = (
        db.query(HubInventoryRecord, Shipment)
        .join(Shipment, HubInventoryRecord.shipment_id == Shipment.id)
        .filter(
            HubInventoryRecord.tenant_id == tenant_id,
            HubInventoryRecord.hub_id == hub_id,
            HubInventoryRecord.shipment_id == shipment_id,
        )
        .first()
    )
    if not row:
        raise HTTPException(
            status_code=404, detail="Inventory custody record not found in this hub."
        )
    rec, shipment = row
    scans = (
        db.query(HubInventoryScan)
        .filter(
            HubInventoryScan.tenant_id == tenant_id,
            HubInventoryScan.hub_id == hub_id,
            HubInventoryScan.shipment_id == shipment_id,
        )
        .order_by(HubInventoryScan.scanned_at.asc())
        .all()
    )
    now = datetime.datetime.utcnow()
    item = _serialize_inventory_item(rec, shipment, now=now)
    item["scan_history"] = [
        {
            "id": sc.id,
            "scan_type": sc.scan_type,
            "bin_location": sc.bin_location,
            "scanner_id": sc.scanner_id,
            "notes": sc.notes,
            "scanned_at": sc.scanned_at,
        }
        for sc in scans
    ]
    return item


def record_inventory_exception(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    actor: User,
    shipment_id: int,
    condition_status: str,
    notes: Optional[str] = None,
) -> Dict[str, Any]:
    """Flag a physical parcel as damaged/tampered/missing with Exception_ + ReleaseGate hold."""
    cond = (condition_status or "").strip().lower()
    if cond not in ("damaged", "tampered", "missing"):
        raise HTTPException(
            status_code=400,
            detail="condition_status must be 'damaged', 'tampered', or 'missing'.",
        )
    shipment = (
        db.query(Shipment)
        .filter(Shipment.id == shipment_id, Shipment.tenant_id == tenant_id)
        .first()
    )
    if not shipment:
        raise HTTPException(
            status_code=404, detail="Shipment not found in this tenant."
        )
    return scan_inventory_parcel(
        db,
        tenant_id=tenant_id,
        hub=hub,
        actor=actor,
        code=shipment.awb_number or shipment.booking_number,
        scan_type="missing" if cond == "missing" else "damage",
        condition_status=cond,
        condition_notes=notes,
    )


def get_inventory_aging_report(
    db: Session,
    *,
    tenant_id: int,
    hub_id: int,
) -> Dict[str, Any]:
    """Return inventory aging breakdown (<24h, 24-48h, >48h) backed by scan timestamps."""
    inv_summary = list_hub_inventory(db, tenant_id=tenant_id, hub_id=hub_id, limit=1)
    aged_over_48 = list_hub_inventory(
        db, tenant_id=tenant_id, hub_id=hub_id, min_age_hours=48.0, limit=200
    )["items"]
    return {
        "hub_id": hub_id,
        "total_items": inv_summary["total_items"],
        "aging_summary": inv_summary["aging_summary"],
        "over_48h_items": aged_over_48,
    }


def _serialize_inventory_item(
    rec: HubInventoryRecord, shipment: Shipment, *, now: datetime.datetime
) -> Dict[str, Any]:
    age_hours = (
        round(max(0.0, (now - rec.arrived_at).total_seconds() / 3600.0), 1)
        if rec.arrived_at
        else 0.0
    )
    if age_hours >= 48:
        age_bucket = "over_48h"
    elif age_hours >= 24:
        age_bucket = "24_to_48h"
    else:
        age_bucket = "under_24h"
    return {
        "id": rec.id,
        "hub_id": rec.hub_id,
        "shipment_id": rec.shipment_id,
        "booking_number": shipment.booking_number,
        "awb_number": shipment.awb_number,
        "shipment_status": shipment.status,
        "receiver_country": shipment.receiver_country,
        "courier_name": shipment.courier_name,
        "chargeable_weight": float(
            shipment.chargeable_weight or shipment.actual_weight or 0.0
        ),
        "custody_state": rec.custody_state,
        "bin_location": rec.bin_location,
        "bay_code": rec.bay_code,
        "bag_id": rec.bag_id,
        "condition_status": rec.condition_status,
        "condition_notes": rec.condition_notes,
        "arrived_at": rec.arrived_at,
        "last_scanned_at": rec.last_scanned_at,
        "age_hours": age_hours,
        "age_bucket": age_bucket,
    }


def list_hub_inventory(
    db: Session,
    *,
    tenant_id: int,
    hub_id: int,
    custody_state: Optional[str] = None,
    condition_status: Optional[str] = None,
    bin_location: Optional[str] = None,
    min_age_hours: Optional[float] = None,
    search: Optional[str] = None,
    skip: int = 0,
    limit: Optional[int] = 200,
) -> Dict[str, Any]:
    now = datetime.datetime.utcnow()
    cutoff_24h = now - datetime.timedelta(hours=24)
    cutoff_48h = now - datetime.timedelta(hours=48)

    base_q = (
        db.query(HubInventoryRecord, Shipment)
        .join(Shipment, HubInventoryRecord.shipment_id == Shipment.id)
        .filter(
            HubInventoryRecord.tenant_id == tenant_id,
            HubInventoryRecord.hub_id == hub_id,
        )
    )
    if custody_state:
        base_q = base_q.filter(
            HubInventoryRecord.custody_state == custody_state.strip().lower()
        )
    else:
        base_q = base_q.filter(HubInventoryRecord.custody_state != "released")
    if condition_status:
        base_q = base_q.filter(
            HubInventoryRecord.condition_status == condition_status.strip().lower()
        )
    if bin_location:
        base_q = base_q.filter(
            func.upper(HubInventoryRecord.bin_location) == bin_location.strip().upper()
        )
    if min_age_hours is not None:
        cutoff_min = now - datetime.timedelta(hours=float(min_age_hours))
        base_q = base_q.filter(HubInventoryRecord.arrived_at <= cutoff_min)
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        base_q = base_q.filter(
            or_(
                Shipment.booking_number.ilike(pattern),
                Shipment.awb_number.ilike(pattern),
                HubInventoryRecord.bin_location.ilike(pattern),
            )
        )

    agg_row = (
        base_q.with_entities(
            func.count(HubInventoryRecord.id),
            func.sum(
                case(
                    (
                        HubInventoryRecord.condition_status.in_(
                            ("damaged", "tampered")
                        ),
                        1,
                    ),
                    else_=0,
                )
            ),
            func.sum(
                case(
                    (HubInventoryRecord.condition_status == "missing", 1),
                    else_=0,
                )
            ),
            func.sum(
                case(
                    (HubInventoryRecord.arrived_at <= cutoff_48h, 1),
                    else_=0,
                )
            ),
            func.sum(
                case(
                    (
                        and_(
                            HubInventoryRecord.arrived_at > cutoff_48h,
                            HubInventoryRecord.arrived_at <= cutoff_24h,
                        ),
                        1,
                    ),
                    else_=0,
                )
            ),
            func.sum(
                case(
                    (
                        or_(
                            HubInventoryRecord.arrived_at > cutoff_24h,
                            HubInventoryRecord.arrived_at.is_(None),
                        ),
                        1,
                    ),
                    else_=0,
                )
            ),
        )
        .first()
    )
    total_items = int((agg_row[0] if agg_row else 0) or 0)
    damaged_count = int((agg_row[1] if agg_row else 0) or 0)
    missing_count = int((agg_row[2] if agg_row else 0) or 0)
    aging_summary = {
        "under_24h": int((agg_row[5] if agg_row else 0) or 0),
        "24_to_48h": int((agg_row[4] if agg_row else 0) or 0),
        "over_48h": int((agg_row[3] if agg_row else 0) or 0),
    }

    paged_q = base_q.order_by(HubInventoryRecord.arrived_at.asc())
    if skip:
        paged_q = paged_q.offset(max(0, int(skip)))
    if limit is not None:
        paged_q = paged_q.limit(max(0, int(limit)))
    rows = paged_q.all()
    items = [_serialize_inventory_item(rec, s, now=now) for rec, s in rows]

    unscanned_attributed = int(
        db.query(func.count(Shipment.id))
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.hub_id == hub_id,
            Shipment.status.in_(("received_hub", "weight_verified", "processing")),
            ~exists().where(
                and_(
                    HubInventoryRecord.tenant_id == tenant_id,
                    HubInventoryRecord.hub_id == hub_id,
                    HubInventoryRecord.shipment_id == Shipment.id,
                    HubInventoryRecord.custody_state != "released",
                )
            ),
        )
        .scalar()
        or 0
    )

    return {
        "hub_id": hub_id,
        "total_items": total_items,
        "damaged_count": damaged_count,
        "missing_count": missing_count,
        "unscanned_attributed_count": unscanned_attributed,
        "aging_summary": aging_summary,
        "items": items,
    }


def reconcile_hub_inventory(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    actor: User,
    scanned_codes: List[str],
    bin_location: Optional[str] = None,
    mark_unseen_missing: bool = False,
) -> Dict[str, Any]:
    clean_codes = [c.strip() for c in (scanned_codes or []) if c and c.strip()]
    now = datetime.datetime.utcnow()

    expected_q = (
        db.query(HubInventoryRecord, Shipment)
        .join(Shipment, HubInventoryRecord.shipment_id == Shipment.id)
        .filter(
            HubInventoryRecord.tenant_id == tenant_id,
            HubInventoryRecord.hub_id == hub.id,
            HubInventoryRecord.custody_state.in_(ACTIVE_IN_HUB_STATES),
        )
    )
    if bin_location and bin_location.strip():
        expected_q = expected_q.filter(
            func.upper(HubInventoryRecord.bin_location) == bin_location.strip().upper()
        )
    expected_count = int(expected_q.count() or 0)

    upper_codes = list(dict.fromkeys(c.upper() for c in clean_codes))
    matched_rows: List[tuple[HubInventoryRecord, Shipment]] = []
    for i in range(0, len(upper_codes), 400):
        chunk = upper_codes[i : i + 400]
        matched_rows.extend(
            expected_q.filter(
                or_(
                    func.upper(Shipment.booking_number).in_(chunk),
                    func.upper(Shipment.awb_number).in_(chunk),
                )
            ).all()
        )

    by_code: Dict[str, tuple[HubInventoryRecord, Shipment]] = {}
    for rec, s in matched_rows:
        if s.booking_number:
            by_code[s.booking_number.upper()] = (rec, s)
        if s.awb_number:
            by_code[s.awb_number.upper()] = (rec, s)

    seen_shipment_ids = set()
    matched_bookings: List[str] = []
    unexpected_codes: List[str] = []

    for code in clean_codes:
        hit = by_code.get(code.upper())
        if not hit:
            unexpected_codes.append(code)
            continue
        rec, s = hit
        if s.id not in seen_shipment_ids:
            seen_shipment_ids.add(s.id)
            matched_bookings.append(s.booking_number)
            rec.last_scanned_at = now
            rec.last_scanned_by_id = actor.id
            rec.updated_at = now
            db.add(
                HubInventoryScan(
                    tenant_id=tenant_id,
                    hub_id=hub.id,
                    shipment_id=s.id,
                    scan_type="cycle_count",
                    bin_location=bin_location or rec.bin_location,
                    scanner_id=actor.id,
                    notes="Cycle-count reconciliation verified",
                    scanned_at=now,
                )
            )

    missing_count = max(0, expected_count - len(seen_shipment_ids))
    missing_candidates: List[str] = []
    unseen_q = expected_q
    if seen_shipment_ids:
        seen_list = list(seen_shipment_ids)
        # Apply chunked NOT IN when seen_list is small; fallback to Python filter only for unseen updates if >800
        if len(seen_list) <= 800:
            unseen_q = unseen_q.filter(~Shipment.id.in_(seen_list))

    if mark_unseen_missing:
        unseen_rows = unseen_q.all()
        for rec, s in unseen_rows:
            if s.id in seen_shipment_ids:
                continue
            missing_candidates.append(s.booking_number)
            rec.custody_state = "missing"
            rec.condition_status = "missing"
            rec.condition_notes = f"Unseen during cycle count at {hub.name}"
            rec.updated_at = now
            db.add(
                HubInventoryScan(
                    tenant_id=tenant_id,
                    hub_id=hub.id,
                    shipment_id=s.id,
                    scan_type="missing",
                    bin_location=rec.bin_location,
                    scanner_id=actor.id,
                    notes="Marked missing by cycle-count reconciliation",
                    scanned_at=now,
                )
            )
            existing_exc = (
                db.query(Exception_)
                .filter(
                    Exception_.shipment_id == s.id,
                    Exception_.exception_type == "parcel_missing",
                    Exception_.status == "open",
                )
                .first()
            )
            if not existing_exc:
                db.add(
                    Exception_(
                        exception_type="parcel_missing",
                        severity="high",
                        shipment_id=s.id,
                        title=f"Missing During Hub Cycle Count: {s.booking_number}",
                        detail=f"Not scanned during cycle count at {hub.name} ({hub.code or hub.id}).",
                    )
                )
                db.flush()
                evaluate_release_gate(db, s)
    elif missing_count > 0:
        sample_limit = 500
        for (bnum, sid) in (
            unseen_q.with_entities(Shipment.booking_number, Shipment.id)
            .limit(sample_limit + len(seen_shipment_ids))
            .all()
        ):
            if sid in seen_shipment_ids:
                continue
            missing_candidates.append(bnum)
            if len(missing_candidates) >= sample_limit:
                break

    audit_service.record(
        db,
        action="hub.inventory.reconcile_missing"
        if (mark_unseen_missing and missing_candidates)
        else "hub.inventory.reconcile",
        actor=actor,
        entity_type="hub",
        entity_id=hub.id,
        new_value={
            "missing_bookings": missing_candidates[:50],
            "missing_count": missing_count,
            "matched_count": len(matched_bookings),
            "unexpected_count": len(unexpected_codes),
            "marked_missing": bool(mark_unseen_missing and missing_candidates),
        },
        tenant_id=tenant_id,
    )

    db.commit()
    discrepancy_total = int(missing_count) + len(unexpected_codes)
    if discrepancy_total > 0:
        incr_hub_counter(tenant_id, "reconcile_discrepancies", discrepancy_total)
    log_hub_event(
        "hub.inventory.reconcile",
        tenant_id=tenant_id,
        hub_id=hub.id,
        actor_id=getattr(actor, "id", None),
        result="warning" if discrepancy_total > 0 else "success",
        level="warning" if discrepancy_total > 0 else "info",
        details={
            "expected_count": expected_count,
            "matched_count": len(matched_bookings),
            "missing_count": missing_count,
            "unexpected_count": len(unexpected_codes),
            "marked_missing": bool(mark_unseen_missing and missing_candidates),
        },
    )
    return {
        "hub_id": hub.id,
        "expected_count": expected_count,
        "matched_count": len(matched_bookings),
        "matched_bookings": matched_bookings,
        "unexpected_codes": unexpected_codes,
        "missing_count": missing_count,
        "missing_bookings": missing_candidates,
        "marked_missing": bool(mark_unseen_missing and missing_candidates),
    }


def persist_master_bag(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    actor: User,
    bag_tag: str,
    destination_hub_code: str,
    awb_numbers: List[str],
    scale_weight_kg: float,
    cage_id: Optional[str] = None,
    seal_number: Optional[str] = None,
) -> Dict[str, Any]:
    clean_tag = (bag_tag or "").strip().upper()
    if not clean_tag:
        raise HTTPException(status_code=400, detail="bag_tag is required.")
    if not awb_numbers:
        raise HTTPException(
            status_code=400,
            detail="Cannot seal empty bag: at least one AWB barcode is required",
        )

    dup = (
        db.query(HubBag)
        .filter(HubBag.tenant_id == tenant_id, func.upper(HubBag.bag_tag) == clean_tag)
        .first()
    )
    if dup:
        raise HTTPException(
            status_code=409,
            detail=f"Master bag tag '{clean_tag}' already exists in this tenant.",
        )

    shipments = (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            or_(
                Shipment.awb_number.in_(awb_numbers),
                Shipment.booking_number.in_(awb_numbers),
                Shipment.carrier_awb.in_(awb_numbers),
            ),
        )
        .all()
    )
    if not shipments:
        raise HTTPException(
            status_code=404,
            detail="None of the scanned AWBs were found in this tenant organization",
        )
    for s in shipments:
        if s.hub_id is not None and s.hub_id != hub.id:
            raise HTTPException(
                status_code=409,
                detail=f"Shipment {s.booking_number} is attributed to Hub #{s.hub_id}, not '{hub.name}'.",
            )
        if (s.status or "").lower() in (
            "delivered",
            "cancelled",
            "return_to_origin",
            "dispatched",
            "in_transit",
            "out_for_delivery",
        ):
            raise HTTPException(
                status_code=409,
                detail=f"Shipment {s.booking_number} in status '{s.status}' cannot be bagged.",
            )
        existing_rec = (
            db.query(HubInventoryRecord)
            .filter(HubInventoryRecord.shipment_id == s.id)
            .first()
        )
        if existing_rec and (
            existing_rec.hub_id != hub.id
            or existing_rec.custody_state in ("released", "in_transit_inter_hub")
        ):
            raise HTTPException(
                status_code=409,
                detail=f"Shipment {s.booking_number} custody ({existing_rec.custody_state} at Hub #{existing_rec.hub_id}) is not eligible for bagging at '{hub.name}'.",
            )

    dest_hub = (
        db.query(Hub)
        .filter(
            Hub.tenant_id == tenant_id,
            func.upper(Hub.code) == (destination_hub_code or "").strip().upper(),
        )
        .first()
    )

    expected_weight = sum(
        float(s.chargeable_weight or s.actual_weight or 0.5) for s in shipments
    )
    scale_weight = float(scale_weight_kg)
    discrepancy_pct = (
        abs(scale_weight - expected_weight) / expected_weight * 100.0
        if expected_weight > 0
        else 0.0
    )
    has_discrepancy = discrepancy_pct > 1.5

    now = datetime.datetime.utcnow()
    bag = HubBag(
        tenant_id=tenant_id,
        hub_id=hub.id,
        bag_tag=clean_tag,
        destination_hub_id=dest_hub.id if dest_hub else None,
        destination_hub_code=(destination_hub_code or "").strip().upper(),
        cage_id=cage_id,
        seal_number=seal_number,
        status="sealed",
        total_shipments=len(shipments),
        expected_weight_kg=round(expected_weight, 2),
        scale_weight_kg=round(scale_weight, 2),
        discrepancy_pct=round(discrepancy_pct, 2),
        weight_discrepancy_flag=has_discrepancy,
        created_by_id=actor.id,
        sealed_at=now,
        created_at=now,
        updated_at=now,
    )
    db.add(bag)
    db.flush()

    for s in shipments:
        rec = (
            db.query(HubInventoryRecord)
            .filter(HubInventoryRecord.shipment_id == s.id)
            .first()
        )
        if rec is None:
            rec = record_inward_custody(
                db,
                tenant_id=tenant_id,
                hub_id=hub.id,
                shipment=s,
                scanner=actor,
                notes=f"Auto-captured on bag {clean_tag}",
                scan_type="bag_seal",
                commit=False,
            )
        rec.custody_state = "bagged"
        rec.bag_id = bag.id
        rec.last_scanned_at = now
        rec.last_scanned_by_id = actor.id
        rec.updated_at = now

        db.add(
            HubInventoryScan(
                tenant_id=tenant_id,
                hub_id=hub.id,
                shipment_id=s.id,
                scan_type="bag_seal",
                bin_location=rec.bin_location,
                scanner_id=actor.id,
                notes=f"Sealed in {clean_tag} -> {bag.destination_hub_code}",
                scanned_at=now,
            )
        )
        db.add(
            TrackingEvent(
                shipment_id=s.id,
                status="bagged",
                location=f"{hub.name} ({hub.code or 'HUB'})",
                description=(
                    f"Sealed in Master Bag {clean_tag} -> Dest: {bag.destination_hub_code}"
                    + (f" (Cage {cage_id})" if cage_id else "")
                    + (" [Weight Discrepancy > 1.5% Logged]" if has_discrepancy else "")
                ),
                timestamp=now,
            )
        )

    audit_service.record(
        db,
        action="hub.bag.seal",
        actor=actor,
        entity_type="hub_bag",
        entity_id=bag.id,
        new_value={
            "bag_tag": bag.bag_tag,
            "hub_id": hub.id,
            "total_shipments": bag.total_shipments,
            "discrepancy_pct": bag.discrepancy_pct,
        },
        tenant_id=tenant_id,
    )
    db.commit()

    status_msg = "Bag sealed and ready for linehaul."
    if has_discrepancy:
        status_msg = f"Warning: Scale weight discrepancy of {discrepancy_pct:.2f}% exceeds 1.5% threshold. Audit trail recorded."
    return {
        "id": bag.id,
        "success": True,
        "bag_tag": bag.bag_tag,
        "destination_hub_code": bag.destination_hub_code,
        "cage_id": bag.cage_id,
        "seal_number": bag.seal_number,
        "total_shipments": bag.total_shipments,
        "scale_weight_kg": bag.scale_weight_kg,
        "expected_weight_kg": bag.expected_weight_kg,
        "discrepancy_pct": bag.discrepancy_pct,
        "weight_discrepancy_flag": bag.weight_discrepancy_flag,
        "status": bag.status,
        "message": status_msg,
    }


def list_hub_bags(
    db: Session,
    *,
    tenant_id: int,
    hub_id: int,
    status_filter: Optional[str] = None,
) -> List[HubBag]:
    q = db.query(HubBag).filter(HubBag.tenant_id == tenant_id, HubBag.hub_id == hub_id)
    if status_filter:
        q = q.filter(HubBag.status == status_filter.strip().lower())
    return q.order_by(HubBag.created_at.desc()).all()


def mark_shipments_dispatched_from_inventory(
    db: Session,
    *,
    tenant_id: int,
    hub_id: int,
    shipments: List[Shipment],
    actor: User,
    custody_state: str = "released",
    notes: Optional[str] = None,
) -> None:
    now = datetime.datetime.utcnow()
    for s in shipments:
        rec = (
            db.query(HubInventoryRecord)
            .filter(
                HubInventoryRecord.shipment_id == s.id,
                HubInventoryRecord.hub_id == hub_id,
            )
            .first()
        )
        if rec is not None:
            rec.custody_state = custody_state
            rec.last_scanned_at = now
            rec.last_scanned_by_id = actor.id
            rec.updated_at = now
        db.add(
            HubInventoryScan(
                tenant_id=tenant_id,
                hub_id=hub_id,
                shipment_id=s.id,
                scan_type="dispatch",
                bin_location=rec.bin_location if rec else None,
                scanner_id=actor.id,
                notes=notes or f"Dispatched ({custody_state})",
                scanned_at=now,
            )
        )
