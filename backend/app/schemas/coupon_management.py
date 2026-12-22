"""Pydantic schemas for Administration & Tools Prompt 4: Promo Coupons & Generation Agent."""
import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field


class PromoCampaignCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: Optional[str] = Field(default=None, max_length=40)
    campaign_name: Optional[str] = Field(default=None, max_length=160)
    description: Optional[str] = Field(default=None, max_length=500)
    discount_type: Literal["percentage", "fixed"] = "percentage"
    discount_value: float = Field(..., gt=0)
    max_discount_amount: Optional[float] = Field(default=None, ge=0)
    min_order_amount: float = Field(default=0.0, ge=0)
    eligible_for: Optional[str] = Field(default=None, max_length=200)
    customer_eligibility_type: Literal["all", "new_customer", "existing_customer"] = "all"
    applicable_service: Optional[str] = Field(default="all", max_length=80)
    applicable_shipment_type: Optional[str] = Field(default="all", max_length=80)
    origin_restriction: Optional[str] = Field(default=None, max_length=160)
    destination_restriction: Optional[str] = Field(default=None, max_length=160)
    valid_from: Optional[datetime.datetime] = None
    valid_until: Optional[datetime.datetime] = None
    valid_days: int = Field(default=30, ge=1, le=365)
    max_uses: Optional[int] = Field(default=None, ge=1)
    max_uses_per_user: Optional[int] = Field(default=None, ge=1)
    campaign_budget: Optional[float] = Field(default=None, gt=0)
    currency: str = Field(default="INR", max_length=10)
    is_active: bool = True
    save_as_draft: bool = False
    approval_code: Optional[str] = Field(default=None, max_length=64)


class PromoCampaignUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    campaign_name: Optional[str] = Field(default=None, max_length=160)
    description: Optional[str] = Field(default=None, max_length=500)
    min_order_amount: Optional[float] = Field(default=None, ge=0)
    max_discount_amount: Optional[float] = Field(default=None, ge=0)
    eligible_for: Optional[str] = Field(default=None, max_length=200)
    customer_eligibility_type: Optional[Literal["all", "new_customer", "existing_customer"]] = None
    applicable_service: Optional[str] = Field(default=None, max_length=80)
    applicable_shipment_type: Optional[str] = Field(default=None, max_length=80)
    origin_restriction: Optional[str] = Field(default=None, max_length=160)
    destination_restriction: Optional[str] = Field(default=None, max_length=160)
    valid_from: Optional[datetime.datetime] = None
    valid_until: Optional[datetime.datetime] = None
    max_uses: Optional[int] = Field(default=None, ge=1)
    max_uses_per_user: Optional[int] = Field(default=None, ge=1)
    campaign_budget: Optional[float] = Field(default=None, gt=0)
    reason: Optional[str] = Field(default=None, max_length=500)


class PromoLifecycleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: Literal[
        "submit_for_approval",
        "approve",
        "activate",
        "deactivate",
        "extend_expiry",
        "update_limits",
        "archive",
    ]
    valid_until: Optional[datetime.datetime] = None
    max_uses: Optional[int] = Field(default=None, ge=1)
    max_uses_per_user: Optional[int] = Field(default=None, ge=1)
    campaign_budget: Optional[float] = Field(default=None, gt=0)
    reason: Optional[str] = Field(default=None, max_length=500)


class PromoRedemptionValidateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(..., min_length=1, max_length=40)
    order_amount: float = Field(..., gt=0)
    customer_id: Optional[int] = None
    shipment_id: Optional[int] = None
    customer_category: Optional[str] = None
    service_type: Optional[str] = None
    shipment_type: Optional[str] = None
    origin: Optional[str] = None
    destination: Optional[str] = None
    commit_redemption: bool = False


class PromoAgentMessageRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: str = Field(..., min_length=1, max_length=2000)
    session_id: Optional[str] = Field(default=None, max_length=120)


class PromoAgentConfirmRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    confirmation_token: str = Field(..., min_length=16, max_length=512)
