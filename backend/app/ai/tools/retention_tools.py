"""AI Tools for the Customer Retention Agent.

Entirely read-only — no tool here can create a campaign, change a setting,
or hand off an assessment. That keeps "recommendations separate from
outbound actions" an architectural fact, not a prompt instruction: the only
way a retention finding ever turns into a real campaign draft is a staff
member clicking the handoff action in the Retention admin workspace
(`POST /api/retention/assessments/{id}/handoff`), which this agent has no
tool call path to reach.

`score_customer_retention` is where the existing, untouched
`app.ai.agents.retention_agent.RetentionAgent.evaluate_customer_retention`
classifier is actually reachable — built from a real, persisted customer's
shipment history via `app.services.retention_service`, never a fabricated
one.
"""
import datetime
from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.user import User
from app.services import retention_service


def _resolve_customer(db: Session, tenant_id: int, reference: str) -> Optional[User]:
    clean = (reference or "").strip()
    if not clean:
        return None
    q = db.query(User).filter(User.tenant_id == tenant_id, User.role == "customer")
    if clean.isdigit():
        return q.filter(User.id == int(clean)).first()
    return q.filter((User.email == clean.lower()) | (User.phone == clean)).first()


@tool_registry.register(
    name="score_customer_retention",
    description=(
        "Assess a real, persisted customer's churn/retention risk from their actual shipment history, using "
        "the existing deterministic retention model. Read-only — never creates a campaign or notifies anyone."
    ),
    parameters={
        "type": "object",
        "properties": {
            "reference": {"type": "string", "description": "Customer id, email, or phone."},
            "tenant_id": {"type": "integer"},
        },
        "required": ["reference", "tenant_id"],
    },
    category="retention_agent",
)
def score_customer_retention(reference: str, tenant_id: int) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        customer = _resolve_customer(db, tenant_id, reference)
        if customer is None:
            return {"found": False}
        assessment = retention_service.assess_customer(
            db, tenant_id=tenant_id, customer=customer, evaluation_date=datetime.date.today(),
        )
        return {
            "found": True,
            "customer_id": customer.id,
            "inactive_days": assessment.inactive_days,
            "frequency_count": assessment.frequency_count,
            "has_insufficient_history": assessment.has_insufficient_history,
            "churn_probability": assessment.churn_probability,
            "churn_risk_level": assessment.churn_risk_level,
            "action_recommendation": assessment.action_recommendation,
            "reasoning": assessment.reasoning,
            "consent_channel_eligible": assessment.consent_channel_eligible,
            "eligible_channel": assessment.eligible_channel,
        }
    finally:
        db.close()


@tool_registry.register(
    name="list_retention_assessments",
    description="List real, persisted retention assessments for the tenant, optionally filtered by risk level.",
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "risk_level": {"type": "string", "description": "low | medium | high | critical"},
        },
        "required": ["tenant_id"],
    },
    category="retention_agent",
)
def list_retention_assessments(tenant_id: int, risk_level: Optional[str] = None) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        rows = retention_service.list_assessments(db, tenant_id=tenant_id, risk_level=risk_level, limit=20)
        return {
            "count": len(rows),
            "assessments": [
                {
                    "id": r.id, "customer_id": r.customer_id, "churn_risk_level": r.churn_risk_level,
                    "action_recommendation": r.action_recommendation, "inactive_days": r.inactive_days,
                    "evaluation_date": r.evaluation_date.isoformat(),
                }
                for r in rows
            ],
        }
    finally:
        db.close()
