import datetime
import re
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

# Same rule the website uses, so the two sides agree on what a valid address is.
_EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")

# The "highest volume band" that marks an enquiry as a priority for sales.
PRIORITY_VOLUME = "Over 50,000 shipments a month"

LeadStatus = Literal["new", "contacted", "qualified", "demo_scheduled", "closed_won", "closed_lost"]


class LeadPayload(BaseModel):
    """The `lead` object sent by the ShippySoft website. Unknown fields are ignored."""

    model_config = ConfigDict(extra="ignore")

    intent: Literal["demo", "quote", "contact", "waitlist"]
    fullName: str = Field(min_length=1, max_length=120)
    email: str = Field(max_length=200)
    company: str = Field(min_length=1, max_length=160)
    jobTitle: str = Field(default="", max_length=120)
    website: str = Field(default="", max_length=200)
    country: str = Field(default="", max_length=100)
    volume: str = Field(default="", max_length=50)
    improve: str = Field(default="", max_length=3000)
    contactMethod: str = Field(default="", max_length=20)
    phone: str = Field(default="", max_length=40)
    consent: Literal[True]

    @field_validator("email")
    @classmethod
    def _valid_email(cls, v: str) -> str:
        v = v.strip().lower()
        if not _EMAIL_RE.match(v):
            raise ValueError("Enter an email address like name@company.com")
        return v

    @model_validator(mode="after")
    def _detail_required_except_waitlist(self):
        """A waitlist sign-up only needs who and how to reach them. Every other enquiry also
        needs the country and what the sender wants to improve."""
        if self.intent != "waitlist" and (not self.country.strip() or not self.improve.strip()):
            raise ValueError("country and improve are required for demo, quote and contact enquiries")
        return self


class LeadEnvelope(BaseModel):
    """The full webhook body."""

    model_config = ConfigDict(extra="ignore")

    source: Literal["shippysoft-website"]
    submittedAt: datetime.datetime
    lead: LeadPayload


class LeadReceivedOut(BaseModel):
    status: Literal["received"] = "received"
    lead_id: str
    received_at: datetime.datetime


class MarketingLeadOut(BaseModel):
    id: str
    source: str
    intent: str
    full_name: str
    email: str
    company: str
    job_title: Optional[str] = None
    website: Optional[str] = None
    country: str
    volume_tier: Optional[str] = None
    improvement_notes: str
    contact_method: Optional[str] = None
    phone: Optional[str] = None
    consent_given: bool
    status: str
    is_priority: bool
    submitted_at: Optional[datetime.datetime] = None
    created_at: datetime.datetime

    model_config = ConfigDict(from_attributes=True)


class LeadStatusPatch(BaseModel):
    status: LeadStatus
