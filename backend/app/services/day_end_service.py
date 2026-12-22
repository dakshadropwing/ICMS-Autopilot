"""Shared Authoritative IST Day-End Reporting & Closure Service.

Single source of truth consumed by Admin Day-End API endpoints and the
Operations & Logistics AI tools. Preserves IST bounds, GST/profit math,
reconciliation anomalies, health score rules, and immutable AuditLog snapshots.
"""
import datetime
import json
from typing import Any, Dict, List, Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.timeutils import ist_day_bounds, ist_now
from app.models.audit_log import AuditLog
from app.models.cash import CashTransaction
from app.models.incentive import StaffIncentive
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.user import User

DAY_END_ALLOWED_ROLES = (
    "superadmin",
    "admin",
    "operations",
    "finance",
    "hub_manager",
    "crm",
    "marketing",
)


class DayEndServiceError(Exception):
    """Domain error carrying an HTTP-compatible status code and detail."""

    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


def get_ist_today() -> datetime.date:
    """Return current calendar date in IST (Asia/Kolkata, UTC+05:30)."""
    return ist_now().date()


def evaluate_day_end_flags_and_health(report: Dict[str, Any]) -> Dict[str, Any]:
    """Compute reconciliation warning flags, closure blockers, and EOD health score."""
    flags: List[str] = []
    blockers: List[Dict[str, Any]] = []

    if report["cash_unreconciled"] > 0:
        msg = f"₹{report['cash_unreconciled']:,.2f} in collected cash remains unreconciled with accounts."
        flags.append(msg)
        blockers.append({
            "code": "unreconciled_cash",
            "severity": "warning",
            "amount": report["cash_unreconciled"],
            "message": msg,
        })
    if report["pending_amount"] > 0:
        msg = f"₹{report['pending_amount']:,.2f} pending balance across daily shipments."
        flags.append(msg)
        blockers.append({
            "code": "pending_amount",
            "severity": "warning",
            "amount": report["pending_amount"],
            "message": msg,
        })
    if report["ndr"] > 0:
        msg = f"{report['ndr']} shipment(s) currently in Non-Delivery Exception (NDR)."
        flags.append(msg)
        blockers.append({
            "code": "open_ndr",
            "severity": "warning",
            "count": report["ndr"],
            "message": msg,
        })
    if report["pending"] > 0:
        msg = f"{report['pending']} shipment(s) pending pickup execution."
        flags.append(msg)
        blockers.append({
            "code": "pending_pickups",
            "severity": "warning",
            "count": report["pending"],
            "message": msg,
        })

    score = 100
    if report["cash_unreconciled"] > 0:
        score -= 15
    if report["pending_amount"] > 0:
        score -= 10
    if report["ndr"] > 0:
        score -= 15
    if report["pending"] > 0:
        score -= 10
    health_score = max(50, score)

    return {
        "flags": flags,
        "blockers": blockers,
        "health_score": health_score,
    }


def compute_day_end_summary(
    db: Session,
    *,
    date: Optional[datetime.date] = None,
    tenant_id: int,
) -> Dict[str, Any]:
    """Compute authoritative operational and financial KPIs for one IST day."""
    target_date = date or get_ist_today()
    start, end = ist_day_bounds(target_date)

    booked_q = db.query(Shipment).filter(
        Shipment.tenant_id == tenant_id,
        Shipment.created_at >= start,
        Shipment.created_at < end,
    )
    total_bookings = booked_q.count()
    total_revenue = booked_q.with_entities(func.sum(Shipment.total_price)).scalar() or 0.0
    total_carrier_cost = booked_q.with_entities(func.sum(Shipment.base_price)).scalar() or 0.0

    net_rev = round(float(total_revenue) / 1.18, 2)
    gst_col = round(float(total_revenue) - net_rev, 2)
    gross_prof = round(net_rev - float(total_carrier_cost), 2)
    margin_pct = round((gross_prof / net_rev * 100.0), 2) if net_rev > 0 else 0.0

    day_incentives = (
        db.query(func.sum(StaffIncentive.amount))
        .join(Shipment, StaffIncentive.shipment_id == Shipment.id)
        .filter(
            Shipment.tenant_id == tenant_id,
            StaffIncentive.created_at >= start,
            StaffIncentive.created_at < end,
        )
        .scalar()
        or 0.0
    )

    def _moved(*statuses: str) -> int:
        return (
            db.query(func.count(func.distinct(TrackingEvent.shipment_id)))
            .join(Shipment, TrackingEvent.shipment_id == Shipment.id)
            .filter(
                Shipment.tenant_id == tenant_id,
                TrackingEvent.timestamp >= start,
                TrackingEvent.timestamp < end,
                TrackingEvent.status.in_(statuses),
            )
            .scalar()
            or 0
        )

    cash_collected = (
        db.query(func.sum(CashTransaction.amount))
        .join(Shipment, CashTransaction.shipment_id == Shipment.id)
        .filter(
            Shipment.tenant_id == tenant_id,
            CashTransaction.collected_at >= start,
            CashTransaction.collected_at < end,
        )
        .scalar()
        or 0.0
    )
    cash_unreconciled = (
        db.query(func.sum(CashTransaction.amount))
        .join(Shipment, CashTransaction.shipment_id == Shipment.id)
        .filter(
            Shipment.tenant_id == tenant_id,
            CashTransaction.collected_at >= start,
            CashTransaction.collected_at < end,
            CashTransaction.is_reconciled.is_(False),
        )
        .scalar()
        or 0.0
    )

    bank_collected = (
        booked_q.filter(
            Shipment.payment_mode.in_(
                ["prepaid_online", "online", "card", "bank", "netbanking", "upi", "wallet"]
            ),
            Shipment.payment_status == "paid",
        )
        .with_entities(func.sum(Shipment.total_price))
        .scalar()
        or 0.0
    )

    pending_amount = (
        booked_q.filter(Shipment.payment_status != "paid")
        .with_entities(func.sum(Shipment.total_price))
        .scalar()
        or 0.0
    )

    pending = booked_q.filter(
        Shipment.status.in_(["pending", "booked", "confirmed", "pickup_assigned"])
    ).count()

    day_shipments = booked_q.order_by(Shipment.created_at.asc()).limit(15).all()

    rider_ids = [s.assigned_rider_id for s in day_shipments if s.assigned_rider_id]
    riders_map: Dict[int, str] = {}
    if rider_ids:
        riders = db.query(User).filter(User.id.in_(rider_ids)).all()
        riders_map = {r.id: (r.full_name or r.email) for r in riders}

    pickups_list: List[Dict[str, Any]] = []
    for idx, s in enumerate(day_shipments, start=1):
        is_cash = (s.payment_mode or "").lower() in ("cash_on_pickup", "pay_on_pickup", "cod", "cash")
        is_paid = s.payment_status in ("paid", "cash_collected")
        amt = float(s.total_price or 0.0)

        slot_code = "M"
        if s.pickup_slot:
            lower_slot = s.pickup_slot.lower()
            if any(x in lower_slot for x in ["afternoon", "12", "13", "14", "15"]):
                slot_code = "A"
            elif any(x in lower_slot for x in ["evening", "16", "17", "18", "19"]):
                slot_code = "E"
        elif s.created_at:
            h = s.created_at.hour
            if 12 <= h < 16:
                slot_code = "A"
            elif h >= 16:
                slot_code = "E"

        cash_val = amt if (is_cash and is_paid) else 0.0
        bank_val = amt if (not is_cash and is_paid) else 0.0
        pending_val = amt if not is_paid else 0.0

        pickups_list.append({
            "s_no": idx,
            "awb": s.awb_number or s.carrier_awb or s.booking_number or "",
            "customer_name": s.sender_name or f"Customer #{s.id}",
            "phone_number": s.sender_phone or "-",
            "pickup_area": s.sender_city or (s.sender_address[:20] if s.sender_address else "Chennai"),
            "pickup_time": slot_code,
            "staff_name": riders_map.get(s.assigned_rider_id) or "Staff",
            "staff_area": s.sender_city or "Chennai Central",
            "payment_cash": round(cash_val, 2),
            "payment_bank": round(bank_val, 2),
            "total_cash": round(cash_val, 2),
            "total_bank": round(bank_val, 2),
            "pending": round(pending_val, 2),
        })

    is_closed = bool(
        db.query(AuditLog)
        .filter(
            AuditLog.tenant_id == tenant_id,
            AuditLog.action == "EOD_DAY_END_CLOSED",
            AuditLog.entity_id == target_date.isoformat(),
        )
        .first()
    )

    return {
        "date": target_date.isoformat(),
        "total_bookings": total_bookings,
        "pending": pending,
        "total_revenue": round(float(total_revenue), 2),
        "net_revenue": net_rev,
        "gst_collected": gst_col,
        "carrier_costs": round(float(total_carrier_cost), 2),
        "gross_profit": gross_prof,
        "gross_margin_percentage": margin_pct,
        "staff_incentives": round(float(day_incentives), 2),
        "picked_up": _moved("picked_up"),
        "in_transit": _moved("in_transit", "dispatched", "out_for_delivery"),
        "delivered": _moved("delivered"),
        "cancelled": _moved("cancelled"),
        "ndr": _moved("ndr"),
        "cash_collected": round(float(cash_collected), 2),
        "cash_unreconciled": round(float(cash_unreconciled), 2),
        "bank_collected": round(float(bank_collected), 2),
        "pending_amount": round(float(pending_amount), 2),
        "pickups": pickups_list,
        "is_closed": is_closed,
    }


def _authorize_day_end_actor(actor: Optional[User], tenant_id: int) -> None:
    if not actor or not actor.is_active:
        raise DayEndServiceError(403, "Inactive or missing caller cannot close day-end reports.")
    role = (actor.role or "").lower()
    if role not in DAY_END_ALLOWED_ROLES:
        raise DayEndServiceError(403, f"Role '{actor.role}' is not permitted to close day-end reports.")
    if role != "superadmin" and actor.tenant_id != tenant_id:
        raise DayEndServiceError(403, "Cross-tenant day-end closure is forbidden.")


def execute_day_end_closure(
    db: Session,
    *,
    date: Optional[datetime.date] = None,
    tenant_id: int,
    actor: User,
    notes: Optional[str] = None,
    reject_on_warnings: bool = False,
    commit: bool = True,
) -> Dict[str, Any]:
    """Validate authorization/rules and persist an immutable EOD closure snapshot."""
    _authorize_day_end_actor(actor, tenant_id)

    target_date = date or get_ist_today()
    if target_date > get_ist_today():
        raise DayEndServiceError(400, f"Cannot close day-end report for future IST date {target_date.isoformat()}.")

    existing = (
        db.query(AuditLog)
        .filter(
            AuditLog.tenant_id == tenant_id,
            AuditLog.action == "EOD_DAY_END_CLOSED",
            AuditLog.entity_id == target_date.isoformat(),
        )
        .order_by(AuditLog.created_at.asc())
        .first()
    )

    report = compute_day_end_summary(db, date=target_date, tenant_id=tenant_id)
    if existing is not None:
        try:
            snap = json.loads(existing.new_value or "{}")
        except Exception:
            snap = {}
        return {
            "success": True,
            "already_closed": True,
            "date": target_date.isoformat(),
            "is_closed": True,
            "health_score": snap.get("health_score", 100),
            "flags": snap.get("flags", []),
            "closed_at": existing.created_at.isoformat() if existing.created_at else None,
            "closed_by": existing.actor_email,
            "report": report,
            "message": f"EOD for {target_date.isoformat()} was already closed.",
        }

    eval_res = evaluate_day_end_flags_and_health(report)
    flags = eval_res["flags"]
    health_score = eval_res["health_score"]

    if reject_on_warnings and flags:
        raise DayEndServiceError(
            409,
            f"Day-end closure blocked by open reconciliation items: {' '.join(flags)}",
        )

    now = datetime.datetime.utcnow()
    audit_entry = AuditLog(
        tenant_id=tenant_id,
        actor_id=actor.id,
        actor_email=actor.email,
        actor_role=actor.role,
        action="EOD_DAY_END_CLOSED",
        entity_type="DayEndReport",
        entity_id=target_date.isoformat(),
        new_value=json.dumps({
            "health_score": health_score,
            "flags": flags,
            "total_bookings": report["total_bookings"],
            "total_revenue": report["total_revenue"],
            "gross_profit": report["gross_profit"],
            "cash_collected": report["cash_collected"],
            "cash_unreconciled": report["cash_unreconciled"],
            "carrier_costs": report["carrier_costs"],
        }),
        reason=notes or f"Automated EOD Closure for {target_date.isoformat()} by {actor.full_name or actor.email}",
        created_at=now,
    )
    db.add(audit_entry)
    if commit:
        db.commit()

    # Keep response `report["is_closed"]` true right after closure
    report["is_closed"] = True
    return {
        "success": True,
        "already_closed": False,
        "date": target_date.isoformat(),
        "is_closed": True,
        "health_score": health_score,
        "flags": flags,
        "closed_at": now.isoformat(),
        "closed_by": actor.full_name or actor.email,
        "report": report,
        "message": f"EOD for {target_date.isoformat()} closed successfully with Health Score {health_score}%.",
    }


def get_day_end_history(
    db: Session,
    *,
    tenant_id: int,
    skip: int = 0,
    limit: int = 30,
) -> List[Dict[str, Any]]:
    """Return past immutable EOD closure snapshots for a tenant, newest first."""
    entries = (
        db.query(AuditLog)
        .filter(
            AuditLog.action == "EOD_DAY_END_CLOSED",
            AuditLog.tenant_id == tenant_id,
        )
        .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )
    result: List[Dict[str, Any]] = []
    for e in entries:
        try:
            data = json.loads(e.new_value or "{}")
        except Exception:
            data = {}
        result.append({
            "id": e.id,
            "date": e.entity_id,
            "closed_at": e.created_at.isoformat() if e.created_at else None,
            "closed_by": e.actor_email,
            "health_score": data.get("health_score"),
            "flags": data.get("flags", []),
            "total_bookings": data.get("total_bookings"),
            "total_revenue": data.get("total_revenue"),
            "gross_profit": data.get("gross_profit"),
            "cash_collected": data.get("cash_collected"),
            "cash_unreconciled": data.get("cash_unreconciled"),
            "carrier_costs": data.get("carrier_costs"),
            "reason": e.reason,
        })
    return result
