"""
AI Tools for Hub performance visibility — backing the Ops Concierge's `hub`
intent (app/ai/agents/hub_conversation_agent.py).

`get_hub_summary` reuses the real routing/assignment fields already written
by `app/services/shipment_service.py::auto_assign_pickup` (Shipment.hub_id,
assignment_pending_reason) and the real exception/cash models — it never
computes a new notion of "pending" or "unreconciled"; it just counts rows
that are already real, persisted state.
"""
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.hub import Hub
from app.models.user import User
from app.models.shipment import Shipment
from app.models.cash import CashTransaction, Exception_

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
            "requester_user_id": {"type": "integer", "description": "The staff member asking — determines hub scoping for a hub_manager."},
            "hub_id": {"type": "integer", "description": "Optional — a specific hub to summarize. Ignored for a hub_manager, who always sees their own hub."},
        },
        "required": ["tenant_id", "requester_user_id"],
    },
    category="hub_agent",
)
def get_hub_summary(tenant_id: int, requester_user_id: int, hub_id: Optional[int] = None) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        requester = db.query(User).filter(User.id == requester_user_id).first()
        if not requester:
            return {"success": False, "error": "Requesting staff member not found."}

        if requester.role == "hub_manager":
            if not requester.hub_id:
                return {"success": False, "error": "No hub is assigned to your account yet — ask an admin to assign one."}
            hubs = db.query(Hub).filter(Hub.id == requester.hub_id, Hub.tenant_id == tenant_id).all()
        elif hub_id is not None:
            hubs = db.query(Hub).filter(Hub.id == hub_id, Hub.tenant_id == tenant_id).all()
            if not hubs:
                return {"success": False, "error": f"No hub with id {hub_id} found for this tenant."}
        else:
            hubs = db.query(Hub).filter(Hub.tenant_id == tenant_id, Hub.is_active.is_(True)).order_by(Hub.name).all()

        if not hubs:
            return {"success": True, "found": False, "hubs": []}

        rows: List[Dict[str, Any]] = []
        for hub in hubs:
            counts = _hub_counts(db, hub.id)
            rows.append({
                "hub_id": hub.id,
                "hub_name": hub.name,
                "hub_code": hub.code,
                "dispatch_mode": hub.dispatch_mode,
                **counts,
            })

        return {"success": True, "found": True, "hubs": rows}
    finally:
        db.close()
