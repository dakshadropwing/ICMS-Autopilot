"""AI Tools for the QA / Operational Exception Agent.

Every function here either reads real, persisted `Exception_` records or
calls `app.services.exception_service` for a mutation — the SAME service the
plain REST admin workspace (`app/api/exceptions.py`) uses, never a parallel
implementation. Each function self-opens its own `SessionLocal()`, matching
`app/ai/tools/pickup_tools.py`'s established convention (the tool-calling
path only ever supplies JSON-serializable arguments, never a live `Session`).

`run_exception_triage` is the one read-only "AI judgment" tool: it adapts
real open exceptions into the existing, untouched
`QAExceptionAgent.analyze_operational_exceptions` classifier's
`stuck_shipments` input shape (hours-since-opened, current shipment status,
exception type as the "issue") and returns its prioritized incident list.
`system_errors` and `failed_automations` are always passed as empty lists —
no real data source exists for either in this codebase, and fabricating one
would violate the "never invent data" constraint this track has followed
since the Accounts Agent. This tool only RECOMMENDS triage priority; it never
assigns, escalates, or resolves anything itself.
"""
import datetime
from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from app.ai.agents.qa_exception_agent import QAExceptionAgent, QAIncidentInput
from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.shipment import Shipment
from app.services import exception_service
from app.services.exception_service import ExceptionServiceError
from app.services.shipment_service import resolve_shipment


def _resolve_exception_id(db: Session, tenant_id: int, reference: str) -> Optional[int]:
    """Accepts either a raw exception id, or a shipment reference (booking
    number / AWB / id) — resolved to that shipment's most recent OPEN
    exception, since that's what a staff member means by "the exception on
    this shipment" in conversation."""
    clean = (reference or "").strip()
    if not clean:
        return None
    if clean.isdigit():
        exc = exception_service.get_exception(db, tenant_id=tenant_id, exception_id=int(clean))
        if exc is not None:
            return exc.id
    shipment = resolve_shipment(db, clean, tenant_id=tenant_id)
    if shipment is None:
        return None
    # list_exceptions isn't shipment-filtered; narrow here rather than adding
    # a one-off filter kwarg nothing else needs.
    rows = [r for r in exception_service.list_exceptions(db, tenant_id=tenant_id, limit=200)
            if r.shipment_id == shipment.id]
    open_rows = [r for r in rows if r.status == "open"]
    chosen = open_rows[0] if open_rows else (rows[0] if rows else None)
    return chosen.id if chosen else None


@tool_registry.register(
    name="list_open_exceptions",
    description="List open operational exceptions for the tenant, optionally filtered by severity.",
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "severity": {"type": "string", "description": "low | medium | high | critical, optional."},
            "limit": {"type": "integer"},
        },
        "required": ["tenant_id"],
    },
    category="qa_exception_agent",
)
def list_open_exceptions(tenant_id: int, severity: Optional[str] = None, limit: int = 20) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        rows = exception_service.list_exceptions(
            db, tenant_id=tenant_id, status="open", severity=severity, limit=limit,
        )
        return {
            "count": len(rows),
            "exceptions": [
                {
                    "id": r.id, "exception_type": r.exception_type, "severity": r.severity,
                    "title": r.title, "shipment_id": r.shipment_id,
                    "assigned_to_id": r.assigned_to_id, "escalated_to_id": r.escalated_to_id,
                    "created_at": r.created_at.isoformat() if r.created_at else None,
                }
                for r in rows
            ],
        }
    finally:
        db.close()


@tool_registry.register(
    name="get_exception_detail",
    description="Look up a single exception's full detail by its id, or by a shipment's booking number/AWB/id (resolves to that shipment's most recent exception).",
    parameters={
        "type": "object",
        "properties": {
            "reference": {"type": "string"},
            "tenant_id": {"type": "integer"},
        },
        "required": ["reference", "tenant_id"],
    },
    category="qa_exception_agent",
)
def get_exception_detail(reference: str, tenant_id: int) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        exc_id = _resolve_exception_id(db, tenant_id, reference)
        if exc_id is None:
            return {"found": False}
        exc = exception_service.get_exception(db, tenant_id=tenant_id, exception_id=exc_id)
        if exc is None:
            return {"found": False}
        shipment = db.query(Shipment).filter(Shipment.id == exc.shipment_id).first() if exc.shipment_id else None
        return {
            "found": True,
            "id": exc.id,
            "exception_type": exc.exception_type,
            "severity": exc.severity,
            "status": exc.status,
            "title": exc.title,
            "detail": exc.detail,
            "shipment_id": exc.shipment_id,
            "booking_number": shipment.booking_number if shipment else None,
            "shipment_status": shipment.status if shipment else None,
            "cash_transaction_id": exc.cash_transaction_id,
            "assigned_to_id": exc.assigned_to_id,
            "escalated_to_id": exc.escalated_to_id,
            "escalation_reason": exc.escalation_reason,
            "resolved_by_id": exc.resolved_by_id,
            "resolution_note": exc.resolution_note,
            "created_at": exc.created_at.isoformat() if exc.created_at else None,
        }
    finally:
        db.close()


@tool_registry.register(
    name="run_exception_triage",
    description=(
        "Run AI-assisted triage over the tenant's currently open exceptions, prioritizing them by how "
        "long they've been open and their real exception type. Read-only — recommends priority and a "
        "suggested remediation, never assigns, escalates, or resolves anything."
    ),
    parameters={
        "type": "object",
        "properties": {"tenant_id": {"type": "integer"}},
        "required": ["tenant_id"],
    },
    category="qa_exception_agent",
)
def run_exception_triage(tenant_id: int) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        open_exceptions = exception_service.list_exceptions(db, tenant_id=tenant_id, status="open", limit=200)
        now = datetime.datetime.utcnow()
        stuck_shipments = []
        for exc in open_exceptions:
            shipment = db.query(Shipment).filter(Shipment.id == exc.shipment_id).first() if exc.shipment_id else None
            opened_at = exc.created_at or now
            hours_open = max((now - opened_at).total_seconds() / 3600.0, 0.0)
            stuck_shipments.append({
                "booking_number": shipment.booking_number if shipment else f"exception-{exc.id}",
                "issue": f"{exc.exception_type}: {exc.title}",
                "status": shipment.status if shipment else (exc.status or "unknown"),
                "hours_stuck": hours_open,
            })

        # system_errors / failed_automations: no real data source exists in
        # this schema for either — always empty, never fabricated.
        result = QAExceptionAgent.analyze_operational_exceptions(
            QAIncidentInput(stuck_shipments=stuck_shipments, system_errors=[], failed_automations=[])
        )
        return {
            "total_anomalies_detected": result.total_anomalies_detected,
            "highest_severity": result.highest_severity,
            "executive_summary": result.executive_summary,
            "incidents": [
                {
                    "incident_id": i.incident_id, "severity": i.severity, "priority_level": i.priority_level,
                    "title": i.title, "root_cause": i.root_cause,
                    "affected_entities": i.affected_entities, "remediation_action": i.remediation_action,
                }
                for i in result.incidents
            ],
        }
    finally:
        db.close()


@tool_registry.register(
    name="assign_exception",
    description="Assign an open exception to a staff member for handling. Rejects an already-resolved exception.",
    parameters={
        "type": "object",
        "properties": {
            "reference": {"type": "string", "description": "Exception id, or a shipment booking number/AWB/id."},
            "assignee_reference": {"type": "string", "description": "Staff id, email, or full name."},
            "tenant_id": {"type": "integer"},
            "actor_user_id": {"type": "integer"},
        },
        "required": ["reference", "assignee_reference", "tenant_id", "actor_user_id"],
    },
    category="qa_exception_agent",
)
def assign_exception(reference: str, assignee_reference: str, tenant_id: int, actor_user_id: int) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        from app.models.user import User
        actor = db.query(User).filter(User.id == actor_user_id).first()
        if actor is None:
            return {"success": False, "error": "Acting staff member not found."}

        exc_id = _resolve_exception_id(db, tenant_id, reference)
        if exc_id is None:
            return {"success": False, "found": False, "error": f"No exception found matching '{reference}'."}

        try:
            exc = exception_service.assign_exception(
                db, tenant_id=tenant_id, exception_id=exc_id,
                assignee_reference=assignee_reference, actor=actor,
            )
        except ExceptionServiceError as e:
            return {"success": False, "error": e.message}

        return {"success": True, "exception_id": exc.id, "assigned_to_id": exc.assigned_to_id}
    finally:
        db.close()


@tool_registry.register(
    name="escalate_exception",
    description="Escalate an open exception to a senior staff member with a reason. Raises its severity to at least 'high'.",
    parameters={
        "type": "object",
        "properties": {
            "reference": {"type": "string"},
            "escalate_to_reference": {"type": "string"},
            "reason": {"type": "string"},
            "tenant_id": {"type": "integer"},
            "actor_user_id": {"type": "integer"},
        },
        "required": ["reference", "escalate_to_reference", "reason", "tenant_id", "actor_user_id"],
    },
    category="qa_exception_agent",
)
def escalate_exception(
    reference: str, escalate_to_reference: str, reason: str, tenant_id: int, actor_user_id: int,
) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        from app.models.user import User
        actor = db.query(User).filter(User.id == actor_user_id).first()
        if actor is None:
            return {"success": False, "error": "Acting staff member not found."}

        exc_id = _resolve_exception_id(db, tenant_id, reference)
        if exc_id is None:
            return {"success": False, "found": False, "error": f"No exception found matching '{reference}'."}

        try:
            exc = exception_service.escalate_exception(
                db, tenant_id=tenant_id, exception_id=exc_id,
                escalate_to_reference=escalate_to_reference, reason=reason, actor=actor,
            )
        except ExceptionServiceError as e:
            return {"success": False, "error": e.message}

        return {"success": True, "exception_id": exc.id, "escalated_to_id": exc.escalated_to_id, "severity": exc.severity}
    finally:
        db.close()


@tool_registry.register(
    name="resolve_exception",
    description=(
        "Resolve an open exception with a resolution note. Resolving a high/critical severity exception "
        "requires a senior role (hub manager, finance, admin, superadmin). Re-validates the linked "
        "shipment's full release gate afterward — never assumes resolving this exception alone releases it."
    ),
    parameters={
        "type": "object",
        "properties": {
            "reference": {"type": "string"},
            "resolution_note": {"type": "string"},
            "tenant_id": {"type": "integer"},
            "actor_user_id": {"type": "integer"},
        },
        "required": ["reference", "resolution_note", "tenant_id", "actor_user_id"],
    },
    category="qa_exception_agent",
)
def resolve_exception(reference: str, resolution_note: str, tenant_id: int, actor_user_id: int) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        from app.models.user import User
        actor = db.query(User).filter(User.id == actor_user_id).first()
        if actor is None:
            return {"success": False, "error": "Acting staff member not found."}

        exc_id = _resolve_exception_id(db, tenant_id, reference)
        if exc_id is None:
            return {"success": False, "found": False, "error": f"No exception found matching '{reference}'."}

        try:
            result = exception_service.resolve_exception(
                db, tenant_id=tenant_id, exception_id=exc_id,
                resolution_note=resolution_note, actor=actor,
            )
        except ExceptionServiceError as e:
            return {"success": False, "error": e.message}

        gate = result["release_gate"]
        return {
            "success": True,
            "exception_id": result["exception"].id,
            "already_resolved": result["already_resolved"],
            "release_gate_ready": gate.is_ready_for_release if gate is not None else None,
        }
    finally:
        db.close()
