from pydantic import BaseModel, Field, field_validator, field_serializer, model_validator
from typing import Optional, List, Any, Union, Dict

from app.schemas.pricing import BoxDim
from app.schemas.common import reject_domestic_destination
from enum import Enum
import datetime
import json

# Conservative floor weight used to price a booking when the customer
# doesn't know the real weight/dimensions yet (weight_pending=True). Real
# couriers' minimum billable weight is commonly 0.5-1kg for parcels; 1kg
# keeps the advance estimate on the safe side of under-charging without
# being punitive, and it's what actually gets run through the real pricing
# engine — not a flat arbitrary fee — so the advance still scales with
# destination/category/courier like a normal quote would.
MINIMUM_ESTIMATE_WEIGHT_KG = 1.0


class ShipmentStatus(str, Enum):
    # Full 18-status lifecycle
    payment_pending = "payment_pending"
    booked = "booked"
    pickup_assigned = "pickup_assigned"
    picked_up = "picked_up"
    hub_received = "hub_received"
    weight_verified = "weight_verified"
    docs_verified = "docs_verified"
    awb_assigned = "awb_assigned"
    carrier_handed_over = "carrier_handed_over"
    in_transit = "in_transit"
    customs_cleared = "customs_cleared"
    out_for_delivery = "out_for_delivery"
    delivered = "delivered"
    undelivered_attempted = "undelivered_attempted"
    rto_initiated = "rto_initiated"
    returned = "returned"
    cancelled = "cancelled"
    held_customs = "held_customs"

    # Backward-compatible aliases accepted on write
    pickupAssigned = "pickup_assigned"
    outForDelivery = "out_for_delivery"
    assigned = "pickup_assigned"
    in_review = "docs_verified"
    received_hub = "hub_received"
    awb_generated = "awb_assigned"
    vendor_allocated = "carrier_handed_over"
    customs_in_transit = "in_transit"
    exception = "held_customs"
    return_to_origin = "returned"

    @classmethod
    def _missing_(cls, value):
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
    # Only filled in by POST /shipments/{id}/tracking: where the shipment's own
    # lifecycle status ended up, and why it did not follow the milestone if not.
    shipment_status: Optional[str] = None
    status_advanced: Optional[bool] = None
    status_note: Optional[str] = None

    @field_serializer("timestamp", check_fields=False)
    def serialize_timestamp(self, dt: Optional[datetime.datetime], _info):
        if dt is None:
            return None
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        return dt.isoformat()

    model_config = {"from_attributes": True}


class TrackingEventCreate(BaseModel):
    status: str
    title: Optional[str] = None
    source: Optional[str] = "System"
    location: Optional[str] = None
    description: Optional[str] = None


class TrackingEventUpdate(BaseModel):
    status: Optional[str] = None
    title: Optional[str] = None
    location: Optional[str] = None
    description: Optional[str] = None
    timestamp: Optional[datetime.datetime] = None


class StatusUpdate(BaseModel):
    status: ShipmentStatus
    title: Optional[str] = None
    description: Optional[str] = None
    location: Optional[str] = None
    source: Optional[str] = "Operations"

    @field_validator("status", mode="before")
    @classmethod
    def normalize_status(cls, v):
        if isinstance(v, str):
            mapping = {
                "received_hub": "hub_received",
                "awb_generated": "awb_assigned",
                "vendor_allocated": "carrier_handed_over",
                "dispatched": "carrier_handed_over",
                "manifested": "carrier_handed_over",
                "customs_in_transit": "in_transit",
                "exception": "held_customs",
                "in_review": "docs_verified",
                "assigned": "pickup_assigned",
                "pickupAssigned": "pickup_assigned",
                "outForDelivery": "out_for_delivery",
            }
            return mapping.get(v, v)
        return v


class AWBUpdate(BaseModel):
    # Omit to have the server allocate one.
    awb_number: Optional[str] = None
    courier_name: Optional[str] = None


class CarrierAssignmentIn(BaseModel):
    carrier_code: str
    courier_name: Optional[str] = None
    service_name: Optional[str] = None


_PLACEHOLDER_FRAGMENTS = [
    "to be filled", "admin/ops", "ops entry", "pending ops", "address details pending",
    "0000000000", "+0000", "consignee@example", "example.com",
]

def _is_placeholder(value: str) -> bool:
    v = (value or "").lower().strip()
    return any(frag in v for frag in _PLACEHOLDER_FRAGMENTS)


class AddressLockUpdate(BaseModel):
    address_type: str = Field(..., description="'sender', 'receiver', or 'both'")
    locked: bool


class ReceiverAddressUpdate(BaseModel):
    receiver_name: str
    receiver_phone: Optional[str] = None
    receiver_email: Optional[str] = None
    receiver_address: str
    receiver_city: str
    receiver_state: Optional[str] = None
    receiver_pincode: Optional[str] = None
    receiver_country: Optional[str] = None
    receiver_address_locked: Optional[bool] = None

    @model_validator(mode="before")
    @classmethod
    def _reject_placeholder_values(cls, data: Any) -> Any:
        if isinstance(data, dict):
            for field in ("receiver_name", "receiver_address", "receiver_city"):
                val = data.get(field, "")
                if _is_placeholder(str(val)):
                    raise ValueError(
                        f"'{field}' contains placeholder text. Please enter the actual recipient details."
                    )
            phone = data.get("receiver_phone", "") or ""
            if phone and _is_placeholder(phone):
                raise ValueError("Receiver phone number looks like a placeholder. Please enter the real phone number.")
        return data


class SenderAddressUpdate(BaseModel):
    sender_name: str
    sender_phone: Optional[str] = None
    sender_email: Optional[str] = None
    sender_address: str
    sender_city: str
    sender_state: Optional[str] = None
    sender_pincode: Optional[str] = None
    sender_address_locked: Optional[bool] = None

    @model_validator(mode="before")
    @classmethod
    def _reject_placeholder_values(cls, data: Any) -> Any:
        if isinstance(data, dict):
            for field in ("sender_name", "sender_address", "sender_city"):
                val = data.get(field, "")
                if _is_placeholder(str(val)):
                    raise ValueError(
                        f"'{field}' contains placeholder text. Please enter the actual sender details."
                    )
        return data


class ShipmentCreate(BaseModel):
    customer_id: Optional[int] = None
    # Sender info
    sender_name: Optional[str] = None
    sender_phone: Optional[str] = None
    sender_email: Optional[str] = None
    sender_address: Optional[str] = None
    sender_pincode: Optional[str] = None
    sender_city: Optional[str] = None
    sender_state: Optional[str] = None
    sender_lat: Optional[float] = None
    sender_lng: Optional[float] = None
    sender_address_pending: Optional[bool] = False

    # Receiver info
    receiver_name: Optional[str] = None
    receiver_phone: Optional[str] = None
    receiver_email: Optional[str] = None
    receiver_address: Optional[str] = None
    receiver_city: Optional[str] = None
    receiver_state: Optional[str] = None
    receiver_pincode: Optional[str] = None
    receiver_country: str
    receiver_lat: Optional[float] = None
    receiver_lng: Optional[float] = None
    receiver_address_pending: Optional[bool] = False

    # Package details
    # Optional (not float-required) because weight_pending lets the customer
    # skip it entirely — the model_validator below fills a conservative
    # estimate weight so pricing can still run.
    actual_weight: Optional[float] = None
    weight_pending: Optional[bool] = False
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
    service_tier: Optional[str] = None
    carrier_code: Optional[str] = None
    pickup_date: Optional[str] = None
    pickup_slot: Optional[str] = None

    # Optional promo code, validated and consumed server-side.
    coupon_code: Optional[str] = None

    # Payment.
    # payment_status is NOT accepted from the client — it was settable to
    # "paid" at booking time. It is owned by the payment flow.
    payment_mode: Optional[str] = "prepaid_online"

    @model_validator(mode="before")
    @classmethod
    def _normalize_payload(cls, data: Any) -> Any:
        if isinstance(data, dict):
            # Normalize weight
            if "actual_weight" not in data and "weight_kg" in data:
                data["actual_weight"] = data["weight_kg"]
            # weight_pending (customer doesn't know exact weight/dimensions yet):
            # fall back to a conservative estimate so the real pricing engine
            # still has something to price against. Shipment.actual_weight is
            # NOT NULL at the DB layer, so this must always leave a real value
            # behind, mirroring how receiver/sender pending default their fields.
            if data.get("weight_pending") or not data.get("actual_weight"):
                if not data.get("actual_weight") or float(data.get("actual_weight") or 0) <= 0:
                    data["actual_weight"] = MINIMUM_ESTIMATE_WEIGHT_KG
                    data["weight_pending"] = True
            # Normalize country
            if "receiver_country" not in data:
                data["receiver_country"] = data.get("destination_country") or data.get("delivery_country")
            # Normalize postal codes
            if "receiver_pincode" not in data:
                data["receiver_pincode"] = data.get("destination_postal_code") or data.get("delivery_postal_code")
            if "sender_pincode" not in data and "pickup_pincode" in data:
                data["sender_pincode"] = data["pickup_pincode"]
            # Normalize addresses
            if "sender_address" not in data and "pickup_address" in data:
                data["sender_address"] = data["pickup_address"]
            if "sender_city" not in data and "pickup_city" in data:
                data["sender_city"] = data["pickup_city"]
            if "sender_state" not in data and "pickup_state" in data:
                data["sender_state"] = data["pickup_state"]
            if "receiver_address" not in data and "delivery_address" in data:
                data["receiver_address"] = data["delivery_address"]
            if "receiver_city" not in data and "delivery_city" in data:
                data["receiver_city"] = data["delivery_city"]
            if "receiver_state" not in data and "delivery_state" in data:
                data["receiver_state"] = data["delivery_state"]
            # Normalize courier/service names
            if "courier_name" not in data and "courier_partner" in data:
                data["courier_name"] = data["courier_partner"]
            if "service_name" not in data and "service_tier" in data:
                data["service_name"] = data["service_tier"]
            # Normalize payment mode
            if "payment_mode" not in data and "payment_method" in data:
                pm = str(data["payment_method"]).upper()
                data["payment_mode"] = "cash_on_pickup" if pm == "CASH" else "prepaid_online"
            # Normalize dimensions
            if "length" not in data and "length_cm" in data:
                data["length"] = data["length_cm"]
            if "width" not in data and "width_cm" in data:
                data["width"] = data["width_cm"]
            if "height" not in data and "height_cm" in data:
                data["height"] = data["height_cm"]
            if "category" not in data and "package_type" in data:
                data["category"] = data["package_type"]
            # "Add address later" marks the side as pending and leaves its
            # columns EMPTY. We deliberately do NOT write placeholder strings
            # ("Pending Ops Confirmation", "To Be Confirmed / Pending Ops Entry")
            # into the address fields: that is fabricated data which reads as a
            # real address downstream — it would print on labels and invoices,
            # be handed to carriers, and cannot be distinguished from a genuine
            # value. The boolean flag is the signal; NULL is the value.
            # `receiver_name` / `sender_name` stay required (they are who we
            # deliver to / collect from, not part of the address).
            if data.get("receiver_address_pending"):
                data["receiver_address_pending"] = True
            if data.get("sender_address_pending"):
                data["sender_address_pending"] = True
        return data

    @field_validator("receiver_country")
    @classmethod
    def _receiver_must_be_abroad(cls, v: str) -> str:
        reject_domestic_destination(v)
        return v

    @field_validator("actual_weight")
    @classmethod
    def _weight_within_limit(cls, v: Optional[float]) -> Optional[float]:
        if v is not None and v > 30:
            raise ValueError(
                "Maximum booking weight is 30 kg. "
                "For heavier shipments, please contact our enterprise desk."
            )
        return v


class ShipmentOut(BaseModel):
    id: int
    booking_number: str
    customer_id: int
    tenant_id: Optional[int] = None

    sender_name: str
    sender_phone: Optional[str] = None
    sender_email: Optional[str] = None
    sender_address: Optional[str] = None
    sender_pincode: Optional[str] = None
    sender_city: Optional[str] = None
    sender_state: Optional[str] = None
    sender_lat: Optional[float] = None
    sender_lng: Optional[float] = None
    sender_address_pending: Optional[bool] = False
    sender_address_locked: Optional[bool] = False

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
    receiver_address_pending: Optional[bool] = False
    receiver_address_locked: Optional[bool] = False

    actual_weight: float
    weight_pending: Optional[bool] = False
    length: Optional[float] = None
    width: Optional[float] = None
    height: Optional[float] = None
    volumetric_weight: Optional[float] = None
    chargeable_weight: Optional[float] = None
    category: Optional[str] = None
    description: Optional[str] = None
    item_description: Optional[str] = None
    declared_value: Optional[float] = None
    customer_product_value: Optional[float] = None
    special_instructions: Optional[str] = None
    insurance: Optional[bool] = None
    insurance_value: Optional[float] = None
    boxes_detail: Optional[str] = None

    courier_name: Optional[str] = None
    service_name: Optional[str] = None
    service_tier: Optional[str] = None
    carrier_code: Optional[str] = None
    recommended_carrier_code: Optional[str] = None
    recommended_courier_name: Optional[str] = None
    carrier_assignment_status: Optional[str] = None
    base_price: Optional[float] = None
    fuel_surcharge: Optional[float] = None
    remote_area_surcharge: Optional[float] = 0.0
    medicine_surcharge: Optional[float] = 0.0
    electronics_surcharge: Optional[float] = 0.0
    is_remote_area: Optional[bool] = False
    wallet_amount_used: Optional[float] = 0.0
    gst: Optional[float] = None
    total_price: Optional[float] = None
    advance_amount: Optional[float] = None
    balance_due: Optional[float] = 0.0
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
    pickup_notes: Optional[str] = None
    package_photo_url: Optional[str] = None
    handover_photo_url: Optional[str] = None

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
    has_kyc: bool = False
    assignment_pending_reason: Optional[str] = None
    is_address_pending: bool = False
    is_kyc_completed: bool = False
    is_payment_pending: bool = False
    can_advance_status: bool = True
    advancement_block_reasons: List[str] = []

    @field_serializer("created_at", "updated_at", "pickup_verified_at", check_fields=False)
    def serialize_shipment_dt(self, dt: Optional[datetime.datetime], _info):
        if dt is None:
            return None
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        return dt.isoformat()

    model_config = {"from_attributes": True}


class ShipmentAdminOut(ShipmentOut):
    user_email: Optional[str] = None
    assigned_rider_id: Optional[int] = None
    assigned_at: Optional[datetime.datetime] = None
    assigned_rider_name: Optional[str] = None
    assignment_pending_reason: Optional[str] = None
    has_kyc: bool = False

    @field_serializer("assigned_at", check_fields=False)
    def serialize_assigned_dt(self, dt: Optional[datetime.datetime], _info):
        if dt is None:
            return None
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        return dt.isoformat()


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


class BatchLabelsIn(BaseModel):
    shipment_ids: List[int]


class BulkImportItemOut(BaseModel):
    row: int
    id: Optional[int] = None
    booking_number: Optional[str] = None
    awb_number: Optional[str] = None
    receiver_name: Optional[str] = None
    receiver_country: Optional[str] = None
    actual_weight: Optional[float] = None
    total_price: Optional[float] = None
    courier_name: Optional[str] = None
    status: Optional[str] = None


class BulkImportErrorOut(BaseModel):
    row: int
    error: str
    data: Optional[Dict[str, Any]] = None


class BulkImportSummaryOut(BaseModel):
    total_rows: int
    success_count: int
    error_count: int
    created_shipments: List[BulkImportItemOut]
    errors: List[BulkImportErrorOut]


