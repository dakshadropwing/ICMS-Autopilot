"""Staff Incentive Engine, Policies, Operational Metrics, Workflow & Payments Sync."""
import datetime
import json
import logging
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session, selectinload

from app.models.delivery import NonDeliveryReport, ProofOfDelivery
from app.models.incentive import IncentivePolicy, StaffIncentive
from app.models.payment import Payment
from app.models.shipment import Shipment
from app.models.user import User
from app.services import audit_service, wallet_service

logger = logging.getLogger("icms.incentives")

FIELD_STAFF_ROLES = ("pickup_executive", "driver", "rider")
APPROVER_ROLES = ("superadmin", "admin", "finance")
RATES = {
    "pickup_completed": 50.0,
    "delivery_completed": 75.0,
    "ontime_bonus": 25.0,
    "lead_converted": 100.0,
}


def _safe_json(raw: Optional[str], default: Any = None) -> Any:
    if not raw:
        return default
    try:
        return json.loads(raw)
    except Exception:
        return default


def _month_bounds(period_month: Optional[str] = None) -> tuple[str, datetime.datetime, datetime.datetime]:
    now = datetime.datetime.utcnow()
    if period_month:
        clean = period_month.strip()[:7]
        try:
            start = datetime.datetime.strptime(clean, "%Y-%m")
        except ValueError:
            raise HTTPException(422, "period_month must use YYYY-MM format.")
    else:
        clean = now.strftime("%Y-%m")
        start = datetime.datetime(now.year, now.month, 1)
    if start.month == 12:
        end = datetime.datetime(start.year + 1, 1, 1)
    else:
        end = datetime.datetime(start.year, start.month + 1, 1)
    return clean, start, end


# ---------------------------------------------------------------------------
# Policies
# ---------------------------------------------------------------------------

def get_or_create_active_policy(db: Session, tenant_id: int) -> IncentivePolicy:
    policy = (
        db.query(IncentivePolicy)
        .filter(IncentivePolicy.tenant_id == tenant_id, IncentivePolicy.is_active.is_(True))
        .order_by(IncentivePolicy.version.desc(), IncentivePolicy.id.desc())
        .first()
    )
    if not policy:
        policy = IncentivePolicy(
            tenant_id=tenant_id,
            name="Default Field Bonus Policy",
            version=1,
            pickup_bonus_amount=50.0,
            delivery_bonus_amount=75.0,
            ontime_bonus_amount=25.0,
            monthly_pickup_target=50,
            monthly_delivery_target=50,
            target_bonus_amount=1000.0,
            slabs_json=json.dumps([{"min_completed": 25, "bonus": 300.0}, {"min_completed": 60, "bonus": 750.0}]),
            eligibility_roles_json=json.dumps(list(FIELD_STAFF_ROLES)),
            is_active=True,
        )
        db.add(policy)
        db.commit()
        db.refresh(policy)
    return policy


def serialize_policy(p: IncentivePolicy) -> Dict[str, Any]:
    return {
        "id": p.id,
        "tenant_id": p.tenant_id,
        "name": p.name,
        "version": p.version,
        "pickup_bonus_amount": p.pickup_bonus_amount,
        "delivery_bonus_amount": p.delivery_bonus_amount,
        "ontime_bonus_amount": p.ontime_bonus_amount,
        "monthly_pickup_target": p.monthly_pickup_target,
        "monthly_delivery_target": p.monthly_delivery_target,
        "target_bonus_amount": p.target_bonus_amount,
        "max_monthly_cap": p.max_monthly_cap,
        "slabs": _safe_json(p.slabs_json, []),
        "extra_categories": _safe_json(p.extra_categories_json, []),
        "eligibility_roles": _safe_json(p.eligibility_roles_json, list(FIELD_STAFF_ROLES)),
        "effective_from": p.effective_from.isoformat() if p.effective_from else None,
        "effective_to": p.effective_to.isoformat() if p.effective_to else None,
        "is_active": p.is_active,
        "created_at": p.created_at.isoformat() if p.created_at else None,
    }


def list_policies(db: Session, tenant_id: int) -> List[Dict[str, Any]]:
    get_or_create_active_policy(db, tenant_id)
    rows = (
        db.query(IncentivePolicy)
        .filter(IncentivePolicy.tenant_id == tenant_id)
        .order_by(IncentivePolicy.version.desc(), IncentivePolicy.id.desc())
        .all()
    )
    return [serialize_policy(p) for p in rows]


def create_or_version_policy(db: Session, tenant_id: int, data: Dict[str, Any], actor: User) -> IncentivePolicy:
    if (actor.role or "").lower() not in APPROVER_ROLES:
        raise HTTPException(403, "Only superadmin, admin, or finance can configure incentive policies.")
    for k in ("pickup_bonus_amount", "delivery_bonus_amount", "ontime_bonus_amount", "target_bonus_amount", "max_monthly_cap"):
        if data.get(k) is not None and float(data[k]) < 0:
            raise HTTPException(422, f"{k} cannot be negative.")
    current_max = (
        db.query(func.max(IncentivePolicy.version))
        .filter(IncentivePolicy.tenant_id == tenant_id)
        .scalar()
        or 0
    )
    if data.get("is_active", True):
        db.query(IncentivePolicy).filter(
            IncentivePolicy.tenant_id == tenant_id, IncentivePolicy.is_active.is_(True)
        ).update({"is_active": False})

    policy = IncentivePolicy(
        tenant_id=tenant_id,
        name=(data.get("name") or "Field Staff Performance Policy").strip(),
        version=int(current_max) + 1,
        pickup_bonus_amount=float(data.get("pickup_bonus_amount", 50.0)),
        delivery_bonus_amount=float(data.get("delivery_bonus_amount", 75.0)),
        ontime_bonus_amount=float(data.get("ontime_bonus_amount", 25.0)),
        monthly_pickup_target=int(data.get("monthly_pickup_target", 50)),
        monthly_delivery_target=int(data.get("monthly_delivery_target", 50)),
        target_bonus_amount=float(data.get("target_bonus_amount", 1000.0)),
        max_monthly_cap=float(data["max_monthly_cap"]) if data.get("max_monthly_cap") is not None else None,
        slabs_json=json.dumps(data.get("slabs") or []),
        extra_categories_json=json.dumps(data.get("extra_categories") or []),
        eligibility_roles_json=json.dumps(data.get("eligibility_roles") or list(FIELD_STAFF_ROLES)),
        effective_from=data.get("effective_from"),
        effective_to=data.get("effective_to"),
        is_active=bool(data.get("is_active", True)),
        created_by_user_id=actor.id,
    )
    db.add(policy)
    db.flush()
    audit_service.record(
        db,
        action="incentive_policy.created",
        actor=actor,
        entity_type="incentive_policy",
        entity_id=policy.id,
        new_value={"version": policy.version, "pickup_bonus": policy.pickup_bonus_amount, "delivery_bonus": policy.delivery_bonus_amount},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(policy)
    return policy


# ---------------------------------------------------------------------------
# Event Award (Preserved + Idempotent)
# ---------------------------------------------------------------------------

def award_incentive(
    db: Session,
    user_id: int,
    event_type: str,
    shipment_id: Optional[int] = None,
    custom_amount: Optional[float] = None,
    notes: Optional[str] = None,
) -> Optional[StaffIncentive]:
    """Award an incentive record if eligible (idempotent per user+shipment+event)."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        return None

    if shipment_id:
        existing = db.query(StaffIncentive).filter(
            StaffIncentive.user_id == user_id,
            StaffIncentive.shipment_id == shipment_id,
            StaffIncentive.event_type == event_type,
        ).first()
        if existing:
            return existing

    policy = get_or_create_active_policy(db, user.tenant_id) if user.tenant_id else None
    if custom_amount is not None:
        amount = float(custom_amount)
    elif policy and event_type == "pickup_completed":
        amount = float(policy.pickup_bonus_amount)
    elif policy and event_type == "delivery_completed":
        amount = float(policy.delivery_bonus_amount)
    elif policy and event_type == "ontime_bonus":
        amount = float(policy.ontime_bonus_amount)
    else:
        amount = RATES.get(event_type, 50.0)

    period_month = datetime.datetime.utcnow().strftime("%Y-%m")
    incentive = StaffIncentive(
        tenant_id=user.tenant_id,
        user_id=user_id,
        shipment_id=shipment_id,
        policy_id=policy.id if policy else None,
        policy_version=policy.version if policy else 1,
        period_month=period_month,
        role=user.role or "pickup_executive",
        event_type=event_type,
        amount=amount,
        deduction_amount=0.0,
        status="accrued",
        notes=notes or f"Automated incentive award for {event_type.replace('_', ' ')}",
    )
    db.add(incentive)
    db.commit()
    db.refresh(incentive)
    logger.info("INCENTIVE_AWARDED user_id=%s event=%s amount=INR %s", user_id, event_type, amount)
    return incentive


# ---------------------------------------------------------------------------
# Performance Calculation Engine
# ---------------------------------------------------------------------------

def _employee_code(user: User) -> str:
    return f"E-{100 + int(user.id)}"


def compute_period_incentives(
    db: Session,
    tenant_id: int,
    period_month: Optional[str] = None,
    dry_run: bool = True,
    actor: Optional[User] = None,
) -> Dict[str, Any]:
    month_key, start_dt, end_dt = _month_bounds(period_month)
    policy = get_or_create_active_policy(db, tenant_id)
    eligible_roles = tuple(_safe_json(policy.eligibility_roles_json, list(FIELD_STAFF_ROLES)))

    staff_list = (
        db.query(User)
        .filter(User.tenant_id == tenant_id, User.role.in_(eligible_roles))
        .order_by(User.id.asc())
        .all()
    )

    slabs = sorted(_safe_json(policy.slabs_json, []), key=lambda s: int(s.get("min_completed", 0)), reverse=True)
    shipments = (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.created_at >= start_dt,
            Shipment.created_at < end_dt,
        )
        .all()
    )
    pods = (
        db.query(ProofOfDelivery)
        .join(Shipment, ProofOfDelivery.shipment_id == Shipment.id)
        .filter(
            Shipment.tenant_id == tenant_id,
            ProofOfDelivery.delivered_at >= start_dt,
            ProofOfDelivery.delivered_at < end_dt,
        )
        .all()
    )
    ndrs = (
        db.query(NonDeliveryReport)
        .join(Shipment, NonDeliveryReport.shipment_id == Shipment.id)
        .filter(
            Shipment.tenant_id == tenant_id,
            NonDeliveryReport.logged_at >= start_dt,
            NonDeliveryReport.logged_at < end_dt,
        )
        .all()
    )

    # Pre-load existing incentives for idempotency checks
    existing_ship_keys = {
        (it.user_id, it.shipment_id, it.event_type)
        for it in db.query(StaffIncentive)
        .join(User, StaffIncentive.user_id == User.id)
        .filter(User.tenant_id == tenant_id, StaffIncentive.shipment_id.isnot(None))
        .all()
    }
    existing_period_keys = {
        (it.user_id, it.period_month, it.event_type)
        for it in db.query(StaffIncentive)
        .join(User, StaffIncentive.user_id == User.id)
        .filter(User.tenant_id == tenant_id, StaffIncentive.period_month == month_key)
        .all()
    }

    employee_rows: List[Dict[str, Any]] = []
    created_records: List[int] = []

    for staff in staff_list:
        assigned = [s for s in shipments if s.assigned_rider_id == staff.id]
        successful_pickup_ships = [
            s for s in assigned
            if s.pickup_verified_at is not None or (s.status or "").lower() in ("picked_up", "in_transit", "at_hub", "out_for_delivery", "delivered")
        ]
        failed_pickups = sum(1 for s in assigned if (s.status or "").lower() in ("cancelled", "pickup_failed"))
        ontime_pickups = sum(1 for s in successful_pickup_ships if s.pickup_verified_at is not None)

        staff_pods = [p for p in pods if p.delivered_by_id == staff.id]
        staff_ndrs = [n for n in ndrs if n.logged_by_id == staff.id]
        rto_cases = sum(1 for s in assigned if "rto" in (s.status or "").lower() or "return" in (s.status or "").lower())

        pickup_bonus = 0.0
        ontime_bonus = 0.0
        for s in successful_pickup_ships:
            pickup_bonus += float(policy.pickup_bonus_amount)
            if not dry_run and (staff.id, s.id, "pickup_completed") not in existing_ship_keys:
                rec = StaffIncentive(
                    tenant_id=tenant_id,
                    user_id=staff.id,
                    shipment_id=s.id,
                    policy_id=policy.id,
                    policy_version=policy.version,
                    period_month=month_key,
                    role=staff.role,
                    event_type="pickup_completed",
                    amount=float(policy.pickup_bonus_amount),
                    status="accrued",
                    snapshot_json=json.dumps({"booking_number": s.booking_number, "policy_version": policy.version, "pickup_verified": bool(s.pickup_verified_at)}),
                    notes=f"Pickup bonus for {s.booking_number} ({month_key})",
                )
                db.add(rec)
                db.flush()
                created_records.append(rec.id)
                existing_ship_keys.add((staff.id, s.id, "pickup_completed"))

            if s.pickup_verified_at is not None and policy.ontime_bonus_amount > 0:
                ontime_bonus += float(policy.ontime_bonus_amount)
                if not dry_run and (staff.id, s.id, "ontime_bonus") not in existing_ship_keys:
                    rec = StaffIncentive(
                        tenant_id=tenant_id,
                        user_id=staff.id,
                        shipment_id=s.id,
                        policy_id=policy.id,
                        policy_version=policy.version,
                        period_month=month_key,
                        role=staff.role,
                        event_type="ontime_bonus",
                        amount=float(policy.ontime_bonus_amount),
                        status="accrued",
                        snapshot_json=json.dumps({"booking_number": s.booking_number, "policy_version": policy.version}),
                        notes=f"On-time OTP pickup bonus for {s.booking_number}",
                    )
                    db.add(rec)
                    db.flush()
                    created_records.append(rec.id)
                    existing_ship_keys.add((staff.id, s.id, "ontime_bonus"))

        delivery_bonus = 0.0
        for p in staff_pods:
            delivery_bonus += float(policy.delivery_bonus_amount)
            if not dry_run and (staff.id, p.shipment_id, "delivery_completed") not in existing_ship_keys:
                rec = StaffIncentive(
                    tenant_id=tenant_id,
                    user_id=staff.id,
                    shipment_id=p.shipment_id,
                    policy_id=policy.id,
                    policy_version=policy.version,
                    period_month=month_key,
                    role=staff.role,
                    event_type="delivery_completed",
                    amount=float(policy.delivery_bonus_amount),
                    status="accrued",
                    snapshot_json=json.dumps({"pod_id": p.id, "delivered_at": p.delivered_at.isoformat() if p.delivered_at else None, "policy_version": policy.version}),
                    notes=f"Delivery POD bonus for shipment #{p.shipment_id} ({month_key})",
                )
                db.add(rec)
                db.flush()
                created_records.append(rec.id)
                existing_ship_keys.add((staff.id, p.shipment_id, "delivery_completed"))

        total_completed = len(successful_pickup_ships) + len(staff_pods)
        target_achieved = (
            (len(successful_pickup_ships) >= policy.monthly_pickup_target and policy.monthly_pickup_target > 0)
            or (len(staff_pods) >= policy.monthly_delivery_target and policy.monthly_delivery_target > 0)
        )
        additional_bonus = ontime_bonus
        if target_achieved and policy.target_bonus_amount > 0:
            additional_bonus += float(policy.target_bonus_amount)
            if not dry_run and (staff.id, month_key, "monthly_target_bonus") not in existing_period_keys:
                rec = StaffIncentive(
                    tenant_id=tenant_id,
                    user_id=staff.id,
                    shipment_id=None,
                    policy_id=policy.id,
                    policy_version=policy.version,
                    period_month=month_key,
                    role=staff.role,
                    event_type="monthly_target_bonus",
                    amount=float(policy.target_bonus_amount),
                    status="accrued",
                    snapshot_json=json.dumps({"pickups": len(successful_pickup_ships), "deliveries": len(staff_pods), "policy_version": policy.version}),
                    notes=f"Monthly performance target bonus ({month_key})",
                )
                db.add(rec)
                db.flush()
                created_records.append(rec.id)
                existing_period_keys.add((staff.id, month_key, "monthly_target_bonus"))

        # Performance slab bonus (highest qualifying tier)
        for slab in slabs:
            if total_completed >= int(slab.get("min_completed", 999999)) and float(slab.get("bonus", 0)) > 0:
                s_amt = float(slab["bonus"])
                additional_bonus += s_amt
                if not dry_run and (staff.id, month_key, "slab_bonus") not in existing_period_keys:
                    rec = StaffIncentive(
                        tenant_id=tenant_id,
                        user_id=staff.id,
                        shipment_id=None,
                        policy_id=policy.id,
                        policy_version=policy.version,
                        period_month=month_key,
                        role=staff.role,
                        event_type="slab_bonus",
                        amount=s_amt,
                        status="accrued",
                        snapshot_json=json.dumps({"min_completed": slab.get("min_completed"), "total_completed": total_completed, "policy_version": policy.version}),
                        notes=f"Performance slab bonus ({total_completed} completed jobs, {month_key})",
                    )
                    db.add(rec)
                    db.flush()
                    created_records.append(rec.id)
                    existing_period_keys.add((staff.id, month_key, "slab_bonus"))
                break

        raw_total = pickup_bonus + delivery_bonus + additional_bonus
        capped_total = min(raw_total, float(policy.max_monthly_cap)) if policy.max_monthly_cap is not None else raw_total

        # Pull actual DB incentive status sums for this employee
        emp_records = (
            db.query(StaffIncentive)
            .filter(StaffIncentive.user_id == staff.id)
            .all()
        )
        deductions = round(sum(float(r.deduction_amount or 0.0) for r in emp_records), 2)
        approved_amt = round(sum(max(0.0, float(r.amount or 0.0) - float(r.deduction_amount or 0.0)) for r in emp_records if r.status in ("approved", "scheduled_for_payment")), 2)
        paid_amt = round(sum(max(0.0, float(r.amount or 0.0) - float(r.deduction_amount or 0.0)) for r in emp_records if r.status == "paid"), 2)
        accrued_amt = round(sum(max(0.0, float(r.amount or 0.0) - float(r.deduction_amount or 0.0)) for r in emp_records if r.status in ("calculated", "accrued", "pending_approval")), 2)
        outstanding_amt = round(accrued_amt + approved_amt, 2)

        employee_rows.append({
            "user_id": staff.id,
            "staff_code": _employee_code(staff),
            "employee_name": staff.full_name or staff.email,
            "role": staff.role,
            "period_month": month_key,
            "total_pickups": len(assigned),
            "successful_pickups": len(successful_pickup_ships),
            "ontime_pickups": ontime_pickups,
            "failed_pickups": failed_pickups,
            "total_deliveries": len(staff_pods) + len(staff_ndrs),
            "successful_deliveries": len(staff_pods),
            "failed_deliveries": len(staff_ndrs),
            "rto_cases": rto_cases,
            "target_achieved": target_achieved,
            "pickup_bonus": round(pickup_bonus, 2),
            "delivery_bonus": round(delivery_bonus, 2),
            "additional_performance_bonus": round(additional_bonus, 2),
            "deductions": deductions,
            "calculated_total": round(capped_total, 2),
            "total_accrued": accrued_amt,
            "approved_incentive": approved_amt,
            "paid_incentive": paid_amt,
            "outstanding_incentive": outstanding_amt,
            "attendance_available": False,
        })

    if not dry_run and created_records and actor:
        audit_service.record(
            db,
            action="incentive.batch_accrued",
            actor=actor,
            entity_type="incentive_policy",
            entity_id=policy.id,
            new_value={"period_month": month_key, "records_created": len(created_records)},
            tenant_id=tenant_id,
        )
    if not dry_run:
        db.commit()

    return {
        "dry_run": dry_run,
        "period_month": month_key,
        "policy": serialize_policy(policy),
        "records_created": len(created_records),
        "employees": employee_rows,
    }


def detect_inconsistent_performance_records(db: Session, tenant_id: int) -> List[Dict[str, Any]]:
    issues: List[Dict[str, Any]] = []
    # 1. Picked-up shipments missing assigned executive
    orphan_pickups = (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.pickup_verified_at.isnot(None),
            Shipment.assigned_rider_id.is_(None),
        )
        .limit(20)
        .all()
    )
    for s in orphan_pickups:
        issues.append({
            "type": "missing_pickup_executive",
            "shipment_id": s.id,
            "booking_number": s.booking_number,
            "detail": f"Shipment {s.booking_number} verified pickup but has no assigned_rider_id.",
        })

    # 2. PODs missing delivered_by_id
    orphan_pods = (
        db.query(ProofOfDelivery)
        .join(Shipment, ProofOfDelivery.shipment_id == Shipment.id)
        .filter(Shipment.tenant_id == tenant_id, ProofOfDelivery.delivered_by_id.is_(None))
        .limit(20)
        .all()
    )
    for p in orphan_pods:
        issues.append({
            "type": "missing_delivery_executive",
            "shipment_id": p.shipment_id,
            "pod_id": p.id,
            "detail": f"POD #{p.id} (shipment #{p.shipment_id}) has no delivered_by_id recorded.",
        })
    return issues


# ---------------------------------------------------------------------------
# Summary & Workflow Transitions
# ---------------------------------------------------------------------------

def get_staff_incentive_summary(
    db: Session,
    user_id: Optional[int] = None,
    tenant_id: Optional[int] = None,
    period_month: Optional[str] = None,
) -> Dict[str, Any]:
    """Aggregate incentive totals, monthly trend, and staff breakdown."""
    base_query = db.query(StaffIncentive)
    if tenant_id is not None:
        base_query = base_query.join(User, StaffIncentive.user_id == User.id).filter(User.tenant_id == tenant_id)
    if user_id:
        base_query = base_query.filter(StaffIncentive.user_id == user_id)
    if period_month:
        base_query = base_query.filter(StaffIncentive.period_month == period_month)

    all_rows = (
        base_query
        .options(selectinload(StaffIncentive.user), selectinload(StaffIncentive.shipment))
        .order_by(StaffIncentive.created_at.desc(), StaffIncentive.id.desc())
        .all()
    )

    def _net(it: StaffIncentive) -> float:
        return max(0.0, float(it.amount or 0.0) - float(it.deduction_amount or 0.0))

    total_accrued = sum(_net(it) for it in all_rows if it.status in ("calculated", "accrued", "pending_approval", "approved", "scheduled_for_payment"))
    total_approved = sum(_net(it) for it in all_rows if it.status in ("approved", "scheduled_for_payment"))
    total_pending = sum(_net(it) for it in all_rows if it.status in ("pending", "calculated", "accrued", "pending_approval"))
    total_awaiting_approval = sum(_net(it) for it in all_rows if it.status == "pending_approval")
    total_paid = sum(_net(it) for it in all_rows if it.status == "paid")
    total_amount = sum(_net(it) for it in all_rows if it.status != "rejected")

    pickup_bonus_total = sum(_net(it) for it in all_rows if it.event_type == "pickup_completed" and it.status != "rejected")
    delivery_bonus_total = sum(_net(it) for it in all_rows if it.event_type == "delivery_completed" and it.status != "rejected")
    additional_bonus_total = sum(_net(it) for it in all_rows if it.event_type not in ("pickup_completed", "delivery_completed") and it.status != "rejected")

    total_pickups = sum(1 for it in all_rows if it.event_type == "pickup_completed")
    total_deliveries = sum(1 for it in all_rows if it.event_type == "delivery_completed")

    monthly_map: Dict[str, float] = {}
    emp_map: Dict[int, Dict[str, Any]] = {}
    for it in all_rows:
        if it.status == "rejected":
            continue
        ym = it.period_month or (it.created_at.strftime("%Y-%m") if it.created_at else datetime.datetime.utcnow().strftime("%Y-%m"))
        net = _net(it)
        monthly_map[ym] = round(monthly_map.get(ym, 0.0) + net, 2)

        uid = it.user_id
        if uid not in emp_map:
            emp_map[uid] = {
                "user_id": uid,
                "staff_code": f"E-{100 + uid}",
                "staff_name": it.user.full_name if it.user else f"Staff #{uid}",
                "role": it.role,
                "accrued": 0.0,
                "approved": 0.0,
                "paid": 0.0,
                "outstanding": 0.0,
                "records_count": 0,
            }
        emp_map[uid]["records_count"] += 1
        if it.status == "paid":
            emp_map[uid]["paid"] = round(emp_map[uid]["paid"] + net, 2)
        elif it.status in ("approved", "scheduled_for_payment"):
            emp_map[uid]["approved"] = round(emp_map[uid]["approved"] + net, 2)
            emp_map[uid]["outstanding"] = round(emp_map[uid]["outstanding"] + net, 2)
        else:
            emp_map[uid]["accrued"] = round(emp_map[uid]["accrued"] + net, 2)
            emp_map[uid]["outstanding"] = round(emp_map[uid]["outstanding"] + net, 2)

    items = []
    for it in all_rows[:150]:
        items.append({
            "id": it.id,
            "user_id": it.user_id,
            "staff_code": f"E-{100 + it.user_id}",
            "staff_name": it.user.full_name if it.user else f"Staff #{it.user_id}",
            "role": it.role,
            "shipment_id": it.shipment_id,
            "booking_number": it.shipment.booking_number if it.shipment else None,
            "event_type": it.event_type,
            "amount": it.amount,
            "deduction_amount": float(it.deduction_amount or 0.0),
            "net_amount": round(_net(it), 2),
            "period_month": it.period_month,
            "policy_version": it.policy_version,
            "status": it.status,
            "payment_id": it.payment_id,
            "scheduled_payment_date": it.scheduled_payment_date.isoformat() if it.scheduled_payment_date else None,
            "notes": it.notes,
            "created_at": it.created_at.isoformat() if it.created_at else None,
            "paid_at": it.paid_at.isoformat() if it.paid_at else None,
        })

    return {
        "total_accrued": round(float(total_accrued), 2),
        "total_approved": round(float(total_approved), 2),
        "total_pending": round(float(total_pending), 2),
        "total_awaiting_approval": round(float(total_awaiting_approval), 2),
        "total_paid": round(float(total_paid), 2),
        "total_amount": round(float(total_amount), 2),
        "pickup_bonus_total": round(float(pickup_bonus_total), 2),
        "delivery_bonus_total": round(float(delivery_bonus_total), 2),
        "additional_bonus_total": round(float(additional_bonus_total), 2),
        "monthly_expenditure": [{"month": k, "amount": v} for k, v in sorted(monthly_map.items())],
        "employee_breakdown": list(emp_map.values()),
        "total_pickups": total_pickups,
        "total_deliveries": total_deliveries,
        "total_incentives_count": len(all_rows),
        "items": items,
    }


def transition_incentive_workflow(
    db: Session,
    *,
    incentive_id: int,
    action: str,
    actor: User,
    reason: Optional[str] = None,
    scheduled_payment_date: Optional[datetime.datetime] = None,
) -> StaffIncentive:
    item = db.query(StaffIncentive).filter(StaffIncentive.id == incentive_id).first()
    if not item:
        raise HTTPException(404, "Incentive record not found.")
    owner = db.query(User).filter(User.id == item.user_id).first()
    if not owner:
        raise HTTPException(404, "Incentive owner not found.")
    if actor.role != "superadmin" and owner.tenant_id != actor.tenant_id:
        raise HTTPException(404, "Incentive record not found.")

    act = action.strip().lower()
    now = datetime.datetime.utcnow()
    old_status = item.status

    if act in ("submit", "submit_for_approval"):
        if item.status not in ("calculated", "accrued"):
            raise HTTPException(400, f"Cannot submit incentive from status '{item.status}'.")
        item.status = "pending_approval"
    elif act == "approve":
        if (actor.role or "").lower() not in APPROVER_ROLES:
            raise HTTPException(403, "Only superadmin, admin, or finance can approve incentives.")
        if item.status in ("paid", "rejected"):
            raise HTTPException(400, f"Cannot approve incentive in status '{item.status}'.")
        item.status = "approved"
        item.approved_by_user_id = actor.id
        item.approved_at = now
    elif act == "schedule":
        if (actor.role or "").lower() not in APPROVER_ROLES:
            raise HTTPException(403, "Only superadmin, admin, or finance can schedule payouts.")
        if item.status != "approved":
            raise HTTPException(400, "Incentive must be approved before scheduling payment.")
        item.status = "scheduled_for_payment"
        item.scheduled_payment_date = scheduled_payment_date or now
    elif act in ("pay", "settle"):
        if (actor.role or "").lower() not in APPROVER_ROLES:
            raise HTTPException(403, "Only superadmin, admin, or finance can settle incentive payouts.")
        if item.status == "paid":
            raise HTTPException(400, "This incentive has already been settled.")
        if item.status == "rejected":
            raise HTTPException(400, "Cannot pay a rejected incentive.")
        net_amount = max(0.0, float(item.amount or 0.0) - float(item.deduction_amount or 0.0))
        if item.approved_by_user_id is None:
            item.approved_by_user_id = actor.id
            item.approved_at = now
        item.status = "paid"
        item.paid_at = now

        if net_amount > 0:
            wallet_tx = wallet_service.credit_wallet(
                db,
                user_id=item.user_id,
                amount=net_amount,
                transaction_type="incentive_payout",
                reference_id=f"incentive:{item.id}",
                description=f"Incentive payout — {item.event_type.replace('_', ' ')}",
                tenant_id=owner.tenant_id,
                commit=False,
            )
            # Record matching outgoing payment in Payments ledger (idempotent reference)
            pay_ref = f"INC-PAY-{item.id}"
            existing_pay = db.query(Payment).filter(Payment.payment_reference == pay_ref).first()
            if not existing_pay:
                out_pay = Payment(
                    tenant_id=owner.tenant_id,
                    payment_reference=pay_ref,
                    shipment_id=item.shipment_id,
                    customer_id=item.user_id,
                    booking_number=f"INC-{item.id}",
                    counterparty_name=owner.full_name or owner.email,
                    direction="outgoing",
                    amount=round(net_amount, 2),
                    paid_amount=round(net_amount, 2),
                    currency="INR",
                    payment_method="Wallet Transfer",
                    gateway="Internal Wallet",
                    status="completed",
                    payment_date=now,
                    is_reconciled=True,
                    reconciled_by_id=actor.id,
                    reconciled_at=now,
                    reconciliation_status="matched",
                    recorded_by_id=actor.id,
                    notes=f"Field staff incentive payout ({item.event_type})",
                )
                db.add(out_pay)
                db.flush()
                item.payment_id = out_pay.id
                wallet_tx.related_payment_id = out_pay.id
    elif act == "reject":
        if (actor.role or "").lower() not in APPROVER_ROLES:
            raise HTTPException(403, "Only superadmin, admin, or finance can reject incentives.")
        if item.status == "paid":
            raise HTTPException(400, "Paid incentives cannot be rejected.")
        item.status = "rejected"
        item.rejected_by_user_id = actor.id
        item.rejected_at = now
        item.rejection_reason = reason or "Rejected during review"
    else:
        raise HTTPException(422, f"Unsupported workflow action '{action}'.")

    audit_service.record(
        db,
        action=f"incentive.{act}",
        actor=actor,
        entity_type="staff_incentive",
        entity_id=item.id,
        old_value={"status": old_status},
        new_value={"status": item.status, "payment_id": item.payment_id, "reason": reason},
        tenant_id=owner.tenant_id,
    )
    db.commit()
    db.refresh(item)
    return item


def adjust_incentive_deduction(
    db: Session,
    *,
    incentive_id: int,
    deduction_amount: float,
    reason: str,
    actor: User,
) -> StaffIncentive:
    if (actor.role or "").lower() not in APPROVER_ROLES:
        raise HTTPException(403, "Only superadmin, admin, or finance can adjust incentive amounts.")
    if deduction_amount < 0:
        raise HTTPException(422, "Deduction cannot be negative.")
    item = db.query(StaffIncentive).filter(StaffIncentive.id == incentive_id).first()
    if not item:
        raise HTTPException(404, "Incentive record not found.")
    owner = db.query(User).filter(User.id == item.user_id).first()
    if not owner or (actor.role != "superadmin" and owner.tenant_id != actor.tenant_id):
        raise HTTPException(404, "Incentive record not found.")
    if item.status == "paid":
        raise HTTPException(400, "Paid incentives cannot be adjusted.")
    if deduction_amount > item.amount:
        raise HTTPException(422, "Deduction cannot exceed base incentive amount.")

    old_ded = float(item.deduction_amount or 0.0)
    item.deduction_amount = round(float(deduction_amount), 2)
    item.notes = f"{item.notes or ''} | Adjustment (-₹{item.deduction_amount}): {reason}".strip(" |")
    audit_service.record(
        db,
        action="incentive.adjusted",
        actor=actor,
        entity_type="staff_incentive",
        entity_id=item.id,
        old_value={"deduction_amount": old_ded},
        new_value={"deduction_amount": item.deduction_amount, "reason": reason},
        tenant_id=owner.tenant_id,
    )
    db.commit()
    db.refresh(item)
    return item
