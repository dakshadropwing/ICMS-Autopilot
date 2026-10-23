from pydantic import BaseModel, Field, field_validator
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
    dispatch_mode: str = "automated"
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
    dispatch_mode: Optional[str] = "automated"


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
    dispatch_mode: Optional[str] = None
    is_active: Optional[bool] = None


class HubRiderAssignIn(BaseModel):
    shipment_id: Optional[int] = None
    booking_number: Optional[str] = None
    rider_id: Optional[int] = None
    user_id: Optional[int] = None


class HubAutoDispatchOut(BaseModel):
    hub_id: int
    hub_name: str
    total_evaluated: int = 0
    assigned_count: int = 0
    pending_count: int = 0
    assigned_shipments: List[ShipmentAdminOut] = []


class HubStaffAssign(BaseModel):
    user_id: int


class HubBulkStaffAssign(BaseModel):
    user_ids: List[int]


class HubBulkStaffUnassign(BaseModel):
    user_ids: List[int]


class HubStaffCreate(BaseModel):
    email: str
    password: str
    full_name: str
    phone: Optional[str] = None
    role: str

    @field_validator("full_name")
    @classmethod
    def _full_name_required(cls, v: str) -> str:
        v = (v or "").strip()
        if not v:
            raise ValueError("Full name is required")
        return v


class HubShipmentAssign(BaseModel):
    shipment_id: Optional[int] = None
    booking_number: Optional[str] = None


class HubBulkShipmentAssign(BaseModel):
    shipment_ids: Optional[List[int]] = None
    booking_numbers: Optional[List[str]] = None


class HubMergeRequest(BaseModel):
    target_hub_id: int


class HubHandoverIn(BaseModel):
    shipment_id: Optional[int] = None
    booking_number: Optional[str] = None
    verified_scale_weight: float
    handover_photo_url: Optional[str] = None
    package_photo_url: Optional[str] = None
    seal_number: Optional[str] = None
    hub_notes: Optional[str] = None
    verify_pickup_photos: Optional[bool] = True
    discrepancy_action: Optional[str] = None
    discrepancy_reason: Optional[str] = None


class HubDispatchIn(BaseModel):
    shipment_ids: List[int]
    dispatch_type: str = "3pl_carrier"  # "3pl_carrier" | "inter_hub" | "last_mile"
    carrier_name: Optional[str] = None
    carrier_awb: Optional[str] = None
    destination_hub_id: Optional[int] = None
    driver_id: Optional[int] = None
    manifest_no: Optional[str] = None
    vehicle_no: Optional[str] = None
    dispatch_notes: Optional[str] = None


class HubDispatchOut(BaseModel):
    success: bool
    dispatched_count: int
    message: str
    manifest_no: Optional[str] = None
    shipments: List[ShipmentAdminOut] = []

