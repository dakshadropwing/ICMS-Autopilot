"""
AI Tools for Cash Reconciliation visibility — backing the Ops Concierge's
`cash` intent.

Per app/models/cash.py's own spec docstring: "Cash must be reconciled daily.
Unreconciled cash automatically creates an Exception." This tool is
read-only triage over that real, already-persisted state — it never marks a
transaction reconciled or resolves an exception itself; it just surfaces
which CashTransaction rows are still unreconciled and whether each already
has an open Exception_ raised against it.
"""
import datetime
from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.cash import CashTransaction, Exception_
from app.models.shipment import Shipment
from app.models.user import User


@tool_registry.register(
    name="get_cash_reconciliation_discrepancies",
    description=(
        "List real unreconciled cash transactions for this tenant (CashTransaction.is_reconciled=False), "
        "how long each has been outstanding, and whether an exception has already been raised for it. "
        "A hub_manager only sees transactions at their own hub; other staff see the whole tenant, or one "
        "hub if hub_id is given. Read-only — does not reconcile anything."
    ),
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "requester_user_id": {"type": "integer"},
            "hub_id": {"type": "integer", "description": "Optional — restrict to one hub. Ignored for a hub_manager, who always sees their own hub."},
            "limit": {"type": "integer", "description": "Max rows to return, default 25."},
        },
        "required": ["tenant_id", "requester_user_id"],
    },
    category="cash_agent",
)
def get_cash_reconciliation_discrepancies(
    tenant_id: int, requester_user_id: int, hub_id: Optional[int] = None, limit: int = 25,
) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        requester = db.query(User).filter(User.id == requester_user_id).first()
        if not requester:
            return {"success": False, "error": "Requesting staff member not found."}

        effective_hub_id = hub_id
        if requester.role == "hub_manager":
            if not requester.hub_id:
                return {"success": False, "error": "No hub is assigned to your account yet — ask an admin to assign one."}
            effective_hub_id = requester.hub_id

        query = (
            db.query(CashTransaction)
            .join(Shipment, CashTransaction.shipment_id == Shipment.id)
            .filter(Shipment.tenant_id == tenant_id, CashTransaction.is_reconciled.is_(False))
        )
        if effective_hub_id is not None:
            query = query.filter(Shipment.hub_id == effective_hub_id)

        rows = query.order_by(CashTransaction.collected_at.asc()).limit(limit).all()
        now = datetime.datetime.utcnow()

        items = []
        for tx in rows:
            already_flagged = (
                db.query(Exception_.id)
                .filter(Exception_.cash_transaction_id == tx.id, Exception_.status == "open")
                .first()
                is not None
            )
            items.append({
                "transaction_ref": tx.transaction_ref,
                "booking_number": tx.booking_number,
                "amount": tx.amount,
                "branch": tx.branch,
                "collected_at": tx.collected_at.isoformat() if tx.collected_at else None,
                "outstanding_hours": round((now - tx.collected_at).total_seconds() / 3600.0, 1) if tx.collected_at else None,
                "already_flagged_as_exception": already_flagged,
            })

        return {"success": True, "unreconciled_count": len(items), "transactions": items}
    finally:
        db.close()
