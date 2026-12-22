"""Strict Pydantic schemas for the Operations & Logistics AI Agent (Phase 2)."""
import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator


OpsLogisticsIntentType = Literal[
    "staff_booking",
    "fleet_status",
    "executive_activate",
    "executive_deactivate",
    "day_end_report",
    "day_end_history",
    "close_day_end_report",
    "ops_logistics",
    "unknown",
]


class OpsPartyExtract(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    country: Optional[str] = None

    @field_validator("*", mode="before")
    @classmethod
    def _strip_empty(cls, v: Any) -> Any:
        if isinstance(v, str):
            s = v.strip()
            return s if s else None
        return v


class OpsBookingIntentPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    customer_id: Optional[int] = Field(default=None, gt=0)
    customer_query: Optional[str] = Field(default=None, min_length=1, max_length=200)
    sender: OpsPartyExtract
    receiver: OpsPartyExtract
    weight_kg: float = Field(..., gt=0, le=30.0)
    package_description: str = Field(..., min_length=1, max_length=500)
    category: str = "parcel"
    payment_mode: Literal["prepaid_online", "cash_on_pickup", "approved_credit"] = "prepaid_online"
    carrier_preference: Optional[str] = None
    auto_assign_pickup: bool = True

    @field_validator("payment_mode", mode="before")
    @classmethod
    def _normalize_payment_mode(cls, v: Any) -> Any:
        if v is None:
            return "prepaid_online"
        s = str(v).strip().lower()
        aliases = {
            "cash": "cash_on_pickup",
            "cod": "cash_on_pickup",
            "pay_on_pickup": "cash_on_pickup",
            "credit": "approved_credit",
            "monthly_credit": "approved_credit",
            "prepaid": "prepaid_online",
            "online": "prepaid_online",
        }
        return aliases.get(s, s)


class OpsExecutiveIntentPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    executive_id: Optional[int] = Field(default=None, gt=0)
    executive_query: Optional[str] = Field(default=None, min_length=1, max_length=200)
    hub_id: Optional[int] = Field(default=None, gt=0)
    action: Literal["activate", "deactivate"]
    resolution: Optional[Literal["unassign", "reassign", "keep_manual"]] = None
    reassign_to_executive_id: Optional[int] = Field(default=None, gt=0)
    reassign_to_query: Optional[str] = Field(default=None, min_length=1, max_length=200)
    reason: Optional[str] = Field(default=None, max_length=500)


class OpsDayEndIntentPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    report_date: Optional[str] = None
    action: Literal["read", "history", "close"] = "read"
    confirm_closure: bool = False
    notes: Optional[str] = Field(default=None, max_length=500)

    @field_validator("report_date")
    @classmethod
    def _validate_report_date(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        s = v.strip().lower()
        if not s:
            return None
        if s in ("today", "yesterday"):
            return s
        datetime.date.fromisoformat(s)
        return s


class OpsLogisticsExtraction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    intent: OpsLogisticsIntentType = "unknown"
    confirmation_intent: Optional[Literal["confirm", "cancel"]] = None

    # Staff-assisted booking extraction
    customer_query: Optional[str] = None
    sender: Optional[OpsPartyExtract] = None
    receiver: Optional[OpsPartyExtract] = None
    weight_kg: Optional[float] = Field(default=None, gt=0, le=30.0)
    package_description: Optional[str] = None
    category: Optional[str] = None
    payment_mode: Optional[str] = None
    carrier_preference: Optional[str] = None
    auto_assign_pickup: Optional[bool] = None

    # Fleet / executive extraction
    executive_query: Optional[str] = None
    executive_action: Optional[Literal["activate", "deactivate"]] = None
    hub_id: Optional[int] = Field(default=None, gt=0)
    filter_active: Optional[bool] = None
    filter_on_duty: Optional[bool] = None
    deactivation_resolution: Optional[Literal["unassign", "reassign", "keep_manual"]] = None
    reassign_to_query: Optional[str] = None
    reason: Optional[str] = None

    # Day-end extraction
    report_date: Optional[str] = None
    include_history: Optional[bool] = None
    notes: Optional[str] = None

    follow_up_question: Optional[str] = None

    @field_validator("intent", mode="before")
    @classmethod
    def _normalize_intent(cls, v: Any) -> Any:
        if isinstance(v, str):
            low = v.strip().lower()
            aliases = {
                "ops_booking": "staff_booking",
                "list_executives": "fleet_status",
                "toggle_executive": "executive_deactivate",
                "close_day_end": "close_day_end_report",
                "help": "ops_logistics",
                "unclear": "unknown",
            }
            return aliases.get(low, low)
        return v

    @field_validator("payment_mode")
    @classmethod
    def _validate_extracted_payment_mode(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        s = v.strip().lower()
        if not s:
            return None
        aliases = {
            "cash": "cash_on_pickup",
            "cod": "cash_on_pickup",
            "pay_on_pickup": "cash_on_pickup",
            "cash_on_pickup": "cash_on_pickup",
            "credit": "approved_credit",
            "monthly_credit": "approved_credit",
            "approved_credit": "approved_credit",
            "prepaid": "prepaid_online",
            "online": "prepaid_online",
            "prepaid_online": "prepaid_online",
        }
        if s not in aliases:
            raise ValueError(f"Unsupported payment_mode '{v}'.")
        return aliases[s]

    @field_validator("report_date")
    @classmethod
    def _validate_extracted_date(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        s = v.strip().lower()
        if not s:
            return None
        if s in ("today", "yesterday"):
            return s
        datetime.date.fromisoformat(s)
        return s


# ── Typed Preview Schemas ───────────────────────────────────────────────────

class BookingPreviewOut(BaseModel):
    type: Literal["ops_booking"] = "ops_booking"
    customer: Dict[str, Any]
    sender: Dict[str, Any]
    receiver: Dict[str, Any]
    weight_kg: float
    chargeable_weight_kg: float
    package_description: Optional[str] = None
    payment_mode: str
    quote: Dict[str, Any]
    available_options: List[Dict[str, Any]] = Field(default_factory=list)
    auto_assign_pickup: bool = True
    quote_expires_at: str


class ExecutiveStatusPreviewOut(BaseModel):
    type: Literal["toggle_executive"] = "toggle_executive"
    executive: Dict[str, Any]
    requested_is_active: bool
    requested_is_on_duty: bool
    open_pickups_count: int = 0
    open_pickups: List[Dict[str, Any]] = Field(default_factory=list)
    requires_impact_resolution: bool = False
    resolution: Optional[str] = None
    reassign_to_executive_id: Optional[int] = None
    impact_warning: Optional[str] = None


class DayEndReportPreviewOut(BaseModel):
    type: Literal["day_end_report"] = "day_end_report"
    report: Dict[str, Any]
    health_score: int
    flags: List[str] = Field(default_factory=list)
    blockers: List[Dict[str, Any]] = Field(default_factory=list)
    history: List[Dict[str, Any]] = Field(default_factory=list)


class EODClosurePreviewOut(BaseModel):
    type: Literal["close_day_end"] = "close_day_end"
    date: str
    is_closed: bool = False
    health_score: int
    flags: List[str] = Field(default_factory=list)
    blockers: List[Dict[str, Any]] = Field(default_factory=list)
    report: Dict[str, Any]


# ── HTTP Request / Response Schemas ─────────────────────────────────────────

class OpsLogisticsMessageIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: str = Field(..., min_length=1, max_length=4000)
    session_id: Optional[str] = Field(default=None, max_length=128)
    idempotency_key: Optional[str] = Field(default=None, max_length=128)


class OpsLogisticsConfirmIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    confirmation_token: str = Field(..., min_length=16, max_length=256)
    idempotency_key: Optional[str] = Field(default=None, max_length=128)


class OpsLogisticsMessageOut(BaseModel):
    session_id: str
    status: str  # ok | needs_more_info | needs_confirmation | action_taken | cancelled | invalid_input | unavailable | forbidden
    intent: str
    reply: str
    pending_confirmation: bool = False
    confirmation_token: Optional[str] = None
    confirmation_expires_at: Optional[str] = None
    preview: Optional[Dict[str, Any]] = None
    action_result: Optional[Dict[str, Any]] = None
    draft_summary: Optional[Dict[str, Any]] = None
    missing_fields: List[str] = Field(default_factory=list)


class OpsLogisticsOverviewOut(BaseModel):
    tenant_id: int
    unassigned_pickup_count: int = 0
    active_executive_count: int = 0
    inactive_executive_count: int = 0
    on_duty_executive_count: int = 0
    day_end_date: str
    day_end_is_closed: bool = False
    eod_health_score: int = 100
    eod_flags_count: int = 0


class OpsLogisticsCapabilitiesOut(BaseModel):
    role: str
    tenant_id: int
    agent_name: str = "Operations & Logistics Agent"
    allowed_actions: List[str] = Field(default_factory=list)
    booking_enabled: bool = False
    fleet_enabled: bool = False
    day_end_enabled: bool = False
    eod_closure_enabled: bool = False


class OpsLogisticsConversationItemOut(BaseModel):
    session_id: str
    title: str
    last_message_at: str
    message_count: int
    last_intent: Optional[str] = None
    last_preview: Optional[str] = None
    pending_confirmation: bool = False


class OpsLogisticsConversationMessageOut(BaseModel):
    role: str
    content: str
    created_at: Optional[str] = None
    tool_calls: Optional[Any] = None


class OpsLogisticsConversationDetailOut(BaseModel):
    session_id: str
    last_intent: Optional[str] = None
    pending_confirmation: bool = False
    messages: List[OpsLogisticsConversationMessageOut] = Field(default_factory=list)
