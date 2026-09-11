from pydantic import BaseModel, field_validator
from typing import Optional, List, Any, Union

from app.schemas.pricing import BoxDim
from enum import Enum
import datetime
import json


class ShipmentStatus(str, Enum):
    # Full 18-status lifecycle
    payment_pending = "payment_pending"
    booked = "booked"
    pickup_assigned = "pickup_assigned"
    picked_up = "picked_up"
    received_hub = "received_hub"
    weight_verified = "weight_verified"
    awb_generated = "awb_generated"
    vendor_allocated = "vendor_allocated"
    manifested = "manifested"
    dispatched = "dispatched"
    in_transit = "in_transit"
    arrived_destination = "arrived_destination"
    customs_cleared = "customs_cleared"
    out_for_delivery = "out_for_delivery"
    delivered = "delivered"
    ndr = "ndr"
    return_to_origin = "return_to_origin"
    on_hold = "on_hold"
    cancelled = "cancelled"

    # Backward compatibility aliases
    pending = "pending"
    confirmed = "confirmed"
    assigned = "assigned"
    returned = "returned"

    @classmethod
    def _missing_(cls, value: object):
        # Support camelCase inputs like 'pickupAssigned' or 'outForDelivery'
        if isinstance(value, str):
            if value == "assigned":
                return cls.pickup_assigned
            if value == "returned":
                return cls.return_to_origin
            normalized = "".join(["_" + c.lower() if c.isupper() else c.lower() for c in value]).lstrip("_")
            for member in cls:
                if member.value == normalized or member.name == normalized:
                    return member
        return None


class TrackingEventOut(BaseModel):
    id: int
    status: str
    title: Optional[str] = None
    source: Optional[str] = "System"
    location: Optional[str] = None
    description: Optional[str] = None
    timestamp: datetime.datetime

    model_config = {"from_attributes": True}


class TrackingEventCreate(BaseModel):
    status: str
    title: Optional[str] = None
    source: Optional[str] = "System"
    location: Optional[str] = None
    description: Optional[str] = None


class StatusUpdate(BaseModel):
    status: ShipmentStatus
    title: Optional[str] = None
    description: Optional[str] = None
    location: Optional[str] = None
    source: Optional[str] = "Operations"


class AWBUpdate(BaseModel):
    # Omit to have the server allocate one.
    awb_number: Optional[str] = None
    courier_name: Optional[str] = None


class ShipmentCreate(BaseModel):
    # Sender info
    sender_name: str
    sender_phone: Optional[str] = None
    sender_email: Optional[str] = None
    sender_address: Optional[str] = None
    sender_pincode: Optional[str] = None
    sender_city: Optional[str] = None
    sender_state: Optional[str] = None
    sender_lat: Optional[float] = None
    sender_lng: Optional[float] = None

    # Receiver info
    receiver_name: str
    receiver_phone: Optional[str] = None
    receiver_email: Optional[str] = None
    receiver_address: Optional[str] = None
    receiver_city: Optional[str] = None
    receiver_state: Optional[str] = None
    receiver_pincode: Optional[str] = None
    receiver_country: str
    receiver_lat: Optional[float] = None
    receiver_lng: Optional[float] = None

    # Package details
    actual_weight: float
    length: Optional[float] = None
    width: Optional[float] = None
    height: Optional[float] = None
    category: Optional[str] = None
    description: Optional[str] = None
    item_description: Optional[str] = None
    declared_value: Optional[float] = None
    special_instructions: Optional[str] = None
    insurance: bool = False
    insurance_value: Optional[float] = None
    boxes_detail: Optional[str] = None
    # Typed multi-box input; folded into boxes_detail on save and
    # used by the pricing engine for per-box volumetric weight.
    boxes: Optional[List[BoxDim]] = None

    # Courier choice.
    # The client picks WHICH courier it wants; it does not get to say what that
    # costs. base_price / fuel_surcharge / gst / total_price / estimated_days
    # were previously accepted here and written to the database verbatim, so a
    # customer could book any shipment at any price, including zero. They are
    # now computed server-side by pricing_service and are not accepted as input.
    courier_name: Optional[str] = None
    service_name: Optional[str] = None
    pickup_date: Optional[str] = None
    pickup_slot: Optional[str] = None

    # Optional promo code, validated and consumed server-side.
    coupon_code: Optional[str] = None

    # Payment.
    # payment_status is NOT accepted from the client — it was settable to
    # "paid" at booking time. It is owned by the payment flow.
    payment_mode: Optional[str] = "prepaid_online"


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
    sender_lat: Optional[float] = None
    sender_lng: Optional[float] = None

    receiver_name: str
    receiver_phone: Optional[str] = None
    receiver_email: Optional[str] = None
    receiver_address: Optional[str] = None
    receiver_city: Optional[str] = None
    receiver_state: Optional[str] = None
    receiver_pincode: Optional[str] = None
    receiver_country: str
    receiver_lat: Optional[float] = None
    receiver_lng: Optional[float] = None

    actual_weight: float
    length: Optional[float] = None
    width: Optional[float] = None
    height: Optional[float] = None
    volumetric_weight: Optional[float] = None
    chargeable_weight: Optional[float] = None
    category: Optional[str] = None
    description: Optional[str] = None
    item_description: Optional[str] = None
    declared_value: Optional[float] = None
    special_instructions: Optional[str] = None
    insurance: Optional[bool] = None
    insurance_value: Optional[float] = None
    boxes_detail: Optional[str] = None

    courier_name: Optional[str] = None
    service_name: Optional[str] = None
    base_price: Optional[float] = None
    fuel_surcharge: Optional[float] = None
    remote_area_surcharge: Optional[float] = 0.0
    medicine_surcharge: Optional[float] = 0.0
    electronics_surcharge: Optional[float] = 0.0
    is_remote_area: Optional[bool] = False
    wallet_amount_used: Optional[float] = 0.0
    gst: Optional[float] = None
    total_price: Optional[float] = None
    estimated_days: Optional[str] = None
    currency: str = "INR"
    invoice_number: Optional[str] = None
    estimated_delivery_date: Optional[datetime.date] = None
    coupon_code: Optional[str] = None
    discount_amount: Optional[float] = None

    # Operational Weight Verification & Photos
    verified_scale_weight: Optional[float] = None
    weight_mismatch_pct: Optional[float] = None
    scale_photo_url: Optional[str] = None
    package_photo_url: Optional[str] = None

    # Booked vs Measured weights
    booked_chargeable_weight: Optional[float] = None
    measured_actual_weight: Optional[float] = None
    measured_chargeable_weight: Optional[float] = None
    measured_at: Optional[datetime.datetime] = None

    status: str
    awb_number: Optional[str] = None
    carrier_awb: Optional[str] = None
    pickup_date: Optional[str] = None
    pickup_slot: Optional[str] = None
    payment_mode: Optional[str] = "prepaid_online"
    payment_status: Optional[str] = "pending"
    payment_id: Optional[str] = None
    payment_reference: Optional[str] = None
    razorpay_order_id: Optional[str] = None

    # Pickup Authorization & WhatsApp Status
    is_pickup_otp_verified: Optional[bool] = False
    pickup_verified_at: Optional[datetime.datetime] = None
    whatsapp_pickup_status: Optional[str] = "NOT_CONFIGURED"
    whatsapp_pickup_msg_id: Optional[str] = None

    created_at: datetime.datetime
    updated_at: datetime.datetime

    tracking_events: List[TrackingEventOut] = []

    model_config = {"from_attributes": True}


class ShipmentAdminOut(ShipmentOut):
    user_email: Optional[str] = None
    assigned_rider_id: Optional[int] = None
    assigned_at: Optional[datetime.datetime] = None
    assigned_rider_name: Optional[str] = None


class BoxDimensionIn(BaseModel):
    length: float
    width: float
    height: float
    actual_weight: float


class ShipmentMeasurementIn(BaseModel):
    actual_weight: float
    volumetric_weight: Optional[float] = None
    chargeable_weight: Optional[float] = None
    boxes: Optional[List[BoxDimensionIn]] = None
    measured_at: Optional[datetime.datetime] = None
    notes: Optional[str] = None


class RiderAssignmentIn(BaseModel):
    rider_id: int
    pickup_date: Optional[datetime.date] = None
    slot: Optional[str] = None


class DeliveryOtpIssueOut(BaseModel):
    booking_number: str
    otp: str
    expires_at: Optional[datetime.datetime] = None


class DeliveryOtpVerifyIn(BaseModel):
    otp: str

