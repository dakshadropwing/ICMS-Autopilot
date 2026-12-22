"""Strict Pydantic schemas for the section-scoped Sales & CRM AI Agents."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator

SalesCrmSection = Literal["pipeline", "leads", "quotations", "quotations_verify", "customers", "analytics"]

PIPELINE_STAGES = (
    "New",
    "Contacted",
    "Qualified",
    "Proposal Required",
    "Requirement Identified",
    "Quotation Sent",
    "Negotiation",
    "Won",
    "Converted",
    "Lost",
)


def _clean_opt(v: Any) -> Any:
    if isinstance(v, str):
        s = v.strip()
        return s if s else None
    return v


class SalesCrmAgentMessageIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    section: SalesCrmSection
    message: str = Field(..., min_length=1, max_length=2000)
    session_id: Optional[str] = Field(default=None, max_length=128)
    context_id: Optional[int] = Field(default=None, gt=0)
    period: Optional[Literal["7d", "30d", "90d", "all"]] = "30d"
    idempotency_key: Optional[str] = Field(default=None, max_length=128)


class SalesCrmAgentConfirmIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    confirmation_token: str = Field(..., min_length=8, max_length=512)
    section: Optional[SalesCrmSection] = None
    idempotency_key: Optional[str] = Field(default=None, max_length=128)


class SalesCrmExtraction(BaseModel):
    """Structured LLM extraction constrained to the caller's section."""

    model_config = ConfigDict(extra="forbid")

    intent: str = "unknown"
    lead_reference: Optional[str] = None
    new_stage: Optional[str] = None
    assignee_reference: Optional[str] = None
    full_name: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    company_name: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    origin_country: Optional[str] = None
    business_type: Optional[str] = None
    preferred_service: Optional[str] = None
    priority: Optional[str] = None
    shipment_frequency: Optional[str] = None
    preferred_destination_countries: Optional[str] = None
    expected_monthly_shipments: Optional[int] = Field(default=None, ge=0, le=100000)
    estimated_monthly_value: Optional[float] = Field(default=None, ge=0)
    source: Optional[str] = None
    notes: Optional[str] = None
    followup_title: Optional[str] = None
    followup_type: Optional[str] = None
    due_days: Optional[int] = Field(default=1, ge=0, le=90)
    quote_reference: Optional[str] = None
    destination_country: Optional[str] = None
    actual_weight: Optional[float] = Field(default=None, gt=0, le=2000)
    length: Optional[float] = Field(default=None, gt=0, le=500)
    width: Optional[float] = Field(default=None, gt=0, le=500)
    height: Optional[float] = Field(default=None, gt=0, le=500)
    courier_name: Optional[str] = None
    discount_amount: Optional[float] = Field(default=None, ge=0)
    commercial_terms: Optional[str] = None
    valid_days: Optional[int] = Field(default=None, ge=1, le=90)
    create_as_draft: Optional[bool] = None
    handling_cost: Optional[float] = Field(default=None, ge=0)
    warehousing_cost: Optional[float] = Field(default=None, ge=0)
    packaging_cost: Optional[float] = Field(default=None, ge=0)
    labour_operational_cost: Optional[float] = Field(default=None, ge=0)
    additional_services_cost: Optional[float] = Field(default=None, ge=0)
    actual_vendor_cost: Optional[float] = Field(default=None, ge=0)
    override_reason: Optional[str] = None
    decision: Optional[str] = None
    customer_reference: Optional[str] = None
    industry: Optional[str] = None
    billing_info: Optional[str] = None
    business_requirements: Optional[str] = None
    customer_preferences: Optional[str] = None
    customer_status: Optional[str] = None
    activity_type: Optional[str] = None
    filter_flag: Optional[str] = None
    credit_limit: Optional[float] = Field(default=None, ge=0)
    is_credit_approved: Optional[bool] = None
    is_active: Optional[bool] = None
    period: Optional[Literal["7d", "30d", "90d", "all"]] = None
    stuck_days: Optional[int] = Field(default=7, ge=1, le=180)
    search_query: Optional[str] = None
    follow_up_question: Optional[str] = None

    @field_validator(
        "lead_reference",
        "new_stage",
        "assignee_reference",
        "full_name",
        "phone",
        "email",
        "company_name",
        "address",
        "city",
        "origin_country",
        "business_type",
        "preferred_service",
        "priority",
        "shipment_frequency",
        "preferred_destination_countries",
        "source",
        "notes",
        "followup_title",
        "followup_type",
        "quote_reference",
        "destination_country",
        "courier_name",
        "commercial_terms",
        "override_reason",
        "decision",
        "customer_reference",
        "industry",
        "billing_info",
        "business_requirements",
        "customer_preferences",
        "customer_status",
        "activity_type",
        "filter_flag",
        "search_query",
        "follow_up_question",
        mode="before",
    )
    @classmethod
    def _clean_strings(cls, v: Any) -> Any:
        return _clean_opt(v)


class SalesCrmAgentOut(BaseModel):
    reply: str
    session_id: str
    section: SalesCrmSection
    intent: str
    status: Literal[
        "ok",
        "needs_more_info",
        "needs_confirmation",
        "action_taken",
        "invalid_input",
        "unavailable",
        "forbidden",
    ]
    missing_fields: List[str] = Field(default_factory=list)
    pending_confirmation: bool = False
    confirmation_token: Optional[str] = None
    confirmation_expires_at: Optional[str] = None
    preview: Optional[Dict[str, Any]] = None
    action_result: Optional[Dict[str, Any]] = None


class SalesCrmOverviewOut(BaseModel):
    section: SalesCrmSection
    tenant_id: int
    metrics: Dict[str, Any]
    highlights: List[str]
