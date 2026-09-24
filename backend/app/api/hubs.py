from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_, func, and_
from sqlalchemy.orm import Session
from typing import List, Optional
import datetime

from app.core.deps import get_db, get_tenant_id
from app.core.rbac import require_permission, require_hub_access, can_grant_role, can_manage_user
from app.core.security import get_password_hash, validate_password_strength, PasswordStrengthError
from app.core.timeutils import ist_today_start_utc
from app.models.hub import Hub
from app.models.user import User
from app.models.shipment import Shipment
from app.models.notification import Notification
from app.schemas.hub import (
    HubOut,
    HubDetailOut,
    HubCreate,
    HubUpdate,
    HubStaffAssign,
    HubBulkStaffAssign,
    HubBulkStaffUnassign,
    HubStaffCreate,
    HubShipmentAssign,
    HubBulkShipmentAssign,
    HubMergeRequest,
    HubStatsOut,
)
from app.schemas.user import UserOut
from app.schemas.shipment import ShipmentAdminOut
from app.services import audit_service
from app.services.document_service import check_shipment_has_kyc
from app.api.admin import VALID_ROLES

router = APIRouter(prefix="/hubs", tags=["hubs"])

# A hub_manager may only ever create/assign field roster accounts, never
# admin-or-above roles — a hub roster shouldn't include crm/finance/ops
# accounts. This is stricter than the general can_grant_role rank check.
HUB_MANAGER_CREATABLE_ROLES = {"pickup_executive", "driver"}


def _get_hub_or_404(db: Session, hub_id: int, tenant_id: int) -> Hub:
    hub = db.query(Hub).filter(Hub.id == hub_id, Hub.tenant_id == tenant_id).first()
    if not hub:
        raise HTTPException(status_code=404, detail="Hub not found")
    return hub


def _shipment_to_admin_out(s: Shipment) -> ShipmentAdminOut:
    data = ShipmentAdminOut.model_validate(s)
    if s.customer:
        data.user_email = s.customer.email
    data.has_kyc = check_shipment_has_kyc(s)
    return data


def _calculate_hub_stats(db: Session, hub_id: int, tenant_id: int) -> HubStatsOut:
    today_start = ist_today_start_utc()

    shipments_query = db.query(Shipment).filter(Shipment.hub_id == hub_id, Shipment.tenant_id == tenant_id)
    total_shipments = shipments_query.count()

    # Pickups today: created or picked up today at this hub
    pickups_today = shipments_query.filter(
        or_(
            Shipment.created_at >= today_start,
            and_(Shipment.status.in_(["picked_up", "received_hub", "in_transit", "delivered"]), Shipment.updated_at >= today_start),
        )
    ).count()

    inwarded_today = shipments_query.filter(
        Shipment.status == "received_hub",
        Shipment.updated_at >= today_start,
    ).count()

    delivered_today = shipments_query.filter(
        Shipment.status == "delivered",
        Shipment.updated_at >= today_start,
    ).count()

    in_hub_count = shipments_query.filter(
        Shipment.status.in_(["received_hub", "weight_verified", "processing"])
    ).count()

    pending_pickups = shipments_query.filter(
        Shipment.status.in_(["booked", "pending", "confirmed", "pickup_assigned"])
    ).count()

    staff_query = db.query(User).filter(User.hub_id == hub_id, User.tenant_id == tenant_id)
    staff_count = staff_query.count()
    active_staff_count = staff_query.filter(User.is_active == True).count()  # noqa: E712

    # Cash metrics
    cash_collected = 0.0
    cash_pending = 0.0
    cash_shipments = shipments_query.filter(
        func.lower(Shipment.payment_mode).in_(["cash", "cod"])
    ).all()
    for cs in cash_shipments:
        val = cs.total_price or 0.0
        if cs.payment_status == "paid" or cs.status in ["received_hub", "in_transit", "delivered"]:
            cash_collected += val
        else:
            cash_pending += val

    return HubStatsOut(
        total_shipments=total_shipments,
        pickups_today=pickups_today,
        inwarded_today=inwarded_today,
        delivered_today=delivered_today,
        in_hub_count=in_hub_count,
        pending_pickups=pending_pickups,
        staff_count=staff_count,
        active_staff_count=active_staff_count,
        cash_collected_today=round(cash_collected, 2),
        cash_pending=round(cash_pending, 2),
    )


@router.get("", response_model=List[HubOut])
def list_hubs(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    """List hubs for the current tenant.

    A hub_manager only ever sees their own hub (the hubs.view permission
    grant is role-wide and can't express "only their own", so it's narrowed
    here). An unassigned hub_manager sees an empty list, not an error.
    """
    query = db.query(Hub).filter(Hub.tenant_id == tenant_id)
    if current_user.role == "hub_manager":
        if current_user.hub_id is None:
            return []
        query = query.filter(Hub.id == current_user.hub_id)
    hub_rows = query.order_by(Hub.name).all()

    staff_counts = dict(
        db.query(User.hub_id, func.count(User.id))
        .filter(User.tenant_id == tenant_id, User.hub_id.isnot(None))
        .group_by(User.hub_id)
        .all()
    )
    out = []
    for hub in hub_rows:
        item = HubOut.model_validate(hub)
        item.staff_count = staff_counts.get(hub.id, 0)
        out.append(item)
    return out


@router.get("/{hub_id}", response_model=HubDetailOut)
def get_hub(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)

    staff = db.query(User).filter(User.hub_id == hub.id, User.tenant_id == tenant_id).all()
    shipments = (
        db.query(Shipment)
        .filter(Shipment.hub_id == hub.id, Shipment.tenant_id == tenant_id)
        .order_by(Shipment.created_at.desc())
        .limit(100)
        .all()
    )

    out = HubDetailOut.model_validate(hub)
    out.staff = [UserOut.model_validate(u) for u in staff]
    out.staff_count = len(staff)
    out.shipments = [_shipment_to_admin_out(s) for s in shipments]
    out.stats = _calculate_hub_stats(db, hub.id, tenant_id)
    return out


@router.get("/{hub_id}/stats", response_model=HubStatsOut)
def get_hub_stats(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)
    return _calculate_hub_stats(db, hub.id, tenant_id)


@router.get("/{hub_id}/assignable-staff", response_model=List[UserOut])
def list_assignable_staff(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hub.staff.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Staff/rider users in this tenant that `current_user` could assign into
    this hub — backs the "Assign Existing" dropdown. Excludes customer accounts,
    anyone already on this hub's roster, and anyone who outranks the caller."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)

    candidates = (
        db.query(User)
        .filter(
            User.tenant_id == tenant_id,
            User.is_active == True,  # noqa: E712
            User.role != "customer",
            User.hub_id.is_(None),
        )
        .order_by(User.full_name, User.email)
        .all()
    )
    eligible = [u for u in candidates if can_manage_user(current_user, u)]
    if current_user.role == "hub_manager":
        eligible = [u for u in eligible if u.role in HUB_MANAGER_CREATABLE_ROLES]
    return eligible


@router.get("/{hub_id}/assignable-shipments", response_model=List[ShipmentAdminOut])
def list_assignable_shipments(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    """List active shipments in this tenant that can be assigned or moved to this hub."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)

    candidates = (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            or_(Shipment.hub_id.is_(None), Shipment.hub_id != hub.id),
            ~Shipment.status.in_(["delivered", "cancelled"]),
        )
        .order_by(Shipment.created_at.desc())
        .limit(100)
        .all()
    )
    return [_shipment_to_admin_out(s) for s in candidates]


@router.post("", response_model=HubOut, status_code=201)
def create_hub(
    body: HubCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = Hub(tenant_id=tenant_id, **body.model_dump())
    db.add(hub)
    db.flush()
    audit_service.record(
        db, action="hub.create", actor=current_user,
        entity_type="hub", entity_id=hub.id,
        new_value={"name": hub.name, "code": hub.code},
    )
    db.commit()
    db.refresh(hub)
    return hub


@router.patch("/{hub_id}", response_model=HubOut)
def update_hub(
    hub_id: int,
    body: HubUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(hub, field, value)
    db.commit()
    db.refresh(hub)
    return hub


@router.delete("/{hub_id}", status_code=204)
def deactivate_hub(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Soft-delete: marks the hub inactive rather than deleting the row."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)
    hub.is_active = False
    db.commit()
    return None


@router.post("/{hub_id}/merge", response_model=HubOut)
def merge_hub(
    hub_id: int,
    body: HubMergeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Transfers all staff and shipments from source hub to target hub, then soft-deactivates the source hub."""
    source_hub = _get_hub_or_404(db, hub_id, tenant_id)
    target_hub = _get_hub_or_404(db, body.target_hub_id, tenant_id)

    if source_hub.id == target_hub.id:
        raise HTTPException(status_code=400, detail="Cannot merge a hub into itself.")

    # Reassign staff
    staff_members = db.query(User).filter(User.hub_id == source_hub.id, User.tenant_id == tenant_id).all()
    for u in staff_members:
        u.hub_id = target_hub.id
        db.add(Notification(
            user_id=u.id,
            title="Hub Reassignment",
            message=f"You have been reassigned to {target_hub.name} ({target_hub.code or 'Hub'}) as part of a hub consolidation.",
            type="system",
        ))

    # Reassign shipments
    shipments = db.query(Shipment).filter(Shipment.hub_id == source_hub.id, Shipment.tenant_id == tenant_id).all()
    for s in shipments:
        s.hub_id = target_hub.id

    # Soft-deactivate source hub
    source_hub.is_active = False

    audit_service.record(
        db, action="hub.merge", actor=current_user,
        entity_type="hub", entity_id=source_hub.id,
        new_value={
            "source_hub_id": source_hub.id,
            "target_hub_id": target_hub.id,
            "staff_transferred": len(staff_members),
            "shipments_transferred": len(shipments),
        },
        commit=True,
    )
    db.commit()
    db.refresh(target_hub)
    return target_hub


@router.post("/{hub_id}/staff", response_model=UserOut)
def assign_staff_to_hub(
    hub_id: int,
    body: HubStaffAssign,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hub.staff.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)

    target = db.query(User).filter(User.id == body.user_id, User.tenant_id == tenant_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if not can_manage_user(current_user, target):
        raise HTTPException(status_code=403, detail="You are not permitted to reassign this user.")

    if current_user.role == "hub_manager" and target.role not in HUB_MANAGER_CREATABLE_ROLES:
        raise HTTPException(
            status_code=403,
            detail="Hub managers may only assign pickup_executive or driver accounts.",
        )

    if target.hub_id is not None and target.hub_id != hub.id:
        existing_hub = db.query(Hub).filter(Hub.id == target.hub_id, Hub.tenant_id == tenant_id).first()
        hub_name = existing_hub.name if existing_hub else "another hub"
        raise HTTPException(
            status_code=400,
            detail=f"Staff member {target.full_name or target.email} is already assigned to {hub_name}. A staff member can only be assigned to one hub at a time. Please unassign them first.",
        )

    target.hub_id = hub.id
    db.add(Notification(
        user_id=target.id,
        title="Assigned to Hub",
        message=f"You have been assigned to {hub.name} ({hub.code or 'Hub'}).",
        type="system",
    ))
    db.commit()
    db.refresh(target)
    audit_service.record(
        db, action="hub.staff.assign", actor=current_user,
        entity_type="user", entity_id=target.id,
        new_value={"hub_id": hub.id}, commit=True,
    )
    return target


@router.post("/{hub_id}/staff/bulk-assign", response_model=List[UserOut])
def bulk_assign_staff_to_hub(
    hub_id: int,
    body: HubBulkStaffAssign,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hub.staff.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)

    targets = db.query(User).filter(User.id.in_(body.user_ids), User.tenant_id == tenant_id).all()
    assigned = []
    for target in targets:
        if not can_manage_user(current_user, target):
            continue
        if current_user.role == "hub_manager" and target.role not in HUB_MANAGER_CREATABLE_ROLES:
            continue
        if target.hub_id is not None and target.hub_id != hub.id:
            continue
        target.hub_id = hub.id
        db.add(Notification(
            user_id=target.id,
            title="Assigned to Hub",
            message=f"You have been assigned to {hub.name} ({hub.code or 'Hub'}).",
            type="system",
        ))
        assigned.append(target)

    db.commit()
    return assigned


@router.delete("/{hub_id}/staff/{user_id}", response_model=UserOut)
def unassign_staff_from_hub(
    hub_id: int,
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hub.staff.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)

    target = db.query(User).filter(User.id == user_id, User.tenant_id == tenant_id).first()
    if not target or target.hub_id != hub.id:
        raise HTTPException(status_code=404, detail="This user is not assigned to this hub")
    if not can_manage_user(current_user, target):
        raise HTTPException(status_code=403, detail="You are not permitted to reassign this user.")

    target.hub_id = None
    db.commit()
    db.refresh(target)
    audit_service.record(
        db, action="hub.staff.unassign", actor=current_user,
        entity_type="user", entity_id=target.id,
        old_value={"hub_id": hub.id}, commit=True,
    )
    return target


@router.post("/{hub_id}/staff/bulk-unassign", response_model=List[UserOut])
def bulk_unassign_staff_from_hub(
    hub_id: int,
    body: HubBulkStaffUnassign,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hub.staff.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)

    targets = db.query(User).filter(User.id.in_(body.user_ids), User.hub_id == hub.id, User.tenant_id == tenant_id).all()
    unassigned = []
    for target in targets:
        if not can_manage_user(current_user, target):
            continue
        target.hub_id = None
        unassigned.append(target)

    db.commit()
    return unassigned


@router.post("/{hub_id}/staff/create", response_model=UserOut, status_code=201)
def create_hub_staff(
    hub_id: int,
    body: HubStaffCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hub.staff.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Create a brand-new staff/rider account scoped directly to this hub."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)

    if body.role not in VALID_ROLES:
        raise HTTPException(
            status_code=422,
            detail="Unknown role '{0}'. Allowed: {1}.".format(body.role, ", ".join(sorted(VALID_ROLES))),
        )
    if current_user.role == "hub_manager" and body.role not in HUB_MANAGER_CREATABLE_ROLES:
        raise HTTPException(
            status_code=403,
            detail="Hub managers may only create pickup_executive or driver accounts.",
        )
    if not can_grant_role(current_user, body.role):
        raise HTTPException(status_code=403, detail="You are not permitted to grant the role '{0}'.".format(body.role))

    email = body.email.lower().strip()
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    try:
        validate_password_strength(body.password)
    except PasswordStrengthError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    user = User(
        email=email,
        hashed_password=get_password_hash(body.password),
        full_name=body.full_name,
        phone=body.phone,
        role=body.role,
        tenant_id=tenant_id,
        hub_id=hub.id,
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    db.flush()
    audit_service.record(
        db, action="hub.staff.create", actor=current_user,
        entity_type="user", entity_id=user.id,
        new_value={"email": user.email, "role": user.role, "hub_id": hub.id},
    )
    db.commit()
    db.refresh(user)
    return user


@router.post("/{hub_id}/shipments", response_model=ShipmentAdminOut)
def assign_shipment_to_hub(
    hub_id: int,
    body: HubShipmentAssign,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Assign a single shipment to this hub by shipment_id or booking_number."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)

    query = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)
    if body.shipment_id:
        query = query.filter(Shipment.id == body.shipment_id)
    elif body.booking_number:
        query = query.filter(Shipment.booking_number == body.booking_number.strip())
    else:
        raise HTTPException(status_code=400, detail="Either shipment_id or booking_number is required.")

    shipment = query.first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found.")

    shipment.hub_id = hub.id
    shipment.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(shipment)

    audit_service.record(
        db, action="hub.shipment.assign", actor=current_user,
        entity_type="shipment", entity_id=shipment.id,
        new_value={"hub_id": hub.id, "booking_number": shipment.booking_number},
        commit=True,
    )
    return _shipment_to_admin_out(shipment)


@router.post("/{hub_id}/shipments/bulk-assign", response_model=List[ShipmentAdminOut])
def bulk_assign_shipments_to_hub(
    hub_id: int,
    body: HubBulkShipmentAssign,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Bulk assign shipments to this hub."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)

    conditions = []
    if body.shipment_ids:
        conditions.append(Shipment.id.in_(body.shipment_ids))
    if body.booking_numbers:
        conditions.append(Shipment.booking_number.in_([b.strip() for b in body.booking_numbers]))

    if not conditions:
        raise HTTPException(status_code=400, detail="Provide shipment_ids or booking_numbers.")

    shipments = db.query(Shipment).filter(Shipment.tenant_id == tenant_id, or_(*conditions)).all()
    for s in shipments:
        s.hub_id = hub.id
        s.updated_at = datetime.datetime.utcnow()

    db.commit()
    return [_shipment_to_admin_out(s) for s in shipments]


@router.delete("/{hub_id}/shipments/{shipment_id}", response_model=ShipmentAdminOut)
def unassign_shipment_from_hub(
    hub_id: int,
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Unassign a shipment from this hub."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)

    shipment = db.query(Shipment).filter(
        Shipment.id == shipment_id,
        Shipment.hub_id == hub.id,
        Shipment.tenant_id == tenant_id,
    ).first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not assigned to this hub.")

    shipment.hub_id = None
    shipment.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(shipment)
    return _shipment_to_admin_out(shipment)
