"""Customer Retention — admin workspace REST schemas."""
import datetime
from typing import Optional

from pydantic import BaseModel, Field


class RetentionAssessmentOut(BaseModel):
    id: int
    tenant_id: int
    customer_id: int
    rule_id: str
    evaluation_date: datetime.date
    inactive_days: int
    frequency_count: int
    monetary_total_inr: float
    avg_order_interval_days: Optional[float] = None
    has_insufficient_history: bool
    churn_probability: Optional[float] = None
    churn_risk_level: Optional[str] = None
    action_recommendation: str
    winback_discount_code: Optional[str] = None
    retention_message_draft: Optional[str] = None
    reasoning: str
    consent_channel_eligible: bool
    eligible_channel: Optional[str] = None
    is_notable_change: bool
    last_notified_at: Optional[datetime.datetime] = None
    created_at: Optional[datetime.datetime] = None
    updated_at: Optional[datetime.datetime] = None

    model_config = {"from_attributes": True}


class RetentionSettingsOut(BaseModel):
    tenant_id: int
    inactivity_threshold_days: int
    is_override: bool


class RetentionSettingsIn(BaseModel):
    inactivity_threshold_days: int = Field(..., ge=1, le=3650)


class RetentionScanResultOut(BaseModel):
    tenant_id: int
    assessed: int
    notable: int
    insufficient_history: int
