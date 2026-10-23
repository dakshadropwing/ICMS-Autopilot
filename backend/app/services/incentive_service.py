"""
Staff Incentive Service.

Calculates and records operational incentives and performance bonuses
for field pickup executives, delivery riders, and operations staff.
"""
import datetime
import logging
from typing import List, Optional, Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.models.incentive import StaffIncentive
from app.models.shipment import Shipment
from app.models.user import User

logger = logging.getLogger("icms.incentives")

# Standard Incentive Rates in INR
RATES = {
    "pickup_completed": 50.0,      # ₹50 per successful doorstep pickup
    "delivery_completed": 75.0,    # ₹75 per successful final delivery
    "ontime_bonus": 25.0,          # ₹25 SLA speed bonus
    "lead_converted": 100.0,       # ₹100 per commercial sales lead converted
}


def award_incentive(
    db: Session,
    user_id: int,
    event_type: str,
    shipment_id: Optional[int] = None,
    custom_amount: Optional[float] = None,
    notes: Optional[str] = None,
) -> Optional[StaffIncentive]:
    """Award an incentive record if eligible."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        return None

    # Idempotency check: don't double-award for same event and shipment
    if shipment_id:
        existing = db.query(StaffIncentive).filter(
            StaffIncentive.user_id == user_id,
            StaffIncentive.shipment_id == shipment_id,
            StaffIncentive.event_type == event_type,
        ).first()
        if existing:
            return existing

    amount = custom_amount if custom_amount is not None else RATES.get(event_type, 50.0)

    incentive = StaffIncentive(
        user_id=user_id,
        shipment_id=shipment_id,
        role=user.role or "pickup_executive",
        event_type=event_type,
        amount=amount,
        status="accrued",
        notes=notes or f"Automated incentive award for {event_type.replace('_', ' ')}",
    )
    db.add(incentive)
    db.commit()
    db.refresh(incentive)
    logger.info(f"INCENTIVE_AWARDED user_id={user_id} event={event_type} amount=INR {amount}")
    return incentive


def get_staff_incentive_summary(db: Session, user_id: Optional[int] = None, tenant_id: Optional[int] = None) -> Dict[str, Any]:
    """Aggregate incentive totals across staff or for a specific user.

    When `tenant_id` is given the aggregation is scoped to that tenant's staff
    (StaffIncentive has no tenant_id of its own, so it joins through the user).
    Without it — superadmin only — the totals span every tenant.
    """
    base_query = db.query(StaffIncentive)
    if tenant_id is not None:
        base_query = base_query.join(User, StaffIncentive.user_id == User.id).filter(User.tenant_id == tenant_id)
    if user_id:
        base_query = base_query.filter(StaffIncentive.user_id == user_id)

    total_accrued = base_query.filter(StaffIncentive.status.in_(["accrued", "approved"])).with_entities(func.sum(StaffIncentive.amount)).scalar() or 0.0
    total_pending = base_query.filter(StaffIncentive.status.in_(["pending", "accrued"])).with_entities(func.sum(StaffIncentive.amount)).scalar() or 0.0
    total_paid = base_query.filter(StaffIncentive.status == "paid").with_entities(func.sum(StaffIncentive.amount)).scalar() or 0.0
    total_amount = base_query.with_entities(func.sum(StaffIncentive.amount)).scalar() or 0.0
    
    total_pickups = base_query.filter(StaffIncentive.event_type == "pickup_completed").count()
    total_deliveries = base_query.filter(StaffIncentive.event_type == "delivery_completed").count()
    count = base_query.count()

    from sqlalchemy.orm import selectinload
    recent_items = (
        base_query
        .options(selectinload(StaffIncentive.user), selectinload(StaffIncentive.shipment))
        .order_by(StaffIncentive.created_at.desc())
        .limit(100)
        .all()
    )

    items = []
    for it in recent_items:
        items.append({
            "id": it.id,
            "user_id": it.user_id,
            "staff_name": it.user.full_name if it.user else f"Staff #{it.user_id}",
            "role": it.role,
            "shipment_id": it.shipment_id,
            "booking_number": it.shipment.booking_number if it.shipment else None,
            "event_type": it.event_type,
            "amount": it.amount,
            "status": it.status,
            "notes": it.notes,
            "created_at": it.created_at.isoformat() if it.created_at else None,
            "paid_at": it.paid_at.isoformat() if it.paid_at else None,
        })

    return {
        "total_accrued": round(float(total_accrued), 2),
        "total_pending": round(float(total_pending), 2),
        "total_paid": round(float(total_paid), 2),
        "total_amount": round(float(total_amount), 2),
        "total_pickups": total_pickups,
        "total_deliveries": total_deliveries,
        "total_incentives_count": count,
        "items": items,
    }
