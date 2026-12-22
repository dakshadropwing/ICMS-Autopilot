"""Shared authoritative Hub configuration & lifecycle service."""

from __future__ import annotations

import datetime
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.hub_observability import log_hub_event
from app.models.hub import Hub
from app.models.hub_operations import (
    HubDispatchLane,
    HubHandover,
    HubInventoryRecord,
)
from app.models.manifest import Manifest
from app.models.shipment import Shipment
from app.models.user import User
from app.schemas.hub import HubCreate, HubUpdate
from app.services import audit_service

VALID_HUB_TYPES = ("mother_hub", "spoke", "micro_hub", "gateway")
ELIGIBLE_MANAGER_ROLES = ("hub_manager", "operations", "admin", "superadmin")
ACTIVE_INVENTORY_CUSTODY_STATES = ("in_hub", "bagged", "staged_dispatch", "damaged")


def normalize_hub_code(raw: Optional[str]) -> Optional[str]:
    cleaned = (raw or "").strip().upper()
    return cleaned or None


def serialize_hub_out_extras(db: Session, hub: Hub) -> Dict[str, Any]:
    manager_name: Optional[str] = None
    if getattr(hub, "manager_id", None):
        mgr = (
            db.query(User)
            .filter(User.id == hub.manager_id, User.tenant_id == hub.tenant_id)
            .first()
        )
        if mgr:
            manager_name = mgr.full_name or mgr.email
    return {"manager_name": manager_name}


def _ensure_unique_hub_code(
    db: Session,
    *,
    tenant_id: int,
    code: Optional[str],
    exclude_hub_id: Optional[int] = None,
) -> None:
    if not code:
        return
    q = db.query(Hub).filter(
        Hub.tenant_id == tenant_id,
        func.upper(Hub.code) == code.upper(),
    )
    if exclude_hub_id is not None:
        q = q.filter(Hub.id != exclude_hub_id)
    dup = q.first()
    if dup:
        raise HTTPException(
            status_code=409,
            detail=f"Hub code '{code}' already exists in this tenant (Hub '{dup.name}').",
        )


def _validate_and_bind_manager(
    db: Session,
    *,
    tenant_id: int,
    manager_id: Optional[int],
    hub_id: Optional[int] = None,
) -> Optional[User]:
    if manager_id is None:
        return None
    mgr = (
        db.query(User)
        .filter(
            User.id == manager_id,
            User.tenant_id == tenant_id,
            User.is_active.is_(True),
        )
        .first()
    )
    if not mgr:
        raise HTTPException(
            status_code=404,
            detail="Selected hub manager not found or inactive in this tenant.",
        )
    if (mgr.role or "").lower() not in ELIGIBLE_MANAGER_ROLES:
        raise HTTPException(
            status_code=400,
            detail=f"User '{mgr.full_name or mgr.email}' with role '{mgr.role}' cannot be assigned as hub manager.",
        )
    if (
        (mgr.role or "").lower() == "hub_manager"
        and mgr.hub_id is not None
        and (hub_id is None or mgr.hub_id != hub_id)
    ):
        raise HTTPException(
            status_code=409,
            detail=f"Hub manager '{mgr.full_name or mgr.email}' is already mapped to another hub.",
        )
    return mgr


def create_hub_record(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    body: HubCreate,
) -> Hub:
    payload = body.model_dump()
    norm_code = normalize_hub_code(payload.get("code"))
    payload["code"] = norm_code
    payload["name"] = (payload.get("name") or "").strip()
    if len(payload["name"]) < 2:
        raise HTTPException(
            status_code=400, detail="Hub name must be at least 2 characters."
        )

    _ensure_unique_hub_code(db, tenant_id=tenant_id, code=norm_code)
    mgr = _validate_and_bind_manager(
        db, tenant_id=tenant_id, manager_id=payload.get("manager_id")
    )

    hub = Hub(tenant_id=tenant_id, **payload)
    db.add(hub)
    db.flush()

    if (
        mgr is not None
        and mgr.hub_id is None
        and (mgr.role or "").lower() == "hub_manager"
    ):
        mgr.hub_id = hub.id

    audit_service.record(
        db,
        action="hub.create",
        actor=actor,
        entity_type="hub",
        entity_id=hub.id,
        new_value={
            "name": hub.name,
            "code": hub.code,
            "hub_type": hub.hub_type,
            "manager_id": hub.manager_id,
        },
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(hub)
    log_hub_event(
        "hub.create",
        tenant_id=tenant_id,
        hub_id=hub.id,
        actor_id=getattr(actor, "id", None),
        details={"hub_code": hub.code, "hub_type": hub.hub_type, "daily_capacity": hub.daily_capacity},
    )
    return hub


def update_hub_record(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    actor: User,
    body: HubUpdate,
) -> Hub:
    updates = body.model_dump(exclude_unset=True)
    if (
        updates.get("is_active") is True
        and getattr(hub, "merged_into_hub_id", None) is not None
    ):
        raise HTTPException(
            status_code=409,
            detail=f"Hub '{hub.name}' was permanently merged into Hub #{hub.merged_into_hub_id} and cannot be reactivated.",
        )

    before = audit_service.snapshot(
        hub,
        (
            "name",
            "code",
            "hub_type",
            "manager_id",
            "daily_capacity",
            "is_active",
            "dispatch_mode",
        ),
    )

    if "code" in updates:
        updates["code"] = normalize_hub_code(updates["code"])
        _ensure_unique_hub_code(
            db, tenant_id=tenant_id, code=updates["code"], exclude_hub_id=hub.id
        )

    if "name" in updates:
        cleaned_name = (updates["name"] or "").strip()
        if len(cleaned_name) < 2:
            raise HTTPException(
                status_code=400, detail="Hub name must be at least 2 characters."
            )
        updates["name"] = cleaned_name

    if "manager_id" in updates:
        mgr = _validate_and_bind_manager(
            db,
            tenant_id=tenant_id,
            manager_id=updates["manager_id"],
            hub_id=hub.id,
        )
        if (
            mgr is not None
            and mgr.hub_id is None
            and (mgr.role or "").lower() == "hub_manager"
        ):
            mgr.hub_id = hub.id

    for field, value in updates.items():
        setattr(hub, field, value)
    hub.updated_at = datetime.datetime.utcnow()

    after = audit_service.snapshot(
        hub,
        (
            "name",
            "code",
            "hub_type",
            "manager_id",
            "daily_capacity",
            "is_active",
            "dispatch_mode",
        ),
    )
    audit_service.record(
        db,
        action="hub.update",
        actor=actor,
        entity_type="hub",
        entity_id=hub.id,
        old_value=before,
        new_value=after,
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(hub)
    event_name = "hub.status_change" if set(updates.keys()) == {"is_active"} else "hub.update"
    log_hub_event(
        event_name,
        tenant_id=tenant_id,
        hub_id=hub.id,
        actor_id=getattr(actor, "id", None),
        details={"updated_fields": sorted(updates.keys()), "is_active": hub.is_active},
    )
    return hub


def _check_unresolved_operations(
    db: Session, *, tenant_id: int, hub: Hub
) -> Dict[str, int]:
    """Return counts of active unresolved operational dependencies for `hub`."""
    open_handovers = (
        db.query(HubHandover)
        .filter(
            HubHandover.tenant_id == tenant_id,
            ((HubHandover.from_hub_id == hub.id) | (HubHandover.to_hub_id == hub.id)),
            HubHandover.status.in_(
                ("draft", "pending", "in_transit", "arrived", "discrepancy")
            ),
        )
        .count()
    )
    open_manifests = (
        db.query(Manifest)
        .filter(
            Manifest.tenant_id == tenant_id,
            Manifest.hub_id == hub.id,
            Manifest.status == "generated",
        )
        .count()
    )
    active_inventory = (
        db.query(HubInventoryRecord)
        .filter(
            HubInventoryRecord.tenant_id == tenant_id,
            HubInventoryRecord.hub_id == hub.id,
            HubInventoryRecord.custody_state.in_(ACTIVE_INVENTORY_CUSTODY_STATES),
        )
        .count()
    )
    loading_lanes = (
        db.query(HubDispatchLane)
        .filter(
            HubDispatchLane.tenant_id == tenant_id,
            HubDispatchLane.hub_id == hub.id,
            HubDispatchLane.status == "loading",
        )
        .count()
    )
    return {
        "open_handovers": open_handovers,
        "open_manifests": open_manifests,
        "active_inventory": active_inventory,
        "loading_lanes": loading_lanes,
    }


def deactivate_hub_record(
    db: Session,
    *,
    tenant_id: int,
    hub: Hub,
    actor: User,
    reason: Optional[str] = None,
) -> None:
    ops = _check_unresolved_operations(db, tenant_id=tenant_id, hub=hub)
    for blocker_key, blocker_msg in (
        ("open_handovers", f"Cannot deactivate hub '{hub.name}' while {ops['open_handovers']} open handover(s) remain active."),
        ("open_manifests", f"Cannot deactivate hub '{hub.name}' while {ops['open_manifests']} open manifest(s) remain un-dispatched."),
        ("active_inventory", f"Cannot deactivate hub '{hub.name}' while {ops['active_inventory']} parcel(s) are still in physical custody."),
        ("loading_lanes", f"Cannot deactivate hub '{hub.name}' while {ops['loading_lanes']} dispatch lane(s) are currently loading."),
    ):
        if ops[blocker_key] > 0:
            log_hub_event(
                "hub.status_change",
                tenant_id=tenant_id,
                hub_id=hub.id,
                actor_id=getattr(actor, "id", None),
                result="conflict",
                level="warning",
                details={"target_active": False, "blocker": blocker_key, "count": ops[blocker_key]},
            )
            raise HTTPException(status_code=409, detail=blocker_msg)

    hub.is_active = False
    hub.updated_at = datetime.datetime.utcnow()
    audit_service.record(
        db,
        action="hub.deactivate",
        actor=actor,
        entity_type="hub",
        entity_id=hub.id,
        old_value={"is_active": True},
        new_value={"is_active": False},
        reason=reason,
        tenant_id=tenant_id,
    )
    db.commit()
    log_hub_event(
        "hub.status_change",
        tenant_id=tenant_id,
        hub_id=hub.id,
        actor_id=getattr(actor, "id", None),
        details={"is_active": False},
    )


def create_hub(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    body: HubCreate,
) -> Hub:
    """Create a hub within the authenticated tenant with code uniqueness & manager validation."""
    if getattr(body, "hub_type", None) and body.hub_type not in VALID_HUB_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid hub_type '{body.hub_type}'. Allowed: {', '.join(VALID_HUB_TYPES)}.",
        )
    if getattr(body, "daily_capacity", None) is not None and body.daily_capacity < 0:
        raise HTTPException(status_code=400, detail="daily_capacity must be >= 0.")
    return create_hub_record(db, tenant_id=tenant_id, actor=actor, body=body)


def get_hub(db: Session, *, tenant_id: int, hub_id: int) -> Hub:
    """Fetch a tenant-scoped hub or raise 404."""
    hub = db.query(Hub).filter(Hub.id == hub_id, Hub.tenant_id == tenant_id).first()
    if not hub:
        raise HTTPException(status_code=404, detail="Hub not found in this tenant.")
    return hub


def list_hubs(
    db: Session,
    *,
    tenant_id: int,
    is_active: Optional[bool] = None,
    hub_type: Optional[str] = None,
    city: Optional[str] = None,
    search: Optional[str] = None,
    skip: int = 0,
    limit: int = 50,
) -> List[Hub]:
    """List tenant hubs with optional filtering and pagination."""
    q = db.query(Hub).filter(Hub.tenant_id == tenant_id)
    if is_active is not None:
        q = q.filter(Hub.is_active.is_(bool(is_active)))
    if hub_type and hub_type.strip():
        q = q.filter(Hub.hub_type == hub_type.strip().lower())
    if city and city.strip():
        q = q.filter(func.lower(Hub.city) == city.strip().lower())
    if search and search.strip():
        like = f"%{search.strip()}%"
        q = q.filter(
            or_(Hub.name.ilike(like), Hub.code.ilike(like), Hub.city.ilike(like))
        )
    return (
        q.order_by(Hub.name.asc())
        .offset(max(0, skip))
        .limit(max(1, min(limit, 200)))
        .all()
    )


def update_hub(
    db: Session,
    *,
    tenant_id: int,
    hub_id: int,
    actor: User,
    body: HubUpdate,
) -> Hub:
    """Update tenant-scoped hub metadata and configuration."""
    hub = get_hub(db, tenant_id=tenant_id, hub_id=hub_id)
    if getattr(body, "hub_type", None) and body.hub_type not in VALID_HUB_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid hub_type '{body.hub_type}'. Allowed: {', '.join(VALID_HUB_TYPES)}.",
        )
    if getattr(body, "daily_capacity", None) is not None and body.daily_capacity < 0:
        raise HTTPException(status_code=400, detail="daily_capacity must be >= 0.")
    return update_hub_record(db, tenant_id=tenant_id, hub=hub, actor=actor, body=body)


def change_hub_status(
    db: Session,
    *,
    tenant_id: int,
    hub_id: int,
    is_active: bool,
    actor: User,
    reason: Optional[str] = None,
) -> Hub:
    """Activate or safely deactivate a hub with unresolved-operations checks and audit logging."""
    hub = get_hub(db, tenant_id=tenant_id, hub_id=hub_id)
    if not is_active:
        deactivate_hub_record(
            db, tenant_id=tenant_id, hub=hub, actor=actor, reason=reason
        )
        db.refresh(hub)
        return hub
    return update_hub_record(
        db, tenant_id=tenant_id, hub=hub, actor=actor, body=HubUpdate(is_active=True)
    )


def get_hub_capacity(db: Session, *, tenant_id: int, hub_id: int) -> Dict[str, Any]:
    """Return authoritative daily capacity, current physical & shipment load, and remaining headroom."""
    hub = get_hub(db, tenant_id=tenant_id, hub_id=hub_id)
    active_inventory = (
        db.query(HubInventoryRecord)
        .filter(
            HubInventoryRecord.tenant_id == tenant_id,
            HubInventoryRecord.hub_id == hub.id,
            HubInventoryRecord.custody_state.in_(ACTIVE_INVENTORY_CUSTODY_STATES),
        )
        .count()
    )
    open_shipments = (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.hub_id == hub.id,
            ~Shipment.status.in_(("delivered", "cancelled", "return_to_origin")),
        )
        .count()
    )
    cap = int(hub.daily_capacity or 0)
    load = max(active_inventory, open_shipments)
    util = round((load / cap) * 100.0, 1) if cap > 0 else 0.0
    headroom = max(0, cap - load) if cap > 0 else None
    return {
        "hub_id": hub.id,
        "daily_capacity": cap,
        "active_inventory_count": active_inventory,
        "open_shipments_count": open_shipments,
        "current_load": load,
        "utilization_pct": util,
        "remaining_headroom": headroom,
    }


def get_hub_operational_summary(
    db: Session, *, tenant_id: int, hub_id: int
) -> Dict[str, Any]:
    """Return consolidated operational readiness summary for a tenant hub."""
    hub = get_hub(db, tenant_id=tenant_id, hub_id=hub_id)
    cap = get_hub_capacity(db, tenant_id=tenant_id, hub_id=hub.id)
    ops = _check_unresolved_operations(db, tenant_id=tenant_id, hub=hub)
    staff_count = (
        db.query(User)
        .filter(
            User.tenant_id == tenant_id, User.hub_id == hub.id, User.is_active.is_(True)
        )
        .count()
    )
    return {
        **cap,
        **ops,
        "hub_name": hub.name,
        "hub_code": hub.code,
        "hub_type": hub.hub_type,
        "is_active": bool(hub.is_active),
        "staff_count": staff_count,
    }
