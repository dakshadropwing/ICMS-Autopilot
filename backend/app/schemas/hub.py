from pydantic import BaseModel
from typing import List, Optional
import datetime

from app.schemas.user import UserOut
from app.schemas.shipment import ShipmentAdminOut


class HubOut(BaseModel):
    id: int
    tenant_id: int
    name: str
    code: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    phone: Optional[str] = None
    is_active: bool
    created_at: Optional[datetime.datetime] = None
    updated_at: Optional[datetime.datetime] = None
    staff_count: Optional[int] = None

    model_config = {"from_attributes": True}


class HubDetailOut(HubOut):
    staff: List[UserOut] = []
    shipments: List[ShipmentAdminOut] = []


class HubCreate(BaseModel):
    name: str
    code: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    phone: Optional[str] = None


class HubUpdate(BaseModel):
    name: Optional[str] = None
    code: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    phone: Optional[str] = None
    is_active: Optional[bool] = None


class HubStaffAssign(BaseModel):
    user_id: int


class HubStaffCreate(BaseModel):
    email: str
    password: str
    full_name: Optional[str] = None
    phone: Optional[str] = None
    role: str
