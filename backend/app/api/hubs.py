from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_, func
from sqlalchemy.orm import Session
from typing import List

from app.core.deps import get_db, get_tenant_id
from app.core.rbac import require_permission, require_hub_access, can_grant_role, can_manage_user
from app.core.security import get_password_hash, validate_password_strength, PasswordStrengthError
from app.models.hub import Hub
from app.models.user import User
from app.models.shipment import Shipment
from app.schemas.hub import (
    HubOut,
    HubDetailOut,
    HubCreate,
    HubUpdate,
    HubStaffAssign,
    HubStaffCreate,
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
    return out


@router.get("/{hub_id}/assignable-staff", response_model=List[UserOut])
def list_assignable_staff(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hub.staff.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Staff/rider users in this tenant that `current_user` could assign into
    this hub — backs the "Assign Existing" dropdown so nobody has to know/type
    a raw user ID. Excludes customer accounts (never hub roster material),
    anyone already on this hub's roster, and anyone who outranks the caller
    (can_manage_user)."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)

    candidates = (
        db.query(User)
        .filter(
            User.tenant_id == tenant_id,
            User.is_active == True,  # noqa: E712
            User.role != "customer",
            or_(User.hub_id.is_(None), User.hub_id != hub.id),
        )
        .order_by(User.full_name, User.email)
        .all()
    )
    eligible = [u for u in candidates if can_manage_user(current_user, u)]
    if current_user.role == "hub_manager":
        eligible = [u for u in eligible if u.role in HUB_MANAGER_CREATABLE_ROLES]
    return eligible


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
        new_value={"name": hub.name},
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
    """Soft-delete: marks the hub inactive rather than deleting the row.

    A hard delete would silently orphan every staff member/shipment at this
    hub (their hub_id FK is ON DELETE SET NULL) — deactivating is safer and
    reversible.
    """
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)
    hub.is_active = False
    db.commit()
    return None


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
    # Same field-roster boundary create_hub_staff enforces: a hub_manager may
    # only ever have pickup_executive/driver accounts on their roster, never
    # pull in a crm/finance/operations/peer-hub_manager account by reassigning
    # an EXISTING user (can_manage_user's rank check alone doesn't stop this —
    # a peer hub_manager or anyone lower-ranked passes it).
    if current_user.role == "hub_manager" and target.role not in HUB_MANAGER_CREATABLE_ROLES:
        raise HTTPException(
            status_code=403,
            detail="Hub managers may only assign pickup_executive or driver accounts.",
        )

    target.hub_id = hub.id
    db.commit()
    db.refresh(target)
    audit_service.record(
        db, action="hub.staff.assign", actor=current_user,
        entity_type="user", entity_id=target.id,
        new_value={"hub_id": hub.id}, commit=True,
    )
    return target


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
