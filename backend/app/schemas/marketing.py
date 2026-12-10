"""Marketing campaigns & consent — admin workspace REST schemas."""
import datetime
from typing import List, Optional

from pydantic import BaseModel, Field


# --- Consent ---------------------------------------------------------------

class MarketingConsentOut(BaseModel):
    id: int
    tenant_id: int
    channel: str
    identifier: str
    user_id: Optional[int] = None
    lead_id: Optional[int] = None
    status: str
    source: str
    consented_at: Optional[datetime.datetime] = None
    withdrawn_at: Optional[datetime.datetime] = None
    withdrawal_reason: Optional[str] = None
    created_at: Optional[datetime.datetime] = None
    updated_at: Optional[datetime.datetime] = None

    model_config = {"from_attributes": True}


class ConsentOptInIn(BaseModel):
    channel: str = Field(..., description="email | whatsapp")
    # Required for staff acting on someone else's behalf; ignored (and
    # replaced by the caller's own email/phone) for a self-service customer.
    identifier: Optional[str] = None
    lead_id: Optional[int] = None
    reason: Optional[str] = None


class ConsentOptOutIn(BaseModel):
    channel: str = Field(..., description="email | whatsapp")
    identifier: Optional[str] = None
    lead_id: Optional[int] = None
    reason: Optional[str] = None


# --- Campaigns --------------------------------------------------------------

class CampaignCreateIn(BaseModel):
    name: str = Field(..., min_length=1)
    channel: str = Field(..., description="email | whatsapp")
    body_template: str = Field(..., min_length=1)
    audience_type: str = Field("customers", description="customers | leads")
    rfm_segments: Optional[List[str]] = None
    pipeline_stages: Optional[List[str]] = None
    min_lead_score: Optional[int] = None
    subject: Optional[str] = None
    discount_code: Optional[str] = None
    scheduled_at: Optional[datetime.datetime] = None


class CampaignOut(BaseModel):
    id: int
    tenant_id: int
    name: str
    channel: str
    segment_filter: str
    subject: Optional[str] = None
    body_template: str
    discount_code: Optional[str] = None
    status: str
    scheduled_at: Optional[datetime.datetime] = None
    created_by_id: Optional[int] = None
    approved_by_id: Optional[int] = None
    approved_at: Optional[datetime.datetime] = None
    sent_at: Optional[datetime.datetime] = None
    completed_at: Optional[datetime.datetime] = None
    cancelled_at: Optional[datetime.datetime] = None
    total_recipients: int
    created_at: Optional[datetime.datetime] = None
    updated_at: Optional[datetime.datetime] = None

    model_config = {"from_attributes": True}


class CampaignPreviewOut(BaseModel):
    campaign_id: int
    total_candidates: int
    eligible_count: int
    sample: list


class CampaignRecipientOut(BaseModel):
    id: int
    campaign_id: int
    user_id: Optional[int] = None
    lead_id: Optional[int] = None
    identifier: str
    display_name: Optional[str] = None
    status: str
    provider_message_id: Optional[str] = None
    failure_reason: Optional[str] = None
    attempted_at: Optional[datetime.datetime] = None

    model_config = {"from_attributes": True}


class CampaignSendResultOut(BaseModel):
    processed: int
    sent: int
    failed: int
    skipped_consent: int
    remaining: int
    campaign_status: str
