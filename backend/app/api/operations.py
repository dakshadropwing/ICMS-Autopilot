import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, selectinload, joinedload

from app.core.deps import get_db, require_role, get_tenant_id
from app.models.shipment import Shipment
from app.models.user import User
from app.schemas.shipment import ShipmentAdminOut
from app.services.shipment_service import resolve_shipment

router = APIRouter(prefix="/operations", tags=["operations"])

FIELD_ROLES = ("superadmin", "admin", "pickup_executive", "operations", "driver", "finance", "hub_manager", "crm", "marketing")
OPS_ROLES = ("superadmin", "admin", "pickup_executive", "operations", "finance", "hub_manager")
# The unfiltered tenant-wide shipments list (below) is a back-office view —
# unlike /my-shipments, /shipments/lookup, and /shipments/{id}, it has no
# assigned_rider_id filter, so a field role here would see every shipment in
# the tenant, not just their own. Narrower than FIELD_ROLES on purpose.
SHIPMENTS_LIST_ROLES = ("superadmin", "admin", "operations", "finance", "hub_manager", "crm", "marketing")


from app.services.document_service import check_shipment_has_kyc

def _to_admin_out(s: Shipment) -> ShipmentAdminOut:
    data = ShipmentAdminOut.model_validate(s)
    if s.customer:
        data.user_email = s.customer.email
    if s.assigned_rider:
        data.assigned_rider_name = s.assigned_rider.full_name or s.assigned_rider.email
    data.has_kyc = check_shipment_has_kyc(s)
    return data


@router.get("/shipments", response_model=List[ShipmentAdminOut])
def list_shipments_ops(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=500),
    status: Optional[str] = Query(default=None, description="Comma-separated status values"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*SHIPMENTS_LIST_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Return tenant shipments with support for multi-status comma-separated filtering."""
    q = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)
    if current_user.role == 'hub_manager' and current_user.hub_id:
        q = q.filter(Shipment.hub_id == current_user.hub_id)
    if status:
        values = [s.strip() for s in status.split(",") if s.strip()]
        if len(values) == 1:
            q = q.filter(Shipment.status == values[0])
        elif len(values) > 1:
            q = q.filter(Shipment.status.in_(values))

    shipments = (
        q.options(
            selectinload(Shipment.tracking_events),
            joinedload(Shipment.customer),
            joinedload(Shipment.assigned_rider),
        )
        .order_by(Shipment.created_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )
    return [_to_admin_out(s) for s in shipments]


@router.get("/my-shipments", response_model=List[ShipmentAdminOut])
def list_my_shipments(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=500),
    status: Optional[str] = Query(default=None, description="Comma-separated status values"),
    pickup_date: Optional[datetime.date] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Return shipments assigned to the current rider, scoped to the current tenant."""
    q = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)
    if current_user.role == 'hub_manager' and current_user.hub_id:
        q = q.filter(Shipment.hub_id == current_user.hub_id)
    if current_user.role in ("driver", "pickup_executive"):
        q = q.filter(Shipment.assigned_rider_id == current_user.id)
    elif current_user.role in OPS_ROLES and current_user.id:
        q = q.filter(Shipment.assigned_rider_id == current_user.id)

    if status:
        values = [s.strip() for s in status.split(",") if s.strip()]
        if len(values) == 1:
            q = q.filter(Shipment.status == values[0])
        elif len(values) > 1:
            q = q.filter(Shipment.status.in_(values))

    if pickup_date:
        p_str = pickup_date.strftime("%Y-%m-%d")
        q = q.filter(Shipment.pickup_date == p_str)

    shipments = (
        q.options(
            selectinload(Shipment.tracking_events),
            joinedload(Shipment.customer),
            joinedload(Shipment.assigned_rider),
        )
        .order_by(Shipment.created_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )
    return [_to_admin_out(s) for s in shipments]


@router.get("/shipments/lookup", response_model=ShipmentAdminOut)
def lookup_shipment_ops(
    awb: Optional[str] = Query(default=None),
    booking_number: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Operations / Rider lookup endpoint by AWB or Booking Number (tenant-scoped)."""
    needle = (awb or booking_number or "").strip()
    if not needle:
        raise HTTPException(status_code=400, detail="Must provide awb or booking_number query param.")

    shipment = resolve_shipment(db, needle)
    if not shipment or shipment.tenant_id != tenant_id:
        raise HTTPException(status_code=404, detail=f"Shipment '{needle}' not found.")
    if current_user.role == "hub_manager" and current_user.hub_id and shipment.hub_id != current_user.hub_id:
        raise HTTPException(status_code=404, detail=f"Shipment '{needle}' not found in your hub.")
    return _to_admin_out(shipment)


@router.get("/shipments/{shipment_id}", response_model=ShipmentAdminOut)
def get_shipment_ops(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*FIELD_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Operations / Rider single shipment detail fetch (tenant-scoped)."""
    q = db.query(Shipment).filter(
        Shipment.id == shipment_id,
        Shipment.tenant_id == tenant_id,
    )
    if current_user.role == "hub_manager" and current_user.hub_id:
        q = q.filter(Shipment.hub_id == current_user.hub_id)
    shipment = q.first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")
    return _to_admin_out(shipment)
