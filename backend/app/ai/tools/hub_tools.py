"""
AI Tools for Hub performance visibility — backing the Ops Concierge's `hub`
intent (app/ai/agents/hub_conversation_agent.py).

`get_hub_summary` reuses the real routing/assignment fields already written
by `app/services/shipment_service.py::auto_assign_pickup` (Shipment.hub_id,
assignment_pending_reason) and the real exception/cash models — it never
computes a new notion of "pending" or "unreconciled"; it just counts rows
that are already real, persisted state.
"""

from contextlib import contextmanager
from typing import Any, Dict, Iterator, List, Optional

from sqlalchemy.orm import Session

from app.ai.tools.registry import tool_registry
from app.core.rbac import user_has_permission
from app.database import SessionLocal
from app.models.cash import CashTransaction, Exception_
from app.models.hub import Hub
from app.models.shipment import Shipment
from app.models.user import User
from app.services import (
    hub_handover_service,
    hub_inventory_service,
    hub_report_service,
    hub_service,
)

# Shipments still waiting for pickup at a hub — same pre-pickup set
# app/services/assignment_alert_service.py (main branch) uses, kept here as
# the plain tuple since that alerting module wasn't ported onto this branch.
PRE_PICKUP_STATUSES = ("booked", "pickup_assigned")


def _hub_counts(db: Session, hub_id: int) -> Dict[str, Any]:
    pending_pickups = (
        db.query(Shipment)
        .filter(
            Shipment.hub_id == hub_id,
            Shipment.assigned_rider_id.is_(None),
            Shipment.status.in_(PRE_PICKUP_STATUSES),
        )
        .count()
    )
    open_exceptions = (
        db.query(Exception_)
        .join(Shipment, Exception_.shipment_id == Shipment.id)
        .filter(Shipment.hub_id == hub_id, Exception_.status == "open")
        .count()
    )
    unreconciled_cash = (
        db.query(CashTransaction)
        .join(Shipment, CashTransaction.shipment_id == Shipment.id)
        .filter(Shipment.hub_id == hub_id, CashTransaction.is_reconciled.is_(False))
        .count()
    )
    return {
        "pending_pickups": pending_pickups,
        "open_exceptions": open_exceptions,
        "unreconciled_cash_transactions": unreconciled_cash,
    }


@tool_registry.register(
    name="get_hub_summary",
    description=(
        "Real-time operational summary for one hub or every hub in the tenant: pending (unassigned) "
        "pickups, open exceptions, and unreconciled cash transactions. A hub_manager only ever sees "
        "their own hub (hub_id ignored); any other staff role may pass a specific hub_id or omit it "
        "for a tenant-wide summary across all active hubs."
    ),
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "requester_user_id": {
                "type": "integer",
                "description": "The staff member asking — determines hub scoping for a hub_manager.",
            },
            "hub_id": {
                "type": "integer",
                "description": "Optional — a specific hub to summarize. Ignored for a hub_manager, who always sees their own hub.",
            },
        },
        "required": ["tenant_id", "requester_user_id"],
    },
    category="hub_agent",
)
def get_hub_summary(
    tenant_id: int, requester_user_id: int, hub_id: Optional[int] = None
) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        requester = db.query(User).filter(User.id == requester_user_id).first()
        if not requester:
            return {"success": False, "error": "Requesting staff member not found."}

        if requester.role == "hub_manager":
            if not requester.hub_id:
                return {
                    "success": False,
                    "error": "No hub is assigned to your account yet — ask an admin to assign one.",
                }
            hubs = (
                db.query(Hub)
                .filter(Hub.id == requester.hub_id, Hub.tenant_id == tenant_id)
                .all()
            )
        elif hub_id is not None:
            hubs = (
                db.query(Hub).filter(Hub.id == hub_id, Hub.tenant_id == tenant_id).all()
            )
            if not hubs:
                return {
                    "success": False,
                    "error": f"No hub with id {hub_id} found for this tenant.",
                }
        else:
            hubs = (
                db.query(Hub)
                .filter(Hub.tenant_id == tenant_id, Hub.is_active.is_(True))
                .order_by(Hub.name)
                .all()
            )

        if not hubs:
            return {"success": True, "found": False, "hubs": []}

        rows: List[Dict[str, Any]] = []
        from app.services import hub_report_service

        for hub in hubs:
            counts = _hub_counts(db, hub.id)
            rep = hub_report_service.build_single_hub_report(
                db, tenant_id=tenant_id, hub=hub, days=7
            )
            rows.append(
                {
                    "hub_id": hub.id,
                    "hub_name": hub.name,
                    "hub_code": hub.code,
                    "hub_type": getattr(hub, "hub_type", "spoke"),
                    "dispatch_mode": hub.dispatch_mode,
                    **counts,
                    "inventory_count": rep["inventory_count"],
                    "aging_over_48h": rep["aging_over_48h"],
                    "pending_handovers": rep["pending_incoming_handovers"]
                    + rep["pending_outgoing_handovers"],
                    "capacity_utilization_pct": rep["capacity_utilization_pct"],
                }
            )

        return {"success": True, "found": True, "hubs": rows}
    finally:
        db.close()


# ── Prompt 2 Deterministic Hub Agent Tools ───────────────────────────────────


@contextmanager
def _db_scope(db: Optional[Session] = None) -> Iterator[Session]:
    if db is not None:
        yield db
        return
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


def _load_actor(db: Session, tenant_id: int, actor_user_id: int) -> Optional[User]:
    return (
        db.query(User)
        .filter(
            User.id == actor_user_id,
            User.tenant_id == tenant_id,
            User.is_active.is_(True),
        )
        .first()
    )


def _has_perm(db: Session, actor: User, perm: str) -> bool:
    return user_has_permission(db, actor, perm)


def _check_hub_scope(
    actor: User, hub_id: Optional[int], *, mutating: bool = False
) -> Optional[str]:
    role = (getattr(actor, "role", "") or "").lower()
    if role in ("hub_manager", "sorting_staff", "dispatch_staff"):
        if not actor.hub_id:
            return "No hub is currently assigned to your user account."
        if hub_id is not None and int(hub_id) != int(actor.hub_id):
            return (
                f"Your role (`{role}`) is restricted to assigned Hub #{actor.hub_id}."
            )
    if mutating and role in ("sorting_staff", "dispatch_staff"):
        return None
    return None


def resolve_hub_reference(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    hub_query: str,
) -> Dict[str, Any]:
    """Resolve a single tenant hub by numeric ID, exact hub code, or name substring."""
    q_str = (hub_query or "").strip()
    base = db.query(Hub).filter(Hub.tenant_id == tenant_id)
    role = (actor.role or "").lower()
    if role in ("hub_manager", "sorting_staff", "dispatch_staff"):
        if not actor.hub_id:
            return {"success": False, "error": "No hub is assigned to your account."}
        if not q_str:
            h = base.filter(Hub.id == actor.hub_id).first()
            return (
                {"success": bool(h), "hub": h}
                if h
                else {"success": False, "error": "Assigned hub not found."}
            )
        base = base.filter(Hub.id == actor.hub_id)

    if q_str.isdigit():
        h = base.filter(Hub.id == int(q_str)).first()
        if h:
            return {"success": True, "hub": h}
        return {"success": False, "error": f"Hub #{q_str} not found in this tenant."}

    all_hubs = base.order_by(Hub.name.asc()).all()
    if not q_str:
        if len(all_hubs) == 1:
            return {"success": True, "hub": all_hubs[0]}
        return {
            "success": False,
            "ambiguous": True,
            "candidates": all_hubs,
            "error": "Please specify which hub.",
        }

    low = q_str.lower()
    exact_code = [h for h in all_hubs if (h.code or "").strip().lower() == low]
    if len(exact_code) == 1:
        return {"success": True, "hub": exact_code[0]}
    exact_name = [h for h in all_hubs if h.name.strip().lower() == low]
    if len(exact_name) == 1:
        return {"success": True, "hub": exact_name[0]}
    partial = [
        h
        for h in all_hubs
        if low in h.name.lower()
        or low in (h.code or "").lower()
        or low in (h.city or "").lower()
    ]
    if len(partial) == 1:
        return {"success": True, "hub": partial[0]}
    if len(partial) > 1:
        return {
            "success": False,
            "ambiguous": True,
            "candidates": partial,
            "error": "Multiple hubs matched: "
            + ", ".join(f"{h.name} ({h.code or h.id})" for h in partial[:5]),
        }
    return {
        "success": False,
        "error": f"No hub matching '{hub_query}' found in this tenant.",
    }


def resolve_available_manager(
    db: Session,
    *,
    tenant_id: int,
    manager_query: Optional[str] = None,
) -> Dict[str, Any]:
    """Resolve an active, unassigned hub_manager or operations/admin manager in the tenant."""
    q_str = (manager_query or "").strip()
    candidates = (
        db.query(User)
        .filter(
            User.tenant_id == tenant_id,
            User.is_active.is_(True),
            User.role.in_(hub_service.ELIGIBLE_MANAGER_ROLES),
        )
        .order_by(User.id.asc())
        .all()
    )
    if not q_str or q_str.lower() in ("available", "auto", "any"):
        free_hm = [
            u
            for u in candidates
            if (u.role or "").lower() == "hub_manager" and u.hub_id is None
        ]
        if len(free_hm) >= 1:
            return {"success": True, "manager": free_hm[0]}
        return {
            "success": False,
            "error": "No unassigned active hub_manager is available in this tenant.",
        }

    if q_str.isdigit():
        exact = [u for u in candidates if u.id == int(q_str)]
        return (
            {"success": True, "manager": exact[0]}
            if exact
            else {"success": False, "error": f"Manager #{q_str} not found."}
        )
    low = q_str.lower()
    matched = [
        u
        for u in candidates
        if low in (u.full_name or "").lower() or low == (u.email or "").lower()
    ]
    if len(matched) == 1:
        return {"success": True, "manager": matched[0]}
    if len(matched) > 1:
        return {
            "success": False,
            "error": "Multiple manager matches: "
            + ", ".join(u.full_name or u.email for u in matched[:5]),
        }
    return {
        "success": False,
        "error": f"No eligible manager matching '{manager_query}' found.",
    }


@tool_registry.register(
    name="hub_agent_list_hubs",
    description="List hubs for the tenant with optional filters for status, hub_type, city, and search text.",
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "actor_user_id": {"type": "integer"},
            "is_active": {"type": "boolean"},
            "hub_type": {"type": "string"},
            "city": {"type": "string"},
            "search": {"type": "string"},
        },
        "required": ["tenant_id", "actor_user_id"],
    },
    category="hub_agent",
)
def hub_agent_list_hubs(
    tenant_id: int,
    actor_user_id: int,
    is_active: Optional[bool] = None,
    hub_type: Optional[str] = None,
    city: Optional[str] = None,
    search: Optional[str] = None,
    db: Optional[Session] = None,
) -> Dict[str, Any]:
    with _db_scope(db) as s:
        actor = _load_actor(s, tenant_id, actor_user_id)
        if not actor or not _has_perm(s, actor, "hubs.view"):
            return {"success": False, "error": "Permission 'hubs.view' is required."}
        rows = hub_service.list_hubs(
            s,
            tenant_id=tenant_id,
            is_active=is_active,
            hub_type=hub_type,
            city=city,
            search=search,
            limit=100,
        )
        role = (actor.role or "").lower()
        if role in ("hub_manager", "sorting_staff", "dispatch_staff"):
            rows = [h for h in rows if actor.hub_id and h.id == actor.hub_id]
        items = []
        for h in rows:
            cap = hub_service.get_hub_capacity(s, tenant_id=tenant_id, hub_id=h.id)
            items.append(
                {
                    "id": h.id,
                    "name": h.name,
                    "code": h.code,
                    "hub_type": h.hub_type,
                    "city": h.city,
                    "state": h.state,
                    "is_active": bool(h.is_active),
                    "daily_capacity": cap["daily_capacity"],
                    "current_load": cap["current_load"],
                    "utilization_pct": cap["utilization_pct"],
                }
            )
        return {"success": True, "hubs": items, "count": len(items)}


@tool_registry.register(
    name="hub_agent_inventory_query",
    description="Distinguish verified physical custody scans vs logical Shipment.hub_id assignment and surface >48h aging.",
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "actor_user_id": {"type": "integer"},
            "hub_query": {"type": "string"},
            "min_age_hours": {"type": "number"},
            "condition_filter": {"type": "string"},
        },
        "required": ["tenant_id", "actor_user_id"],
    },
    category="hub_agent",
)
def hub_agent_inventory_query(
    tenant_id: int,
    actor_user_id: int,
    hub_query: Optional[str] = None,
    min_age_hours: Optional[float] = None,
    condition_filter: Optional[str] = None,
    db: Optional[Session] = None,
) -> Dict[str, Any]:
    with _db_scope(db) as s:
        actor = _load_actor(s, tenant_id, actor_user_id)
        if not actor or not _has_perm(s, actor, "hubs.view"):
            return {"success": False, "error": "Permission 'hubs.view' is required."}
        res = resolve_hub_reference(
            s, tenant_id=tenant_id, actor=actor, hub_query=hub_query or ""
        )
        if not res.get("success"):
            return res
        hub = res["hub"]
        inv = hub_inventory_service.list_hub_inventory(
            s,
            tenant_id=tenant_id,
            hub_id=hub.id,
            condition_status=condition_filter,
            min_age_hours=min_age_hours,
        )
        aging = hub_inventory_service.get_inventory_aging_report(
            s, tenant_id=tenant_id, hub_id=hub.id
        )
        return {
            "success": True,
            "hub_id": hub.id,
            "hub_name": hub.name,
            "hub_code": hub.code,
            "verified_physical_count": inv["total_items"],
            "unscanned_attributed_count": inv["unscanned_attributed_count"],
            "damaged_count": inv["damaged_count"],
            "missing_count": inv["missing_count"],
            "aging_summary": aging["aging_summary"],
            "items": inv["items"][:25],
        }


@tool_registry.register(
    name="hub_agent_handover_queue",
    description="Read incoming, outgoing, discrepancy, or historical inter-hub handovers for a hub.",
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "actor_user_id": {"type": "integer"},
            "hub_query": {"type": "string"},
            "direction": {"type": "string"},
            "status_filter": {"type": "string"},
        },
        "required": ["tenant_id", "actor_user_id"],
    },
    category="hub_agent",
)
def hub_agent_handover_queue(
    tenant_id: int,
    actor_user_id: int,
    hub_query: Optional[str] = None,
    direction: str = "all",
    status_filter: Optional[str] = None,
    db: Optional[Session] = None,
) -> Dict[str, Any]:
    with _db_scope(db) as s:
        actor = _load_actor(s, tenant_id, actor_user_id)
        if not actor or not _has_perm(s, actor, "hubs.view"):
            return {"success": False, "error": "Permission 'hubs.view' is required."}
        res = resolve_hub_reference(
            s, tenant_id=tenant_id, actor=actor, hub_query=hub_query or ""
        )
        if not res.get("success"):
            return res
        hub = res["hub"]
        if (direction or "").lower() == "history":
            rows = hub_handover_service.get_handover_history(
                s, tenant_id=tenant_id, hub_id=hub.id, limit=30
            )
        else:
            rows = hub_handover_service.list_handover_queue(
                s,
                tenant_id=tenant_id,
                hub_id=hub.id,
                direction=direction or "all",
                status=status_filter,
            )
        return {
            "success": True,
            "hub_id": hub.id,
            "hub_name": hub.name,
            "direction": direction,
            "count": len(rows),
            "handovers": rows[:20],
        }


@tool_registry.register(
    name="hub_agent_report",
    description="Generate authoritative operational or comparison hub reports from persisted DB metrics.",
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "actor_user_id": {"type": "integer"},
            "hub_query": {"type": "string"},
            "compare_hub_query": {"type": "string"},
            "days": {"type": "integer"},
            "section": {"type": "string"},
        },
        "required": ["tenant_id", "actor_user_id"],
    },
    category="hub_agent",
)
def hub_agent_report(
    tenant_id: int,
    actor_user_id: int,
    hub_query: Optional[str] = None,
    compare_hub_query: Optional[str] = None,
    days: int = 7,
    section: Optional[str] = None,
    db: Optional[Session] = None,
) -> Dict[str, Any]:
    with _db_scope(db) as s:
        actor = _load_actor(s, tenant_id, actor_user_id)
        if not actor or not _has_perm(s, actor, "hubs.view"):
            return {"success": False, "error": "Permission 'hubs.view' is required."}
        win = max(1, min(int(days or 7), 90))
        if compare_hub_query and hub_query:
            r1 = resolve_hub_reference(
                s, tenant_id=tenant_id, actor=actor, hub_query=hub_query
            )
            r2 = resolve_hub_reference(
                s, tenant_id=tenant_id, actor=actor, hub_query=compare_hub_query
            )
            if not r1.get("success"):
                return r1
            if not r2.get("success"):
                return r2
            rep1 = hub_report_service.build_single_hub_report(
                s, tenant_id=tenant_id, hub=r1["hub"], days=win
            )
            rep2 = hub_report_service.build_single_hub_report(
                s, tenant_id=tenant_id, hub=r2["hub"], days=win
            )
            return {
                "success": True,
                "mode": "compare",
                "window_days": win,
                "reports": [rep1, rep2],
            }

        if hub_query:
            r1 = resolve_hub_reference(
                s, tenant_id=tenant_id, actor=actor, hub_query=hub_query
            )
            if not r1.get("success"):
                return r1
            rep = hub_report_service.build_single_hub_report(
                s, tenant_id=tenant_id, hub=r1["hub"], days=win
            )
            return {
                "success": True,
                "mode": "single",
                "window_days": win,
                "report": rep,
            }

        net = hub_report_service.build_network_hub_reports(
            s, tenant_id=tenant_id, current_user=actor, days=win
        )
        return {"success": True, "mode": "network", "window_days": win, "report": net}
