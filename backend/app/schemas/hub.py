from pydantic import BaseModel, Field
from typing import List, Optional
import datetime

from app.schemas.user import UserOut
from app.schemas.shipment import ShipmentAdminOut


class HubStatsOut(BaseModel):
    total_shipments: int = 0
    pickups_today: int = 0
    inwarded_today: int = 0
    delivered_today: int = 0
    in_hub_count: int = 0
    pending_pickups: int = 0
    staff_count: int = 0
    active_staff_count: int = 0
    cash_collected_today: float = 0.0
    cash_pending: float = 0.0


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
    serviceable_pincodes: Optional[str] = None
    daily_capacity: Optional[int] = None
    operating_hours: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    is_active: bool
    created_at: Optional[datetime.datetime] = None
    updated_at: Optional[datetime.datetime] = None
    staff_count: Optional[int] = None

    model_config = {"from_attributes": True}


class HubDetailOut(HubOut):
    staff: List[UserOut] = []
    shipments: List[ShipmentAdminOut] = []
    stats: Optional[HubStatsOut] = None


class HubCreate(BaseModel):
    name: str
    code: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    phone: Optional[str] = None
    serviceable_pincodes: Optional[str] = None
    daily_capacity: Optional[int] = Field(None, ge=0)
    operating_hours: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None


class HubUpdate(BaseModel):
    name: Optional[str] = None
    code: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    phone: Optional[str] = None
    serviceable_pincodes: Optional[str] = None
    daily_capacity: Optional[int] = Field(None, ge=0)
    operating_hours: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    is_active: Optional[bool] = None


class HubStaffAssign(BaseModel):
    user_id: int


class HubBulkStaffAssign(BaseModel):
    user_ids: List[int]


class HubBulkStaffUnassign(BaseModel):
    user_ids: List[int]


class HubStaffCreate(BaseModel):
    email: str
    password: str
    full_name: Optional[str] = None
    phone: Optional[str] = None
    role: str


class HubShipmentAssign(BaseModel):
    shipment_id: Optional[int] = None
    booking_number: Optional[str] = None


class HubBulkShipmentAssign(BaseModel):
    shipment_ids: Optional[List[int]] = None
    booking_numbers: Optional[List[str]] = None


class HubMergeRequest(BaseModel):
    target_hub_id: int
