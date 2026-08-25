from pydantic import BaseModel, EmailStr
from typing import Optional
import datetime


class UserOut(BaseModel):
    id: int
    email: EmailStr
    full_name: Optional[str] = None
    phone: Optional[str] = None
    role: str
    is_active: bool
    is_verified: bool
    created_at: datetime.datetime

    model_config = {"from_attributes": True}


class StaffCreate(BaseModel):
    email: EmailStr
    password: str
    full_name: Optional[str] = None
    phone: Optional[str] = None
    role: str  # operations, finance, crm, pickup_executive, driver, vendor, superadmin


class StaffUpdate(BaseModel):
    full_name: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[str] = None
    is_active: Optional[bool] = None


class AddressCreate(BaseModel):
    label: Optional[str] = None
    full_name: str
    phone: Optional[str] = None
    address_line1: str
    city: str
    state: Optional[str] = None
    pincode: Optional[str] = None
    country: str = "India"
    is_default: bool = False


class AddressOut(AddressCreate):
    id: int
    user_id: int

    model_config = {"from_attributes": True}
