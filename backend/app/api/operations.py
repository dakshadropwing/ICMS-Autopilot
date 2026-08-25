from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from typing import List, Optional

from app.core.deps import get_db, require_role
from app.models.shipment import Shipment
from app.models.user import User
from app.schemas.shipment import ShipmentAdminOut

router = APIRouter(prefix="/operations", tags=["operations"])

OPS_ROLES = ("superadmin", "operations")


@router.get("/shipments", response_model=List[ShipmentAdminOut])
def list_shipments_ops(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    status: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*OPS_ROLES)),
):
    """Return all shipments (paginated) with optional status filter. Accessible to operations and superadmin roles."""
    q = db.query(Shipment)
    if status:
        q = q.filter(Shipment.status == status)
    shipments = (
        q.order_by(Shipment.created_at.desc())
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
