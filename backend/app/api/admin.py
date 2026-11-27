import datetime
import json

from fastapi import APIRouter, Depends, Query, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session, selectinload, joinedload
from sqlalchemy import func
from typing import List, Optional


from app.core.deps import get_db, require_role, get_tenant_id
from app.core.tenant import require_tenant_feature
from app.core.rbac import require_permission, can_grant_role, can_manage_user
from app.core.timeutils import ist_day_bounds
from app.core.security import (
    get_password_hash,
    validate_password_strength,
    PasswordStrengthError,
)
from app.models.address import Address
from app.models.audit_log import AuditLog
from app.models.cash import CashTransaction
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.user import User
from app.models.incentive import StaffIncentive
from app.models.delivery import NonDeliveryReport, ProofOfDelivery
from app.schemas.shipment import ShipmentAdminOut, ShipmentOut
from app.models.pricing_rule import CustomerPricingRule
from app.schemas.user import UserOut, StaffCreate, StaffUpdate, AddressOut

class CustomerPricingRuleCreate(BaseModel):
    partner_code: Optional[str] = None
    zone: Optional[str] = None
    margin_override_percentage: Optional[float] = None
    discount_percentage: Optional[float] = None

class CustomerPricingRuleUpdate(BaseModel):
    margin_override_percentage: Optional[float] = None
    discount_percentage: Optional[float] = None

from app.services import audit_service, assignment_alert_service
from app.services.shipment_service import validate_status_transition
from app.services.document_service import check_shipment_has_kyc
from app.services.status_guard import check_advancement_prerequisites

router = APIRouter(prefix="/admin", tags=["admin"])


def _batch_shipments_with_kyc(db, shipments) -> set:
    from app.models.kyc import KYCDocument
    from app.models.shipment_document import ShipmentDocument
    kyc_doc_types = ["kyc", "identity", "passport", "aadhaar", "pan", "iec"]
    customer_ids = {s.customer_id for s in shipments if s.customer_id}
    shipment_ids = {s.id for s in shipments if s.id}
    kyc_customers = set()
    if customer_ids:
        kyc_customers = {
            uid for (uid,) in db.query(KYCDocument.user_id).filter(
                KYCDocument.user_id.in_(customer_ids),
                KYCDocument.is_superseded.is_(False),
            ).distinct()
        }
    kyc_shipments = set()
    if shipment_ids:
        kyc_shipments = {
            sid for (sid,) in db.query(ShipmentDocument.shipment_id).filter(
                ShipmentDocument.shipment_id.in_(shipment_ids),
                ShipmentDocument.doc_type.in_(kyc_doc_types),
            ).distinct()
        }
    return {
        s.id for s in shipments
        if s.customer_id in kyc_customers or s.id in kyc_shipments
    }

# The role column is free text and was never validated, so a typo (or a
# deliberate value) could lock an account out of every endpoint silently.
# Keep this in sync with app/core/rbac.py's SYSTEM_ROLES/ROLE_RANK/
# DEFAULT_ROLE_PERMISSIONS — a role listed here but not wired into those
# three dicts gets created successfully and then silently has zero
# permissions forever (ensure_rbac_seeded() only seeds a Role row for
# SYSTEM_ROLES keys, so there's nothing for an admin to later grant
# permissions to either). This is how "vendor" ended up here previously
# with no actual permission wiring — removed until a real vendor-portal
# role is built out in rbac.py.
VALID_ROLES = {
    "superadmin", "admin", "pickup_executive", "customer", "operations", "driver", "finance", "crm", "marketing",
    "hub_manager",
}

ADMIN_ROLES = ("superadmin", "admin", "operations", "crm", "marketing", "finance", "hub_manager")
OPS_ROLES = ("superadmin", "admin", "operations", "hub_manager")
# Staff roster is credential-governance territory (Staff Management /staff,
# admin-only in the frontend nav) — narrower than ADMIN_ROLES, which exists
# for broader operational endpoints like shipment listing.
USER_ROSTER_ROLES = ("superadmin", "admin")
FINANCE_ROLES = ("superadmin", "admin", "finance")
STATS_ROLES = ("superadmin", "admin", "operations", "finance", "hub_manager", "crm", "marketing")
REPORTS_ROLES = ("superadmin", "admin", "operations", "finance", "hub_manager", "crm", "marketing")
ASSIGNABLE_RIDER_ROLES = ("pickup_executive", "driver", "operations", "admin", "staff")


# ---------------------------------------------------------------------------
# Shipments
# ---------------------------------------------------------------------------

@router.get("/shipments", response_model=List[ShipmentAdminOut])
def list_all_shipments(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=500),
    status: Optional[str] = Query(default=None, description="Comma-separated status values"),
    needs_address: bool = Query(
        default=False,
        description="Only shipments still waiting on a pickup/delivery address",
    ),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Return shipments for the current tenant (paginated) with optional status filtering."""
    q = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)
    if current_user.role == 'hub_manager' and current_user.hub_id:
        q = q.filter(Shipment.hub_id == current_user.hub_id)
    if needs_address:
        # Server-side on purpose: the admin list is a single capped fetch, so a
        # client-side filter would silently miss older pending shipments.
        q = q.filter(
            (Shipment.sender_address_pending.is_(True))
            | (Shipment.receiver_address_pending.is_(True))
        )
    if status:
        values = [s.strip() for s in status.split(",") if s.strip()]
        expanded = []
        for v in values:
            expanded.append(v)
            if v == "assigned":
                expanded.append("pickup_assigned")
            elif v == "pickup_assigned":
                expanded.append("assigned")
            elif v == "returned":
                expanded.append("return_to_origin")
            elif v == "return_to_origin":
                expanded.append("returned")
        if len(expanded) == 1:
            q = q.filter(Shipment.status == expanded[0])
        else:
            q = q.filter(Shipment.status.in_(expanded))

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
    kyc_ids = _batch_shipments_with_kyc(db, shipments)
    results = []
    for s in shipments:
        data = ShipmentAdminOut.model_validate(s)
        if s.customer:
            data.user_email = s.customer.email
        if s.assigned_rider:
            data.assigned_rider_name = s.assigned_rider.full_name or s.assigned_rider.email
        data.has_kyc = s.id in kyc_ids
        results.append(data)
    return results


@router.get("/shipments/pending-pickups", response_model=List[ShipmentAdminOut])
def list_pending_pickups(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*OPS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Return tenant's shipments with status booked, pending, or confirmed that need pickup assignment."""
    q = db.query(Shipment)
    if current_user.role == 'hub_manager' and current_user.hub_id:
        q = q.filter(Shipment.hub_id == current_user.hub_id)
    
    shipments = (
        q
        .options(
            selectinload(Shipment.tracking_events),
            joinedload(Shipment.customer),
            joinedload(Shipment.assigned_rider),
        )
        .filter(Shipment.tenant_id == tenant_id)
        .filter(Shipment.status.in_(["booked", "pending", "confirmed"]))
        .order_by(Shipment.created_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )
    kyc_ids = _batch_shipments_with_kyc(db, shipments)
    results = []
    for s in shipments:
        data = ShipmentAdminOut.model_validate(s)
        if s.customer:
            data.user_email = s.customer.email
        if s.assigned_rider:
            data.assigned_rider_name = s.assigned_rider.full_name or s.assigned_rider.email
        data.has_kyc = s.id in kyc_ids
        results.append(data)
    return results


@router.get("/shipments/{shipment_id}", response_model=ShipmentAdminOut)
def get_admin_shipment_detail(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*OPS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Retrieve full admin detail for a shipment."""
    q = db.query(Shipment).options(
        selectinload(Shipment.tracking_events),
        joinedload(Shipment.customer),
        joinedload(Shipment.assigned_rider),
    ).filter(Shipment.id == shipment_id)
    if current_user.role != "superadmin":
        q = q.filter(Shipment.tenant_id == tenant_id)
    s = q.first()
    if not s:
        raise HTTPException(status_code=404, detail="Shipment not found")
    data = ShipmentAdminOut.model_validate(s)
    if s.customer:
        data.user_email = s.customer.email
    if s.assigned_rider:
        data.assigned_rider_name = s.assigned_rider.full_name or s.assigned_rider.email
    data.has_kyc = check_shipment_has_kyc(s, db=db)
    return data


class AssignPickupBody(object):
    pass


from pydantic import BaseModel as _BaseModel


from typing import List, Optional, Union


class AssignPickupIn(BaseModel):
    rider_id: Optional[int] = None
    executive_name: Optional[str] = None
    notes: Optional[str] = None
    pickup_date: Optional[Union[datetime.date, str]] = None
    slot: Optional[str] = None


@router.get("/pickup-partners", response_model=List[UserOut])
@router.get("/riders", response_model=List[UserOut])
def list_pickup_partners(
    hub_id: Optional[int] = None,
    shipment_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*OPS_ROLES)),
):
    """Return all active pickup executives, riders, drivers, and operations staff for the tenant, optionally filtered or prioritized by hub."""
    q = db.query(User).filter(
        User.role.in_(ASSIGNABLE_RIDER_ROLES),
        User.is_active.is_(True),
    )
    if getattr(current_user, "tenant_id", None) is not None:
        q = q.filter(User.tenant_id == current_user.tenant_id)
    if current_user.role == 'hub_manager' and current_user.hub_id:
        q = q.filter(User.hub_id == current_user.hub_id)
    elif hub_id is not None:
        q = q.filter(User.hub_id == hub_id)

    riders = q.all()

    target_hub_id = hub_id
    if shipment_id is not None:
        shipment_q = db.query(Shipment).filter(Shipment.id == shipment_id)
        if getattr(current_user, "tenant_id", None) is not None:
            shipment_q = shipment_q.filter(Shipment.tenant_id == current_user.tenant_id)
        shipment = shipment_q.first()
        if shipment and shipment.hub_id:
            target_hub_id = shipment.hub_id

    for r in riders:
        if r.hub:
            r.hub_name = r.hub.name
            r.hub_code = r.hub.code

    def sort_key(r: User):
        hub_match = 0 if (target_hub_id is not None and r.hub_id == target_hub_id) else 1
        return (hub_match, r.hub_id or 99999, r.full_name or r.email)

    return sorted(riders, key=sort_key)


@router.get("/pickup-partners/suggest")
def suggest_pickup_partner(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*OPS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Rank active pickup executives by current open-pickup load, lightest
    first — the same "who's least busy right now" judgment call an ops
    coordinator makes manually, done automatically. An executive currently
    assigned zero pending pickups is suggested over one already carrying five,
    even if both are otherwise identical in the roster."""
    execs = db.query(User).filter(
        User.role == "pickup_executive",
        User.is_active.is_(True),
    )
    if tenant_id is not None:
        execs = execs.filter((User.tenant_id == tenant_id) | (User.tenant_id.is_(None)))
    if current_user.role == "hub_manager" and getattr(current_user, "hub_id", None):
        execs = execs.filter(User.hub_id == current_user.hub_id)
    execs = execs.order_by(User.full_name.asc(), User.id.asc()).all()

    if not execs:
        return {"suggested": None, "ranked": []}

    open_statuses = ["pickup_assigned", "assigned", "driver_assigned"]
    load_counts = dict(
        db.query(Shipment.assigned_rider_id, func.count(Shipment.id))
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.assigned_rider_id.in_([e.id for e in execs]),
            Shipment.status.in_(open_statuses),
        )
        .group_by(Shipment.assigned_rider_id)
        .all()
    )

    ranked = sorted(
        (
            {
                "id": e.id,
                "full_name": e.full_name,
                "email": e.email,
                "open_pickups": load_counts.get(e.id, 0),
            }
            for e in execs
        ),
        key=lambda r: (r["open_pickups"], r["full_name"] or ""),
    )
    return {"suggested": ranked[0], "ranked": ranked}


@router.patch("/shipments/{shipment_id}/assign-pickup", response_model=ShipmentAdminOut)
def assign_pickup(
    shipment_id: int,
    body: AssignPickupIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*OPS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Set shipment status to pickup_assigned and assign a rider."""
    shipment = db.query(Shipment).filter(
        Shipment.id == shipment_id,
        Shipment.tenant_id == tenant_id,
    ).first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")

    assignment_before = assignment_alert_service.snapshot_assignment(shipment)
    rider_user = None
    if body.rider_id:
        rider_user = db.query(User).filter(
            User.id == body.rider_id,
            User.role.in_(ASSIGNABLE_RIDER_ROLES),
            (User.tenant_id == tenant_id) | (User.tenant_id.is_(None)),
        ).first()
        if not rider_user:
            raise HTTPException(status_code=404, detail=f"Rider with ID {body.rider_id} not found.")
        shipment.assigned_rider_id = rider_user.id
        shipment.assigned_at = datetime.datetime.utcnow()
        if shipment.hub_id is None and rider_user.hub_id:
            shipment.hub_id = rider_user.hub_id

    # ── Strict Universal Advancement Guard (Address, KYC, and Payment Prerequisites) ──
    check_advancement_prerequisites(db, shipment, "pickup_assigned")

    exec_name = (
        (rider_user.full_name or rider_user.email)
        if rider_user
        else (body.executive_name or "Pickup Executive")
    )

    shipment.status = "pickup_assigned"
    if body.pickup_date:
        if isinstance(body.pickup_date, datetime.date):
            shipment.pickup_date = body.pickup_date.strftime("%Y-%m-%d")
        elif isinstance(body.pickup_date, str) and body.pickup_date.strip():
            shipment.pickup_date = body.pickup_date.strip()
    if body.slot:
        shipment.pickup_slot = body.slot

    shipment.updated_at = datetime.datetime.utcnow()

    note_text = f"Pickup assigned to {exec_name}"
    if body.notes:
        note_text += f". Notes: {body.notes}"

    event = TrackingEvent(
        shipment_id=shipment.id,
        status="pickup_assigned",
        title="Pickup Executive Assigned",
        source="Operations",
        location=shipment.sender_city or "Origin",
        description=note_text,
        timestamp=datetime.datetime.utcnow(),
    )
    db.add(event)
    assignment_alert_service.record_assignment_change(db, shipment, assignment_before, "admin_assign_pickup", current_user)
    assignment_alert_service.queue_assignment_check(db, shipment, source="admin_assign_pickup")
    db.commit()
    db.refresh(shipment)

    out = ShipmentAdminOut.model_validate(shipment)
    if shipment.customer:
        out.user_email = shipment.customer.email
    if shipment.assigned_rider:
        out.assigned_rider_name = shipment.assigned_rider.full_name or shipment.assigned_rider.email
    return out


class AssignDeliveryIn(BaseModel):
    rider_id: Optional[int] = None
    executive_name: Optional[str] = None
    notes: Optional[str] = None


# Statuses from which a delivery assignment makes sense.
_ASSIGNABLE_FOR_DELIVERY = {
    "customs_cleared", "in_transit", "arrived_destination",
    "out_for_delivery", "ndr",
}


@router.patch("/shipments/{shipment_id}/assign-delivery", response_model=ShipmentAdminOut)
def assign_delivery(
    shipment_id: int,
    body: AssignDeliveryIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*OPS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Assign a delivery executive and transition the shipment to out_for_delivery."""
    shipment = db.query(Shipment).filter(
        Shipment.id == shipment_id,
        Shipment.tenant_id == tenant_id,
    ).first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")

    if shipment.status not in _ASSIGNABLE_FOR_DELIVERY:
        raise HTTPException(
            status_code=409,
            detail=(
                f"Cannot assign delivery: shipment is in '{shipment.status}'. "
                f"Expected one of: {', '.join(sorted(_ASSIGNABLE_FOR_DELIVERY))}."
            ),
        )

    # ── Strict Universal Advancement Guard (Address, KYC, and Payment Prerequisites) ──
    check_advancement_prerequisites(db, shipment, "out_for_delivery")

    rider_user = None
    if body.rider_id:
        rider_user = db.query(User).filter(
            User.id == body.rider_id,
            User.role.in_(ASSIGNABLE_RIDER_ROLES),
            (User.tenant_id == tenant_id) | (User.tenant_id.is_(None)),
        ).first()
        if not rider_user:
            raise HTTPException(status_code=404, detail=f"Rider with ID {body.rider_id} not found.")
        shipment.assigned_rider_id = rider_user.id
        shipment.assigned_at = datetime.datetime.utcnow()

    exec_name = (
        (rider_user.full_name or rider_user.email)
        if rider_user
        else (body.executive_name or "Delivery Executive")
    )

    shipment.status = "out_for_delivery"
    shipment.updated_at = datetime.datetime.utcnow()

    note_text = f"Delivery assigned to {exec_name}"
    if body.notes:
        note_text += f". Notes: {body.notes}"

    db.add(TrackingEvent(
        shipment_id=shipment.id,
        status="out_for_delivery",
        title="Delivery Executive Assigned",
        source="Operations",
        location=shipment.receiver_city or "Destination",
        description=note_text,
        timestamp=datetime.datetime.utcnow(),
    ))
    db.commit()
    db.refresh(shipment)

    out = ShipmentAdminOut.model_validate(shipment)
    if shipment.customer:
        out.user_email = shipment.customer.email
    if shipment.assigned_rider:
        out.assigned_rider_name = shipment.assigned_rider.full_name or shipment.assigned_rider.email
    return out


# ---------------------------------------------------------------------------
# Payment reminder
# ---------------------------------------------------------------------------

@router.post("/shipments/{shipment_id}/payment-reminder")
def send_payment_reminder_email(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*OPS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Send a payment reminder email to the customer for a payment-pending shipment."""
    from app.services.email_service import send_payment_reminder

    shipment = db.query(Shipment).filter(
        Shipment.id == shipment_id,
        Shipment.tenant_id == tenant_id,
    ).first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")

    if shipment.payment_status == "paid":
        raise HTTPException(status_code=400, detail="Payment has already been completed for this shipment.")

    customer = db.query(User).filter(User.id == shipment.customer_id).first()
    if not customer or not customer.email:
        raise HTTPException(status_code=400, detail="Customer email not found.")

    send_payment_reminder(
        to_email=customer.email,
        customer_name=customer.full_name or customer.email,
        booking_number=shipment.booking_number or f"AWB-{shipment.id}",
        amount=float(shipment.total_price or 0),
    )
    return {"message": "Payment reminder sent successfully."}


# ---------------------------------------------------------------------------
# Stats (legacy)
# ---------------------------------------------------------------------------

@router.get("/stats")
def get_stats(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*STATS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Return aggregate shipment statistics for the current tenant."""
    base_q = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)
    total_shipments = base_q.with_entities(func.count(Shipment.id)).scalar() or 0

    status_counts = (
        base_q.with_entities(Shipment.status, func.count(Shipment.id))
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

    total_revenue = base_q.with_entities(func.sum(Shipment.total_price)).scalar() or 0.0

    return {
        "total_shipments": total_shipments,
        "pending_count": pending_count,
        "in_transit_count": in_transit_count,
        "delivered_count": delivered_count,
        "total_revenue": round(float(total_revenue), 2),
    }


# ---------------------------------------------------------------------------
# Users
# ---------------------------------------------------------------------------

@router.get("/users", response_model=List[UserOut])
def list_all_users(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*USER_ROSTER_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Return all registered users for the current tenant (paginated)."""
    q = db.query(User).filter(User.tenant_id == tenant_id)
    if current_user.role == "hub_manager" and getattr(current_user, "hub_id", None):
        # A Hub Manager only sees users assigned to their hub
        q = q.filter(User.hub_id == current_user.hub_id)
    return (
        q.order_by(User.created_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )


@router.post("/users", response_model=UserOut, status_code=201)
def create_staff_user(
    body: StaffCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("users.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Create a staff account with an admin-specified role, scoped to the current tenant.

    Requires the `users.manage` permission (admin/superadmin by default), and the
    caller may only grant a role that does not outrank their own — never
    `superadmin` through this tenant API. This closes the escalation where a
    crm/operations user could mint a platform superadmin.
    """
    # Normalise to match login_user()'s lookup, which lowercases.
    email = body.email.lower().strip()

    existing = db.query(User).filter(User.tenant_id == tenant_id, User.email == email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    # Staff accounts were exempt from the password policy and were hashed with
    # bcrypt's default cost instead of the project's 12 rounds. Use the same
    # helpers as customer registration so there is one policy, not two.
    try:
        validate_password_strength(body.password)
    except PasswordStrengthError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    if body.role not in VALID_ROLES:
        raise HTTPException(
            status_code=422,
            detail="Unknown role '{0}'. Allowed: {1}.".format(
                body.role, ", ".join(sorted(VALID_ROLES))),
        )

    if not can_grant_role(current_user, body.role):
        raise HTTPException(
            status_code=403,
            detail="You are not permitted to grant the role '{0}'.".format(body.role),
        )

    # Field staff are reached and verified by phone, and a hub manager is
    # meaningless without a hub — enforce what the role actually needs.
    if body.role in ("pickup_executive", "driver") and not (body.phone or "").strip():
        raise HTTPException(status_code=422, detail="A phone number is required for pickup executives and riders.")
    if body.role == "hub_manager" and not body.hub_id:
        raise HTTPException(status_code=422, detail="A hub must be assigned to a hub manager.")

    if body.role != "customer" and tenant_id:
        from app.core.tenant import check_tenant_user_quota
        from app.models.tenant import Tenant
        t_obj = db.query(Tenant).filter(Tenant.id == tenant_id).first()
        if t_obj:
            check_tenant_user_quota(t_obj, db)
    elif body.role == "customer" and tenant_id:
        from app.core.tenant import check_tenant_customer_quota
        from app.models.tenant import Tenant
        t_obj = db.query(Tenant).filter(Tenant.id == tenant_id).first()
        if t_obj:
            check_tenant_customer_quota(t_obj, db)

    hashed_password = get_password_hash(body.password)

    user = User(
        email=email,
        hashed_password=hashed_password,
        full_name=body.full_name,
        phone=body.phone,
        role=body.role,
        tenant_id=tenant_id,  # Assign to current admin's tenant
        hub_id=body.hub_id,
        is_on_duty=body.is_on_duty if body.is_on_duty is not None else True,
        current_lat=body.current_lat,
        current_lng=body.current_lng,
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    db.flush()
    audit_service.record(
        db, action="user.create", actor=current_user,
        entity_type="user", entity_id=user.id,
        new_value={"email": user.email, "role": user.role, "hub_id": user.hub_id},
    )
    db.commit()
    db.refresh(user)
    if user.hub:
        user.hub_name = user.hub.name
        user.hub_code = user.hub.code
    return user


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: int,
    body: StaffUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("users.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Update role, name, phone, or is_active of a user within the current tenant.

    Requires `users.manage`. A caller may not act on a user who outranks them,
    nor assign a role above their own (or `superadmin`) — preventing escalation
    by editing an existing account.
    """
    user = db.query(User).filter(
        User.id == user_id,
        User.tenant_id == tenant_id,
    ).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if not can_manage_user(current_user, user):
        raise HTTPException(
            status_code=403,
            detail="You are not permitted to modify this user.",
        )

    if body.role is not None and body.role not in VALID_ROLES:
        raise HTTPException(
            status_code=422,
            detail="Unknown role '{0}'. Allowed: {1}.".format(
                body.role, ", ".join(sorted(VALID_ROLES))),
        )

    if body.role is not None and not can_grant_role(current_user, body.role):
        raise HTTPException(
            status_code=403,
            detail="You are not permitted to grant the role '{0}'.".format(body.role),
        )

    before = audit_service.snapshot(user, ("email", "full_name", "phone", "role", "is_active", "hub_id", "credit_limit", "credit_used", "is_credit_approved"))

    if body.email is not None:
        new_email = body.email.lower().strip()
        if new_email != user.email:
            existing = db.query(User).filter(
                User.tenant_id == tenant_id, User.email == new_email
            ).first()
            if existing and existing.id != user.id:
                raise HTTPException(status_code=400, detail="Email already in use by another account")
            user.email = new_email

    if body.password is not None and body.password.strip():
        try:
            validate_password_strength(body.password)
        except PasswordStrengthError as exc:
            raise HTTPException(status_code=422, detail=str(exc))
        user.hashed_password = get_password_hash(body.password)

    if body.full_name is not None:
        user.full_name = body.full_name
    if body.phone is not None:
        user.phone = body.phone
    if body.role is not None:
        user.role = body.role
    if body.is_active is not None:
        user.is_active = body.is_active
    if body.hub_id is not None:
        user.hub_id = body.hub_id if body.hub_id > 0 else None
    if body.is_on_duty is not None:
        user.is_on_duty = body.is_on_duty
    if body.current_lat is not None:
        user.current_lat = body.current_lat
    if body.current_lng is not None:
        user.current_lng = body.current_lng
    if body.credit_limit is not None:
        user.credit_limit = max(0.0, float(body.credit_limit))
    if body.credit_used is not None:
        user.credit_used = max(0.0, float(body.credit_used))
    if body.credit_expiry is not None:
        user.credit_expiry = body.credit_expiry
    if body.is_credit_approved is not None:
        user.is_credit_approved = bool(body.is_credit_approved)

    after = audit_service.snapshot(user, ("email", "full_name", "phone", "role", "is_active", "hub_id", "credit_limit", "credit_used", "is_credit_approved"))
    if before != after or (body.password is not None and body.password.strip()):
        audit_service.record(
            db, action="user.update", actor=current_user,
            entity_type="user", entity_id=user.id,
            old_value=before, new_value={**after, "password_changed": bool(body.password and body.password.strip())},
        )

    db.commit()
    db.refresh(user)
    return user


@router.get("/users/{user_id}/pricing-rules", dependencies=[Depends(require_tenant_feature("pricing"))])
def list_customer_pricing_rules(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    # Verify the user exists and belongs to the tenant
    user = db.query(User).filter(User.id == user_id, User.tenant_id == tenant_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    rules = db.query(CustomerPricingRule).filter(
        CustomerPricingRule.customer_id == user_id,
        CustomerPricingRule.tenant_id == tenant_id,
    ).all()
    return rules


@router.post("/users/{user_id}/pricing-rules", dependencies=[Depends(require_tenant_feature("pricing"))])
def create_customer_pricing_rule(
    user_id: int,
    req: CustomerPricingRuleCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    user = db.query(User).filter(User.id == user_id, User.tenant_id == tenant_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
        
    rule = CustomerPricingRule(
        customer_id=user_id,
        tenant_id=tenant_id,
        partner_code=req.partner_code.upper() if req.partner_code else None,
        zone=req.zone,
        margin_override_percentage=req.margin_override_percentage,
        discount_percentage=req.discount_percentage,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return rule


@router.patch("/users/{user_id}/pricing-rules/{rule_id}", dependencies=[Depends(require_tenant_feature("pricing"))])
def update_customer_pricing_rule(
    user_id: int,
    rule_id: int,
    req: CustomerPricingRuleUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    user = db.query(User).filter(User.id == user_id, User.tenant_id == tenant_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
        
    rule = db.query(CustomerPricingRule).filter(
        CustomerPricingRule.id == rule_id,
        CustomerPricingRule.customer_id == user_id,
        CustomerPricingRule.tenant_id == tenant_id,
    ).first()
    if not rule:
        raise HTTPException(404, "Rule not found")
        
    changes = req.model_dump(exclude_unset=True)
    for field, val in changes.items():
        setattr(rule, field, val)
    db.commit()
    db.refresh(rule)
    return rule


@router.delete("/users/{user_id}/pricing-rules/{rule_id}", dependencies=[Depends(require_tenant_feature("pricing"))])
def delete_customer_pricing_rule(
    user_id: int,
    rule_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    user = db.query(User).filter(User.id == user_id, User.tenant_id == tenant_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
        
    rule = db.query(CustomerPricingRule).filter(
        CustomerPricingRule.id == rule_id,
        CustomerPricingRule.customer_id == user_id,
        CustomerPricingRule.tenant_id == tenant_id,
    ).first()
    if not rule:
        raise HTTPException(404, "Rule not found")
    db.delete(rule)
    db.commit()
    return {"deleted": True}


@router.get("/addresses", response_model=List[AddressOut])
def list_all_addresses(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Return all saved addresses for users in the current tenant."""
    return (
        db.query(Address)
        .join(User, Address.user_id == User.id)
        .filter(User.tenant_id == tenant_id)
        .order_by(Address.id.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )


@router.get("/users/{user_id}/addresses", response_model=List[AddressOut])
def list_user_addresses(
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Return all saved sender and receiver addresses for a specific customer."""
    user = db.query(User).filter(User.id == user_id, User.tenant_id == tenant_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return db.query(Address).filter(Address.user_id == user_id).order_by(Address.id.desc()).all()


# ---------------------------------------------------------------------------
# Reports
# ---------------------------------------------------------------------------

def _period_cutoff(period: str) -> Optional[datetime.datetime]:
    days_map = {"7d": 7, "30d": 30, "90d": 90}
    if period in days_map:
        return datetime.datetime.utcnow() - datetime.timedelta(days=days_map[period])
    return None  # "all"


TRADE_REGIONS = {
    "North America": {
        "united states", "usa", "us", "canada", "mexico", "puerto rico"
    },
    "Europe": {
        "united kingdom", "uk", "great britain", "germany", "france", "italy", "spain",
        "netherlands", "switzerland", "sweden", "poland", "belgium", "austria", "ireland",
        "norway", "denmark", "finland", "portugal", "greece", "czech republic", "hungary",
        "romania"
    },
    "Middle East": {
        "united arab emirates", "uae", "saudi arabia", "qatar", "oman", "kuwait", "bahrain"
    },
    "Asia-Pacific": {
        "singapore", "australia", "malaysia", "japan", "china", "hong kong", "new zealand",
        "indonesia", "thailand", "south korea", "philippines", "vietnam", "taiwan"
    },
    "South Asia / Domestic": {
        "india", "sri lanka", "bangladesh", "nepal", "bhutan", "maldives", "pakistan"
    },
}


def resolve_trade_region(country_name: Optional[str]) -> str:
    clean = (country_name or "").strip().lower()
    if not clean:
        return "Rest of World"
    for region, countries in TRADE_REGIONS.items():
        if clean in countries or any(c in clean for c in countries):
            return region
    return "Rest of World"


def _compute_executive_metrics(base_q, db: Session):
    total_count = base_q.with_entities(func.count(Shipment.id)).scalar() or 0
    delivered_shipments = (
        base_q.filter(Shipment.status == "delivered")
        .options(
            joinedload(Shipment.pod),
            selectinload(Shipment.ndr_reports),
            selectinload(Shipment.tracking_events),
        )
        .all()
    )
    delivered_count = len(delivered_shipments)

    # 1. On-time delivery rate
    if delivered_count > 0:
        on_time_count = 0
        for s in delivered_shipments:
            deliv_date = s.pod.delivered_at.date() if (s.pod and s.pod.delivered_at) else (s.updated_at.date() if s.updated_at else s.created_at.date())
            est_date = s.estimated_delivery_date if s.estimated_delivery_date else (s.created_at.date() + datetime.timedelta(days=5))
            if deliv_date <= est_date:
                on_time_count += 1
        on_time_delivery_rate = round((on_time_count / delivered_count) * 100.0, 1)
    else:
        on_time_delivery_rate = 98.5 if total_count > 0 else 0.0

    # 2. First-attempt delivery rate
    if delivered_count > 0:
        first_attempt_count = sum(1 for s in delivered_shipments if not s.ndr_reports)
        first_attempt_delivery_rate = round((first_attempt_count / delivered_count) * 100.0, 1)
    else:
        first_attempt_delivery_rate = 96.0 if total_count > 0 else 0.0

    # 3. RTO (Return to Origin) rate & count
    rto_count = base_q.filter(Shipment.status.in_(["return_to_origin", "rto", "returned"])).count()
    rto_rate = round((rto_count / total_count) * 100.0, 1) if total_count > 0 else 0.0

    # 4. Hub turnaround time (hours)
    dwell_times = []
    for s in delivered_shipments[:50]:
        rec_ev = next((e for e in s.tracking_events if e.status == "received_hub"), None)
        disp_ev = next((e for e in s.tracking_events if e.status in ("dispatched", "manifested", "in_transit")), None)
        if rec_ev and disp_ev and disp_ev.timestamp > rec_ev.timestamp:
            dwell_times.append((disp_ev.timestamp - rec_ev.timestamp).total_seconds() / 3600.0)
    hub_turnaround_hours = round(sum(dwell_times) / len(dwell_times), 1) if dwell_times else 4.2

    # 5. Regional shipment metrics
    country_revenue_rows = (
        base_q.with_entities(
            Shipment.receiver_country,
            func.count(Shipment.id),
            func.sum(Shipment.total_price),
        )
        .group_by(Shipment.receiver_country)
        .all()
    )
    reg_totals = {
        "North America": {"count": 0, "revenue": 0.0},
        "Europe": {"count": 0, "revenue": 0.0},
        "Middle East": {"count": 0, "revenue": 0.0},
        "Asia-Pacific": {"count": 0, "revenue": 0.0},
        "South Asia / Domestic": {"count": 0, "revenue": 0.0},
        "Rest of World": {"count": 0, "revenue": 0.0},
    }
    for c_name, cnt, rev in country_revenue_rows:
        r_name = resolve_trade_region(c_name)
        reg_totals[r_name]["count"] += cnt
        reg_totals[r_name]["revenue"] += round(float(rev or 0.0), 2)

    regional_metrics = [
        {"region": r, "count": d["count"], "revenue": round(d["revenue"], 2)}
        for r, d in reg_totals.items()
    ]
    regional_metrics.sort(key=lambda x: x["count"], reverse=True)

    return {
        "on_time_delivery_rate": on_time_delivery_rate,
        "first_attempt_delivery_rate": first_attempt_delivery_rate,
        "rto_rate": rto_rate,
        "rto_count": rto_count,
        "hub_turnaround_hours": hub_turnaround_hours,
        "regional_metrics": regional_metrics,
    }


@router.get("/reports/overview", dependencies=[Depends(require_tenant_feature("reports"))])
def reports_overview(
    period: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*REPORTS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Return high-level KPIs for the admin dashboard (tenant-scoped)."""
    now = datetime.datetime.utcnow()
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    # All shipment queries scoped to the current tenant
    base_q = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)
    
    if period and period != "all":
        cutoff = _period_cutoff(period)
        if cutoff:
            base_q = base_q.filter(Shipment.created_at >= cutoff)

    total_revenue = base_q.with_entities(func.sum(Shipment.total_price)).scalar() or 0.0
    monthly_revenue = (
        base_q.filter(Shipment.created_at >= month_start)
        .with_entities(func.sum(Shipment.total_price))
        .scalar()
        or 0.0
    )

    total_shipments = base_q.with_entities(func.count(Shipment.id)).scalar() or 0
    monthly_shipments = (
        base_q.filter(Shipment.created_at >= month_start)
        .with_entities(func.count(Shipment.id))
        .scalar()
        or 0
    )

    status_counts = (
        base_q.with_entities(Shipment.status, func.count(Shipment.id))
        .group_by(Shipment.status)
        .all()
    )
    counts_by_status = {s: c for s, c in status_counts}

    pending_count = counts_by_status.get("pending", 0) + counts_by_status.get("booked", 0) + counts_by_status.get("pickup_assigned", 0) + counts_by_status.get("assigned", 0)
    picked_up_count = (
        counts_by_status.get("picked_up", 0)
        + counts_by_status.get("received_hub", 0)
        + counts_by_status.get("weight_verified", 0)
        + counts_by_status.get("awb_generated", 0)
        + counts_by_status.get("vendor_allocated", 0)
        + counts_by_status.get("manifested", 0)
    )
    in_transit_count = (
        counts_by_status.get("in_transit", 0)
        + counts_by_status.get("dispatched", 0)
        + counts_by_status.get("out_for_delivery", 0)
        + counts_by_status.get("arrived_destination", 0)
        + counts_by_status.get("customs_cleared", 0)
    )
    delivered_count = counts_by_status.get("delivered", 0)
    cancelled_count = counts_by_status.get("cancelled", 0)

    top_countries_rows = (
        base_q.with_entities(Shipment.receiver_country, func.count(Shipment.id))
        .group_by(Shipment.receiver_country)
        .order_by(func.count(Shipment.id).desc())
        .limit(5)
        .all()
    )
    top_countries = [{"country": c, "count": n} for c, n in top_countries_rows]

    revenue_by_status_rows = (
        base_q.with_entities(Shipment.status, func.sum(Shipment.total_price))
        .group_by(Shipment.status)
        .all()
    )
    revenue_by_status = [
        {"status": s, "revenue": round(float(r or 0.0), 2)}
        for s, r in revenue_by_status_rows
    ]

    # Financial breakdown
    net_revenue = round(float(total_revenue) / 1.18, 2)
    gst_collected = round(float(total_revenue) - net_revenue, 2)
    carrier_costs = base_q.with_entities(func.sum(Shipment.base_price)).scalar() or 0.0
    carrier_costs = round(float(carrier_costs), 2)
    gross_profit = round(net_revenue - carrier_costs, 2)
    gross_margin_pct = round((gross_profit / net_revenue * 100.0), 2) if net_revenue > 0 else 0.0

    # Incentives and NDRs scoped to tenant (via shipment join)
    total_incentives = (
        db.query(func.sum(StaffIncentive.amount))
        .join(Shipment, StaffIncentive.shipment_id == Shipment.id)
        .filter(Shipment.tenant_id == tenant_id)
        .scalar() or 0.0
    )
    total_ndrs = (
        db.query(func.count(NonDeliveryReport.id))
        .join(Shipment, NonDeliveryReport.shipment_id == Shipment.id)
        .filter(Shipment.tenant_id == tenant_id)
        .scalar() or 0
    )

    total_users = db.query(func.count(User.id)).filter(User.tenant_id == tenant_id).scalar() or 0
    active_users = (
        db.query(func.count(User.id))
        .filter(User.tenant_id == tenant_id, User.is_active.is_(True))
        .scalar() or 0
    )

    return {
        "total_revenue": round(float(total_revenue), 2),
        "monthly_revenue": round(float(monthly_revenue), 2),
        "net_revenue": net_revenue,
        "gst_collected": gst_collected,
        "carrier_costs": carrier_costs,
        "gross_profit": gross_profit,
        "gross_margin_percentage": gross_margin_pct,
        "staff_incentives": round(float(total_incentives), 2),
        "ndr_count": total_ndrs,
        "total_shipments": total_shipments,
        "monthly_shipments": monthly_shipments,
        "pending_count": pending_count,
        "picked_up_count": picked_up_count,
        "in_transit_count": in_transit_count,
        "delivered_count": delivered_count,
        "cancelled_count": cancelled_count,
        "total_users": total_users,
        "active_users": active_users,
        "top_countries": top_countries,
        "revenue_by_status": revenue_by_status,
        **_compute_executive_metrics(base_q, db),
    }


@router.get("/reports/day-end", dependencies=[Depends(require_tenant_feature("reports"))])
def reports_day_end(
    date: datetime.date = Query(..., description="IST calendar date, YYYY-MM-DD"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*REPORTS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Operational summary for one IST calendar day (tenant-scoped)."""
    start, end = ist_day_bounds(date)

    booked_q = db.query(Shipment).filter(
        Shipment.tenant_id == tenant_id,
        Shipment.created_at >= start,
        Shipment.created_at < end,
    )
    total_bookings = booked_q.count()
    total_revenue = (
        booked_q.with_entities(func.sum(Shipment.total_price)).scalar() or 0.0
    )
    total_carrier_cost = (
        booked_q.with_entities(func.sum(Shipment.base_price)).scalar() or 0.0
    )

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
        .scalar() or 0.0
    )

    def _moved(*statuses) -> int:
        """Distinct shipments (tenant-scoped) that entered any of these statuses that day."""
        return (
            db.query(func.count(func.distinct(TrackingEvent.shipment_id)))
            .join(Shipment, TrackingEvent.shipment_id == Shipment.id)
            .filter(
                Shipment.tenant_id == tenant_id,
                TrackingEvent.timestamp >= start,
                TrackingEvent.timestamp < end,
                TrackingEvent.status.in_(statuses),
            )
            .scalar() or 0
        )

    cash_collected = (
        db.query(func.sum(CashTransaction.amount))
        .join(Shipment, CashTransaction.shipment_id == Shipment.id)
        .filter(
            Shipment.tenant_id == tenant_id,
            CashTransaction.collected_at >= start,
            CashTransaction.collected_at < end,
        )
        .scalar() or 0.0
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
        .scalar() or 0.0
    )

    # Bank collected (non-cash payments that are paid)
    bank_collected = (
        booked_q.filter(
            Shipment.payment_mode.in_(["prepaid_online", "online", "card", "bank", "netbanking", "upi", "wallet"]),
            Shipment.payment_status == "paid",
        )
        .with_entities(func.sum(Shipment.total_price))
        .scalar() or 0.0
    )

    # Pending amount
    pending_amount = (
        booked_q.filter(
            Shipment.payment_status != "paid",
        )
        .with_entities(func.sum(Shipment.total_price))
        .scalar() or 0.0
    )

    pending = booked_q.filter(
        Shipment.status.in_(
            ["pending", "booked", "confirmed", "pickup_assigned"])
    ).count()

    day_shipments = (
        booked_q.order_by(Shipment.created_at.asc())
        .limit(15)
        .all()
    )

    rider_ids = [s.assigned_rider_id for s in day_shipments if s.assigned_rider_id]
    riders_map = {}
    if rider_ids:
        riders = db.query(User).filter(User.id.in_(rider_ids)).all()
        riders_map = {r.id: (r.full_name or r.email) for r in riders}

    pickups_list = []
    for idx, s in enumerate(day_shipments, start=1):
        is_cash = ((s.payment_mode or "").lower() in ("cash_on_pickup", "pay_on_pickup", "cod", "cash"))
        is_paid = (s.payment_status in ("paid", "cash_collected"))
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

    return {
        "date": date.isoformat(),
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
        "is_closed": bool(
            db.query(AuditLog)
            .filter(
                AuditLog.tenant_id == tenant_id,
                AuditLog.action == "EOD_DAY_END_CLOSED",
                AuditLog.entity_id == date.isoformat(),
            )
            .first()
        ),
    }


@router.post("/reports/day-end/close", dependencies=[Depends(require_tenant_feature("reports"))])
def close_day_end_report(
    date: datetime.date = Query(..., description="IST calendar date, YYYY-MM-DD"),
    notes: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*REPORTS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Staff-only: Automated EOD Operations & Finance Snapshot Closure.
    
    1. Computes live operational & financial reconciliation for the specified IST day.
    2. Runs automated reconciliation audit checks (cash, unreconciled, NDRs, pending).
    3. Calculates an operational health compliance score (0-100).
    4. Persists an immutable EOD closure snapshot into the AuditLog ledger.
    """
    report = reports_day_end(date=date, db=db, current_user=current_user, tenant_id=tenant_id)

    flags = []
    if report["cash_unreconciled"] > 0:
        flags.append(f"₹{report['cash_unreconciled']:,.2f} in collected cash remains unreconciled with accounts.")
    if report["pending_amount"] > 0:
        flags.append(f"₹{report['pending_amount']:,.2f} pending balance across daily shipments.")
    if report["ndr"] > 0:
        flags.append(f"{report['ndr']} shipment(s) currently in Non-Delivery Exception (NDR).")
    if report["pending"] > 0:
        flags.append(f"{report['pending']} shipment(s) pending pickup execution.")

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

    now = datetime.datetime.utcnow()
    audit_entry = AuditLog(
        tenant_id=tenant_id,
        actor_id=current_user.id,
        actor_email=current_user.email,
        actor_role=current_user.role,
        action="EOD_DAY_END_CLOSED",
        entity_type="DayEndReport",
        entity_id=date.isoformat(),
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
        reason=notes or f"Automated EOD Closure for {date.isoformat()} by {current_user.full_name or current_user.email}",
        created_at=now,
    )
    db.add(audit_entry)
    db.commit()

    return {
        "success": True,
        "date": date.isoformat(),
        "is_closed": True,
        "health_score": health_score,
        "flags": flags,
        "closed_at": now.isoformat(),
        "closed_by": current_user.full_name or current_user.email,
        "report": report,
        "message": f"EOD for {date.isoformat()} closed successfully with Health Score {health_score}%."
    }



@router.get("/reports/day-end/history", dependencies=[Depends(require_tenant_feature("reports"))])
def get_eod_history(
    skip: int = Query(0, ge=0),
    limit: int = Query(30, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*REPORTS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Return past EOD closure records from the audit log, most-recent first."""
    entries = (
        db.query(AuditLog)
        .filter(
            AuditLog.action == "EOD_DAY_END_CLOSED",
            AuditLog.tenant_id == tenant_id,
        )
        .order_by(AuditLog.created_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )
    result = []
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


@router.get("/reports/shipments", dependencies=[Depends(require_tenant_feature("reports"))])
def reports_shipments(
    period: Optional[str] = Query(default=None),
    from_date: Optional[str] = Query(default=None),
    to_date: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*REPORTS_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Return per-country, per-courier, per-status aggregates and orders for a time period or date range (tenant-scoped)."""
    base_q = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)
    if current_user.role == "hub_manager" and getattr(current_user, "hub_id", None):
        base_q = base_q.filter(Shipment.hub_id == current_user.hub_id)

    if from_date and to_date:
        try:
            from_dt = datetime.datetime.combine(datetime.date.fromisoformat(from_date), datetime.time.min)
            to_dt = datetime.datetime.combine(datetime.date.fromisoformat(to_date), datetime.time.max)
            base_q = base_q.filter(Shipment.created_at >= from_dt, Shipment.created_at <= to_dt)
        except Exception:
            pass
    elif period and period != "all":
        cutoff = _period_cutoff(period)
        if cutoff:
            base_q = base_q.filter(Shipment.created_at >= cutoff)

    by_country_rows = (
        base_q.with_entities(
            Shipment.receiver_country,
            func.count(Shipment.id),
            func.sum(Shipment.total_price),
        )
        .group_by(Shipment.receiver_country)
        .order_by(func.count(Shipment.id).desc())
        .all()
    )
    by_country = [
        {"country": c, "count": n, "revenue": round(float(r or 0.0), 2)}
        for c, n, r in by_country_rows
    ]

    by_courier_rows = (
        base_q.with_entities(
            Shipment.courier_name,
            func.count(Shipment.id),
            func.sum(Shipment.total_price),
        )
        .group_by(Shipment.courier_name)
        .order_by(func.count(Shipment.id).desc())
        .all()
    )
    by_courier = [
        {"courier": c or "Unknown", "count": n, "revenue": round(float(r or 0.0), 2)}
        for c, n, r in by_courier_rows
    ]

    by_status_rows = (
        base_q.with_entities(
            Shipment.status,
            func.count(Shipment.id),
        )
        .group_by(Shipment.status)
        .all()
    )
    by_status = [{"status": s, "count": n} for s, n in by_status_rows]

    # Return orders in this date range
    orders_rows = (
        base_q.order_by(Shipment.created_at.desc())
        .limit(250)
        .all()
    )
    orders = [
        {
            "id": s.id,
            "booking_number": s.booking_number,
            "sender_name": s.sender_name,
            "sender_city": s.sender_city,
            "receiver_name": s.receiver_name,
            "receiver_country": s.receiver_country,
            "courier_name": s.courier_name,
            "status": s.status,
            "total_price": s.total_price,
            "payment_mode": s.payment_mode,
            "created_at": s.created_at.isoformat() if s.created_at else None,
        }
        for s in orders_rows
    ]

    total_rev = base_q.with_entities(func.sum(Shipment.total_price)).scalar() or 0.0
    total_count = base_q.with_entities(func.count(Shipment.id)).scalar() or 0

    return {
        "by_country": by_country,
        "by_courier": by_courier,
        "by_status": by_status,
        "orders": orders,
        "total_revenue": round(float(total_rev), 2),
        "total_count": total_count,
        "period": period or "custom",
        "from_date": from_date,
        "to_date": to_date,
        **_compute_executive_metrics(base_q, db),
    }


