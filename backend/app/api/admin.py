from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from sqlalchemy import func
from typing import List, Optional
from app.core.deps import get_db, require_role
from app.models.shipment import Shipment
from app.models.user import User
from app.schemas.shipment import ShipmentAdminOut
from app.schemas.user import UserOut

router = APIRouter(prefix="/admin", tags=["admin"])

ADMIN_ROLES = ("superadmin",)


@router.get("/shipments", response_model=List[ShipmentAdminOut])
def list_all_shipments(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
):
    """Return ALL shipments (paginated) with the customer email included."""
    shipments = (
        db.query(Shipment)
        .order_by(Shipment.created_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )
    results = []
    for s in shipments:
        data = ShipmentAdminOut.model_validate(s)
        if s.customer:
            data.user_email = s.customer.email
        results.append(data)
    return results


@router.get("/stats")
def get_stats(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
):
    """Return aggregate shipment statistics."""
    total_shipments = db.query(func.count(Shipment.id)).scalar() or 0

    status_counts = (
        db.query(Shipment.status, func.count(Shipment.id))
        .group_by(Shipment.status)
        .all()
    )
    counts_by_status = {s: c for s, c in status_counts}

    pending_count = counts_by_status.get("pending", 0) + counts_by_status.get("booked", 0)
    in_transit_count = (
        counts_by_status.get("in_transit", 0)
        + counts_by_status.get("picked_up", 0)
        + counts_by_status.get("out_for_delivery", 0)
        + counts_by_status.get("confirmed", 0)
    )
    delivered_count = counts_by_status.get("delivered", 0)

    total_revenue = db.query(func.sum(Shipment.total_price)).scalar() or 0.0

    return {
        "total_shipments": total_shipments,
        "pending_count": pending_count,
        "in_transit_count": in_transit_count,
        "delivered_count": delivered_count,
        "total_revenue": round(float(total_revenue), 2),
    }


@router.get("/users", response_model=List[UserOut])
def list_all_users(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
):
    """Return all registered users (paginated)."""
    return (
        db.query(User)
        .order_by(User.created_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )
