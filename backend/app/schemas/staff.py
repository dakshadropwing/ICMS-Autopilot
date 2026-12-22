"""Pydantic schemas for Administration & Tools Prompt 2: Staff Management & Staff Agent."""
import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class StaffCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(..., min_length=1, max_length=200)
    email: EmailStr
    phone: Optional[str] = Field(default=None, max_length=50)
    address: Optional[str] = Field(default=None, max_length=500)
    employee_code: Optional[str] = Field(default=None, max_length=50)
    department: Optional[str] = Field(default=None, max_length=80)
    designation: Optional[str] = Field(default=None, max_length=100)
    role: str = Field(..., min_length=1, max_length=64)
    reporting_manager_id: Optional[int] = None
    hub_id: Optional[int] = None
    joining_date: Optional[datetime.datetime] = None
    employment_type: Literal["full_time", "part_time", "contract", "intern"] = "full_time"
    profile_image_url: Optional[str] = Field(default=None, max_length=500)
    identification_ref: Optional[str] = Field(default=None, max_length=120)
    emergency_contact_name: Optional[str] = Field(default=None, max_length=120)
    emergency_contact_phone: Optional[str] = Field(default=None, max_length=50)
    password: Optional[str] = Field(default=None, max_length=128)
    send_invite: bool = True

    @field_validator("full_name")
    @classmethod
    def _clean_full_name(cls, v: str) -> str:
        val = (v or "").strip()
        if not val:
            raise ValueError("Full name is required")
        return val


class StaffUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: Optional[str] = Field(default=None, max_length=200)
    email: Optional[EmailStr] = None
    phone: Optional[str] = Field(default=None, max_length=50)
    address: Optional[str] = Field(default=None, max_length=500)
    employee_code: Optional[str] = Field(default=None, max_length=50)
    department: Optional[str] = Field(default=None, max_length=80)
    designation: Optional[str] = Field(default=None, max_length=100)
    role: Optional[str] = Field(default=None, max_length=64)
    reporting_manager_id: Optional[int] = None
    hub_id: Optional[int] = None
    joining_date: Optional[datetime.datetime] = None
    employment_type: Optional[Literal["full_time", "part_time", "contract", "intern"]] = None
    employment_status: Optional[
        Literal["active", "inactive", "pending_onboarding", "suspended", "archived"]
    ] = None
    profile_image_url: Optional[str] = Field(default=None, max_length=500)
    identification_ref: Optional[str] = Field(default=None, max_length=120)
    emergency_contact_name: Optional[str] = Field(default=None, max_length=120)
    emergency_contact_phone: Optional[str] = Field(default=None, max_length=50)
    is_active: Optional[bool] = None
    is_on_duty: Optional[bool] = None
    deactivation_resolution: Optional[str] = None
    reassign_to_executive_id: Optional[int] = None
    reason: Optional[str] = Field(default=None, max_length=500)


class StaffLifecycleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: Literal["activate", "deactivate", "suspend", "reinstate", "archive", "delete"]
    reason: Optional[str] = Field(default=None, max_length=500)
    deactivation_resolution: Optional[str] = None
    reassign_to_executive_id: Optional[int] = None


class StaffAgentMessageRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: str = Field(..., min_length=1, max_length=2000)
    session_id: Optional[str] = Field(default=None, max_length=120)


class StaffAgentConfirmRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    confirmation_token: str = Field(..., min_length=16, max_length=512)
    deactivation_resolution: Optional[str] = None
    reassign_to_executive_id: Optional[int] = None
    reason: Optional[str] = Field(default=None, max_length=500)
