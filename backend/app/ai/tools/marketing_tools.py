"""AI Tools for the Marketing Agent.

Deliberately has NO tool that can approve, send, or cancel a campaign —
only `app.api.marketing` (the authenticated REST admin workspace) can do
that, via `app.services.marketing_campaign_service`. This is the hard
architectural enforcement of "do not automatically contact customers just
because an AI model identifies them as a promising audience": there is no
tool call path by which this agent could ever trigger a real send, no
matter what a model decides.

`score_lead` is the one place the existing, untouched
`app.ai.agents.marketing_agent.MarketingAgent.qualify_and_segment_lead`
classifier is actually registered and reachable — built from a REAL,
persisted `CRMLead`/`User` record, never a caller-supplied/fabricated one.
Its own `promotional_eligible`/`compliance_notes` fields are informational
only here (the classifier has no tenant context to check real, persisted
consent against) — the authoritative eligibility check for an actual send
always happens later, immediately before dispatch, in
`marketing_campaign_service.send_campaign_batch`.
"""
from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from app.ai.agents.marketing_agent import MarketingAgent, MarketingLeadInput
from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.crm import CRMLead
from app.models.shipment import Shipment
from app.models.user import User
from app.services import marketing_campaign_service
from app.services.marketing_campaign_service import MarketingCampaignError


def _resolve_lead_or_customer(db: Session, tenant_id: int, reference: str):
    clean = (reference or "").strip()
    if not clean:
        return None, None
    if clean.isdigit():
        lead = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id, CRMLead.id == int(clean)).first()
        if lead:
            return "lead", lead
    lead = db.query(CRMLead).filter(
        CRMLead.tenant_id == tenant_id, (CRMLead.phone == clean) | (CRMLead.email == clean),
    ).first()
    if lead:
        return "lead", lead
    customer = db.query(User).filter(
        User.tenant_id == tenant_id, User.role == "customer",
        (User.phone == clean) | (User.email == clean),
    ).first()
    if customer:
        return "customer", customer
    return None, None


@tool_registry.register(
    name="score_marketing_lead",
    description=(
        "Score a real, persisted lead or customer using the existing lead-scoring/RFM classifier and "
        "generate draft outreach copy. Read-only — never sends anything and never determines real send "
        "eligibility (that is always re-checked at actual send time)."
    ),
    parameters={
        "type": "object",
        "properties": {
            "reference": {"type": "string", "description": "A CRM lead id, or a lead/customer phone or email."},
            "tenant_id": {"type": "integer"},
        },
        "required": ["reference", "tenant_id"],
    },
    category="marketing_agent",
)
def score_marketing_lead(reference: str, tenant_id: int) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        kind, record = _resolve_lead_or_customer(db, tenant_id, reference)
        if record is None:
            return {"found": False}

        if kind == "lead":
            shipment_count = 0
            total_spend = 0.0
            last_days_ago = 999
            input_data = MarketingLeadInput(
                lead_id=record.id, customer_name=record.full_name,
                customer_phone=record.phone or "", customer_email=record.email or "",
                inquiry_destination=(record.preferred_destination_countries or "").split(",")[0] or "Unknown",
                estimated_weight_kg=record.expected_shipment_volume or 1.0,
                is_commercial=record.customer_type in ("corporate", "sme"),
            )
        else:
            shipments = db.query(Shipment).filter(Shipment.customer_id == record.id).all()
            shipment_count = len(shipments)
            total_spend = sum(s.total_price or 0.0 for s in shipments)
            input_data = MarketingLeadInput(
                customer_name=record.full_name or record.email, customer_phone=record.phone or "",
                customer_email=record.email or "",
                inquiry_destination=shipments[-1].receiver_country if shipments else "Unknown",
                estimated_weight_kg=shipments[-1].actual_weight if shipments else 1.0,
                is_commercial=False, historical_shipments_count=shipment_count, total_spend_inr=total_spend,
            )

        result = MarketingAgent.qualify_and_segment_lead(input_data)
        return {
            "found": True, "kind": kind,
            "lead_score": result.lead_score, "lead_qualification": result.lead_qualification,
            "rfm_segment": result.rfm_segment, "compliance_notes": result.compliance_notes,
            "whatsapp_copy_draft": result.whatsapp_copy_draft, "email_copy_draft": result.email_copy_draft,
            "suggested_discount_code": result.suggested_discount_code,
        }
    finally:
        db.close()


@tool_registry.register(
    name="draft_marketing_campaign",
    description="Create a new marketing campaign DRAFT — never approved or sent by this tool.",
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "actor_user_id": {"type": "integer"},
            "name": {"type": "string"},
            "channel": {"type": "string", "description": "email | whatsapp"},
            "body_template": {"type": "string"},
            "audience_type": {"type": "string", "description": "customers | leads"},
            "subject": {"type": "string"},
            "discount_code": {"type": "string"},
        },
        "required": ["tenant_id", "actor_user_id", "name", "channel", "body_template"],
    },
    category="marketing_agent",
)
def draft_marketing_campaign(
    tenant_id: int, actor_user_id: int, name: str, channel: str, body_template: str,
    audience_type: str = "customers", subject: Optional[str] = None, discount_code: Optional[str] = None,
) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        actor = db.query(User).filter(User.id == actor_user_id).first()
        if actor is None:
            return {"success": False, "error": "Acting staff member not found."}
        try:
            campaign = marketing_campaign_service.create_draft(
                db, tenant_id=tenant_id, actor=actor, name=name, channel=channel,
                body_template=body_template, audience_type=audience_type,
                subject=subject, discount_code=discount_code,
            )
        except MarketingCampaignError as e:
            return {"success": False, "error": e.message}
        return {"success": True, "campaign_id": campaign.id, "status": campaign.status}
    finally:
        db.close()


@tool_registry.register(
    name="list_marketing_campaigns",
    description="List marketing campaigns for the tenant, optionally filtered by status.",
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "status": {"type": "string", "description": "draft | approved | sending | completed | cancelled"},
        },
        "required": ["tenant_id"],
    },
    category="marketing_agent",
)
def list_marketing_campaigns(tenant_id: int, status: Optional[str] = None) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        rows = marketing_campaign_service.list_campaigns(db, tenant_id=tenant_id, status=status, limit=20)
        return {
            "count": len(rows),
            "campaigns": [
                {"id": r.id, "name": r.name, "channel": r.channel, "status": r.status, "total_recipients": r.total_recipients}
                for r in rows
            ],
        }
    finally:
        db.close()


@tool_registry.register(
    name="preview_marketing_audience",
    description="Real-time preview of a draft/approved campaign's audience size and current consent eligibility. Read-only.",
    parameters={
        "type": "object",
        "properties": {
            "campaign_reference": {"type": "string", "description": "Campaign id or exact name."},
            "tenant_id": {"type": "integer"},
        },
        "required": ["campaign_reference", "tenant_id"],
    },
    category="marketing_agent",
)
def preview_marketing_audience(campaign_reference: str, tenant_id: int) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        clean = (campaign_reference or "").strip()
        campaign = None
        if clean.isdigit():
            campaign = marketing_campaign_service.get_campaign(db, tenant_id=tenant_id, campaign_id=int(clean))
        if campaign is None:
            rows = marketing_campaign_service.list_campaigns(db, tenant_id=tenant_id, limit=200)
            campaign = next((r for r in rows if r.name == clean), None)
        if campaign is None:
            return {"found": False}
        preview = marketing_campaign_service.preview_audience(db, tenant_id=tenant_id, campaign_id=campaign.id)
        return {"found": True, **preview}
    finally:
        db.close()
