"""Pydantic schemas for Administration & Tools Prompt 5: Support Helpdesk & AI Agent."""
import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field


class HelpdeskTicketCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    customer_id: Optional[int] = None
    guest_name: Optional[str] = Field(default=None, max_length=150)
    guest_email: Optional[str] = Field(default=None, max_length=180)
    guest_phone: Optional[str] = Field(default=None, max_length=64)
    subject: str = Field(..., min_length=2, max_length=255)
    message: str = Field(..., min_length=2, max_length=5000)
    category: str = Field(default="general", max_length=64)
    subcategory: Optional[str] = Field(default=None, max_length=80)
    priority: Literal["low", "normal", "high", "critical"] = "normal"
    shipment_id: Optional[int] = None
    invoice_id: Optional[int] = None
    payment_id: Optional[int] = None
    preferred_contact_method: Literal["email", "phone", "in_app", "whatsapp"] = "email"
    assigned_department: Optional[str] = Field(default=None, max_length=80)
    assigned_to_id: Optional[int] = None
    source: str = Field(default="admin_helpdesk", max_length=64)
    initial_status: Literal["new", "open"] = "new"


class HelpdeskTicketUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    priority: Optional[Literal["low", "normal", "high", "critical"]] = None
    category: Optional[str] = Field(default=None, max_length=64)
    subcategory: Optional[str] = Field(default=None, max_length=80)
    assigned_department: Optional[str] = Field(default=None, max_length=80)
    sla_deadline: Optional[datetime.datetime] = None
    reason: Optional[str] = Field(default=None, max_length=500)


class HelpdeskStatusRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal[
        "new",
        "open",
        "assigned",
        "in_progress",
        "waiting_customer",
        "waiting_internal",
        "waiting_vendor",
        "escalated",
        "resolved",
        "closed",
    ]
    resolution_summary: Optional[str] = Field(default=None, max_length=2000)
    reason: Optional[str] = Field(default=None, max_length=500)


class HelpdeskAssignRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    agent_id: int = Field(..., gt=0)
    department: Optional[str] = Field(default=None, max_length=80)
    reason: Optional[str] = Field(default=None, max_length=500)


class HelpdeskEscalateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str = Field(..., min_length=3, max_length=1000)
    target_level: Optional[int] = Field(default=None, ge=1, le=5)
    department: Optional[str] = Field(default=None, max_length=80)
    assign_to_id: Optional[int] = None


class HelpdeskReplyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: str = Field(..., min_length=1, max_length=5000)
    is_internal_note: bool = False
    set_status: Optional[
        Literal[
            "in_progress",
            "waiting_customer",
            "waiting_internal",
            "resolved",
            "closed",
        ]
    ] = None


class SLAPolicyUpsertRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category: str = Field(..., min_length=2, max_length=64)
    priority: Literal["low", "normal", "high", "critical"] = "normal"
    first_response_hours: float = Field(..., gt=0, le=720)
    resolution_hours: float = Field(..., gt=0, le=720)
    default_department: str = Field(default="Customer Support", min_length=2, max_length=80)
    is_active: bool = True


class HelpdeskAgentMessageRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: str = Field(..., min_length=1, max_length=2000)
    ticket_id: Optional[int] = None
    session_id: Optional[str] = Field(default=None, max_length=120)


class HelpdeskAgentConfirmRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    confirmation_token: str = Field(..., min_length=16, max_length=512)
