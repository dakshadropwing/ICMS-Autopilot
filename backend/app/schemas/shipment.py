from pydantic import BaseModel
from typing import Optional, List
from enum import Enum
import datetime


class ShipmentStatus(str, Enum):
    pending = "pending"
    confirmed = "confirmed"
    picked_up = "picked_up"
    in_transit = "in_transit"
    out_for_delivery = "out_for_delivery"
    delivered = "delivered"
    cancelled = "cancelled"


class TrackingEventOut(BaseModel):
    id: int
    status: str
    location: Optional[str] = None
    description: Optional[str] = None
    timestamp: datetime.datetime

    model_config = {"from_attributes": True}


class TrackingEventCreate(BaseModel):
    status: str
    location: Optional[str] = None
    description: Optional[str] = None


class StatusUpdate(BaseModel):
    status: ShipmentStatus


class AWBUpdate(BaseModel):
    awb_number: str
    courier_name: Optional[str] = None


class ShipmentCreate(BaseModel):
    # Sender
    sender_name: str
    sender_phone: Optional[str] = None
    sender_email: Optional[str] = None
    sender_address: Optional[str] = None
    sender_pincode: Optional[str] = None
    sender_city: Optional[str] = None
    sender_state: Optional[str] = None

    # Receiver
    receiver_name: str
    receiver_phone: Optional[str] = None
    receiver_address: Optional[str] = None
    receiver_city: Optional[str] = None
    receiver_country: str

    # Package
    actual_weight: float
    length: Optional[float] = None
    width: Optional[float] = None
    height: Optional[float] = None
    category: Optional[str] = None
    description: Optional[str] = None
    special_instructions: Optional[str] = None
    insurance: bool = False
    insurance_value: Optional[float] = None

    # Courier choice
    courier_name: Optional[str] = None
    service_name: Optional[str] = None
    base_price: Optional[float] = None
    fuel_surcharge: Optional[float] = None
    gst: Optional[float] = None
    total_price: Optional[float] = None
    estimated_days: Optional[str] = None
    pickup_date: Optional[str] = None
    pickup_slot: Optional[str] = None


class ShipmentOut(BaseModel):
    id: int
    booking_number: str
    customer_id: int

    sender_name: str
    sender_phone: Optional[str] = None
    sender_email: Optional[str] = None
    sender_address: Optional[str] = None
    sender_pincode: Optional[str] = None
    sender_city: Optional[str] = None
    sender_state: Optional[str] = None

    receiver_name: str
    receiver_phone: Optional[str] = None
    receiver_address: Optional[str] = None
    receiver_city: Optional[str] = None
    receiver_country: str

    actual_weight: float
    length: Optional[float] = None
    width: Optional[float] = None
    height: Optional[float] = None
    volumetric_weight: Optional[float] = None
    chargeable_weight: Optional[float] = None
    category: Optional[str] = None
    description: Optional[str] = None
    special_instructions: Optional[str] = None
    insurance: Optional[bool] = None
    insurance_value: Optional[float] = None

    courier_name: Optional[str] = None
    service_name: Optional[str] = None
    base_price: Optional[float] = None
    fuel_surcharge: Optional[float] = None
    gst: Optional[float] = None
    total_price: Optional[float] = None
    estimated_days: Optional[str] = None
    currency: str = "INR"

    status: str
    awb_number: Optional[str] = None
    pickup_date: Optional[str] = None
    pickup_slot: Optional[str] = None
    payment_status: Optional[str] = "pending"
    payment_id: Optional[str] = None
    razorpay_order_id: Optional[str] = None

    created_at: datetime.datetime
    updated_at: datetime.datetime

    tracking_events: List[TrackingEventOut] = []

    model_config = {"from_attributes": True}


class ShipmentAdminOut(ShipmentOut):
    user_email: Optional[str] = None
