"""
AI Tools for staff CRM pipeline management — backing the Ops Concierge's
`crm` intent. Distinct from app/ai/tools/lead_tools.py, which backs the
customer-facing Lead Qualification Agent (website chat creating a NEW lead);
these two operate on an EXISTING lead's own CRMFollowUp/CRMLead rows for a
signed-in staff member managing their own pipeline.

`list_due_followups` is read-only. `move_pipeline_stage` writes exactly the
one real column (`CRMLead.pipeline_stage`) the admin CRM board itself edits
— the same values that board's own dropdown offers (PIPELINE_STAGES below),
never a stage invented by the model.
"""
import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.crm import CRMFollowUp, CRMLead
from app.models.user import User

CRM_ADMIN_OVERRIDE_ROLES = ("superadmin", "admin")
CRM_PIPELINE_ROLES = ("superadmin", "admin", "operations", "crm")

# Mirrors CRMLead.pipeline_stage's own column comment in app/models/crm.py exactly.
PIPELINE_STAGES = (
    "New", "Contacted", "Qualified", "Requirement Identified",
    "Quotation Sent", "Negotiation", "Won", "Lost",
)


@tool_registry.register(
    name="list_due_followups",
    description=(
        "List this staff member's own real CRM follow-ups that are due now or overdue "
        "(CRMFollowUp.status='pending', due_date <= now), oldest first. Read-only."
    ),
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "assigned_user_id": {"type": "integer"},
            "limit": {"type": "integer", "description": "Max rows to return, default 20."},
        },
        "required": ["tenant_id", "assigned_user_id"],
    },
    category="crm_agent",
)
def list_due_followups(tenant_id: int, assigned_user_id: int, limit: int = 20) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        now = datetime.datetime.utcnow()
        rows = (
            db.query(CRMFollowUp)
            .filter(
                CRMFollowUp.tenant_id == tenant_id,
                CRMFollowUp.assigned_user_id == assigned_user_id,
                CRMFollowUp.status == "pending",
                CRMFollowUp.due_date <= now,
            )
            .order_by(CRMFollowUp.due_date.asc())
            .limit(limit)
            .all()
        )

        items: List[Dict[str, Any]] = []
        for f in rows:
            items.append({
                "followup_id": f.id,
                "lead_id": f.lead_id,
                "lead_name": f.lead.full_name if f.lead else None,
                "title": f.title,
                "type": f.type,
                "priority": f.priority,
                "due_date": f.due_date.isoformat() if f.due_date else None,
                "overdue_hours": round((now - f.due_date).total_seconds() / 3600.0, 1) if f.due_date else None,
            })

        return {"success": True, "due_count": len(items), "followups": items}
    finally:
        db.close()


def can_actor_modify_lead(actor: User, lead: CRMLead) -> tuple[bool, Optional[str]]:
    """Enforce role hierarchy & assignee ownership on CRM lead mutations.

    Only superadmin/admin override lead assignment. CRM reps and operations
    users may only modify leads assigned to them (or unassigned leads they created).
    """
    if not actor or not actor.is_active or actor.role not in CRM_PIPELINE_ROLES:
        return False, "You are not authorized to modify CRM pipeline leads."
    if actor.role in CRM_ADMIN_OVERRIDE_ROLES:
        return True, None
    if lead.assigned_user_id is not None:
        if lead.assigned_user_id != actor.id:
            return False, "You can only move CRM leads assigned to you (ask an admin to reassign or override)."
        return True, None
    if lead.created_by_id is not None and lead.created_by_id != actor.id:
        return False, "This unassigned lead belongs to another owner — ask an admin to assign it to you first."
    if actor.role == "operations" and lead.assigned_user_id != actor.id:
        return False, "Operations users may only modify CRM leads explicitly assigned to them."
    return True, None


@tool_registry.register(
    name="move_pipeline_stage",
    description=(
        "Move a real CRM lead to a new pipeline stage — one of: "
        + ", ".join(PIPELINE_STAGES) + ". Writes exactly the one column the admin CRM board's own "
        "stage dropdown edits; never invents a stage outside this list."
    ),
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "lead_id": {"type": "integer"},
            "new_stage": {"type": "string", "enum": list(PIPELINE_STAGES)},
            "actor_user_id": {"type": "integer"},
        },
        "required": ["tenant_id", "lead_id", "new_stage", "actor_user_id"],
    },
    category="crm_agent",
)
def move_pipeline_stage(tenant_id: int, lead_id: int, new_stage: str, actor_user_id: int) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        if new_stage not in PIPELINE_STAGES:
            return {"success": False, "error": f"'{new_stage}' is not a real pipeline stage."}

        actor = db.query(User).filter(User.id == actor_user_id, User.tenant_id == tenant_id).first()
        if not actor or not actor.is_active:
            return {"success": False, "error": "Acting staff member not found or inactive."}

        lead = db.query(CRMLead).filter(CRMLead.id == lead_id, CRMLead.tenant_id == tenant_id).first()
        if not lead:
            return {"success": False, "error": f"No CRM lead with id {lead_id} found for this tenant."}

        allowed, err = can_actor_modify_lead(actor, lead)
        if not allowed:
            return {"success": False, "error": err}

        previous_stage = lead.pipeline_stage
        lead.pipeline_stage = new_stage
        lead.updated_at = datetime.datetime.utcnow()
        db.commit()

        return {
            "success": True,
            "lead_id": lead.id,
            "lead_name": lead.full_name,
            "previous_stage": previous_stage,
            "new_stage": new_stage,
        }
    finally:
        db.close()
