from pydantic import BaseModel, EmailStr, field_validator, model_validator
from typing import Optional
import datetime


class UserOut(BaseModel):
    id: int
    email: EmailStr
    full_name: Optional[str] = None
    phone: Optional[str] = None
    role: str
    is_active: bool
    is_on_duty: Optional[bool] = True
    is_verified: bool
    tracking_alerts: Optional[bool] = True
    hub_id: Optional[int] = None
    hub_name: Optional[str] = None
    hub_code: Optional[str] = None
    vehicle_type: Optional[str] = None
    vehicle_number: Optional[str] = None
    licence_number: Optional[str] = None
    emergency_contact_name: Optional[str] = None
    emergency_contact_phone: Optional[str] = None
    current_lat: Optional[float] = None
    current_lng: Optional[float] = None
    mfa_enabled: Optional[bool] = False
    address: Optional[str] = None

    # Staff Management metadata
    employee_code: Optional[str] = None
    department: Optional[str] = None
    designation: Optional[str] = None
    employment_type: Optional[str] = None
    employment_status: Optional[str] = None
    joining_date: Optional[datetime.datetime] = None
    reporting_manager_id: Optional[int] = None
    reporting_manager_name: Optional[str] = None
    profile_image_url: Optional[str] = None
    identification_ref: Optional[str] = None
    archived_at: Optional[datetime.datetime] = None
    suspended_reason: Optional[str] = None
    last_active_at: Optional[datetime.datetime] = None
    updated_at: Optional[datetime.datetime] = None

    # B2B Credit facility
    credit_limit: Optional[float] = 0.0
    credit_used: Optional[float] = 0.0
    credit_balance: Optional[float] = None
    credit_expiry: Optional[datetime.datetime] = None
    is_credit_approved: Optional[bool] = False

    created_at: datetime.datetime

    @model_validator(mode="after")
    def _compute_credit_balance(self):
        if self.credit_balance is None:
            self.credit_balance = max(0.0, round((self.credit_limit or 0.0) - (self.credit_used or 0.0), 2))
        return self

    model_config = {"from_attributes": True}


class StaffCreate(BaseModel):
    email: EmailStr
    password: str
    full_name: str
    phone: Optional[str] = None
    role: str  # admin, pickup_executive, superadmin
    hub_id: Optional[int] = None
    is_on_duty: Optional[bool] = True
    current_lat: Optional[float] = None
    current_lng: Optional[float] = None
    credit_limit: Optional[float] = 0.0
    credit_expiry: Optional[datetime.datetime] = None
    is_credit_approved: Optional[bool] = False

    @field_validator("full_name")
    @classmethod
    def _full_name_required(cls, v: str) -> str:
        v = (v or "").strip()
        if not v:
            raise ValueError("Full name is required")
        return v


class StaffUpdate(BaseModel):
    email: Optional[EmailStr] = None
    password: Optional[str] = None
    full_name: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[str] = None
    is_active: Optional[bool] = None
    is_on_duty: Optional[bool] = None
    hub_id: Optional[int] = None
    current_lat: Optional[float] = None
    current_lng: Optional[float] = None
    credit_limit: Optional[float] = None
    credit_used: Optional[float] = None
    credit_expiry: Optional[datetime.datetime] = None
    is_credit_approved: Optional[bool] = None
    deactivation_resolution: Optional[str] = None
    reassign_to_executive_id: Optional[int] = None



class AddressCreate(BaseModel):
    label: Optional[str] = None
    full_name: str
    phone: Optional[str] = None
    address_line1: str
    city: str
    state: Optional[str] = None
    pincode: Optional[str] = None
    country: str = "India"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    is_default: bool = False
    address_type: Optional[str] = "sender"  # 'sender' | 'receiver'


class AddressUpdate(BaseModel):
    label: Optional[str] = None
    full_name: Optional[str] = None
    phone: Optional[str] = None
    address_line1: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    country: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    is_default: Optional[bool] = None
    address_type: Optional[str] = None


class AddressOut(AddressCreate):
    id: int
    user_id: int

    model_config = {"from_attributes": True}
