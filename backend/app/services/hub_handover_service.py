"""Inter-Hub Handover Queue, Transit Custody & Destination Acknowledgement Service.

Enforces Architecture Principle #6, #7, #9, #10:
- Every inter-hub transfer maintains traceable origin (`from_hub_id`) and destination (`to_hub_id`).
- `Shipment.hub_id` stays with `from_hub_id` during linehaul transit until the destination
  hub records explicit arrival / acknowledgement (or discrepancy / rejection).
- Discrepancies and rejections automatically raise `Exception_`, hold `ReleaseGate`, log
  `TrackingEvent`, and write immutable `AuditLog` rows.
"""

from __future__ import annotations

import datetime
import uuid
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from sqlalchemy import or_
from sqlalchemy.orm import Session, selectinload

from app.core.hub_observability import log_hub_event
from app.models.cash import Exception_
from app.models.hub import Hub
from app.models.hub_operations import HubHandover, HubHandoverItem, HubInventoryRecord
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.user import User
from app.services import audit_service, hub_inventory_service
from app.services.release_service import evaluate_release_gate

OPEN_HANDOVER_STATUSES = ("draft", "pending", "in_transit", "arrived")
CLOSED_HANDOVER_STATUSES = (
    "acknowledged",
    "accepted",
    "partially_accepted",
    "discrepancy",
    "rejected",
)
VALID_ITEM_DECISIONS = ("received", "missing", "damaged", "rejected")
VALID_HANDOVER_TRANSITIONS: Dict[str, tuple[str, ...]] = {
    "draft": ("in_transit", "rejected"),
    "pending": ("in_transit", "arrived", "acknowledged", "discrepancy", "rejected"),
    "in_transit": ("arrived", "acknowledged", "discrepancy", "rejected"),
    "arrived": ("acknowledged", "discrepancy", "rejected"),
    "acknowledged": (),
    "accepted": (),
    "partially_accepted": (),
    "discrepancy": (),
    "rejected": (),
}


def _assert_handover_transition(ho: HubHandover, target_status: str) -> None:
    allowed = VALID_HANDOVER_TRANSITIONS.get((ho.status or "").lower(), ())
    if target_status not in allowed:
        raise HTTPException(
            status_code=409,
            detail=f"Invalid handover transition from '{ho.status}' to '{target_status}' on Handover #{ho.handover_no}.",
        )


def _serialize_handover(db: Session, handover: HubHandover) -> Dict[str, Any]:
    hub_ids = {
        hid for hid in (handover.from_hub_id, handover.to_hub_id) if hid is not None
    }
    hub_map = (
        {h.id: h for h in db.query(Hub).filter(Hub.id.in_(hub_ids)).all()}
        if hub_ids
        else {}
    )
    from_h = hub_map.get(handover.from_hub_id)
    to_h = hub_map.get(handover.to_hub_id) if handover.to_hub_id else None

    items_out = [
        {
            "id": it.id,
            "handover_id": it.handover_id,
            "shipment_id": it.shipment_id,
            "awb_number": it.awb_number,
            "bag_id": it.bag_id,
            "status": it.status,
            "expected_weight_kg": it.expected_weight_kg,
            "received_weight_kg": it.received_weight_kg,
            "notes": it.notes,
            "scanned_at": it.scanned_at,
        }
        for it in (handover.items or [])
    ]
    return {
        "id": handover.id,
        "handover_no": handover.handover_no,
        "handover_type": handover.handover_type,
        "from_hub_id": handover.from_hub_id,
        "from_hub_name": from_h.name if from_h else None,
        "from_hub_code": from_h.code if from_h else None,
        "to_hub_id": handover.to_hub_id,
        "to_hub_name": to_h.name if to_h else None,
        "to_hub_code": to_h.code if to_h else None,
        "manifest_id": handover.manifest_id,
        "vehicle_no": handover.vehicle_no,
        "driver_id": handover.driver_id,
        "seal_number": handover.seal_number,
        "status": handover.status,
        "total_shipments": handover.total_shipments,
        "received_shipments": handover.received_shipments,
        "notes": handover.notes,
        "discrepancy_notes": handover.discrepancy_notes,
        "dispatched_at": handover.dispatched_at,
        "arrived_at": handover.arrived_at,
        "acknowledged_at": handover.acknowledged_at,
        "created_at": handover.created_at,
        "items": items_out,
    }


_TERMINAL_SHIPMENT_STATUSES = {"delivered", "cancelled", "return_to_origin"}


def _validate_source_shipments(
    db: Session,
    *,
    tenant_id: int,
    source_hub: Hub,
    shipments: List[Shipment],
) -> None:
    if not shipments:
        raise HTTPException(
            status_code=400,
            detail="At least one shipment is required for inter-hub handover.",
        )
    for s in shipments:
        if s.tenant_id != tenant_id:
            raise HTTPException(
                status_code=404,
                detail=f"Shipment {s.booking_number} not found in this tenant.",
            )
        if s.hub_id != source_hub.id:
            raise HTTPException(
                status_code=409,
                detail=f"Shipment {s.booking_number} belongs to Hub #{s.hub_id}, not source hub '{source_hub.name}'.",
            )
        if (s.status or "").lower() in _TERMINAL_SHIPMENT_STATUSES:
            raise HTTPException(
                status_code=409,
                detail=f"Shipment {s.booking_number} is in terminal status '{s.status}' and cannot enter an inter-hub handover.",
            )
    shipment_ids = [s.id for s in shipments]
    existing_open = (
        db.query(HubHandoverItem)
        .join(HubHandover, HubHandoverItem.handover_id == HubHandover.id)
        .filter(
            HubHandover.tenant_id == tenant_id,
            HubHandover.status.in_(OPEN_HANDOVER_STATUSES),
            HubHandoverItem.shipment_id.in_(shipment_ids),
            HubHandoverItem.status == "pending",
        )
        .first()
    )
    if existing_open:
        raise HTTPException(
            status_code=409,
            detail=f"Shipment {existing_open.awb_number} is already in an active inter-hub handover.",
        )


def create_inter_hub_handover(
    db: Session,
    *,
    tenant_id: int,
    source_hub: Hub,
    destination_hub_id: int,
    shipments: List[Shipment],
    actor: User,
    vehicle_no: Optional[str] = None,
    driver_id: Optional[int] = None,
    seal_number: Optional[str] = None,
    manifest_id: Optional[int] = None,
    notes: Optional[str] = None,
    handover_type: str = "inter_hub",
    commit: bool = True,
) -> HubHandover:
    _validate_source_shipments(
        db, tenant_id=tenant_id, source_hub=source_hub, shipments=shipments
    )
    if destination_hub_id == source_hub.id:
        raise HTTPException(
            status_code=400, detail="Source and destination hubs cannot be identical."
        )

    dest_hub = (
        db.query(Hub)
        .filter(Hub.id == destination_hub_id, Hub.tenant_id == tenant_id)
        .first()
    )
    if not dest_hub:
        raise HTTPException(
            status_code=404, detail="Destination hub not found in this tenant."
        )
    if not dest_hub.is_active:
        raise HTTPException(
            status_code=400, detail=f"Destination hub '{dest_hub.name}' is inactive."
        )

    if driver_id is not None:
        drv = (
            db.query(User)
            .filter(
                User.id == driver_id,
                User.tenant_id == tenant_id,
                User.is_active.is_(True),
            )
            .first()
        )
        if not drv:
            raise HTTPException(
                status_code=404,
                detail="Assigned linehaul driver not found in this tenant.",
            )

    shipment_ids = [s.id for s in shipments]
    existing_open = (
        db.query(HubHandoverItem)
        .join(HubHandover, HubHandoverItem.handover_id == HubHandover.id)
        .filter(
            HubHandover.tenant_id == tenant_id,
            HubHandover.status.in_(OPEN_HANDOVER_STATUSES),
            HubHandoverItem.shipment_id.in_(shipment_ids),
            HubHandoverItem.status == "pending",
        )
        .first()
    )
    if existing_open:
        raise HTTPException(
            status_code=409,
            detail=f"Shipment {existing_open.awb_number} is already in an active inter-hub handover.",
        )

    now = datetime.datetime.utcnow()
    handover_no = f"HO-{source_hub.code or source_hub.id}-{now.strftime('%Y%m%d')}-{uuid.uuid4().hex[:4].upper()}"
    ho = HubHandover(
        tenant_id=tenant_id,
        handover_no=handover_no,
        handover_type=handover_type,
        from_hub_id=source_hub.id,
        to_hub_id=dest_hub.id,
        manifest_id=manifest_id,
        vehicle_no=vehicle_no,
        driver_id=driver_id,
        seal_number=seal_number,
        status="in_transit",
        total_shipments=len(shipments),
        received_shipments=0,
        notes=notes,
        created_by_id=actor.id,
        dispatched_at=now,
        created_at=now,
        updated_at=now,
    )
    db.add(ho)
    db.flush()

    inv_records = {
        rec.shipment_id: rec
        for rec in db.query(HubInventoryRecord)
        .filter(HubInventoryRecord.shipment_id.in_(shipment_ids))
        .all()
    }

    for s in shipments:
        rec = inv_records.get(s.id)
        db.add(
            HubHandoverItem(
                handover_id=ho.id,
                shipment_id=s.id,
                awb_number=s.awb_number or s.booking_number or f"SHP-{s.id}",
                bag_id=rec.bag_id if rec else None,
                status="pending",
                expected_weight_kg=round(
                    float(s.chargeable_weight or s.actual_weight or 0.0), 2
                ),
            )
        )
        # Ensure Shipment.hub_id remains source_hub.id until destination acknowledgement!
        if s.hub_id is None:
            s.hub_id = source_hub.id
        if s.status not in ("dispatched", "in_transit"):
            s.status = "dispatched"
        s.updated_at = now
        if rec is not None and rec.hub_id == source_hub.id:
            rec.custody_state = "in_transit_inter_hub"
            rec.updated_at = now

        db.add(
            TrackingEvent(
                shipment_id=s.id,
                status="dispatched",
                title=f"Inter-Hub Transfer Dispatched ({handover_no})",
                location=f"{source_hub.name} -> {dest_hub.name}",
                source="Hub Handover",
                description=(
                    f"Handover #{handover_no} dispatched from {source_hub.name} to {dest_hub.name}"
                    + (f" via Vehicle {vehicle_no}" if vehicle_no else "")
                    + (f" (Seal #{seal_number})" if seal_number else "")
                ),
                timestamp=now,
            )
        )

    audit_service.record(
        db,
        action="hub.handover.dispatch",
        actor=actor,
        entity_type="hub_handover",
        entity_id=ho.id,
        new_value={
            "handover_no": handover_no,
            "from_hub_id": source_hub.id,
            "to_hub_id": dest_hub.id,
            "total_shipments": len(shipments),
        },
        tenant_id=tenant_id,
    )
    if commit:
        db.commit()
        db.refresh(ho)
    log_hub_event(
        "hub.handover.dispatch",
        tenant_id=tenant_id,
        hub_id=source_hub.id,
        actor_id=getattr(actor, "id", None),
        details={"handover_id": ho.id, "handover_no": handover_no, "to_hub_id": dest_hub.id, "total_shipments": len(shipments)},
    )
    return ho


def list_hub_handovers(
    db: Session,
    *,
    tenant_id: int,
    hub_id: int,
    direction: str = "all",
    status: Optional[str] = None,
) -> List[Dict[str, Any]]:
    dir_norm = (direction or "all").strip().lower()
    q = (
        db.query(HubHandover)
        .options(selectinload(HubHandover.items))
        .filter(HubHandover.tenant_id == tenant_id)
    )
    if dir_norm == "incoming":
        q = q.filter(HubHandover.to_hub_id == hub_id)
    elif dir_norm == "outgoing":
        q = q.filter(HubHandover.from_hub_id == hub_id)
    else:
        q = q.filter(
            or_(HubHandover.from_hub_id == hub_id, HubHandover.to_hub_id == hub_id)
        )

    if status and status.strip():
        q = q.filter(HubHandover.status == status.strip().lower())

    rows = q.order_by(HubHandover.created_at.desc()).all()
    return [_serialize_handover(db, ho) for ho in rows]


def _load_handover_for_dest(
    db: Session, *, tenant_id: int, hub_id: int, handover_id: int
) -> HubHandover:
    ho = (
        db.query(HubHandover)
        .options(selectinload(HubHandover.items))
        .filter(HubHandover.id == handover_id, HubHandover.tenant_id == tenant_id)
        .first()
    )
    if not ho:
        raise HTTPException(status_code=404, detail="Inter-hub handover not found.")
    if ho.to_hub_id != hub_id:
        raise HTTPException(
            status_code=403,
            detail="Only the destination hub may mark arrival, acknowledge, or reject this handover.",
        )
    if ho.status not in OPEN_HANDOVER_STATUSES:
        raise HTTPException(
            status_code=409,
            detail=f"Handover #{ho.handover_no} is already closed with status '{ho.status}'.",
        )
    if ho.status == "draft":
        raise HTTPException(
            status_code=409,
            detail=f"Handover #{ho.handover_no} is still in 'draft' and must be dispatched before destination actions.",
        )
    return ho


def mark_handover_arrived(
    db: Session,
    *,
    tenant_id: int,
    dest_hub: Hub,
    handover_id: int,
    actor: User,
    notes: Optional[str] = None,
) -> Dict[str, Any]:
    ho = _load_handover_for_dest(
        db, tenant_id=tenant_id, hub_id=dest_hub.id, handover_id=handover_id
    )
    _assert_handover_transition(ho, "arrived")
    now = datetime.datetime.utcnow()
    ho.status = "arrived"
    ho.arrived_at = now
    ho.updated_at = now
    if notes:
        ho.notes = f"{ho.notes + ' | ' if ho.notes else ''}Arrival: {notes.strip()}"
    audit_service.record(
        db,
        action="hub.handover.arrived",
        actor=actor,
        entity_type="hub_handover",
        entity_id=ho.id,
        new_value={"status": "arrived", "to_hub_id": dest_hub.id},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(ho)
    log_hub_event(
        "hub.handover.arrive",
        tenant_id=tenant_id,
        hub_id=dest_hub.id,
        actor_id=getattr(actor, "id", None),
        details={"handover_id": ho.id, "handover_no": ho.handover_no, "from_hub_id": ho.from_hub_id},
    )
    return _serialize_handover(db, ho)


def acknowledge_handover(
    db: Session,
    *,
    tenant_id: int,
    dest_hub: Hub,
    handover_id: int,
    actor: User,
    scanned_codes: Optional[List[str]] = None,
    item_decisions: Optional[List[Dict[str, Any]]] = None,
    discrepancy_notes: Optional[str] = None,
) -> Dict[str, Any]:
    ho = _load_handover_for_dest(
        db, tenant_id=tenant_id, hub_id=dest_hub.id, handover_id=handover_id
    )
    if (
        ho.created_by_id is not None
        and ho.created_by_id == actor.id
        and (actor.role or "").lower()
        in ("hub_manager", "sorting_staff", "dispatch_staff")
    ):
        raise HTTPException(
            status_code=403,
            detail="Separation of duties: handover creator cannot self-acknowledge destination custody.",
        )
    now = datetime.datetime.utcnow()

    # Atomic CAS claim prevents concurrent acknowledgements from double-processing custody.
    claimed = (
        db.query(HubHandover)
        .filter(
            HubHandover.id == ho.id,
            HubHandover.tenant_id == tenant_id,
            HubHandover.status.in_(("pending", "in_transit", "arrived")),
        )
        .update(
            {HubHandover.status: "acknowledging", HubHandover.updated_at: now},
            synchronize_session=False,
        )
    )
    if claimed != 1:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail=f"Handover #{ho.handover_no} is already being acknowledged or closed.",
        )

    decision_by_sid: Dict[int, Dict[str, Any]] = {}
    for dec in item_decisions or []:
        sid = int(dec["shipment_id"])
        st = (dec.get("status") or "received").strip().lower()
        if st not in VALID_ITEM_DECISIONS:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid item decision '{st}'. Allowed: {', '.join(VALID_ITEM_DECISIONS)}.",
            )
        rec_w_val = dec.get("received_weight_kg")
        if rec_w_val is not None and float(rec_w_val) <= 0:
            raise HTTPException(
                status_code=400,
                detail="received_weight_kg must be positive when provided.",
            )
        decision_by_sid[sid] = dec

    scanned_upper = {
        c.strip().upper() for c in (scanned_codes or []) if c and c.strip()
    }
    ship_ids = [it.shipment_id for it in ho.items]
    unknown_sids = set(decision_by_sid.keys()) - set(ship_ids)
    if unknown_sids:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown shipment_id(s) in item_decisions: {sorted(unknown_sids)}.",
        )
    shipments_map = {
        s.id: s for s in db.query(Shipment).filter(Shipment.id.in_(ship_ids)).all()
    }

    received_count = 0
    has_issue = False
    rejected_count = 0

    for item in ho.items:
        shipment = shipments_map.get(item.shipment_id)
        if not shipment:
            continue
        dec = decision_by_sid.get(item.shipment_id)
        if dec:
            new_st = dec["status"].strip().lower()
            item_note = dec.get("notes")
            rec_w = dec.get("received_weight_kg")
        elif scanned_upper:
            code_hits = {
                (shipment.awb_number or "").upper(),
                (shipment.booking_number or "").upper(),
                (shipment.carrier_awb or "").upper(),
            }
            new_st = "received" if (code_hits & scanned_upper) else "missing"
            item_note = (
                None
                if new_st == "received"
                else "Short-landed / missing on destination scan"
            )
            rec_w = None
        else:
            new_st = "received"
            item_note = None
            rec_w = None

        item.status = new_st
        item.notes = item_note
        item.received_weight_kg = rec_w
        item.scanned_by_id = actor.id
        item.scanned_at = now

        if new_st == "received":
            received_count += 1
            shipment.hub_id = dest_hub.id
            if shipment.status in ("dispatched", "in_transit", "booked", "picked_up"):
                shipment.status = "received_hub"
            shipment.updated_at = now
            hub_inventory_service.record_inward_custody(
                db,
                tenant_id=tenant_id,
                hub_id=dest_hub.id,
                shipment=shipment,
                scanner=actor,
                notes=f"Received via Handover #{ho.handover_no}",
                scan_type="inward",
                commit=False,
            )
            db.add(
                TrackingEvent(
                    shipment_id=shipment.id,
                    status="received_hub",
                    title=f"Arrived at {dest_hub.name}",
                    location=f"{dest_hub.name} ({dest_hub.code or 'HUB'})",
                    source="Hub Handover",
                    description=f"Inter-hub handover #{ho.handover_no} acknowledged by {actor.full_name or actor.email}.",
                    timestamp=now,
                )
            )
            evaluate_release_gate(db, shipment)
        elif new_st in ("missing", "damaged"):
            has_issue = True
            exc_type = "handover_missing" if new_st == "missing" else "parcel_damaged"
            db.add(
                Exception_(
                    exception_type=exc_type,
                    severity="high",
                    shipment_id=shipment.id,
                    title=f"Inter-Hub Handover {new_st.title()}: {shipment.booking_number}",
                    detail=item_note
                    or f"Handover #{ho.handover_no} flagged '{new_st}' at {dest_hub.name}.",
                )
            )
            if new_st == "damaged":
                shipment.hub_id = dest_hub.id
                rec = hub_inventory_service.record_inward_custody(
                    db,
                    tenant_id=tenant_id,
                    hub_id=dest_hub.id,
                    shipment=shipment,
                    scanner=actor,
                    notes=item_note or "Arrived damaged on inter-hub handover",
                    scan_type="damage",
                    commit=False,
                )
                rec.custody_state = "damaged"
                rec.condition_status = "damaged"
                rec.condition_notes = item_note
            db.flush()
            evaluate_release_gate(db, shipment)
            db.add(
                TrackingEvent(
                    shipment_id=shipment.id,
                    status=shipment.status,
                    title=f"Handover Discrepancy ({new_st.title()})",
                    location=f"{dest_hub.name} ({dest_hub.code or 'HUB'})",
                    source="Hub Handover",
                    description=item_note
                    or f"Flagged {new_st} during handover #{ho.handover_no} acknowledgement.",
                    timestamp=now,
                )
            )
        elif new_st == "rejected":
            has_issue = True
            rejected_count += 1
            # Keep Shipment.hub_id assigned to from_hub_id
            shipment.hub_id = ho.from_hub_id
            db.add(
                TrackingEvent(
                    shipment_id=shipment.id,
                    status=shipment.status,
                    title="Inter-Hub Handover Rejected",
                    location=f"{dest_hub.name} ({dest_hub.code or 'HUB'})",
                    source="Hub Handover",
                    description=item_note
                    or f"Rejected by destination hub {dest_hub.name} on handover #{ho.handover_no}.",
                    timestamp=now,
                )
            )

    if ho.items and rejected_count == len(ho.items):
        ho.status = "rejected"
    elif has_issue:
        ho.status = "discrepancy"
    else:
        ho.status = "acknowledged"

    ho.received_shipments = received_count
    ho.discrepancy_notes = discrepancy_notes
    ho.acknowledged_by_id = actor.id
    ho.acknowledged_at = now
    ho.arrived_at = ho.arrived_at or now
    ho.updated_at = now

    audit_service.record(
        db,
        action="hub.handover.acknowledge",
        actor=actor,
        entity_type="hub_handover",
        entity_id=ho.id,
        new_value={
            "status": ho.status,
            "received_shipments": received_count,
            "total_shipments": ho.total_shipments,
        },
        reason=discrepancy_notes,
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(ho)
    log_hub_event(
        "hub.handover.acknowledge",
        tenant_id=tenant_id,
        hub_id=dest_hub.id,
        actor_id=getattr(actor, "id", None),
        details={"handover_id": ho.id, "handover_no": ho.handover_no, "status": ho.status, "received": received_count, "total": ho.total_shipments},
    )
    return _serialize_handover(db, ho)


def reject_handover(
    db: Session,
    *,
    tenant_id: int,
    dest_hub: Hub,
    handover_id: int,
    actor: User,
    reason: str,
) -> Dict[str, Any]:
    clean_reason = (reason or "").strip()
    if len(clean_reason) < 3:
        raise HTTPException(
            status_code=400, detail="Rejection reason (min 3 characters) is required."
        )
    ho = _load_handover_for_dest(
        db, tenant_id=tenant_id, hub_id=dest_hub.id, handover_id=handover_id
    )
    now = datetime.datetime.utcnow()

    for item in ho.items:
        item.status = "rejected"
        item.notes = clean_reason
        item.scanned_by_id = actor.id
        item.scanned_at = now
        s = db.query(Shipment).filter(Shipment.id == item.shipment_id).first()
        if s:
            s.hub_id = ho.from_hub_id
            db.add(
                TrackingEvent(
                    shipment_id=s.id,
                    status=s.status,
                    title=f"Handover Rejected ({ho.handover_no})",
                    location=f"{dest_hub.name} ({dest_hub.code or 'HUB'})",
                    source="Hub Handover",
                    description=f"Handover rejected by {dest_hub.name}: {clean_reason}",
                    timestamp=now,
                )
            )

    ho.status = "rejected"
    ho.received_shipments = 0
    ho.discrepancy_notes = clean_reason
    ho.acknowledged_by_id = actor.id
    ho.acknowledged_at = now
    ho.updated_at = now

    audit_service.record(
        db,
        action="hub.handover.reject",
        actor=actor,
        entity_type="hub_handover",
        entity_id=ho.id,
        new_value={
            "status": "rejected",
            "from_hub_id": ho.from_hub_id,
            "to_hub_id": dest_hub.id,
        },
        reason=clean_reason,
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(ho)
    log_hub_event(
        "hub.handover.reject",
        tenant_id=tenant_id,
        hub_id=dest_hub.id,
        actor_id=getattr(actor, "id", None),
        level="warning",
        details={"handover_id": ho.id, "handover_no": ho.handover_no, "from_hub_id": ho.from_hub_id, "reason": clean_reason},
    )
    return _serialize_handover(db, ho)


def create_handover(
    db: Session,
    *,
    tenant_id: int,
    source_hub: Hub,
    destination_hub_id: int,
    shipments: List[Shipment],
    actor: User,
    initial_status: str = "in_transit",
    vehicle_no: Optional[str] = None,
    driver_id: Optional[int] = None,
    seal_number: Optional[str] = None,
    manifest_id: Optional[int] = None,
    notes: Optional[str] = None,
    handover_type: str = "inter_hub",
) -> HubHandover:
    """Create a handover manifest as 'draft' (before physical departure) or immediately 'in_transit'."""
    init_st = (initial_status or "in_transit").strip().lower()
    if init_st not in ("draft", "in_transit"):
        raise HTTPException(
            status_code=400, detail="initial_status must be 'draft' or 'in_transit'."
        )

    if init_st == "in_transit":
        return create_inter_hub_handover(
            db,
            tenant_id=tenant_id,
            source_hub=source_hub,
            destination_hub_id=destination_hub_id,
            shipments=shipments,
            actor=actor,
            vehicle_no=vehicle_no,
            driver_id=driver_id,
            seal_number=seal_number,
            manifest_id=manifest_id,
            notes=notes,
            handover_type=handover_type,
            commit=True,
        )

    _validate_source_shipments(
        db, tenant_id=tenant_id, source_hub=source_hub, shipments=shipments
    )
    if destination_hub_id == source_hub.id:
        raise HTTPException(
            status_code=400, detail="Source and destination hubs cannot be identical."
        )
    dest_hub = (
        db.query(Hub)
        .filter(Hub.id == destination_hub_id, Hub.tenant_id == tenant_id)
        .first()
    )
    if not dest_hub or not dest_hub.is_active:
        raise HTTPException(
            status_code=404, detail="Active destination hub not found in this tenant."
        )

    now = datetime.datetime.utcnow()
    handover_no = f"HO-{source_hub.code or source_hub.id}-{now.strftime('%Y%m%d')}-{uuid.uuid4().hex[:4].upper()}"
    ho = HubHandover(
        tenant_id=tenant_id,
        handover_no=handover_no,
        handover_type=handover_type,
        from_hub_id=source_hub.id,
        to_hub_id=dest_hub.id,
        manifest_id=manifest_id,
        vehicle_no=vehicle_no,
        driver_id=driver_id,
        seal_number=seal_number,
        status="draft",
        total_shipments=len(shipments),
        received_shipments=0,
        notes=notes,
        created_by_id=actor.id,
        created_at=now,
        updated_at=now,
    )
    db.add(ho)
    db.flush()
    for s in shipments:
        db.add(
            HubHandoverItem(
                handover_id=ho.id,
                shipment_id=s.id,
                awb_number=s.awb_number or s.booking_number or f"SHP-{s.id}",
                status="pending",
                expected_weight_kg=round(
                    float(s.chargeable_weight or s.actual_weight or 0.0), 2
                ),
            )
        )
    audit_service.record(
        db,
        action="hub.handover.create",
        actor=actor,
        entity_type="hub_handover",
        entity_id=ho.id,
        new_value={
            "handover_no": handover_no,
            "status": "draft",
            "total_shipments": len(shipments),
        },
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(ho)
    log_hub_event(
        "hub.handover.create",
        tenant_id=tenant_id,
        hub_id=source_hub.id,
        actor_id=getattr(actor, "id", None),
        details={"handover_id": ho.id, "handover_no": handover_no, "to_hub_id": dest_hub.id, "total_shipments": len(shipments)},
    )
    return ho


def dispatch_handover(
    db: Session,
    *,
    tenant_id: int,
    source_hub: Hub,
    handover_id: int,
    actor: User,
    vehicle_no: Optional[str] = None,
    driver_id: Optional[int] = None,
    seal_number: Optional[str] = None,
) -> Dict[str, Any]:
    """Dispatch a 'draft' handover into 'in_transit' without overwriting destination custody."""
    ho = (
        db.query(HubHandover)
        .options(selectinload(HubHandover.items))
        .filter(
            HubHandover.id == handover_id,
            HubHandover.tenant_id == tenant_id,
            HubHandover.from_hub_id == source_hub.id,
        )
        .first()
    )
    if not ho:
        raise HTTPException(status_code=404, detail="Source handover not found.")
    _assert_handover_transition(ho, "in_transit")

    now = datetime.datetime.utcnow()
    if vehicle_no is not None:
        ho.vehicle_no = vehicle_no
    if driver_id is not None:
        ho.driver_id = driver_id
    if seal_number is not None:
        ho.seal_number = seal_number
    ho.status = "in_transit"
    ho.dispatched_at = now
    ho.updated_at = now

    ship_ids = [it.shipment_id for it in ho.items]
    if ship_ids:
        for rec in (
            db.query(HubInventoryRecord)
            .filter(
                HubInventoryRecord.tenant_id == tenant_id,
                HubInventoryRecord.hub_id == source_hub.id,
                HubInventoryRecord.shipment_id.in_(ship_ids),
            )
            .all()
        ):
            rec.custody_state = "in_transit_inter_hub"
            rec.updated_at = now

    audit_service.record(
        db,
        action="hub.handover.dispatch",
        actor=actor,
        entity_type="hub_handover",
        entity_id=ho.id,
        old_value={"status": "draft"},
        new_value={"status": "in_transit"},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(ho)
    log_hub_event(
        "hub.handover.dispatch",
        tenant_id=tenant_id,
        hub_id=source_hub.id,
        actor_id=getattr(actor, "id", None),
        details={"handover_id": ho.id, "handover_no": ho.handover_no, "to_hub_id": ho.to_hub_id},
    )
    return _serialize_handover(db, ho)


def list_handover_queue(
    db: Session,
    *,
    tenant_id: int,
    hub_id: int,
    direction: str = "all",
    status: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Return active/filtered handover queue for a hub."""
    return list_hub_handovers(
        db, tenant_id=tenant_id, hub_id=hub_id, direction=direction, status=status
    )


def get_handover_details(
    db: Session,
    *,
    tenant_id: int,
    hub_id: int,
    handover_id: int,
) -> Dict[str, Any]:
    """Fetch full tenant-scoped details for a handover involving `hub_id`."""
    ho = (
        db.query(HubHandover)
        .options(selectinload(HubHandover.items))
        .filter(
            HubHandover.id == handover_id,
            HubHandover.tenant_id == tenant_id,
            or_(HubHandover.from_hub_id == hub_id, HubHandover.to_hub_id == hub_id),
        )
        .first()
    )
    if not ho:
        raise HTTPException(status_code=404, detail="Handover not found for this hub.")
    return _serialize_handover(db, ho)


def accept_handover(
    db: Session,
    *,
    tenant_id: int,
    dest_hub: Hub,
    handover_id: int,
    actor: User,
    scanned_codes: Optional[List[str]] = None,
    item_decisions: Optional[List[Dict[str, Any]]] = None,
    discrepancy_notes: Optional[str] = None,
) -> Dict[str, Any]:
    """Authoritative wrapper for destination handover acceptance & custody transfer."""
    return acknowledge_handover(
        db,
        tenant_id=tenant_id,
        dest_hub=dest_hub,
        handover_id=handover_id,
        actor=actor,
        scanned_codes=scanned_codes,
        item_decisions=item_decisions,
        discrepancy_notes=discrepancy_notes,
    )


def record_handover_discrepancy(
    db: Session,
    *,
    tenant_id: int,
    dest_hub: Hub,
    handover_id: int,
    actor: User,
    item_decisions: List[Dict[str, Any]],
    discrepancy_notes: Optional[str] = None,
) -> Dict[str, Any]:
    """Record explicit short/damaged discrepancy decisions on handover receipt."""
    if not item_decisions:
        raise HTTPException(
            status_code=400,
            detail="Provide at least one item_decision to log a discrepancy.",
        )
    return acknowledge_handover(
        db,
        tenant_id=tenant_id,
        dest_hub=dest_hub,
        handover_id=handover_id,
        actor=actor,
        item_decisions=item_decisions,
        discrepancy_notes=discrepancy_notes,
    )


def get_handover_history(
    db: Session,
    *,
    tenant_id: int,
    hub_id: int,
    skip: int = 0,
    limit: int = 50,
) -> List[Dict[str, Any]]:
    """List closed/settled handover history for a hub."""
    rows = (
        db.query(HubHandover)
        .options(selectinload(HubHandover.items))
        .filter(
            HubHandover.tenant_id == tenant_id,
            or_(HubHandover.from_hub_id == hub_id, HubHandover.to_hub_id == hub_id),
            HubHandover.status.in_(CLOSED_HANDOVER_STATUSES),
        )
        .order_by(HubHandover.updated_at.desc())
        .offset(max(0, skip))
        .limit(max(1, min(limit, 200)))
        .all()
    )
    return [_serialize_handover(db, r) for r in rows]
