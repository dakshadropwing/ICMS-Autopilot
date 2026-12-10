"""Customer retention — persisted, tenant-scoped inactivity assessments and
the authorized per-tenant inactivity-threshold override.

`DEFAULT_INACTIVITY_THRESHOLD_DAYS` preserves the existing declarative
30-day rule exactly as found in
`app/ai/automation/workflows.py::get_standard_workflows`'s
`WF-11-RETENTION-REACTIVATION` rule
(`ConditionRule(field="inactive_days", operator=GREATER_THAN_OR_EQUAL, value=30)`)
— referenced by value rather than by import, because that whole
`app.ai.automation` subsystem is currently unimportable (`ConditionRule`,
`ActionType`, `AutomationEventType`, etc. are referenced throughout it but
never defined in `app.schemas.ai` — confirmed by a direct import attempt,
and already flagged in this repo's own CLAUDE.md as untracked WIP scaffolding
"not yet wired into main.py"). Fixing that whole engine is out of scope here;
preserving its one documented business decision (30 days) is not.

`RetentionAssessment` is the real, queryable record this track's "persist the
assessment" requirement calls for — one row per
(tenant_id, customer_id, rule_id, evaluation_date), enforced by a unique
constraint so a second run on the same day is an update-in-place, never a
duplicate. `is_notable_change` + `last_notified_at` implement the
re-notification policy: staff are only meant to be freshly alerted when a
customer's risk level/recommendation actually changed, or enough time has
passed since the last time they were told — not on every identical daily
re-run of an unchanged condition.
"""
import datetime

from sqlalchemy import Boolean, Column, Date, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import relationship

from app.base_class import Base

DEFAULT_INACTIVITY_THRESHOLD_DAYS = 30


class RetentionSettings(Base):
    """Authorized, per-tenant override of the inactivity threshold. Absence
    of a row (or a null `inactivity_threshold_days`) means the default
    above applies — this table only ever stores an explicit deviation."""

    __tablename__ = "retention_settings"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, unique=True, index=True)
    inactivity_threshold_days = Column(Integer, nullable=True)
    updated_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    updated_by = relationship("User", foreign_keys=[updated_by_id])


class RetentionAssessment(Base):
    __tablename__ = "retention_assessments"
    __table_args__ = (
        UniqueConstraint(
            "tenant_id", "customer_id", "rule_id", "evaluation_date",
            name="uq_retention_assessment_tenant_customer_rule_date",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    customer_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    rule_id = Column(String, nullable=False, default="WF-11-RETENTION-REACTIVATION")
    evaluation_date = Column(Date, nullable=False, index=True)

    # Real signals the existing deterministic model actually used — shown to
    # staff verbatim, never a probability conjured without them.
    inactive_days = Column(Integer, nullable=False)
    frequency_count = Column(Integer, nullable=False)
    monetary_total_inr = Column(Float, nullable=False)
    # Null when fewer than 2 real shipments exist — there is no real interval
    # to average yet. Never defaulted/guessed; see retention_service.py.
    avg_order_interval_days = Column(Float, nullable=True)
    has_insufficient_history = Column(Boolean, nullable=False, default=False)

    churn_probability = Column(Float, nullable=True)
    churn_risk_level = Column(String, nullable=True)  # low | medium | high | critical | None
    action_recommendation = Column(String, nullable=False)  # incl. "insufficient_evidence"
    winback_discount_code = Column(String, nullable=True)
    retention_message_draft = Column(Text, nullable=True)
    reasoning = Column(Text, nullable=False)

    # Real-time, informational only — computed from the persistent consent
    # store at assessment time. Never itself a send decision; re-verified
    # again, independently, immediately before any actual send.
    consent_channel_eligible = Column(Boolean, nullable=False, default=False)
    eligible_channel = Column(String, nullable=True)  # which channel (if any) currently has valid consent

    is_notable_change = Column(Boolean, nullable=False, default=True)
    last_notified_at = Column(DateTime, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    customer = relationship("User", foreign_keys=[customer_id])
