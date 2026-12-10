"""
AI Tools for Lead Qualification — Creating and Progressing CRM Leads.

Every function here is a thin, tenant-scoped wrapper around the existing,
already-approved `app.services.crm_service` functions — it does not
reimplement lead scoring, duplicate detection, or persistence. In
particular, `_create` always goes through `crm_service.create_lead`, which
owns the one real, committed lead-scoring formula in this codebase; nothing
here computes or overrides a score.

`tenant_id` on every function is a required, explicit parameter supplied by
the calling agent from server-side request context (resolved tenant / JWT) —
it is never read from anything the model produced, and none of the Pydantic
extraction schemas these tools consume even have a tenant_id field to pull
from.
"""
import datetime
from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.crm import CRMActivity, CRMLead
from app.schemas.ai import ToolCallResult
from app.schemas.crm import LeadCreate, LeadUpdate
from app.services import crm_service
from app.services.notification_service import normalize_phone_e164


@tool_registry.register(
    name="find_crm_lead_by_contact",
    description="Look up an existing CRM lead for this tenant by phone number or email, to avoid creating a duplicate.",
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "phone": {"type": "string"},
            "email": {"type": "string"},
        },
        "required": ["tenant_id"],
    },
    category="lead_agent",
)
def find_crm_lead_by_contact(
    tenant_id: int,
    phone: Optional[str] = None,
    email: Optional[str] = None,
) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        lead = None
        clean_phone = normalize_phone_e164(phone) or ""
        clean_email = (email or "").strip().lower()
        if clean_phone:
            lead = (
                db.query(CRMLead)
                .filter(CRMLead.tenant_id == tenant_id, CRMLead.phone == clean_phone)
                .first()
            )
        if not lead and clean_email:
            lead = (
                db.query(CRMLead)
                .filter(CRMLead.tenant_id == tenant_id, CRMLead.email == clean_email)
                .first()
            )
        if not lead:
            return {"found": False}
        return {
            "found": True,
            "lead_id": lead.id,
            "full_name": lead.full_name,
            "pipeline_stage": lead.pipeline_stage,
            "status": lead.status,
            "lead_score": lead.lead_score,
            "score_category": lead.score_category,
        }
    finally:
        db.close()


@tool_registry.register(
    name="create_or_update_crm_lead",
    description="Create a new CRM lead, or update an existing one by id, using the platform's real lead-scoring and persistence logic.",
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "existing_lead_id": {"type": "integer"},
            "fields": {"type": "object"},
            "created_by_user_id": {"type": "integer"},
        },
        "required": ["tenant_id", "fields"],
    },
    category="lead_agent",
)
def create_or_update_crm_lead(
    tenant_id: int,
    fields: Dict[str, Any],
    existing_lead_id: Optional[int] = None,
    created_by_user_id: Optional[int] = None,
) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        if existing_lead_id:
            lead_update = LeadUpdate(**{k: v for k, v in fields.items() if k != "notes"})
            lead = crm_service.update_lead(
                tenant_id=tenant_id,
                lead_id=existing_lead_id,
                lead_in=lead_update,
                user_id=created_by_user_id,
                db=db,
            )
            note = fields.get("notes")
            if note:
                db.add(CRMActivity(
                    tenant_id=tenant_id,
                    lead_id=lead.id,
                    user_id=created_by_user_id,
                    activity_type="Note",
                    notes=note,
                    channel="AI Lead Agent",
                    direction="Inbound",
                    created_at=datetime.datetime.utcnow(),
                ))
                db.commit()
            created = False
        else:
            lead_create = LeadCreate(
                full_name=fields["full_name"],
                phone=fields["phone"],
                email=fields.get("email"),
                company_name=fields.get("company_name"),
                customer_type=fields.get("customer_type") or "individual",
                business_type=fields.get("business_type"),
                shipment_category=fields.get("shipment_category") or "Document & Parcels",
                expected_shipment_volume=fields.get("expected_shipment_volume") or 1.0,
                expected_monthly_shipments=fields.get("expected_monthly_shipments") or 5,
                preferred_destination_countries=fields.get("preferred_destination_countries"),
                preferred_service=fields.get("preferred_service") or "Standard Express",
                estimated_monthly_value=fields.get("estimated_monthly_value") or 0.0,
                source="Website AI Assistant",
                notes=fields.get("notes"),
            )
            lead = crm_service.create_lead(
                tenant_id=tenant_id,
                lead_in=lead_create,
                user_id=created_by_user_id,
                db=db,
            )
            # A concurrent request may have already created this exact
            # tenant+phone/email lead between our own find-step and this
            # call — crm_service.create_lead detects that via the unique
            # index and returns the existing row instead of a duplicate;
            # reflect that honestly rather than always claiming "created".
            created = not getattr(lead, "_was_already_existing", False)

        return {
            "lead_id": lead.id,
            "created": created,
            "full_name": lead.full_name,
            "pipeline_stage": lead.pipeline_stage,
            "status": lead.status,
            "lead_score": lead.lead_score,
            "score_category": lead.score_category,
        }
    finally:
        db.close()
