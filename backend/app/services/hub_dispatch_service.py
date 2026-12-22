"""Dispatch Line Halls, Sorting Lanes, Vehicle/Dock Staging & Hub Crew Shifts Service."""

from __future__ import annotations

import datetime
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.hub_observability import incr_hub_counter, log_hub_event
from app.core.rbac import can_manage_user, role_rank
from app.models.hub import Hub
from app.models.hub_operations import (
    HubDispatchHall,
    HubDispatchLane,
    HubInventoryRecord,
    HubInventoryScan,
    HubStaffShift,
)
from app.models.manifest import Manifest, ManifestItem
from app.models.notification import Notification
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.user import User
from app.services import audit_service, hub_inventory_service
from app.services.status_guard import check_advancement_prerequisites

VALID_LANE_STATUSES = ("open", "loading", "dispatched", "closed")


def _serialize_lane(db: Session, lane: HubDispatchLane) -> Dict[str, Any]:
    driver_name = None
    if lane.driver_id:
        drv = db.query(User).filter(User.id == lane.driver_id).first()
        if drv:
            driver_name = drv.full_name or drv.email
    staged_count = (
        db.query(HubInventoryRecord)
        .filter(
            HubInventoryRecord.hub_id == lane.hub_id,
            HubInventoryRecord.custody_state == "staged_dispatch",
            HubInventoryRecord.bay_code == lane.lane_code,
        )
        .count()
    )
    return {
        "id": lane.id,
        "hub_id": lane.hub_id,
        "hall_id": lane.hall_id,
        "lane_code": lane.lane_code,
        "name": lane.name,
        "carrier_code": lane.carrier_code,
        "destination_zone": lane.destination_zone,
        "vehicle_no": lane.vehicle_no,
        "driver_id": lane.driver_id,
        "driver_name": driver_name,
        "dock_door": lane.dock_door,
        "status": lane.status,
        "is_active": lane.is_active,
        "staged_count": staged_count,
        "created_at": lane.created_at,
    }


def list_dispatch_floor(db: Session, *, tenant_id: int, hub_id: int) -> Dict[str, Any]:
    halls = (
        db.query(HubDispatchHall)
        .filter(
            HubDispatchHall.tenant_id == tenant_id, HubDispatchHall.hub_id == hub_id
        )
        .order_by(HubDispatchHall.code.asc())
        .all()
    )
    lanes = (
        db.query(HubDispatchLane)
        .filter(
            HubDispatchLane.tenant_id == tenant_id, HubDispatchLane.hub_id == hub_id
        )
        .order_by(HubDispatchLane.lane_code.asc())
        .all()
    )
    return {
        "hub_id": hub_id,
        "halls": halls,
        "lanes": [_serialize_lane(db, lane) for lane in lanes],
    }


def create_dispatch_hall(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    actor: User,
    name: str,
    code: str,
    carrier_focus: Optional[str] = None,
) -> HubDispatchHall:
    clean_code = (code or "").strip().upper()
    clean_name = (name or "").strip()
    if not clean_code or not clean_name:
        raise HTTPException(status_code=400, detail="Hall name and code are required.")

    dup = (
        db.query(HubDispatchHall)
        .filter(
            HubDispatchHall.hub_id == hub.id,
            func.upper(HubDispatchHall.code) == clean_code,
        )
        .first()
    )
    if dup:
        raise HTTPException(
            status_code=409,
            detail=f"Dispatch hall code '{clean_code}' already exists in this hub.",
        )

    hall = HubDispatchHall(
        tenant_id=tenant_id,
        hub_id=hub.id,
        name=clean_name,
        code=clean_code,
        carrier_focus=(carrier_focus or "").strip() or None,
    )
    db.add(hall)
    db.flush()
    audit_service.record(
        db,
        action="hub.dispatch_hall.create",
        actor=actor,
        entity_type="hub_dispatch_hall",
        entity_id=hall.id,
        new_value={"hub_id": hub.id, "code": clean_code, "name": clean_name},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(hall)
    log_hub_event(
        "hub.dispatch.hall_update",
        tenant_id=tenant_id,
        hub_id=hub.id,
        actor_id=getattr(actor, "id", None),
        details={"hall_id": hall.id, "action": "create", "code": clean_code},
    )
    return hall


def _validate_lane_driver(
    db: Session, *, tenant_id: int, hub_id: int, driver_id: Optional[int]
) -> Optional[int]:
    if driver_id is None:
        return None
    drv = (
        db.query(User)
        .filter(
            User.id == driver_id,
            User.tenant_id == tenant_id,
            User.is_active.is_(True),
            User.role.in_(("driver", "pickup_executive")),
        )
        .first()
    )
    if not drv:
        raise HTTPException(
            status_code=404, detail="Assigned vehicle driver not found in this tenant."
        )
    if drv.hub_id is not None and drv.hub_id != hub_id:
        raise HTTPException(
            status_code=403, detail="Cannot allocate a driver mapped to another hub."
        )
    return drv.id


def create_dispatch_lane(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    actor: User,
    lane_code: str,
    name: str,
    hall_id: Optional[int] = None,
    carrier_code: Optional[str] = None,
    destination_zone: Optional[str] = None,
    vehicle_no: Optional[str] = None,
    driver_id: Optional[int] = None,
    dock_door: Optional[str] = None,
) -> Dict[str, Any]:
    clean_code = (lane_code or "").strip().upper()
    clean_name = (name or "").strip()
    if not clean_code or not clean_name:
        raise HTTPException(status_code=400, detail="lane_code and name are required.")

    dup = (
        db.query(HubDispatchLane)
        .filter(
            HubDispatchLane.tenant_id == tenant_id,
            HubDispatchLane.hub_id == hub.id,
            func.upper(HubDispatchLane.lane_code) == clean_code,
        )
        .first()
    )
    if dup:
        raise HTTPException(
            status_code=409,
            detail=f"Dispatch lane code '{clean_code}' already exists in this hub.",
        )

    if hall_id is not None:
        hall = (
            db.query(HubDispatchHall)
            .filter(
                HubDispatchHall.id == hall_id,
                HubDispatchHall.hub_id == hub.id,
                HubDispatchHall.tenant_id == tenant_id,
            )
            .first()
        )
        if not hall:
            raise HTTPException(
                status_code=404, detail="Dispatch hall not found in this hub."
            )

    valid_driver_id = _validate_lane_driver(
        db, tenant_id=tenant_id, hub_id=hub.id, driver_id=driver_id
    )

    lane = HubDispatchLane(
        tenant_id=tenant_id,
        hub_id=hub.id,
        hall_id=hall_id,
        lane_code=clean_code,
        name=clean_name,
        carrier_code=(carrier_code or "").strip() or None,
        destination_zone=(destination_zone or "").strip() or None,
        vehicle_no=(vehicle_no or "").strip() or None,
        driver_id=valid_driver_id,
        dock_door=(dock_door or "").strip() or None,
        status="open",
    )
    db.add(lane)
    db.flush()
    audit_service.record(
        db,
        action="hub.dispatch_lane.create",
        actor=actor,
        entity_type="hub_dispatch_lane",
        entity_id=lane.id,
        new_value={
            "hub_id": hub.id,
            "lane_code": clean_code,
            "carrier_code": lane.carrier_code,
        },
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(lane)
    return _serialize_lane(db, lane)


def update_dispatch_lane(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    lane_id: int,
    actor: User,
    updates: Dict[str, Any],
) -> Dict[str, Any]:
    lane = (
        db.query(HubDispatchLane)
        .filter(
            HubDispatchLane.id == lane_id,
            HubDispatchLane.hub_id == hub.id,
            HubDispatchLane.tenant_id == tenant_id,
        )
        .first()
    )
    if not lane:
        raise HTTPException(
            status_code=404, detail="Dispatch lane not found in this hub."
        )

    staged_cnt = (
        db.query(HubInventoryRecord)
        .filter(
            HubInventoryRecord.tenant_id == tenant_id,
            HubInventoryRecord.hub_id == hub.id,
            HubInventoryRecord.custody_state == "staged_dispatch",
            HubInventoryRecord.bay_code == lane.lane_code,
        )
        .count()
    )
    if staged_cnt > 0 or lane.status == "dispatched":
        if "carrier_code" in updates and updates["carrier_code"] != lane.carrier_code:
            raise HTTPException(
                status_code=409,
                detail=f"Cannot modify carrier on lane '{lane.lane_code}' while {staged_cnt} parcel(s) are staged or lane is dispatched.",
            )
        if updates.get("is_active") is False:
            raise HTTPException(
                status_code=409,
                detail=f"Cannot deactivate lane '{lane.lane_code}' while {staged_cnt} parcel(s) are staged or lane is dispatched.",
            )

    if "status" in updates and updates["status"] is not None:
        st = str(updates["status"]).strip().lower()
        if st not in VALID_LANE_STATUSES:
            raise HTTPException(status_code=400, detail=f"Invalid lane status '{st}'.")
        updates["status"] = st
    if "driver_id" in updates:
        _validate_lane_driver(
            db, tenant_id=tenant_id, hub_id=hub.id, driver_id=updates["driver_id"]
        )
    if "hall_id" in updates and updates["hall_id"] is not None:
        hall = (
            db.query(HubDispatchHall)
            .filter(
                HubDispatchHall.id == updates["hall_id"],
                HubDispatchHall.hub_id == hub.id,
                HubDispatchHall.tenant_id == tenant_id,
            )
            .first()
        )
        if not hall:
            raise HTTPException(
                status_code=404, detail="Dispatch hall not found in this hub."
            )

    for k, v in updates.items():
        setattr(lane, k, v)
    db.commit()
    db.refresh(lane)
    return _serialize_lane(db, lane)


def stage_shipments_to_lane(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    lane_id: int,
    shipment_ids: List[int],
    actor: User,
) -> Dict[str, Any]:
    if not shipment_ids:
        raise HTTPException(
            status_code=400, detail="Provide at least one shipment to stage."
        )
    lane = (
        db.query(HubDispatchLane)
        .filter(
            HubDispatchLane.id == lane_id,
            HubDispatchLane.hub_id == hub.id,
            HubDispatchLane.tenant_id == tenant_id,
        )
        .first()
    )
    if not lane:
        raise HTTPException(
            status_code=404, detail="Dispatch lane not found in this hub."
        )
    if not lane.is_active or lane.status == "closed":
        raise HTTPException(
            status_code=409, detail=f"Dispatch lane '{lane.lane_code}' is closed."
        )

    shipments = (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.hub_id == hub.id,
            Shipment.id.in_(shipment_ids),
        )
        .all()
    )
    if len(shipments) != len(set(shipment_ids)):
        raise HTTPException(
            status_code=404, detail="One or more shipments not found at this hub."
        )
    if hub.daily_capacity is not None and int(hub.daily_capacity) > 0:
        existing_staged_cnt = (
            db.query(HubInventoryRecord)
            .filter(
                HubInventoryRecord.tenant_id == tenant_id,
                HubInventoryRecord.hub_id == hub.id,
                HubInventoryRecord.custody_state == "staged_dispatch",
            )
            .count()
        )
        if existing_staged_cnt + len(shipments) > int(hub.daily_capacity):
            raise HTTPException(
                status_code=409,
                detail=(
                    f"Hub '{hub.name}' dispatch capacity exceeded "
                    f"({existing_staged_cnt} staged + {len(shipments)} new > limit {hub.daily_capacity})."
                ),
            )

    now = datetime.datetime.utcnow()
    staged_bookings: List[str] = []
    non_stageable = {
        "dispatched",
        "in_transit",
        "out_for_delivery",
        "delivered",
        "cancelled",
        "return_to_origin",
    }
    for s in shipments:
        if (s.status or "").lower() in non_stageable:
            raise HTTPException(
                status_code=409,
                detail=f"Shipment {s.booking_number} is already '{s.status}' and cannot be staged for dispatch again.",
            )
        check_advancement_prerequisites(db, s, "dispatched")
        rec = (
            db.query(HubInventoryRecord)
            .filter(
                HubInventoryRecord.shipment_id == s.id,
                HubInventoryRecord.tenant_id == tenant_id,
            )
            .first()
        )
        if rec is None:
            raise HTTPException(
                status_code=409,
                detail=f"Shipment {s.booking_number} has no verified inward custody scan at {hub.name}; scan inward first.",
            )
        if rec.hub_id != hub.id or rec.condition_status in (
            "damaged",
            "tampered",
            "missing",
        ):
            raise HTTPException(
                status_code=409,
                detail=f"Shipment {s.booking_number} cannot be staged (custody state '{rec.custody_state}', condition '{rec.condition_status}').",
            )
        if rec.custody_state == "staged_dispatch":
            raise HTTPException(
                status_code=409,
                detail=f"Shipment {s.booking_number} is already staged for dispatch on lane '{rec.bay_code}'.",
            )
        if (
            lane.carrier_code
            and s.courier_name
            and s.courier_name.strip().upper() != lane.carrier_code.strip().upper()
        ):
            raise HTTPException(
                status_code=409,
                detail=f"Carrier mismatch: shipment {s.booking_number} uses '{s.courier_name}', incompatible with lane carrier '{lane.carrier_code}'.",
            )
        rec.custody_state = "staged_dispatch"
        rec.bay_code = lane.lane_code
        rec.last_scanned_at = now
        rec.last_scanned_by_id = actor.id
        rec.updated_at = now
        db.add(
            HubInventoryScan(
                tenant_id=tenant_id,
                hub_id=hub.id,
                shipment_id=s.id,
                scan_type="putaway",
                bin_location=lane.lane_code,
                scanner_id=actor.id,
                notes=f"Staged on dispatch lane {lane.lane_code}"
                + (f" (Dock {lane.dock_door})" if lane.dock_door else ""),
                scanned_at=now,
            )
        )
        staged_bookings.append(s.booking_number)

    lane.status = "loading"
    audit_service.record(
        db,
        action="hub.lane.stage",
        actor=actor,
        entity_type="hub_dispatch_lane",
        entity_id=lane.id,
        new_value={"lane_code": lane.lane_code, "staged_bookings": staged_bookings},
        tenant_id=tenant_id,
    )
    db.commit()
    log_hub_event(
        "hub.dispatch.lane_assign",
        tenant_id=tenant_id,
        hub_id=hub.id,
        actor_id=getattr(actor, "id", None),
        details={"lane_id": lane.id, "lane_code": lane.lane_code, "staged_count": len(staged_bookings)},
    )
    return {
        "lane_id": lane.id,
        "lane_code": lane.lane_code,
        "staged_count": len(staged_bookings),
        "staged_bookings": staged_bookings,
    }


def confirm_lane_dispatch(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    lane_id: int,
    actor: User,
    carrier_awb: Optional[str] = None,
    manifest_no: Optional[str] = None,
    dispatch_notes: Optional[str] = None,
) -> Dict[str, Any]:
    lane = (
        db.query(HubDispatchLane)
        .filter(
            HubDispatchLane.id == lane_id,
            HubDispatchLane.hub_id == hub.id,
            HubDispatchLane.tenant_id == tenant_id,
        )
        .first()
    )
    if not lane:
        raise HTTPException(
            status_code=404, detail="Dispatch lane not found in this hub."
        )

    staged_rows = (
        db.query(HubInventoryRecord, Shipment)
        .join(Shipment, HubInventoryRecord.shipment_id == Shipment.id)
        .filter(
            HubInventoryRecord.tenant_id == tenant_id,
            HubInventoryRecord.hub_id == hub.id,
            HubInventoryRecord.custody_state == "staged_dispatch",
            HubInventoryRecord.bay_code == lane.lane_code,
        )
        .all()
    )
    if not staged_rows:
        if lane.status == "dispatched":
            raise HTTPException(
                status_code=409,
                detail=f"Lane '{lane.lane_code}' dispatch was already confirmed with no new staged parcels.",
            )
        raise HTTPException(
            status_code=400,
            detail=f"No parcels are currently staged on lane '{lane.lane_code}'.",
        )

    now = datetime.datetime.utcnow()
    shipments = [s for _, s in staged_rows]
    non_dispatchable = {
        "dispatched",
        "in_transit",
        "out_for_delivery",
        "delivered",
        "cancelled",
        "return_to_origin",
    }
    for rec, s in staged_rows:
        if (s.status or "").lower() in non_dispatchable:
            raise HTTPException(
                status_code=409,
                detail=f"Shipment {s.booking_number} is already '{s.status}' and cannot be dispatched twice.",
            )
        if rec.custody_state != "staged_dispatch":
            raise HTTPException(
                status_code=409,
                detail=f"Shipment {s.booking_number} custody is '{rec.custody_state}', expected 'staged_dispatch'.",
            )
    staged_rec_ids = [rec.id for rec, _ in staged_rows]
    claimed_count = (
        db.query(HubInventoryRecord)
        .filter(
            HubInventoryRecord.id.in_(staged_rec_ids),
            HubInventoryRecord.tenant_id == tenant_id,
            HubInventoryRecord.hub_id == hub.id,
            HubInventoryRecord.custody_state == "staged_dispatch",
        )
        .update(
            {HubInventoryRecord.custody_state: "dispatching", HubInventoryRecord.updated_at: now},
            synchronize_session=False,
        )
    )
    if claimed_count != len(staged_rec_ids):
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail=f"One or more staged parcels on lane '{lane.lane_code}' were concurrently dispatched.",
        )
    for s in shipments:
        try:
            check_advancement_prerequisites(db, s, "dispatched")
        except Exception as exc:
            db.rollback()
            incr_hub_counter(tenant_id, "dispatch_failures", 1)
            log_hub_event(
                "hub.dispatch.confirm",
                tenant_id=tenant_id,
                hub_id=hub.id,
                actor_id=getattr(actor, "id", None),
                result="failure",
                level="warning",
                details={"lane_id": lane.id, "lane_code": lane.lane_code, "reason": getattr(exc, "detail", str(exc))},
            )
            raise
        s.status = "dispatched"
        if lane.carrier_code:
            s.courier_name = lane.carrier_code
        if carrier_awb and carrier_awb.strip():
            s.carrier_awb = carrier_awb.strip()
        if lane.driver_id:
            s.assigned_rider_id = lane.driver_id
        s.updated_at = now
        db.add(
            TrackingEvent(
                shipment_id=s.id,
                status="dispatched",
                title=f"Dispatched via Lane {lane.lane_code}",
                location=f"{hub.name} ({lane.dock_door or lane.lane_code})",
                source="Dispatch Line Hall",
                description=(
                    f"Confirmed dispatch on lane {lane.name} ({lane.lane_code})"
                    + (f" carrier {lane.carrier_code}" if lane.carrier_code else "")
                    + (f" vehicle {lane.vehicle_no}" if lane.vehicle_no else "")
                ),
                timestamp=now,
            )
        )

    hub_inventory_service.mark_shipments_dispatched_from_inventory(
        db,
        tenant_id=tenant_id,
        hub_id=hub.id,
        shipments=shipments,
        actor=actor,
        custody_state="released",
        notes=dispatch_notes or f"Confirmed lane {lane.lane_code} dispatch",
    )

    manifest_str = manifest_no or f"LANE-{lane.lane_code}-{now.strftime('%Y%m%d%H%M')}"
    total_w = sum(
        float(s.chargeable_weight or s.actual_weight or 1.0) for s in shipments
    )
    total_amt = sum(float(s.total_price or s.base_price or 0.0) for s in shipments)
    m = Manifest(
        tenant_id=tenant_id,
        manifest_no=manifest_str,
        carrier_code=lane.carrier_code or "Linehaul",
        hub_id=hub.id,
        dispatch_date=now,
        total_shipments=len(shipments),
        total_pcs=len(shipments),
        total_weight=round(total_w, 3),
        total_amount=round(total_amt, 2),
        status="dispatched",
        remarks=dispatch_notes,
        created_by_id=actor.id,
        created_at=now,
        updated_at=now,
    )
    db.add(m)
    db.flush()
    for s in shipments:
        db.add(
            ManifestItem(
                manifest_id=m.id,
                shipment_id=s.id,
                awb_number=s.awb_number or s.booking_number or f"SHP-{s.id}",
                carrier_awb=s.carrier_awb,
                consignee_name=s.receiver_name,
                destination_country=s.receiver_country,
                service=s.service_name or s.courier_name,
                chargeable_weight=float(s.chargeable_weight or s.actual_weight or 1.0),
                actual_weight=float(s.actual_weight or 1.0),
                amount=float(s.total_price or s.base_price or 0.0),
                created_at=now,
            )
        )

    lane.status = "dispatched"
    audit_service.record(
        db,
        action="hub.lane.dispatch",
        actor=actor,
        entity_type="hub_dispatch_lane",
        entity_id=lane.id,
        new_value={
            "lane_code": lane.lane_code,
            "manifest_no": manifest_str,
            "dispatched_count": len(shipments),
        },
        tenant_id=tenant_id,
    )
    db.commit()
    log_hub_event(
        "hub.dispatch.confirm",
        tenant_id=tenant_id,
        hub_id=hub.id,
        actor_id=getattr(actor, "id", None),
        details={"lane_id": lane.id, "lane_code": lane.lane_code, "manifest_no": manifest_str, "dispatched_count": len(shipments)},
    )
    return {
        "success": True,
        "dispatched_count": len(shipments),
        "manifest_no": manifest_str,
        "message": f"Dispatched {len(shipments)} parcel(s) from lane {lane.lane_code}.",
        "shipments": shipments,
    }


def _serialize_shift(db: Session, shift: HubStaffShift) -> Dict[str, Any]:
    u = db.query(User).filter(User.id == shift.user_id).first()
    return {
        "id": shift.id,
        "hub_id": shift.hub_id,
        "user_id": shift.user_id,
        "staff_name": (u.full_name or u.email) if u else None,
        "staff_role": u.role if u else None,
        "shift_date": shift.shift_date,
        "shift_name": shift.shift_name,
        "start_time": shift.start_time,
        "end_time": shift.end_time,
        "work_role": shift.work_role,
        "status": shift.status,
        "checked_in_at": shift.checked_in_at,
        "checked_out_at": shift.checked_out_at,
        "created_at": shift.created_at,
    }


def list_hub_shifts(
    db: Session,
    *,
    tenant_id: int,
    hub_id: int,
    shift_date: Optional[datetime.date] = None,
    user_id: Optional[int] = None,
) -> List[Dict[str, Any]]:
    q = db.query(HubStaffShift).filter(
        HubStaffShift.tenant_id == tenant_id, HubStaffShift.hub_id == hub_id
    )
    if shift_date is not None:
        q = q.filter(HubStaffShift.shift_date == shift_date)
    if user_id is not None:
        q = q.filter(HubStaffShift.user_id == user_id)
    rows = q.order_by(HubStaffShift.shift_date.desc(), HubStaffShift.id.desc()).all()
    return [_serialize_shift(db, r) for r in rows]


def create_hub_shift(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    actor: User,
    user_id: int,
    shift_date: datetime.date,
    shift_name: str,
    start_time: str,
    end_time: str,
    work_role: Optional[str] = None,
) -> Dict[str, Any]:
    staff_u = (
        db.query(User)
        .filter(
            User.id == user_id,
            User.tenant_id == tenant_id,
            User.hub_id == hub.id,
            User.is_active.is_(True),
        )
        .first()
    )
    if not staff_u:
        raise HTTPException(
            status_code=404,
            detail="Active staff member not found on this hub's roster.",
        )

    shift = HubStaffShift(
        tenant_id=tenant_id,
        hub_id=hub.id,
        user_id=staff_u.id,
        shift_date=shift_date,
        shift_name=shift_name.strip(),
        start_time=start_time.strip(),
        end_time=end_time.strip(),
        work_role=(work_role or staff_u.role or "").strip() or None,
        status="scheduled",
    )
    db.add(shift)
    db.flush()
    audit_service.record(
        db,
        action="hub.shift.create",
        actor=actor,
        entity_type="hub_staff_shift",
        entity_id=shift.id,
        new_value={
            "hub_id": hub.id,
            "user_id": staff_u.id,
            "shift_date": shift_date.isoformat(),
        },
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(shift)
    return _serialize_shift(db, shift)


def update_shift_attendance(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    shift_id: int,
    actor: User,
    action: str,
) -> Dict[str, Any]:
    shift = (
        db.query(HubStaffShift)
        .filter(
            HubStaffShift.id == shift_id,
            HubStaffShift.hub_id == hub.id,
            HubStaffShift.tenant_id == tenant_id,
        )
        .first()
    )
    if not shift:
        raise HTTPException(status_code=404, detail="Shift not found in this hub.")

    act = (action or "").strip().lower()
    if act not in ("check_in", "check_out", "absent"):
        raise HTTPException(
            status_code=400,
            detail="Invalid shift action. Allowed: check_in, check_out, absent.",
        )

    now = datetime.datetime.utcnow()
    staff_u = db.query(User).filter(User.id == shift.user_id).first()

    if act == "check_in":
        shift.status = "active"
        shift.checked_in_at = now
        if staff_u:
            staff_u.is_on_duty = True
    elif act == "check_out":
        shift.status = "completed"
        shift.checked_out_at = now
        if staff_u:
            staff_u.is_on_duty = False
    else:
        shift.status = "absent"
        if staff_u:
            staff_u.is_on_duty = False

    audit_service.record(
        db,
        action=f"hub.shift.{act}",
        actor=actor,
        entity_type="hub_staff_shift",
        entity_id=shift.id,
        new_value={"user_id": shift.user_id, "status": shift.status},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(shift)
    return _serialize_shift(db, shift)


def transfer_staff_between_hubs(
    db: Session,
    *,
    tenant_id: int,
    source_hub: Hub,
    target_hub_id: int,
    user_id: int,
    actor: User,
    reason: Optional[str] = None,
) -> User:
    if target_hub_id == source_hub.id:
        raise HTTPException(
            status_code=400, detail="Staff member is already assigned to this hub."
        )
    _assert_staff_manager(actor, source_hub.id)
    if (actor.role or "").lower() == "hub_manager":
        raise HTTPException(
            status_code=403,
            detail="Cross-hub staff transfers require operations or administrator privileges.",
        )
    target_hub = (
        db.query(Hub)
        .filter(
            Hub.id == target_hub_id, Hub.tenant_id == tenant_id, Hub.is_active.is_(True)
        )
        .first()
    )
    if not target_hub:
        raise HTTPException(
            status_code=404, detail="Active destination hub not found in this tenant."
        )

    staff_u = (
        db.query(User)
        .filter(
            User.id == user_id,
            User.tenant_id == tenant_id,
            User.hub_id == source_hub.id,
        )
        .first()
    )
    if not staff_u:
        raise HTTPException(
            status_code=404, detail="Staff member not found on source hub's roster."
        )
    if (staff_u.role or "").lower() not in HUB_CREW_ALLOWED_ROLES:
        raise HTTPException(
            status_code=400,
            detail=f"Role '{staff_u.role}' is not eligible for hub crew transfer.",
        )
    if not can_manage_user(actor, staff_u):
        raise HTTPException(
            status_code=403,
            detail="Insufficient permissions to transfer this user account.",
        )

    staff_u.hub_id = target_hub.id
    db.add(
        Notification(
            user_id=staff_u.id,
            title="Hub Transfer Notice",
            message=f"You have been transferred from {source_hub.name} to {target_hub.name}.",
            type="system",
        )
    )
    audit_service.record(
        db,
        action="hub.staff.transfer",
        actor=actor,
        entity_type="user",
        entity_id=staff_u.id,
        old_value={"hub_id": source_hub.id},
        new_value={"hub_id": target_hub.id},
        reason=reason,
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(staff_u)
    log_hub_event(
        "hub.staff.transfer",
        tenant_id=tenant_id,
        hub_id=source_hub.id,
        actor_id=getattr(actor, "id", None),
        details={"staff_id": staff_u.id, "from_hub_id": source_hub.id, "to_hub_id": target_hub.id},
    )
    return staff_u


HUB_CREW_ALLOWED_ROLES = (
    "hub_manager",
    "operations",
    "pickup_executive",
    "driver",
    "sorting_staff",
    "dispatch_staff",
)
HUB_STAFF_MANAGER_ROLES = ("superadmin", "admin", "operations", "hub_manager")


def _assert_staff_manager(actor: User, hub_id: int) -> None:
    actor_role = (actor.role or "").lower()
    if actor_role not in HUB_STAFF_MANAGER_ROLES:
        raise HTTPException(
            status_code=403,
            detail="Only hub/operations administrators may manage hub crew.",
        )
    if (
        actor_role == "hub_manager"
        and actor.hub_id is not None
        and actor.hub_id != hub_id
    ):
        raise HTTPException(
            status_code=403,
            detail="Hub managers may only manage crew on their assigned hub.",
        )


def list_dispatch_halls(
    db: Session, *, tenant_id: int, hub_id: int
) -> List[HubDispatchHall]:
    """List dispatch line halls for a tenant hub."""
    return (
        db.query(HubDispatchHall)
        .filter(
            HubDispatchHall.tenant_id == tenant_id, HubDispatchHall.hub_id == hub_id
        )
        .order_by(HubDispatchHall.code.asc())
        .all()
    )


def update_dispatch_hall(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    hall_id: int,
    actor: User,
    updates: Dict[str, Any],
) -> HubDispatchHall:
    """Update a dispatch line hall configuration within a tenant hub."""
    hall = (
        db.query(HubDispatchHall)
        .filter(
            HubDispatchHall.id == hall_id,
            HubDispatchHall.hub_id == hub.id,
            HubDispatchHall.tenant_id == tenant_id,
        )
        .first()
    )
    if not hall:
        raise HTTPException(
            status_code=404, detail="Dispatch hall not found in this hub."
        )

    for key in ("name", "carrier_focus", "is_active"):
        if key in updates and updates[key] is not None:
            val = (
                updates[key].strip() if isinstance(updates[key], str) else updates[key]
            )
            setattr(hall, key, val)

    audit_service.record(
        db,
        action="hub.dispatch_hall.update",
        actor=actor,
        entity_type="hub_dispatch_hall",
        entity_id=hall.id,
        new_value={k: v for k, v in updates.items() if v is not None},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(hall)
    log_hub_event(
        "hub.dispatch.hall_update",
        tenant_id=tenant_id,
        hub_id=hub.id,
        actor_id=getattr(actor, "id", None),
        details={"hall_id": hall.id, "updated_fields": sorted(k for k, v in updates.items() if v is not None)},
    )
    return hall


def assign_shipments_to_lane(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    lane_id: int,
    shipment_ids: List[int],
    actor: User,
) -> Dict[str, Any]:
    """Assign verified parcels onto a dispatch sorting lane with release & carrier checks."""
    return stage_shipments_to_lane(
        db,
        tenant_id=tenant_id,
        hub=hub,
        lane_id=lane_id,
        shipment_ids=shipment_ids,
        actor=actor,
    )


def get_dispatch_staging_queue(
    db: Session,
    *,
    tenant_id: int,
    hub_id: int,
    lane_id: Optional[int] = None,
) -> List[Dict[str, Any]]:
    """Return currently staged shipments ready for lane dispatch."""
    q = (
        db.query(HubInventoryRecord, Shipment)
        .join(Shipment, HubInventoryRecord.shipment_id == Shipment.id)
        .filter(
            HubInventoryRecord.tenant_id == tenant_id,
            HubInventoryRecord.hub_id == hub_id,
            HubInventoryRecord.custody_state == "staged_dispatch",
        )
    )
    if lane_id is not None:
        lane = (
            db.query(HubDispatchLane)
            .filter(
                HubDispatchLane.id == lane_id,
                HubDispatchLane.hub_id == hub_id,
                HubDispatchLane.tenant_id == tenant_id,
            )
            .first()
        )
        if not lane:
            raise HTTPException(
                status_code=404, detail="Dispatch lane not found in this hub."
            )
        q = q.filter(HubInventoryRecord.bay_code == lane.lane_code)
    rows = q.all()
    return [
        {
            "shipment_id": s.id,
            "booking_number": s.booking_number,
            "awb_number": s.awb_number,
            "courier_name": s.courier_name,
            "lane_code": rec.bay_code,
            "chargeable_weight": float(s.chargeable_weight or s.actual_weight or 1.0),
            "staged_at": rec.last_scanned_at,
        }
        for rec, s in rows
    ]


def prepare_dispatch_manifest(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    lane_id: int,
    actor: User,
) -> Dict[str, Any]:
    """Validate staged lane parcels against release gates and compute dispatch manifest summary."""
    lane = (
        db.query(HubDispatchLane)
        .filter(
            HubDispatchLane.id == lane_id,
            HubDispatchLane.hub_id == hub.id,
            HubDispatchLane.tenant_id == tenant_id,
        )
        .first()
    )
    if not lane:
        raise HTTPException(
            status_code=404, detail="Dispatch lane not found in this hub."
        )
    staged_rows = (
        db.query(HubInventoryRecord, Shipment)
        .join(Shipment, HubInventoryRecord.shipment_id == Shipment.id)
        .filter(
            HubInventoryRecord.tenant_id == tenant_id,
            HubInventoryRecord.hub_id == hub.id,
            HubInventoryRecord.custody_state == "staged_dispatch",
            HubInventoryRecord.bay_code == lane.lane_code,
        )
        .all()
    )
    if not staged_rows:
        raise HTTPException(
            status_code=400, detail=f"No parcels staged on lane '{lane.lane_code}'."
        )

    shipments = [s for _, s in staged_rows]
    for s in shipments:
        try:
            check_advancement_prerequisites(db, s, "dispatched")
        except Exception as exc:
            incr_hub_counter(tenant_id, "manifest_failures", 1)
            log_hub_event(
                "hub.dispatch.manifest_generate",
                tenant_id=tenant_id,
                hub_id=hub.id,
                actor_id=getattr(actor, "id", None),
                result="failure",
                level="warning",
                details={"lane_id": lane.id, "lane_code": lane.lane_code, "reason": getattr(exc, "detail", str(exc))},
            )
            raise

    log_hub_event(
        "hub.dispatch.manifest_generate",
        tenant_id=tenant_id,
        hub_id=hub.id,
        actor_id=getattr(actor, "id", None),
        details={"lane_id": lane.id, "lane_code": lane.lane_code, "total_shipments": len(shipments)},
    )
    return {
        "hub_id": hub.id,
        "lane_id": lane.id,
        "lane_code": lane.lane_code,
        "carrier_code": lane.carrier_code or "Linehaul",
        "total_shipments": len(shipments),
        "total_weight": round(
            sum(
                float(s.chargeable_weight or s.actual_weight or 1.0) for s in shipments
            ),
            3,
        ),
        "shipment_ids": [s.id for s in shipments],
        "ready": True,
    }


def confirm_dispatch(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    lane_id: int,
    actor: User,
    carrier_awb: Optional[str] = None,
    manifest_no: Optional[str] = None,
    dispatch_notes: Optional[str] = None,
) -> Dict[str, Any]:
    """Confirm physical dispatch of a staged lane, generating a Manifest and updating custody."""
    return confirm_lane_dispatch(
        db,
        tenant_id=tenant_id,
        hub=hub,
        lane_id=lane_id,
        actor=actor,
        carrier_awb=carrier_awb,
        manifest_no=manifest_no,
        dispatch_notes=dispatch_notes,
    )


def list_hub_staff(
    db: Session,
    *,
    tenant_id: int,
    hub_id: int,
    role: Optional[str] = None,
    is_active: Optional[bool] = None,
) -> List[User]:
    """List tenant users assigned to a hub's crew roster."""
    q = db.query(User).filter(User.tenant_id == tenant_id, User.hub_id == hub_id)
    if role and role.strip():
        q = q.filter(User.role == role.strip().lower())
    if is_active is not None:
        q = q.filter(User.is_active.is_(bool(is_active)))
    return q.order_by(User.full_name.asc()).all()


def get_hub_staff_details(
    db: Session, *, tenant_id: int, hub_id: int, user_id: int
) -> User:
    """Fetch a tenant-scoped crew member assigned to `hub_id`."""
    u = (
        db.query(User)
        .filter(User.id == user_id, User.tenant_id == tenant_id, User.hub_id == hub_id)
        .first()
    )
    if not u:
        raise HTTPException(
            status_code=404, detail="Staff member not found on this hub's roster."
        )
    return u


def assign_staff_to_hub(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    user_id: int,
    actor: User,
) -> User:
    """Assign an existing eligible tenant user onto `hub` with RBAC checks."""
    _assert_staff_manager(actor, hub.id)
    u = (
        db.query(User)
        .filter(
            User.id == user_id, User.tenant_id == tenant_id, User.is_active.is_(True)
        )
        .first()
    )
    if not u:
        raise HTTPException(
            status_code=404, detail="Eligible active user not found in this tenant."
        )
    if (u.role or "").lower() not in HUB_CREW_ALLOWED_ROLES:
        raise HTTPException(
            status_code=400,
            detail=f"Role '{u.role}' cannot be assigned as hub crew.",
        )
    if not can_manage_user(actor, u):
        raise HTTPException(
            status_code=403,
            detail="Insufficient permissions to manage this staff role.",
        )
    if u.hub_id is not None and u.hub_id != hub.id:
        incr_hub_counter(tenant_id, "staff_assignment_conflicts", 1)
        raise HTTPException(
            status_code=409,
            detail=f"User is already assigned to Hub #{u.hub_id}. Use transfer instead.",
        )

    old_hub_id = u.hub_id
    u.hub_id = hub.id
    audit_service.record(
        db,
        action="hub.staff.assign",
        actor=actor,
        entity_type="user",
        entity_id=u.id,
        old_value={"hub_id": old_hub_id},
        new_value={"hub_id": hub.id},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(u)
    return u


def update_hub_staff_assignment(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    user_id: int,
    actor: User,
    is_on_duty: Optional[bool] = None,
    role: Optional[str] = None,
) -> User:
    """Update a hub staff member's duty status or hub role with RBAC checks."""
    _assert_staff_manager(actor, hub.id)
    u = get_hub_staff_details(db, tenant_id=tenant_id, hub_id=hub.id, user_id=user_id)
    if not can_manage_user(actor, u):
        raise HTTPException(
            status_code=403,
            detail="Insufficient permissions to modify this staff member.",
        )
    if role is not None:
        if u.id == actor.id:
            raise HTTPException(
                status_code=403,
                detail="Cannot modify your own role.",
            )
        clean_role = role.strip().lower()
        if clean_role not in HUB_CREW_ALLOWED_ROLES:
            raise HTTPException(
                status_code=400,
                detail=f"Role '{clean_role}' is not valid for hub crew.",
            )
        if (actor.role or "").lower() not in ("admin", "superadmin"):
            if clean_role in ("admin", "superadmin", "operations", "hub_manager"):
                raise HTTPException(
                    status_code=403,
                    detail="Insufficient privileges to assign management or operations roles.",
                )
            if role_rank(clean_role) > role_rank(actor.role):
                raise HTTPException(
                    status_code=403,
                    detail="Cannot promote staff to a role you cannot manage.",
                )
        u.role = clean_role
    if is_on_duty is not None:
        u.is_on_duty = bool(is_on_duty)

    audit_service.record(
        db,
        action="hub.staff.update",
        actor=actor,
        entity_type="user",
        entity_id=u.id,
        new_value={"is_on_duty": u.is_on_duty, "role": u.role},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(u)
    return u


def get_hub_shift_roster(
    db: Session,
    *,
    tenant_id: int,
    hub_id: int,
    shift_date: Optional[datetime.date] = None,
) -> List[Dict[str, Any]]:
    """Return scheduled & active shift roster for `hub_id`."""
    return list_hub_shifts(
        db, tenant_id=tenant_id, hub_id=hub_id, shift_date=shift_date
    )
