"""Aggregated Hub Operational & Performance Reporting Service.

Computes real server-side metrics per hub and network-wide from persisted database
records (`HubInventoryRecord`, `HubInventoryScan`, `HubHandover`, `HubDispatchLane`,
`HubStaffShift`, `Manifest`, `Shipment`, `Exception_`, `User`). Never estimates or
fakes capacity/inventory metrics.
"""

from __future__ import annotations

import datetime
import time
from typing import Any, Dict, List

from sqlalchemy import and_, case, exists, func, or_
from sqlalchemy.orm import Session

from app.core.hub_observability import log_hub_event, record_report_latency

from app.models.cash import Exception_
from app.models.hub import Hub
from app.models.hub_operations import (
    HubDispatchLane,
    HubHandover,
    HubInventoryRecord,
    HubInventoryScan,
    HubStaffShift,
)
from app.models.manifest import Manifest
from app.models.shipment import Shipment
from app.models.user import User


def build_single_hub_report(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    days: int = 7,
) -> Dict[str, Any]:
    _t0 = time.perf_counter()
    now = datetime.datetime.utcnow()
    window = max(1, min(int(days or 7), 90))
    since = now - datetime.timedelta(days=window)
    cutoff_24h = now - datetime.timedelta(hours=24)
    cutoff_48h = now - datetime.timedelta(hours=48)

    # 1. Inbound & Outbound Shipment Flow (single SQL CASE aggregate)
    ship_agg = (
        db.query(
            func.sum(
                case(
                    (
                        and_(
                            Shipment.status.in_(
                                (
                                    "received_hub",
                                    "weight_verified",
                                    "processing",
                                    "dispatched",
                                    "in_transit",
                                    "out_for_delivery",
                                    "delivered",
                                )
                            ),
                            Shipment.updated_at >= since,
                        ),
                        1,
                    ),
                    else_=0,
                )
            ).label("inbound"),
            func.sum(
                case(
                    (
                        and_(
                            Shipment.status.in_(
                                ("dispatched", "in_transit", "out_for_delivery", "delivered")
                            ),
                            Shipment.updated_at >= since,
                        ),
                        1,
                    ),
                    else_=0,
                )
            ).label("outbound"),
        )
        .filter(Shipment.tenant_id == tenant_id, Shipment.hub_id == hub.id)
        .first()
    )
    inbound_shipments = int(ship_agg.inbound or 0) if ship_agg else 0
    outbound_shipments = int(ship_agg.outbound or 0) if ship_agg else 0

    inward_scans = (
        db.query(func.count(HubInventoryScan.id))
        .filter(
            HubInventoryScan.tenant_id == tenant_id,
            HubInventoryScan.hub_id == hub.id,
            HubInventoryScan.scan_type == "inward",
            HubInventoryScan.scanned_at >= since,
        )
        .scalar()
        or 0
    )
    manifests_dispatched = (
        db.query(func.count(Manifest.id))
        .filter(
            Manifest.tenant_id == tenant_id,
            Manifest.hub_id == hub.id,
            Manifest.status.in_(("dispatched", "completed")),
            Manifest.created_at >= since,
        )
        .scalar()
        or 0
    )

    # 2. Physical Custody Inventory & Aging (O(1) memory SQL CASE aggregate)
    inv_agg = (
        db.query(
            func.count(HubInventoryRecord.id).label("total"),
            func.sum(
                case(
                    (HubInventoryRecord.condition_status.in_(("damaged", "tampered")), 1),
                    else_=0,
                )
            ).label("damaged"),
            func.sum(
                case(
                    (HubInventoryRecord.condition_status == "missing", 1),
                    else_=0,
                )
            ).label("missing"),
            func.sum(
                case(
                    (
                        and_(
                            HubInventoryRecord.arrived_at.isnot(None),
                            HubInventoryRecord.arrived_at <= cutoff_48h,
                        ),
                        1,
                    ),
                    else_=0,
                )
            ).label("over_48h"),
            func.sum(
                case(
                    (
                        and_(
                            HubInventoryRecord.arrived_at.isnot(None),
                            HubInventoryRecord.arrived_at > cutoff_48h,
                            HubInventoryRecord.arrived_at <= cutoff_24h,
                        ),
                        1,
                    ),
                    else_=0,
                )
            ).label("b24_48h"),
            func.sum(
                case(
                    (
                        or_(
                            HubInventoryRecord.arrived_at.is_(None),
                            HubInventoryRecord.arrived_at > cutoff_24h,
                        ),
                        1,
                    ),
                    else_=0,
                )
            ).label("under_24h"),
        )
        .filter(
            HubInventoryRecord.tenant_id == tenant_id,
            HubInventoryRecord.hub_id == hub.id,
            HubInventoryRecord.custody_state != "released",
        )
        .first()
    )
    inventory_count = int(inv_agg.total or 0) if inv_agg else 0
    damaged_count = int(inv_agg.damaged or 0) if inv_agg else 0
    missing_count = int(inv_agg.missing or 0) if inv_agg else 0
    aging_buckets = {
        "under_24h": int(inv_agg.under_24h or 0) if inv_agg else 0,
        "24_to_48h": int(inv_agg.b24_48h or 0) if inv_agg else 0,
        "over_48h": int(inv_agg.over_48h or 0) if inv_agg else 0,
    }

    unscanned_attributed_count = int(
        db.query(func.count(Shipment.id))
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.hub_id == hub.id,
            Shipment.status.in_(("received_hub", "weight_verified", "processing")),
            ~exists().where(
                and_(
                    HubInventoryRecord.shipment_id == Shipment.id,
                    HubInventoryRecord.tenant_id == tenant_id,
                    HubInventoryRecord.hub_id == hub.id,
                    HubInventoryRecord.custody_state != "released",
                )
            ),
        )
        .scalar()
        or 0
    )

    # 3. Handover Queue Health (single SQL CASE aggregate)
    ho_agg = (
        db.query(
            func.sum(
                case(
                    (
                        and_(
                            HubHandover.to_hub_id == hub.id,
                            HubHandover.status.in_(("pending", "in_transit", "arrived")),
                        ),
                        1,
                    ),
                    else_=0,
                )
            ).label("pend_in"),
            func.sum(
                case(
                    (
                        and_(
                            HubHandover.from_hub_id == hub.id,
                            HubHandover.status.in_(("pending", "in_transit", "arrived")),
                        ),
                        1,
                    ),
                    else_=0,
                )
            ).label("pend_out"),
            func.sum(
                case(
                    (
                        and_(
                            HubHandover.status == "discrepancy",
                            HubHandover.created_at >= since,
                        ),
                        1,
                    ),
                    else_=0,
                )
            ).label("disc"),
            func.sum(
                case(
                    (
                        and_(
                            HubHandover.status == "acknowledged",
                            HubHandover.created_at >= since,
                        ),
                        1,
                    ),
                    else_=0,
                )
            ).label("ack"),
        )
        .filter(
            HubHandover.tenant_id == tenant_id,
            or_(HubHandover.from_hub_id == hub.id, HubHandover.to_hub_id == hub.id),
        )
        .first()
    )
    pending_incoming_handovers = int(ho_agg.pend_in or 0) if ho_agg else 0
    pending_outgoing_handovers = int(ho_agg.pend_out or 0) if ho_agg else 0
    discrepancy_handovers = int(ho_agg.disc or 0) if ho_agg else 0
    acknowledged_handovers = int(ho_agg.ack or 0) if ho_agg else 0

    # 4. Dispatch Floor Lanes & Capacity Utilization (single SQL aggregate)
    lane_agg = (
        db.query(
            func.count(HubDispatchLane.id).label("total"),
            func.sum(
                case((HubDispatchLane.status.in_(("open", "loading")), 1), else_=0)
            ).label("active"),
            func.sum(
                case((HubDispatchLane.status == "dispatched", 1), else_=0)
            ).label("dispatched"),
        )
        .filter(HubDispatchLane.tenant_id == tenant_id, HubDispatchLane.hub_id == hub.id)
        .first()
    )
    total_lanes = int(lane_agg.total or 0) if lane_agg else 0
    active_lanes = int(lane_agg.active or 0) if lane_agg else 0
    dispatched_lanes = int(lane_agg.dispatched or 0) if lane_agg else 0

    active_load = inventory_count + unscanned_attributed_count
    daily_cap = int(hub.daily_capacity or 0)
    capacity_utilization_pct = (
        round((active_load / daily_cap) * 100.0, 1) if daily_cap > 0 else 0.0
    )

    # 5. Staff & Productivity
    staff_rows = (
        db.query(User.id, User.full_name, User.email, User.role, User.is_active, User.is_on_duty)
        .filter(User.tenant_id == tenant_id, User.hub_id == hub.id)
        .all()
    )
    staff_map = {r.id: r for r in staff_rows}
    scan_counts_rows = (
        db.query(HubInventoryScan.scanner_id, func.count(HubInventoryScan.id))
        .filter(
            HubInventoryScan.tenant_id == tenant_id,
            HubInventoryScan.hub_id == hub.id,
            HubInventoryScan.scanned_at >= since,
            HubInventoryScan.scanner_id.isnot(None),
        )
        .group_by(HubInventoryScan.scanner_id)
        .all()
    )
    total_scans_in_window = sum(int(cnt) for _, cnt in scan_counts_rows)
    staff_productivity = []
    for uid, cnt in sorted(scan_counts_rows, key=lambda x: x[1], reverse=True)[:10]:
        u = staff_map.get(uid)
        staff_productivity.append(
            {
                "user_id": uid,
                "name": (u.full_name or u.email) if u else f"User #{uid}",
                "role": u.role if u else "staff",
                "scans_count": int(cnt),
            }
        )

    shift_agg = (
        db.query(
            func.sum(case((HubStaffShift.status == "active", 1), else_=0)).label("active"),
            func.sum(
                case(
                    (
                        and_(
                            HubStaffShift.status == "completed",
                            HubStaffShift.created_at >= since,
                        ),
                        1,
                    ),
                    else_=0,
                )
            ).label("completed"),
        )
        .filter(HubStaffShift.hub_id == hub.id)
        .first()
    )
    shifts_active = int(shift_agg.active or 0) if shift_agg else 0
    shifts_completed = int(shift_agg.completed or 0) if shift_agg else 0

    # 6. Exceptions Breakdown (SQL GROUP BY)
    exc_rows = (
        db.query(Exception_.exception_type, func.count(Exception_.id))
        .join(Shipment, Exception_.shipment_id == Shipment.id)
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.hub_id == hub.id,
            Exception_.status == "open",
        )
        .group_by(Exception_.exception_type)
        .all()
    )
    exc_counter: Dict[str, int] = {}
    open_exceptions_count = 0
    for et, cnt in exc_rows:
        c = int(cnt or 0)
        open_exceptions_count += c
        if et:
            exc_counter[et] = c

    payload = {
        "hub_id": hub.id,
        "hub_name": hub.name,
        "hub_code": hub.code,
        "hub_type": getattr(hub, "hub_type", "spoke"),
        "city": hub.city,
        "state": hub.state,
        "is_active": bool(hub.is_active),
        "daily_capacity": daily_cap,
        "window_days": window,
        "inbound_shipments": inbound_shipments,
        "inward_scans": int(inward_scans),
        "outbound_shipments": outbound_shipments,
        "manifests_dispatched": int(manifests_dispatched),
        "inventory_count": inventory_count,
        "unscanned_attributed_count": unscanned_attributed_count,
        "damaged_count": damaged_count,
        "missing_count": missing_count,
        "aging_under_24h": aging_buckets["under_24h"],
        "aging_24_to_48h": aging_buckets["24_to_48h"],
        "aging_over_48h": aging_buckets["over_48h"],
        "pending_incoming_handovers": pending_incoming_handovers,
        "pending_outgoing_handovers": pending_outgoing_handovers,
        "discrepancy_handovers": discrepancy_handovers,
        "acknowledged_handovers": acknowledged_handovers,
        "total_lanes": total_lanes,
        "active_lanes": active_lanes,
        "dispatched_lanes": dispatched_lanes,
        "capacity_utilization_pct": capacity_utilization_pct,
        "staff_count": len(staff_rows),
        "active_staff_count": sum(1 for u in staff_rows if u.is_active),
        "on_duty_staff_count": sum(
            1 for u in staff_rows if u.is_active and u.is_on_duty
        ),
        "total_scans": total_scans_in_window,
        "shifts_active": shifts_active,
        "shifts_completed": shifts_completed,
        "open_exceptions_count": open_exceptions_count,
        "exceptions_breakdown": exc_counter,
        "staff_productivity": staff_productivity,
    }
    _emit_report_obs(
        tenant_id, hub.id, (time.perf_counter() - _t0) * 1000.0, window
    )
    return payload


def _emit_report_obs(tenant_id: int, hub_id: int, elapsed_ms: float, window: int) -> None:
    record_report_latency(tenant_id, elapsed_ms)
    log_hub_event(
        "hub.report.generate",
        tenant_id=tenant_id,
        hub_id=hub_id,
        actor_id=None,
        latency_ms=elapsed_ms,
        details={"window_days": window},
    )


def build_network_hub_reports(
    db: Session,
    *,
    tenant_id: int,
    current_user: User,
    days: int = 7,
) -> Dict[str, Any]:
    q = db.query(Hub).filter(Hub.tenant_id == tenant_id)
    if (current_user.role or "").lower() in (
        "hub_manager",
        "sorting_staff",
        "dispatch_staff",
    ):
        if current_user.hub_id is None:
            hubs: List[Hub] = []
        else:
            hubs = q.filter(Hub.id == current_user.hub_id).all()
    else:
        hubs = q.order_by(Hub.name.asc()).all()

    hub_reports = [
        build_single_hub_report(db, tenant_id=tenant_id, hub=h, days=days) for h in hubs
    ]
    return {
        "window_days": max(1, min(int(days or 7), 90)),
        "total_hubs": len(hub_reports),
        "active_hubs": sum(1 for r in hub_reports if r["is_active"]),
        "total_inventory": sum(r["inventory_count"] for r in hub_reports),
        "total_inbound": sum(r["inbound_shipments"] for r in hub_reports),
        "total_outbound": sum(r["outbound_shipments"] for r in hub_reports),
        "total_pending_handovers": sum(
            r["pending_incoming_handovers"] + r["pending_outgoing_handovers"]
            for r in hub_reports
        ),
        "total_over_48h": sum(r["aging_over_48h"] for r in hub_reports),
        "total_open_exceptions": sum(r["open_exceptions_count"] for r in hub_reports),
        "total_staff": sum(r["staff_count"] for r in hub_reports),
        "total_on_duty_staff": sum(r["on_duty_staff_count"] for r in hub_reports),
        "total_daily_capacity": sum(r["daily_capacity"] for r in hub_reports),
        "hubs": hub_reports,
    }


def get_hub_dashboard_summary(
    db: Session, *, tenant_id: int, hub: Hub, days: int = 7
) -> Dict[str, Any]:
    """Return high-level KPI summary for a hub dashboard."""
    rep = build_single_hub_report(db, tenant_id=tenant_id, hub=hub, days=days)
    return {
        "hub_id": rep["hub_id"],
        "hub_name": rep["hub_name"],
        "window_days": rep["window_days"],
        "inbound_shipments": rep["inbound_shipments"],
        "outbound_shipments": rep["outbound_shipments"],
        "inventory_count": rep["inventory_count"],
        "pending_incoming_handovers": rep["pending_incoming_handovers"],
        "pending_outgoing_handovers": rep["pending_outgoing_handovers"],
        "capacity_utilization_pct": rep["capacity_utilization_pct"],
        "open_exceptions_count": rep["open_exceptions_count"],
    }


def get_hub_operational_report(
    db: Session, *, tenant_id: int, hub: Hub, days: int = 7
) -> Dict[str, Any]:
    """Return full operational report for a hub over `days`."""
    return build_single_hub_report(db, tenant_id=tenant_id, hub=hub, days=days)


def get_hub_inventory_report(
    db: Session, *, tenant_id: int, hub: Hub, days: int = 7
) -> Dict[str, Any]:
    """Return inventory custody, damage/missing & aging metrics for a hub."""
    rep = build_single_hub_report(db, tenant_id=tenant_id, hub=hub, days=days)
    return {
        "hub_id": rep["hub_id"],
        "inventory_count": rep["inventory_count"],
        "damaged_count": rep["damaged_count"],
        "missing_count": rep["missing_count"],
        "aging_under_24h": rep["aging_under_24h"],
        "aging_24_to_48h": rep["aging_24_to_48h"],
        "aging_over_48h": rep["aging_over_48h"],
        "open_exceptions_count": rep["open_exceptions_count"],
        "exceptions_breakdown": rep["exceptions_breakdown"],
    }


def get_hub_handover_report(
    db: Session, *, tenant_id: int, hub: Hub, days: int = 7
) -> Dict[str, Any]:
    """Return inter-hub handover flow & discrepancy counts for a hub."""
    rep = build_single_hub_report(db, tenant_id=tenant_id, hub=hub, days=days)
    return {
        "hub_id": rep["hub_id"],
        "pending_incoming_handovers": rep["pending_incoming_handovers"],
        "pending_outgoing_handovers": rep["pending_outgoing_handovers"],
        "acknowledged_handovers": rep["acknowledged_handovers"],
        "discrepancy_handovers": rep["discrepancy_handovers"],
    }


def get_hub_dispatch_report(
    db: Session, *, tenant_id: int, hub: Hub, days: int = 7
) -> Dict[str, Any]:
    """Return dispatch lanes, staged counts & manifest throughput for a hub."""
    rep = build_single_hub_report(db, tenant_id=tenant_id, hub=hub, days=days)
    return {
        "hub_id": rep["hub_id"],
        "outbound_shipments": rep["outbound_shipments"],
        "manifests_dispatched": rep["manifests_dispatched"],
        "total_lanes": rep["total_lanes"],
        "active_lanes": rep["active_lanes"],
        "dispatched_lanes": rep["dispatched_lanes"],
    }


def get_hub_staff_report(
    db: Session, *, tenant_id: int, hub: Hub, days: int = 7
) -> Dict[str, Any]:
    """Return crew headcount, duty status, shifts & scan productivity for a hub."""
    rep = build_single_hub_report(db, tenant_id=tenant_id, hub=hub, days=days)
    return {
        "hub_id": rep["hub_id"],
        "staff_count": rep["staff_count"],
        "active_staff_count": rep["active_staff_count"],
        "on_duty_staff_count": rep["on_duty_staff_count"],
        "total_scans": rep["total_scans"],
        "shifts_active": rep["shifts_active"],
        "shifts_completed": rep["shifts_completed"],
        "staff_productivity": rep["staff_productivity"],
    }


def get_hub_performance_report(
    db: Session, *, tenant_id: int, hub: Hub, days: int = 7
) -> Dict[str, Any]:
    """Return SLA capacity utilization, aging and scan throughput KPIs for a hub."""
    rep = build_single_hub_report(db, tenant_id=tenant_id, hub=hub, days=days)
    return {
        "hub_id": rep["hub_id"],
        "window_days": rep["window_days"],
        "daily_capacity": rep["daily_capacity"],
        "capacity_utilization_pct": rep["capacity_utilization_pct"],
        "inward_scans": rep["inward_scans"],
        "outbound_shipments": rep["outbound_shipments"],
        "aging_over_48h": rep["aging_over_48h"],
        "discrepancy_handovers": rep["discrepancy_handovers"],
    }
