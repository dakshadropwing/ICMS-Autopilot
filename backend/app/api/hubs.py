from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_, func, and_
from sqlalchemy.orm import Session
from typing import List, Optional
import datetime

from app.core.deps import get_db, get_tenant_id, require_role
from app.core.tenant import require_tenant_feature
from app.core.rbac import require_permission, require_hub_access, can_grant_role, can_manage_user
from app.core.security import get_password_hash, validate_password_strength, PasswordStrengthError
from app.core.timeutils import ist_today_start_utc
from app.models.hub import Hub
from app.models.user import User
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.notification import Notification
from app.models.manifest import Manifest, ManifestItem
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
    HubHandoverIn,
    HubDispatchIn,
    HubDispatchOut,
    HubRiderAssignIn,
    HubAutoDispatchOut,
)
from app.schemas.user import UserOut
from app.schemas.shipment import ShipmentAdminOut
from app.services import audit_service, assignment_alert_service
from app.services.document_service import check_shipment_has_kyc
from app.services.status_guard import check_advancement_prerequisites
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
    staff_ids = [u.id for u in staff]
    shipments_filter = [Shipment.hub_id == hub.id]
    if staff_ids:
        shipments_filter.append(and_(Shipment.hub_id.is_(None), Shipment.assigned_rider_id.in_(staff_ids)))

    shipments = (
        db.query(Shipment)
        .filter(Shipment.tenant_id == tenant_id, or_(*shipments_filter))
        .order_by(Shipment.created_at.desc())
        .limit(200)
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

    if body.role in ("pickup_executive", "driver") and not (body.phone or "").strip():
        raise HTTPException(status_code=422, detail="A phone number is required for pickup executives and riders.")

    email = body.email.lower().strip()
    existing = db.query(User).filter(User.tenant_id == tenant_id, User.email == email).first()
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

    before = assignment_alert_service.snapshot_assignment(shipment)
    shipment.hub_id = hub.id
    shipment.updated_at = datetime.datetime.utcnow()
    assignment_alert_service.record_assignment_change(db, shipment, before, "hub_assign", current_user)
    assignment_alert_service.queue_assignment_check(db, shipment, source="hub_assign")
    db.commit()
    db.refresh(shipment)

    audit_service.record(
        db, action="hub.shipment.assign", actor=current_user,
        entity_type="shipment", entity_id=shipment.id,
        new_value={"hub_id": hub.id, "booking_number": shipment.booking_number},
        commit=True,
    )
    return _shipment_to_admin_out(shipment)


@router.post("/{hub_id}/shipments/assign", response_model=ShipmentAdminOut)
def assign_rider_to_hub_shipment(
    hub_id: int,
    body: HubRiderAssignIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Hub Manager manual assignment: assign an on-duty pickup executive to a shipment."""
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

    rider_id = body.rider_id or body.user_id
    if not rider_id:
        raise HTTPException(status_code=400, detail="rider_id (or user_id) is required.")

    rider = db.query(User).filter(
        User.id == rider_id,
        User.is_active.is_(True),
        User.role.in_(["pickup_executive", "driver"]),
    ).first()
    if not rider:
        raise HTTPException(status_code=404, detail="Eligible active pickup executive or driver not found.")

    if rider.hub_id and rider.hub_id != hub.id and current_user.role == "hub_manager":
        raise HTTPException(status_code=403, detail="Cannot assign a rider mapped to another hub.")

    check_advancement_prerequisites(db, shipment, "pickup_assigned")

    before = assignment_alert_service.snapshot_assignment(shipment)
    shipment.hub_id = hub.id
    shipment.assigned_rider_id = rider.id
    shipment.assigned_at = datetime.datetime.utcnow()
    shipment.status = "pickup_assigned"
    shipment.assignment_pending_reason = None
    shipment.updated_at = datetime.datetime.utcnow()

    db.add(TrackingEvent(
        shipment_id=shipment.id,
        status="pickup_assigned",
        title="Pickup Executive Assigned",
        source=f"Hub Manager ({current_user.full_name or current_user.email})",
        location=hub.city or shipment.sender_city or "India",
        description=f"Assigned to {rider.full_name or rider.email} by Hub Manager.",
        timestamp=datetime.datetime.utcnow(),
    ))

    try:
        from app.services.notification_service import send_rider_assigned_notification
        send_rider_assigned_notification(shipment.sender_phone, shipment.booking_number, rider.full_name or "Rider", rider.phone, tenant_id=shipment.tenant_id)
    except Exception:
        pass

    assignment_alert_service.record_assignment_change(db, shipment, before, "hub_assign_rider", current_user)
    assignment_alert_service.queue_assignment_check(db, shipment, source="hub_assign_rider")
    audit_service.record(
        db, action="hub.shipment.assign_rider", actor=current_user,
        entity_type="shipment", entity_id=shipment.id,
        new_value={"hub_id": hub.id, "rider_id": rider.id, "booking_number": shipment.booking_number},
        commit=True,
    )
    db.commit()
    db.refresh(shipment)
    return _shipment_to_admin_out(shipment)


@router.get("/{hub_id}/queue/unassigned", response_model=List[ShipmentAdminOut])
def get_hub_unassigned_queue(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    """List shipments assigned to this hub that are awaiting rider dispatch."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)

    unassigned = (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.hub_id == hub.id,
            Shipment.assigned_rider_id.is_(None),
            Shipment.status.in_(["booked", "pending"]),
        )
        .order_by(Shipment.created_at.asc())
        .all()
    )
    return [_shipment_to_admin_out(s) for s in unassigned]


@router.post("/{hub_id}/auto-dispatch", response_model=HubAutoDispatchOut)
def trigger_hub_auto_dispatch(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Bulk auto-dispatch: automatically assigns all pending unassigned shipments in this hub to optimal riders."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)

    from app.services.shipment_service import assign_rider_for_hub

    unassigned = (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.hub_id == hub.id,
            Shipment.assigned_rider_id.is_(None),
            Shipment.status.in_(["booked", "pending"]),
        )
        .order_by(Shipment.created_at.asc())
        .all()
    )

    assigned_list = []
    failed_count = 0
    for s in unassigned:
        rider = assign_rider_for_hub(db, hub, s)
        if rider:
            assigned_list.append(s)
        else:
            failed_count += 1

    db.commit()
    return HubAutoDispatchOut(
        hub_id=hub.id,
        hub_name=hub.name,
        total_evaluated=len(unassigned),
        assigned_count=len(assigned_list),
        pending_count=failed_count,
        assigned_shipments=[_shipment_to_admin_out(s) for s in assigned_list],
    )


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

    before = assignment_alert_service.snapshot_assignment(shipment)
    shipment.hub_id = None
    shipment.updated_at = datetime.datetime.utcnow()
    from app.services.assignment_alert_service import queue_assignment_check
    queue_assignment_check(db, shipment, source="hub_unassign")
    db.commit()
    db.refresh(shipment)
    return _shipment_to_admin_out(shipment)


@router.post("/{hub_id}/handover", response_model=ShipmentAdminOut)
@router.post("/{hub_id}/inward", response_model=ShipmentAdminOut)
def record_hub_handover(
    hub_id: int,
    body: HubHandoverIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Verify pickup evidence photos, capture hub handover photo, and record parcel inward."""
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

    target_status = "weight_verified" if (body.verified_scale_weight and body.verified_scale_weight > 0) else "received_hub"
    from app.services.shipment_service import validate_status_transition
    validate_status_transition(shipment.status, target_status)
    # ── Strict Universal Advancement Guard (Address, KYC, and Payment Prerequisites) ──
    check_advancement_prerequisites(db, shipment, target_status)

    now = datetime.datetime.utcnow()
    shipment.status = target_status
    shipment.hub_id = hub.id

    if body.verified_scale_weight and body.verified_scale_weight > 0:
        booked_w = float(shipment.chargeable_weight or shipment.actual_weight or 1.0)
        divergence_pct = round(abs(body.verified_scale_weight - booked_w) / booked_w * 100.0, 2)
        shipment.verified_scale_weight = body.verified_scale_weight
        shipment.actual_weight = body.verified_scale_weight
        shipment.weight_mismatch_pct = divergence_pct

        if body.verified_scale_weight > booked_w * 1.10:
            from app.models.cash import Exception_
            detail_msg = f"Inward scale weight ({body.verified_scale_weight:.2f} kg) exceeds booked weight ({booked_w:.2f} kg) by {divergence_pct}%."
            if body.discrepancy_action:
                detail_msg += f" Action: {body.discrepancy_action}. Reason: {body.discrepancy_reason or 'Ops confirmed'}"
            db.add(Exception_(
                exception_type="weight_mismatch",
                severity="medium",
                shipment_id=shipment.id,
                title=f"Weight Mismatch on {shipment.booking_number}",
                detail=detail_msg,
            ))

    photo_url = body.package_photo_url or body.handover_photo_url
    if photo_url:
        shipment.handover_photo_url = photo_url
        shipment.package_photo_url = photo_url

    if body.hub_notes or body.seal_number or body.discrepancy_action:
        note_str = f"[Hub Handover at {hub.name}] "
        if body.seal_number:
            note_str += f"Seal #{body.seal_number}. "
        if body.discrepancy_action:
            note_str += f"Discrepancy: {body.discrepancy_action}. "
        if body.hub_notes:
            note_str += f"{body.hub_notes}. "
        shipment.pickup_notes = f"{shipment.pickup_notes + ' · ' if shipment.pickup_notes else ''}{note_str.strip()}"

    shipment.updated_at = now

    desc_parts = [f"Physical parcel handover verified by {current_user.full_name or current_user.email}."]
    if body.verified_scale_weight:
        desc_parts.append(f"Calibrated Scale Weight: {body.verified_scale_weight:.2f} kg.")
    if body.seal_number:
        desc_parts.append(f"Security Seal #{body.seal_number}.")
    if body.hub_notes:
        desc_parts.append(body.hub_notes)

    db.add(TrackingEvent(
        shipment_id=shipment.id,
        status=target_status,
        title=f"Weight Verified & Inwarded at {hub.name}" if target_status == "weight_verified" else f"Received at {hub.name}",
        location=f"{hub.name} ({hub.city or 'Hub'})",
        source="Hub Operations",
        description=" ".join(desc_parts),
        timestamp=now,
    ))

    from app.services.release_service import evaluate_release_gate
    evaluate_release_gate(db, shipment)

    db.commit()
    db.refresh(shipment)
    return _shipment_to_admin_out(shipment)


@router.post("/{hub_id}/dispatch", response_model=HubDispatchOut)
def dispatch_hub_shipments(
    hub_id: int,
    body: HubDispatchIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Dispatch in-hub parcels to 3PL carriers, linehaul inter-hub transfers, or local drivers."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)

    if not body.shipment_ids:
        raise HTTPException(status_code=400, detail="No shipments selected for dispatch.")

    shipments = db.query(Shipment).filter(
        Shipment.id.in_(body.shipment_ids),
        Shipment.tenant_id == tenant_id,
    ).all()

    if not shipments:
        raise HTTPException(status_code=404, detail="No matching shipments found.")

    now = datetime.datetime.utcnow()
    manifest_str = body.manifest_no or f"HUB-DISP-{hub.code or hub.id}-{datetime.date.today().strftime('%Y%m%d')}"
    dispatched_shipments = []

    for s in shipments:
        target_status = "out_for_delivery" if body.dispatch_type == "last_mile" else "dispatched"
        # ── Strict Universal Advancement Guard (Address, KYC, and Payment Prerequisites) ──
        check_advancement_prerequisites(db, s, target_status)
        s.status = target_status
        s.updated_at = now

        if body.carrier_name:
            s.courier_name = body.carrier_name
        if body.carrier_awb and body.carrier_awb.strip():
            s.carrier_awb = body.carrier_awb.strip()
        if body.driver_id and body.dispatch_type == "last_mile":
            s.assigned_rider_id = body.driver_id
        if body.destination_hub_id and body.dispatch_type == "inter_hub":
            s.hub_id = body.destination_hub_id

        # Detailed tracking event description
        if body.dispatch_type == "3pl_carrier":
            active_carrier_awb = body.carrier_awb.strip() if (body.carrier_awb and body.carrier_awb.strip()) else s.carrier_awb
            desc = f"Handed over from {hub.name} to {body.carrier_name or 'Linehaul Carrier'} under Manifest #{manifest_str}."
            if active_carrier_awb:
                desc += f" 3PL Tracking #{active_carrier_awb}."
        elif body.dispatch_type == "inter_hub":
            dest_hub = db.query(Hub).filter(Hub.id == body.destination_hub_id).first()
            dest_name = dest_hub.name if dest_hub else f"Hub #{body.destination_hub_id}"
            desc = f"Dispatched from {hub.name} in transit to {dest_name} (Vehicle #{body.vehicle_no or 'Standard Transit'})."
        else:  # last_mile
            driver_user = db.query(User).filter(User.id == body.driver_id).first() if body.driver_id else None
            driver_name = driver_user.full_name if driver_user else "delivery associate"
            desc = f"Dispatched from {hub.name} out for delivery with {driver_name}."

        if body.dispatch_notes:
            desc += f" {body.dispatch_notes}"

        db.add(TrackingEvent(
            shipment_id=s.id,
            status=target_status,
            title="Dispatched from Operations Hub" if target_status == "dispatched" else "Out for Delivery",
            location=f"{hub.name} ({hub.city or 'Hub'})",
            source="Hub Operations",
            description=desc.strip(),
            timestamp=now,
        ))
        dispatched_shipments.append(s)

    # Persist or update Manifest record for 3PL and Inter-hub dispatches
    if body.dispatch_type in ("3pl_carrier", "inter_hub"):
        try:
            m = db.query(Manifest).filter(
                Manifest.tenant_id == tenant_id,
                Manifest.manifest_no == manifest_str,
            ).first()
            carrier_code = body.carrier_name if body.dispatch_type == "3pl_carrier" else "Inter-Hub Linehaul"
            total_w = sum(float(s.chargeable_weight or s.actual_weight or 1.0) for s in dispatched_shipments)
            total_amt = sum(float(s.total_price or s.base_price or 0.0) for s in dispatched_shipments)
            if not m:
                m = Manifest(
                    tenant_id=tenant_id,
                    manifest_no=manifest_str,
                    carrier_code=carrier_code or "Linehaul",
                    hub_id=hub.id,
                    dispatch_date=now,
                    total_shipments=len(dispatched_shipments),
                    total_pcs=len(dispatched_shipments),
                    total_weight=round(total_w, 3),
                    total_amount=round(total_amt, 2),
                    status="dispatched",
                    remarks=body.dispatch_notes,
                    created_by_id=current_user.id,
                    created_at=now,
                    updated_at=now,
                )
                db.add(m)
                db.flush()
            else:
                m.status = "dispatched"
                m.dispatch_date = now
                m.total_shipments = len(dispatched_shipments)
                m.total_pcs = len(dispatched_shipments)
                m.total_weight = round(total_w, 3)
                m.total_amount = round(total_amt, 2)
                m.updated_at = now
                db.query(ManifestItem).filter(ManifestItem.manifest_id == m.id).delete()
                db.flush()

            for s in dispatched_shipments:
                db.add(ManifestItem(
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
                ))
        except Exception as exc:
            pass

    db.commit()
    for s in dispatched_shipments:
        db.refresh(s)

    return HubDispatchOut(
        success=True,
        dispatched_count=len(dispatched_shipments),
        manifest_no=manifest_str,
        message=f"Successfully dispatched {len(dispatched_shipments)} shipment(s) from {hub.name}.",
        shipments=[_shipment_to_admin_out(s) for s in dispatched_shipments],
    )


# ── MOD-HUB: Advanced Hub Sortation & Bagging Engine (ICMS AUTOPILOT) ─────

from pydantic import BaseModel

class HubBagCreateIn(BaseModel):
    bag_tag: str
    destination_hub_code: str
    awb_numbers: List[str]
    scale_weight_kg: float
    cage_id: Optional[str] = None
    seal_number: Optional[str] = None


class HubBagOut(BaseModel):
    success: bool
    bag_tag: str
    destination_hub_code: str
    cage_id: Optional[str] = None
    seal_number: Optional[str] = None
    total_shipments: int
    scale_weight_kg: float
    expected_weight_kg: float
    discrepancy_pct: float
    weight_discrepancy_flag: bool
    status: str
    message: str


@router.post("/{hub_id}/bags", response_model=HubBagOut, dependencies=[Depends(require_tenant_feature("hub_sortation"))])
def create_master_sortation_bag(
    hub_id: int,
    payload: HubBagCreateIn,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin", "operations", "hub_manager")),
):
    """MOD-HUB: Barcode-based Master AWB (MAWB) bagging, cage tracking, and weight discrepancy verification (>1.5%).
    Enforces deterministic pure-software logistics operations.
    """
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    if not payload.awb_numbers:
        raise HTTPException(status_code=400, detail="Cannot seal empty bag: at least one AWB barcode is required")

    shipments = db.query(Shipment).filter(
        Shipment.tenant_id == tenant_id,
        or_(
            Shipment.awb_number.in_(payload.awb_numbers),
            Shipment.booking_number.in_(payload.awb_numbers),
            Shipment.carrier_awb.in_(payload.awb_numbers),
        )
    ).all()

    if not shipments:
        raise HTTPException(status_code=404, detail="None of the scanned AWBs were found in this tenant organization")

    expected_weight = sum(float(s.chargeable_weight or s.weight or 0.5) for s in shipments)
    scale_weight = float(payload.scale_weight_kg)

    discrepancy_pct = 0.0
    if expected_weight > 0:
        discrepancy_pct = abs(scale_weight - expected_weight) / expected_weight * 100.0

    has_discrepancy = discrepancy_pct > 1.5

    now = datetime.datetime.utcnow()
    for s in shipments:
        event = TrackingEvent(
            shipment_id=s.id,
            status="bagged",
            location=f"{hub.name} ({hub.code or 'HUB'})",
            description=f"Sealed in Master Bag {payload.bag_tag} -> Dest: {payload.destination_hub_code}" +
                        (f" (Cage {payload.cage_id})" if payload.cage_id else "") +
                        (" [⚠️ Weight Discrepancy > 1.5% Logged]" if has_discrepancy else ""),
            timestamp=now,
        )
        db.add(event)

    db.commit()

    status_msg = "Bag sealed and ready for linehaul."
    if has_discrepancy:
        status_msg = f"⚠️ Warning: Scale weight discrepancy of {discrepancy_pct:.2f}% exceeds 1.5% threshold. Audit trail recorded."

    return HubBagOut(
        success=True,
        bag_tag=payload.bag_tag,
        destination_hub_code=payload.destination_hub_code,
        cage_id=payload.cage_id,
        seal_number=payload.seal_number,
        total_shipments=len(shipments),
        scale_weight_kg=round(scale_weight, 2),
        expected_weight_kg=round(expected_weight, 2),
        discrepancy_pct=round(discrepancy_pct, 2),
        weight_discrepancy_flag=has_discrepancy,
        status="sealed",
        message=status_msg,
    )


