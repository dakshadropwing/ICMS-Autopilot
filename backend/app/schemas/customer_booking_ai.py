"""Typed Pydantic schemas for the Unified Customer AI Booking Session, Quotes, Orders & Tracking."""
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class ValidationIssueOut(BaseModel):
    field: str
    step: int
    message: str
    example: Optional[str] = None


class PackageDetailsData(BaseModel):
    origin_country: Optional[str] = None
    origin_country_code: Optional[str] = None
    origin_city: Optional[str] = None
    origin_state: Optional[str] = None
    origin_pincode: Optional[str] = None
    destination_country: Optional[str] = None
    destination_country_code: Optional[str] = None
    destination_city: Optional[str] = None
    destination_state: Optional[str] = None
    destination_pincode: Optional[str] = None
    category: Optional[str] = None
    actual_weight: Optional[float] = None
    length: Optional[float] = None
    width: Optional[float] = None
    height: Optional[float] = None
    num_packages: int = 1
    item_description: Optional[str] = None
    declared_value: Optional[float] = None
    declared_currency: str = "INR"
    special_instructions: Optional[str] = None
    volumetric_weight: Optional[float] = None
    chargeable_weight: Optional[float] = None


class SenderDetailsData(BaseModel):
    full_name: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    address_line1: Optional[str] = None
    address_line2: Optional[str] = None
    house_no: Optional[str] = None
    street: Optional[str] = None
    locality: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    country: Optional[str] = None
    pincode: Optional[str] = None
    landmark: Optional[str] = None
    lat: Optional[float] = None
    lng: Optional[float] = None
    pickup_date: Optional[str] = None
    pickup_slot: Optional[str] = None


class ReceiverDetailsData(BaseModel):
    full_name: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    address: Optional[str] = None
    house_no: Optional[str] = None
    street: Optional[str] = None
    locality: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    country: Optional[str] = None
    postal_code: Optional[str] = None
    landmark: Optional[str] = None
    lat: Optional[float] = None
    lng: Optional[float] = None


class CustomsComplianceData(BaseModel):
    shipment_purpose: Optional[str] = None  # personal | gift | commercial
    goods_description: Optional[str] = None
    item_quantity: Optional[int] = None
    declared_value: Optional[float] = None
    currency: str = "INR"
    country_of_origin: Optional[str] = None
    hs_code: Optional[str] = None
    compliance_status: Optional[str] = None  # ALLOWED | RESTRICTED | PROHIBITED
    compliance_notes: Optional[str] = None
    declaration_accepted: bool = False


class CustomerCourierOptionOut(BaseModel):
    courier_name: str
    service_name: str
    estimated_days: Optional[str] = None
    freight_and_fuel: float = 0.0
    base_charge: float = 0.0
    fuel_surcharge: float = 0.0
    remote_area_surcharge: float = 0.0
    medicine_surcharge: float = 0.0
    electronics_surcharge: float = 0.0
    gst: float = 0.0
    total_payable: float = 0.0
    currency: str = "INR"
    is_recommended: bool = False
    recommendation_label: Optional[str] = None
    availability_status: str = "Confirmed"


class QuoteStateOut(BaseModel):
    quote_ref: Optional[str] = None
    origin_country: Optional[str] = None
    origin_country_code: Optional[str] = None
    destination_country: Optional[str] = None
    destination_country_code: Optional[str] = None
    route_supported: bool = True
    route_message: Optional[str] = None
    expires_at: Optional[str] = None
    is_expired: bool = False
    is_remote: bool = False
    remote_area_surcharge: float = 0.0
    postal_verification_message: Optional[str] = None
    recommended_courier: Optional[str] = None
    recommended_service: Optional[str] = None
    decision_reference: Optional[str] = None
    selected_courier: Optional[str] = None
    selected_service: Optional[str] = None
    selection_timestamp: Optional[str] = None
    freight_and_fuel: float = 0.0
    gst: float = 0.0
    coupon_code: Optional[str] = None
    discount_amount: float = 0.0
    wallet_amount_used: float = 0.0
    final_payable: float = 0.0
    estimated_days: Optional[str] = None
    options: List[CustomerCourierOptionOut] = Field(default_factory=list)


class OrderSummaryOut(BaseModel):
    order_id: int
    order_number: str
    status: str
    origin_country_code: Optional[str] = None
    origin_country_name: Optional[str] = None
    destination_country_code: Optional[str] = None
    destination_country_name: Optional[str] = None
    booking_number: Optional[str] = None
    awb_number: Optional[str] = None
    courier_name: Optional[str] = None
    service_name: Optional[str] = None
    final_amount: float
    currency: str = "INR"
    payment_mode: str
    payment_reference: Optional[str] = None
    razorpay_order_id: Optional[str] = None
    shipment_id: Optional[int] = None


class BookingSessionCreateIn(BaseModel):
    session_id: Optional[str] = None
    conversation_session_id: Optional[str] = None
    force_new: bool = False


class BookingSessionPatchIn(BaseModel):
    expected_version: Optional[int] = None
    current_step: Optional[int] = None
    package_data: Optional[Dict[str, Any]] = None
    sender_data: Optional[Dict[str, Any]] = None
    receiver_data: Optional[Dict[str, Any]] = None
    customs_data: Optional[Dict[str, Any]] = None
    payment_mode: Optional[str] = None
    coupon_code: Optional[str] = None
    use_wallet: Optional[bool] = None
    selected_courier: Optional[str] = None
    selected_service: Optional[str] = None


class BookingSessionMessageIn(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    conversation_session_id: Optional[str] = None
    idempotency_key: Optional[str] = None


class BookingSessionConfirmIn(BaseModel):
    confirm: bool = True
    payment_mode: Optional[str] = None
    use_wallet: Optional[bool] = None
    coupon_code: Optional[str] = None
    idempotency_key: Optional[str] = None


class CustomerBookingSessionOut(BaseModel):
    session_id: str
    tenant_id: int
    customer_id: Optional[int] = None
    conversation_session_id: Optional[str] = None
    version: int
    state: str
    current_step: int
    origin_country_code: Optional[str] = None
    origin_country_name: Optional[str] = None
    destination_country_code: Optional[str] = None
    destination_country_name: Optional[str] = None
    route_supported: bool = True
    route_error: Optional[str] = None
    package_data: Dict[str, Any] = Field(default_factory=dict)
    sender_data: Dict[str, Any] = Field(default_factory=dict)
    receiver_data: Dict[str, Any] = Field(default_factory=dict)
    customs_data: Dict[str, Any] = Field(default_factory=dict)
    quote_data: Dict[str, Any] = Field(default_factory=dict)
    payment_data: Dict[str, Any] = Field(default_factory=dict)
    validation_errors: List[Dict[str, Any]] = Field(default_factory=list)
    missing_fields: List[str] = Field(default_factory=list)
    crm_lead_id: Optional[int] = None
    order: Optional[OrderSummaryOut] = None
    shipment_id: Optional[int] = None
    booking_number: Optional[str] = None
    awb_number: Optional[str] = None
    requires_login: bool = False
    requires_confirmation: bool = False
    is_prohibited_blocked: bool = False
    last_error: Optional[str] = None
    updated_at: str


class AutocorrectionOut(BaseModel):
    field: str
    original: str
    corrected: str
    note: str


class RejectedFieldOut(BaseModel):
    field: str
    label: str
    submitted_value: str
    reason: str
    expected_format: str
    example: Optional[str] = None


class BookingMessageTurnOut(BaseModel):
    reply: str
    intent: str
    action_type: str = "collect"  # collect | validation_error | quoted | recommend | review | payment_ready | booked | tracking | history | blocked | auth_required
    session: CustomerBookingSessionOut
    autocorrections: List[AutocorrectionOut] = Field(default_factory=list)
    rejected_fields: List[RejectedFieldOut] = Field(default_factory=list)
    payment_checkout: Optional[Dict[str, Any]] = None
    tracking_summary: Optional[Dict[str, Any]] = None
    history_items: List[Dict[str, Any]] = Field(default_factory=list)
