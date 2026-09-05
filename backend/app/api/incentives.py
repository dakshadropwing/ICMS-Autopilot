"""
Staff Incentive API.

Endpoints for staff members to track their earned pickup & delivery bonuses,
and for Admin/Finance to audit, approve, and settle incentives.
"""
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_current_user, require_role
from app.models.user import User
from app.models.incentive import StaffIncentive
from app.services import incentive_service, audit_service

router = APIRouter(prefix="/incentives", tags=["incentives"])


@router.get("/my-incentives")
def get_my_incentives(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Staff endpoint: view earned pickup, delivery, and SLA bonus incentives."""
    return incentive_service.get_staff_incentive_summary(db, user_id=current_user.id)


@router.get("/admin/summary")
def get_admin_incentives_summary(
    staff_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations")),
):
    """Admin / Finance: view full incentive report across all field executives and staff."""
    s_id = staff_id if isinstance(staff_id, int) and not hasattr(staff_id, 'default') else None
    return incentive_service.get_staff_incentive_summary(db, user_id=s_id)


@router.post("/admin/{incentive_id}/settle")
def settle_incentive(
    incentive_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "finance")),
):
    """Mark an incentive payout as settled."""
    item = db.query(StaffIncentive).filter(StaffIncentive.id == incentive_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Incentive record not found.")

    item.status = "paid"
    import datetime
    item.paid_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(item)

    audit_service.record(
        db,
        action="INCENTIVE_SETTLED",
        actor=current_user,
        entity_type="staff_incentive",
        entity_id=item.id,
        new_value={"staff_id": item.user_id, "amount": item.amount, "status": "paid"},
        commit=True,
    )
    return {"success": True, "id": item.id, "status": "paid"}
