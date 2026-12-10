"""Customer Retention — real inactivity computation, persisted assessment,
and the daily scan the production scheduler runs.

Reuses the existing, untouched `app.ai.agents.retention_agent.RetentionAgent`
classifier and the existing `calculate_rfm_metrics` RFM utility — never a
second scoring implementation. `avg_order_interval_days` is computed here
directly from real `Shipment.created_at` timestamps (the classifier needs it
and `calculate_rfm_metrics` doesn't produce it), and is left `None` —
honestly, not defaulted — whenever fewer than two real shipments exist,
since there is no genuine interval to average yet. A customer with
`has_insufficient_history=True` gets `action_recommendation="insufficient_evidence"`
and no churn probability is persisted for them: never a value invented from
missing data.

CSAT history always passes as an empty list to the classifier — no CSAT/
feedback model exists anywhere in this codebase (confirmed by inspection),
so that signal is never fabricated, exactly like `system_errors`/
`failed_automations` in the QA/Exception Agent and the Marketing Agent's
score_marketing_lead tool.

Consent is checked here only to ANNOTATE an assessment with whether the
customer currently has a channel they could be reached on — informational,
never a send decision. The real, authoritative, fail-closed consent check
happens again, independently, immediately before any actual send inside
`app.services.marketing_campaign_service.send_campaign_batch` — this module
never sends anything itself.
"""
import datetime
import logging
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.retention import DEFAULT_INACTIVITY_THRESHOLD_DAYS, RetentionAssessment, RetentionSettings
from app.models.shipment import Shipment
from app.models.user import User
from app.services import audit_service, marketing_consent_service

# app.ai.agents.retention_agent is imported lazily inside assess_customer
# (not at module level): it imports app.ai.tools.communication_tools, which
# triggers app/ai/tools/__init__.py, which registers
# app.ai.tools.retention_tools, which imports THIS module at module level —
# an eager import here would be a circular import (the same shape as
# marketing_segment_service.py's lazy calculate_rfm_metrics import).

logger = logging.getLogger("icms.retention")

RETENTION_RULE_ID = "WF-11-RETENTION-REACTIVATION"

RETENTION_STAFF_ROLES = ("superadmin", "admin", "marketing", "crm")
# Changing the detection threshold is a more sensitive, tenant-wide config
# action than viewing assessments — narrower than RETENTION_STAFF_ROLES.
RETENTION_SETTINGS_ROLES = ("superadmin", "admin")

_RE_NOTIFICATION_COOLDOWN_DAYS = 14


class RetentionServiceError(Exception):
    def __init__(self, message: str, code: str = "error"):
        super().__init__(message)
        self.message = message
        self.code = code


def get_inactivity_threshold_days(db: Session, tenant_id: int) -> int:
    row = db.query(RetentionSettings).filter(RetentionSettings.tenant_id == tenant_id).first()
    if row is not None and row.inactivity_threshold_days:
        return row.inactivity_threshold_days
    return DEFAULT_INACTIVITY_THRESHOLD_DAYS


def set_inactivity_threshold_days(db: Session, *, tenant_id: int, days: int, actor: Any) -> RetentionSettings:
    if actor.role not in RETENTION_SETTINGS_ROLES:
        raise RetentionServiceError("Not authorized to change the retention threshold.", code="forbidden")
    if days < 1:
        raise RetentionServiceError("Threshold must be at least 1 day.", code="invalid_input")

    row = db.query(RetentionSettings).filter(RetentionSettings.tenant_id == tenant_id).first()
    old_value = row.inactivity_threshold_days if row else None
    if row is None:
        row = RetentionSettings(tenant_id=tenant_id)
        db.add(row)
    row.inactivity_threshold_days = days
    row.updated_by_id = getattr(actor, "id", None)

    audit_service.record(
        db, action="retention_settings.updated", actor=actor,
        entity_type="retention_settings", entity_id=tenant_id,
        old_value={"inactivity_threshold_days": old_value},
        new_value={"inactivity_threshold_days": days},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(row)
    return row


def _real_rfm_and_interval(db: Session, customer_id: int) -> Dict[str, Any]:
    from app.ai.tools.customer_tools import calculate_rfm_metrics

    rfm = calculate_rfm_metrics(customer_id, db=db)
    data = rfm.data or {}
    shipments = (
        db.query(Shipment)
        .filter(Shipment.customer_id == customer_id, Shipment.created_at.isnot(None))
        .order_by(Shipment.created_at.asc())
        .all()
    )
    frequency = len(shipments)
    avg_interval = None
    if frequency >= 2:
        dates = [s.created_at for s in shipments]
        span_days = (dates[-1] - dates[0]).total_seconds() / 86400.0
        avg_interval = span_days / (frequency - 1) if frequency > 1 else None

    return {
        "recency_days": data.get("recency_days", 999),
        "frequency": frequency,
        "monetary_inr": data.get("monetary_inr", 0.0),
        "avg_order_interval_days": avg_interval,
        "has_insufficient_history": frequency < 2,
    }


def _channel_eligibility(db: Session, tenant_id: int, customer: User) -> Dict[str, Any]:
    """Informational only — see module docstring."""
    for channel, identifier in (("whatsapp", customer.phone), ("email", customer.email)):
        if identifier and marketing_consent_service.check_consent(
            db, tenant_id=tenant_id, channel=channel, identifier=identifier,
        ):
            return {"eligible": True, "channel": channel}
    return {"eligible": False, "channel": None}


def _is_opted_out_everywhere(db: Session, tenant_id: int, customer: User) -> bool:
    """Real, persisted opt-out check feeding the classifier's own
    `opt_out` flag — an EXPLICIT opted_out row on any channel counts;
    the mere absence of consent does not (that's "unreachable", not
    "opted out", and the classifier's `opt_out` flag specifically models
    an explicit withdrawal)."""
    for channel, identifier in (("whatsapp", customer.phone), ("email", customer.email)):
        if not identifier:
            continue
        clean = marketing_consent_service.normalize_identifier(channel, identifier)
        if not clean:
            continue
        row = marketing_consent_service.get_consent(db, tenant_id=tenant_id, channel=channel, identifier=clean)
        if row is not None and row.status == "opted_out":
            return True
    return False


def assess_customer(
    db: Session, *, tenant_id: int, customer: User, evaluation_date: datetime.date,
) -> RetentionAssessment:
    from app.ai.agents.retention_agent import RetentionAgent, RetentionAnalysisInput

    rfm = _real_rfm_and_interval(db, customer.id)
    opted_out = _is_opted_out_everywhere(db, tenant_id, customer)

    if rfm["has_insufficient_history"]:
        inactive_days = rfm["recency_days"]
        reasoning = (
            f"Only {rfm['frequency']} real shipment(s) on file — not enough history to compute a genuine "
            "order interval or a supported churn probability."
        )
        churn_probability = None
        churn_risk_level = None
        action = "insufficient_evidence"
        discount_code = None
        message_draft = None
    else:
        input_data = RetentionAnalysisInput(
            customer_id=customer.id,
            customer_name=customer.full_name or customer.email,
            customer_phone=customer.phone or "",
            customer_email=customer.email or "",
            rfm_data={
                "recency_days": rfm["recency_days"],
                "frequency_count": rfm["frequency"],
                "monetary_total": rfm["monetary_inr"],
                "avg_order_interval_days": rfm["avg_order_interval_days"],
            },
            csat_history=[],  # no CSAT/feedback model exists in this codebase — never fabricated.
            opt_out=opted_out,
        )
        # Note on the untouched classifier's real behavior: when opt_out is
        # True, a high/critical-risk customer falls through to its "no_action"
        # branch (not a "winback_campaign" with a suppressed draft) — the
        # `elif risk_level in (...) and not opt_out` guard simply never
        # matches. That's the real, as-found behavior; this adapter does not
        # paper over or reinterpret it.
        result = RetentionAgent.evaluate_customer_retention(input_data)
        inactive_days = rfm["recency_days"]
        churn_probability = result.churn_probability
        churn_risk_level = result.churn_risk_level
        action = result.action_recommendation
        discount_code = result.winback_discount_code
        message_draft = result.retention_message_draft
        reasoning = result.reasoning

    eligibility = _channel_eligibility(db, tenant_id, customer)

    existing = (
        db.query(RetentionAssessment)
        .filter(
            RetentionAssessment.tenant_id == tenant_id,
            RetentionAssessment.customer_id == customer.id,
            RetentionAssessment.rule_id == RETENTION_RULE_ID,
            RetentionAssessment.evaluation_date == evaluation_date,
        )
        .first()
    )

    # Compare against the most recent PRIOR assessment (any earlier date) to
    # decide whether this is a notable change worth re-surfacing to staff —
    # never spam the same unchanged condition every single day.
    prior = (
        db.query(RetentionAssessment)
        .filter(
            RetentionAssessment.tenant_id == tenant_id,
            RetentionAssessment.customer_id == customer.id,
            RetentionAssessment.rule_id == RETENTION_RULE_ID,
            RetentionAssessment.evaluation_date < evaluation_date,
        )
        .order_by(RetentionAssessment.evaluation_date.desc())
        .first()
    )
    now = datetime.datetime.utcnow()
    if prior is None:
        is_notable = True
        last_notified_at = now
    else:
        changed = (prior.churn_risk_level != churn_risk_level) or (prior.action_recommendation != action)
        cooldown_elapsed = (
            prior.last_notified_at is None
            or (now - prior.last_notified_at).days >= _RE_NOTIFICATION_COOLDOWN_DAYS
        )
        is_notable = changed or cooldown_elapsed
        last_notified_at = now if is_notable else prior.last_notified_at

    if existing is None:
        existing = RetentionAssessment(
            tenant_id=tenant_id, customer_id=customer.id, rule_id=RETENTION_RULE_ID,
            evaluation_date=evaluation_date,
        )
        db.add(existing)

    existing.inactive_days = inactive_days
    existing.frequency_count = rfm["frequency"]
    existing.monetary_total_inr = rfm["monetary_inr"]
    existing.avg_order_interval_days = rfm["avg_order_interval_days"]
    existing.has_insufficient_history = rfm["has_insufficient_history"]
    existing.churn_probability = churn_probability
    existing.churn_risk_level = churn_risk_level
    existing.action_recommendation = action
    existing.winback_discount_code = discount_code
    existing.retention_message_draft = message_draft
    existing.reasoning = reasoning
    existing.consent_channel_eligible = eligibility["eligible"]
    existing.eligible_channel = eligibility["channel"]
    existing.is_notable_change = is_notable
    existing.last_notified_at = last_notified_at

    db.commit()
    db.refresh(existing)
    return existing


def run_daily_retention_scan(
    db: Session, *, tenant_id: int, evaluation_date: Optional[datetime.date] = None, batch_limit: int = 500,
) -> Dict[str, Any]:
    """Tenant-scoped: assesses every real customer in this tenant who has at
    least one real shipment (inactivity presumes PRIOR activity — a
    brand-new lead with zero shipments is an acquisition case, not a
    retention one) and whose recency already exceeds the tenant's
    inactivity threshold."""
    evaluation_date = evaluation_date or datetime.date.today()
    threshold = get_inactivity_threshold_days(db, tenant_id)

    customer_ids = [
        row[0] for row in (
            db.query(Shipment.customer_id)
            .filter(Shipment.tenant_id == tenant_id)
            .distinct()
            .limit(batch_limit)
            .all()
        )
    ]
    assessed = 0
    notable = 0
    insufficient = 0
    for customer_id in customer_ids:
        customer = db.query(User).filter(User.id == customer_id, User.tenant_id == tenant_id).first()
        if customer is None or not customer.is_active:
            continue
        rfm = _real_rfm_and_interval(db, customer_id)
        if not rfm["has_insufficient_history"] and rfm["recency_days"] < threshold:
            continue  # genuinely still active — not inactive by the real threshold
        assessment = assess_customer(db, tenant_id=tenant_id, customer=customer, evaluation_date=evaluation_date)
        assessed += 1
        if assessment.has_insufficient_history:
            insufficient += 1
        if assessment.is_notable_change:
            notable += 1

    return {"tenant_id": tenant_id, "assessed": assessed, "notable": notable, "insufficient_history": insufficient}


def list_assessments(
    db: Session, *, tenant_id: int, risk_level: Optional[str] = None, action: Optional[str] = None,
    notable_only: bool = False, limit: int = 50, offset: int = 0,
) -> List[RetentionAssessment]:
    q = db.query(RetentionAssessment).filter(RetentionAssessment.tenant_id == tenant_id)
    if risk_level:
        q = q.filter(RetentionAssessment.churn_risk_level == risk_level)
    if action:
        q = q.filter(RetentionAssessment.action_recommendation == action)
    if notable_only:
        q = q.filter(RetentionAssessment.is_notable_change.is_(True))
    return q.order_by(RetentionAssessment.evaluation_date.desc(), RetentionAssessment.id.desc()).offset(offset).limit(limit).all()


def get_assessment(db: Session, *, tenant_id: int, assessment_id: int) -> Optional[RetentionAssessment]:
    return (
        db.query(RetentionAssessment)
        .filter(RetentionAssessment.tenant_id == tenant_id, RetentionAssessment.id == assessment_id)
        .first()
    )


def handoff_to_campaign_draft(db: Session, *, tenant_id: int, assessment_id: int, actor: Any) -> "MarketingCampaign":
    """Keeps recommendation and action separate, per the task's explicit
    requirement: this creates an inert campaign DRAFT targeting exactly the
    one flagged customer, through the SAME `marketing_campaign_service` the
    Marketing Agent uses — never a parallel send path. Approving and
    actually sending it still requires the normal, separate, narrower
    `MARKETING_APPROVE_ROLES` authorization and the real, immediate consent
    re-check at send time; this function only ever produces a draft."""
    from app.services import marketing_campaign_service

    assessment = get_assessment(db, tenant_id=tenant_id, assessment_id=assessment_id)
    if assessment is None:
        raise RetentionServiceError(f"Assessment {assessment_id} not found.", code="not_found")
    if not assessment.consent_channel_eligible or not assessment.eligible_channel:
        raise RetentionServiceError(
            "This customer has no channel with current, valid marketing consent on file — cannot hand off to a campaign.",
            code="no_consent",
        )

    channel = assessment.eligible_channel
    body = assessment.retention_message_draft or "Hi {{name}}, we'd love to have you back at UniEx!"
    name = f"retention-{assessment.customer_id}-{assessment.evaluation_date.isoformat()}"
    try:
        return marketing_campaign_service.create_draft(
            db, tenant_id=tenant_id, actor=actor, name=name, channel=channel, body_template=body,
            audience_type="customers", discount_code=assessment.winback_discount_code,
            subject="We miss you at UniEx" if channel == "email" else None,
            customer_ids=[assessment.customer_id],
        )
    except marketing_campaign_service.MarketingCampaignError as e:
        raise RetentionServiceError(e.message, code=e.code)
