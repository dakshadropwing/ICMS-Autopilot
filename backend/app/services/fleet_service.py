"""Shared Fleet & Pickup Executive Management Service.

Single authoritative business-logic layer used by both Admin API endpoints
(e.g. ``PATCH /api/admin/users/{user_id}``) and Operations & Logistics AI tools.
"""
import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.rbac import can_manage_user, get_role_permissions
from app.models.hub import Hub
from app.models.refresh_token import RefreshToken
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.user import User
from app.services import audit_service, session_service

FLEET_ALLOWED_ACTOR_ROLES = ("superadmin", "admin", "operations", "hub_manager")
FLEET_TARGET_ROLES = ("pickup_executive", "driver")
OPEN_PICKUP_STATUSES = ("booked", "confirmed", "pickup_assigned", "assigned", "driver_assigned")
VALID_DEACTIVATION_RESOLUTIONS = ("unassign", "reassign", "keep_manual")


class FleetServiceError(Exception):
    """Domain error carrying an HTTP-compatible status code and detail."""

    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


def _serialize_executive(
    user: User,
    *,
    open_pickups_count: int = 0,
    hub_name: Optional[str] = None,
    hub_code: Optional[str] = None,
) -> Dict[str, Any]:
    """Return operationally relevant fields without exposing secrets/tokens."""
    return {
        "id": user.id,
        "tenant_id": user.tenant_id,
        "full_name": user.full_name,
        "email": user.email,
        "phone": user.phone,
        "role": user.role,
        "is_active": bool(user.is_active),
        "is_on_duty": bool(user.is_on_duty),
        "hub_id": user.hub_id,
        "hub_name": hub_name,
        "hub_code": hub_code,
        "vehicle_type": user.vehicle_type,
        "vehicle_number": user.vehicle_number,
        "licence_number": user.licence_number,
        "current_lat": user.current_lat,
        "current_lng": user.current_lng,
        "open_pickups_count": int(open_pickups_count),
    }


def _check_actor_fleet_permission(db: Session, actor: Optional[User], tenant_id: int) -> None:
    """Enforce caller authentication, role allowlist, tenant scope, and RBAC permission."""
    if not actor or not actor.is_active:
        raise FleetServiceError(403, "Inactive or missing caller cannot manage pickup executives.")

    actor_role = (actor.role or "").lower()
    if actor_role not in FLEET_ALLOWED_ACTOR_ROLES:
        raise FleetServiceError(
            403,
            f"Role '{actor.role}' is not permitted to manage pickup executives.",
        )

    if actor_role != "superadmin" and actor.tenant_id != tenant_id:
        raise FleetServiceError(403, "Cross-tenant executive management is forbidden.")

    held = get_role_permissions(db, actor_role)
    required_any = {"users.manage"}
    if actor_role == "hub_manager":
        required_any.add("hub.staff.manage")
    elif actor_role == "operations":
        required_any.add("fulfilment.manage")

    if not (held & required_any):
        raise FleetServiceError(
            403,
            f"Caller role '{actor.role}' lacks permission to manage pickup executives.",
        )


def _load_authorized_executive(
    db: Session,
    *,
    actor: Optional[User],
    tenant_id: int,
    executive_id: int,
) -> User:
    """Validate actor permissions and load a tenant-scoped pickup_executive/driver."""
    _check_actor_fleet_permission(db, actor, tenant_id)

    target = (
        db.query(User)
        .filter(User.id == executive_id, User.tenant_id == tenant_id)
        .first()
    )
    if not target:
        raise FleetServiceError(404, "Executive not found in this tenant.")

    if (target.role or "").lower() not in FLEET_TARGET_ROLES:
        raise FleetServiceError(
            403,
            f"Target user has role '{target.role}'. Only pickup_executive and driver accounts can be modified here.",
        )

    if not can_manage_user(actor, target):
        raise FleetServiceError(403, "You are not permitted to modify this user.")

    if (
        (actor.role or "").lower() == "hub_manager"
        and actor.hub_id is not None
        and target.hub_id is not None
        and actor.hub_id != target.hub_id
    ):
        raise FleetServiceError(403, "Hub managers can only manage executives assigned to their hub.")

    return target


def _get_open_assigned_pickups(db: Session, *, tenant_id: int, executive_id: int) -> List[Shipment]:
    """Return open pickup/pre-collection shipments currently assigned to the executive."""
    return (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.assigned_rider_id == executive_id,
            Shipment.status.in_(OPEN_PICKUP_STATUSES),
        )
        .order_by(Shipment.id.asc())
        .all()
    )


def _serialize_open_pickup(s: Shipment) -> Dict[str, Any]:
    return {
        "shipment_id": s.id,
        "booking_number": s.booking_number,
        "awb_number": s.awb_number or s.booking_number,
        "status": s.status,
        "sender_name": s.sender_name,
        "sender_city": s.sender_city,
        "sender_pincode": s.sender_pincode,
        "pickup_date": s.pickup_date,
        "pickup_slot": s.pickup_slot,
    }


def list_executives(
    db: Session,
    *,
    tenant_id: int,
    hub_id: Optional[int] = None,
    role: Optional[str] = None,
    is_active: Optional[bool] = None,
    is_on_duty: Optional[bool] = None,
) -> List[Dict[str, Any]]:
    """List pickup_executive and driver accounts scoped to a tenant."""
    allowed_roles = list(FLEET_TARGET_ROLES)
    if role is not None:
        role_norm = role.strip().lower()
        if role_norm not in FLEET_TARGET_ROLES:
            raise FleetServiceError(
                400,
                f"Invalid fleet role filter '{role}'. Must be 'pickup_executive' or 'driver'.",
            )
        allowed_roles = [role_norm]

    q = db.query(User).filter(
        User.tenant_id == tenant_id,
        User.role.in_(allowed_roles),
    )
    if hub_id is not None:
        q = q.filter(User.hub_id == hub_id)
    if is_active is not None:
        q = q.filter(User.is_active.is_(bool(is_active)))
    if is_on_duty is not None:
        q = q.filter(User.is_on_duty.is_(bool(is_on_duty)))

    users = q.order_by(User.full_name.asc(), User.id.asc()).all()
    if not users:
        return []

    user_ids = [u.id for u in users]
    hub_ids = {u.hub_id for u in users if u.hub_id is not None}

    hubs_by_id: Dict[int, Hub] = {}
    if hub_ids:
        hubs_by_id = {
            h.id: h
            for h in db.query(Hub).filter(Hub.id.in_(hub_ids), Hub.tenant_id == tenant_id).all()
        }

    counts_rows = (
        db.query(Shipment.assigned_rider_id, func.count(Shipment.id))
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.assigned_rider_id.in_(user_ids),
            Shipment.status.in_(OPEN_PICKUP_STATUSES),
        )
        .group_by(Shipment.assigned_rider_id)
        .all()
    )
    open_counts = {uid: int(cnt) for uid, cnt in counts_rows if uid is not None}

    result: List[Dict[str, Any]] = []
    for u in users:
        hub = hubs_by_id.get(u.hub_id) if u.hub_id else None
        result.append(
            _serialize_executive(
                u,
                open_pickups_count=open_counts.get(u.id, 0),
                hub_name=hub.name if hub else None,
                hub_code=hub.code if hub else None,
            )
        )
    return result


def preview_executive_status_change(
    db: Session,
    *,
    actor: User,
    tenant_id: int,
    executive_id: int,
    is_active: bool,
    is_on_duty: Optional[bool] = None,
) -> Dict[str, Any]:
    """Inspect operational impact (open pickups, duty state) without mutating DB."""
    target = _load_authorized_executive(
        db, actor=actor, tenant_id=tenant_id, executive_id=executive_id
    )
    open_pickups = _get_open_assigned_pickups(db, tenant_id=tenant_id, executive_id=target.id)
    open_items = [_serialize_open_pickup(s) for s in open_pickups]

    warning: Optional[str] = None
    requires_resolution = False
    if not is_active and open_items:
        requires_resolution = True
        warning = (
            f"Executive has {len(open_items)} active pickup job(s). "
            "Deactivation requires confirmation of reassignment or unassignment."
        )

    hub = db.query(Hub).filter(Hub.id == target.hub_id).first() if target.hub_id else None
    return {
        "executive": _serialize_executive(
            target,
            open_pickups_count=len(open_items),
            hub_name=hub.name if hub else None,
            hub_code=hub.code if hub else None,
        ),
        "requested_is_active": bool(is_active),
        "requested_is_on_duty": bool(is_on_duty) if is_on_duty is not None else bool(is_active and target.is_on_duty),
        "open_pickups_count": len(open_items),
        "open_pickups": open_items,
        "requires_impact_resolution": requires_resolution,
        "allowed_resolutions": list(VALID_DEACTIVATION_RESOLUTIONS) if requires_resolution else [],
        "impact_warning": warning,
    }


def _apply_open_pickup_resolution(
    db: Session,
    *,
    actor: Optional[User] = None,
    tenant_id: int,
    target: User,
    open_pickups: List[Shipment],
    resolution: Optional[str],
    reassign_to_executive_id: Optional[int],
) -> Dict[str, Any]:
    """Validate and apply open-pickup disposition on executive deactivation."""
    if not open_pickups:
        return {"resolution": "none", "affected_shipments": 0, "reassigned_to": None}

    res_norm = (resolution or "").strip().lower()
    if res_norm not in VALID_DEACTIVATION_RESOLUTIONS:
        raise FleetServiceError(
            409,
            (
                f"Executive has {len(open_pickups)} active pickup job(s). "
                "Deactivation requires confirmation of reassignment or unassignment."
            ),
        )

    now = datetime.datetime.utcnow()
    if res_norm == "reassign":
        if not reassign_to_executive_id:
            raise FleetServiceError(
                400,
                "reassign_to_executive_id is required when resolution is 'reassign'.",
            )
        replacement = (
            db.query(User)
            .filter(User.id == reassign_to_executive_id, User.tenant_id == tenant_id)
            .first()
        )
        if not replacement:
            raise FleetServiceError(404, "Replacement executive not found in this tenant.")
        if replacement.id == target.id:
            raise FleetServiceError(400, "Cannot reassign open pickups to the executive being deactivated.")
        if (replacement.role or "").lower() not in FLEET_TARGET_ROLES:
            raise FleetServiceError(400, "Replacement user must be a pickup_executive or driver.")
        if (
            actor is not None
            and (actor.role or "").lower() == "hub_manager"
            and actor.hub_id is not None
            and replacement.hub_id != actor.hub_id
        ):
            raise FleetServiceError(
                403,
                "Hub managers can only reassign pickups to executives in their assigned hub.",
            )
        if not replacement.is_active:
            raise FleetServiceError(400, "Replacement executive must be active.")
        if replacement.role == "pickup_executive" and not replacement.is_on_duty:
            raise FleetServiceError(400, "Replacement executive must be on duty.")

        for s in open_pickups:
            s.assigned_rider_id = replacement.id
            s.assigned_at = now
            if s.status == "booked":
                s.status = "pickup_assigned"
            s.assignment_pending_reason = None
            db.add(
                TrackingEvent(
                    shipment_id=s.id,
                    status=s.status,
                    title="Pickup Reassigned",
                    source="Operations",
                    location=s.sender_city or "Origin Hub",
                    description=(
                        f"Reassigned from {target.full_name or target.email} to "
                        f"{replacement.full_name or replacement.email} upon deactivation."
                    ),
                    timestamp=now,
                )
            )
        return {
            "resolution": "reassign",
            "affected_shipments": len(open_pickups),
            "reassigned_to": {
                "id": replacement.id,
                "full_name": replacement.full_name,
                "email": replacement.email,
            },
        }

    if res_norm == "unassign":
        for s in open_pickups:
            s.assigned_rider_id = None
            s.assigned_at = None
            if s.status in ("pickup_assigned", "assigned", "driver_assigned"):
                s.status = "booked"
            s.assignment_pending_reason = (
                f"Unassigned after executive {target.full_name or target.email} was deactivated."
            )
            db.add(
                TrackingEvent(
                    shipment_id=s.id,
                    status=s.status,
                    title="Pickup Unassigned",
                    source="Operations",
                    location=s.sender_city or "Origin Hub",
                    description=(
                        f"Returned to hub queue after executive {target.full_name or target.email} deactivation."
                    ),
                    timestamp=now,
                )
            )
        return {
            "resolution": "unassign",
            "affected_shipments": len(open_pickups),
            "reassigned_to": None,
        }

    # keep_manual
    return {
        "resolution": "keep_manual",
        "affected_shipments": len(open_pickups),
        "reassigned_to": None,
    }


def _revoke_executive_sessions(db: Session, *, user_id: int, reason: str) -> int:
    """Revoke all active UserSession and RefreshToken records in the current DB transaction."""
    revoked_via_sessions = session_service.end_sessions(db, user_id, reason=reason)
    now = datetime.datetime.utcnow()
    orphan_tokens = (
        db.query(RefreshToken)
        .filter(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None))
        .all()
    )
    for tok in orphan_tokens:
        tok.revoked_at = now
    return int(revoked_via_sessions) + len(orphan_tokens)


def set_executive_active_status(
    db: Session,
    *,
    actor: User,
    tenant_id: int,
    executive_id: int,
    is_active: Optional[bool] = None,
    is_on_duty: Optional[bool] = None,
    resolution: Optional[str] = None,
    reassign_to_executive_id: Optional[int] = None,
    reason: Optional[str] = None,
    require_resolution_when_open: bool = True,
    commit: bool = True,
) -> Dict[str, Any]:
    """Activate, deactivate, or update duty state for a pickup_executive or driver."""
    target = _load_authorized_executive(
        db, actor=actor, tenant_id=tenant_id, executive_id=executive_id
    )

    if is_active is None and is_on_duty is None:
        raise FleetServiceError(400, "At least one of is_active or is_on_duty must be supplied.")

    before = audit_service.snapshot(target, ("is_active", "is_on_duty", "hub_id", "role"))

    open_pickups: List[Shipment] = []
    impact_summary: Dict[str, Any] = {
        "resolution": "none",
        "affected_shipments": 0,
        "reassigned_to": None,
    }
    revoked_sessions_count = 0

    try:
        if is_active is False and target.is_active:
            open_pickups = _get_open_assigned_pickups(db, tenant_id=tenant_id, executive_id=target.id)
            if open_pickups:
                effective_resolution = resolution
                if effective_resolution is None and not require_resolution_when_open:
                    effective_resolution = "keep_manual"
                impact_summary = _apply_open_pickup_resolution(
                    db,
                    actor=actor,
                    tenant_id=tenant_id,
                    target=target,
                    open_pickups=open_pickups,
                    resolution=effective_resolution,
                    reassign_to_executive_id=reassign_to_executive_id,
                )

        if is_active is not None:
            target.is_active = bool(is_active)
            if not target.is_active:
                # Business rule: inactive executives are automatically taken off duty and signed out.
                target.is_on_duty = False
                revoked_sessions_count = _revoke_executive_sessions(
                    db,
                    user_id=target.id,
                    reason=reason or "Executive deactivated via fleet management",
                )
            elif is_on_duty is not None:
                target.is_on_duty = bool(is_on_duty)
        elif is_on_duty is not None:
            if not target.is_active and is_on_duty:
                raise FleetServiceError(400, "Cannot mark an inactive executive as on duty.")
            target.is_on_duty = bool(is_on_duty)

        db.flush()

        after = audit_service.snapshot(target, ("is_active", "is_on_duty", "hub_id", "role"))
        action_name = "executive.status_update"
        if before["is_active"] != after["is_active"]:
            action_name = "executive.deactivate" if not target.is_active else "executive.activate"

        audit_service.record(
            db,
            action=action_name,
            actor=actor,
            entity_type="user",
            entity_id=target.id,
            old_value=before,
            new_value={
                **after,
                "revoked_sessions": revoked_sessions_count,
                "impact_resolution": impact_summary,
            },
            reason=reason,
            tenant_id=tenant_id,
        )

        if commit:
            db.commit()
            db.refresh(target)
    except FleetServiceError:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    hub = db.query(Hub).filter(Hub.id == target.hub_id).first() if target.hub_id else None
    remaining_open = (
        db.query(func.count(Shipment.id))
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.assigned_rider_id == target.id,
            Shipment.status.in_(OPEN_PICKUP_STATUSES),
        )
        .scalar()
        or 0
    )

    return {
        "success": True,
        "executive": _serialize_executive(
            target,
            open_pickups_count=int(remaining_open),
            hub_name=hub.name if hub else None,
            hub_code=hub.code if hub else None,
        ),
        "user": target,
        "revoked_sessions_count": revoked_sessions_count,
        "impact_summary": impact_summary,
        "is_active": bool(target.is_active),
        "is_on_duty": bool(target.is_on_duty),
    }
