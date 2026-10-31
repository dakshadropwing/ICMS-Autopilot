from typing import Optional, List, Any, Dict
from datetime import datetime
import re
from pydantic import BaseModel, EmailStr, field_validator


# --- Leads ---
class LeadBase(BaseModel):
    full_name: str
    phone: str
    alternate_phone: Optional[str] = None
    email: Optional[str] = None
    company_name: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    country: Optional[str] = "India"
    customer_type: Optional[str] = "individual"
    business_type: Optional[str] = None
    shipment_category: Optional[str] = "Document & Parcels"
    expected_shipment_volume: Optional[float] = 1.0
    expected_monthly_shipments: Optional[int] = 5
    preferred_destination_countries: Optional[str] = None
    preferred_service: Optional[str] = "Standard Express"
    estimated_monthly_value: Optional[float] = 0.0
    source: Optional[str] = "Website"
    assigned_user_id: Optional[int] = None
    pipeline_stage: Optional[str] = "New"
    priority: Optional[str] = "medium"
    lead_score: Optional[int] = 10
    score_category: Optional[str] = "Warm"
    expected_conversion_date: Optional[datetime] = None
    tags: Optional[str] = None
    notes: Optional[str] = None


class LeadCreate(LeadBase):
    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, v: str) -> str:
        s = (v or "").strip()
        if len(s) < 2:
            raise ValueError("Lead full name must be at least 2 characters long.")
        return s

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: str) -> str:
        s = (v or "").strip()
        digits = re.sub(r"\D", "", s)
        if len(digits) < 7:
            raise ValueError("Phone number must contain at least 7 digits.")
        return s

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: Optional[str]) -> Optional[str]:
        if not v or not v.strip():
            return None
        s = v.strip()
        if not re.match(r"^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$", s):
            raise ValueError("Please provide a valid email address (e.g. name@company.com).")
        return s

    @field_validator("expected_monthly_shipments", "expected_shipment_volume", "estimated_monthly_value")
    @classmethod
    def validate_non_negative(cls, v: Optional[float]) -> Optional[float]:
        if v is not None and v < 0:
            raise ValueError("Value cannot be negative.")
        return v


class LeadUpdate(BaseModel):
    full_name: Optional[str] = None
    phone: Optional[str] = None
    alternate_phone: Optional[str] = None
    email: Optional[str] = None
    company_name: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    country: Optional[str] = None
    customer_type: Optional[str] = None
    business_type: Optional[str] = None
    shipment_category: Optional[str] = None
    expected_shipment_volume: Optional[float] = None
    expected_monthly_shipments: Optional[int] = None
    preferred_destination_countries: Optional[str] = None
    preferred_service: Optional[str] = None
    estimated_monthly_value: Optional[float] = None
    source: Optional[str] = None
    assigned_user_id: Optional[int] = None
    pipeline_stage: Optional[str] = None
    status: Optional[str] = None
    priority: Optional[str] = None
    lead_score: Optional[int] = None
    score_category: Optional[str] = None
    expected_conversion_date: Optional[datetime] = None
    tags: Optional[str] = None
    notes: Optional[str] = None
    lost_reason: Optional[str] = None

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            s = v.strip()
            if len(s) < 2:
                raise ValueError("Lead full name must be at least 2 characters long.")
            return s
        return v

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            s = v.strip()
            digits = re.sub(r"\D", "", s)
            if len(digits) < 7:
                raise ValueError("Phone number must contain at least 7 digits.")
            return s
        return v

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: Optional[str]) -> Optional[str]:
        if not v or not v.strip():
            return None
        s = v.strip()
        if not re.match(r"^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$", s):
            raise ValueError("Please provide a valid email address (e.g. name@company.com).")
        return s


class LeadStageUpdate(BaseModel):
    pipeline_stage: str
    notes: Optional[str] = None
    lost_reason: Optional[str] = None


class LeadConvertRequest(BaseModel):
    create_new_customer: bool = True
    existing_customer_id: Optional[int] = None
    customer_name: Optional[str] = None
    customer_email: Optional[str] = None
    customer_phone: Optional[str] = None
    password: Optional[str] = None
    notes: Optional[str] = None


class LeadOut(LeadBase):
    id: int
    tenant_id: int
    status: str
    last_contacted_at: Optional[datetime] = None
    next_follow_up_at: Optional[datetime] = None
    converted_customer_id: Optional[int] = None
    converted_at: Optional[datetime] = None
    converted_by_id: Optional[int] = None
    created_by_id: Optional[int] = None
    created_at: datetime
    updated_at: datetime
    assigned_user_name: Optional[str] = None

    class Config:
        from_attributes = True


# --- Follow-ups ---
class FollowUpBase(BaseModel):
    title: str
    type: str = "Call"
    lead_id: Optional[int] = None
    customer_id: Optional[int] = None
    assigned_user_id: Optional[int] = None
    due_date: datetime
    due_time: Optional[str] = "10:00"
    priority: str = "medium"
    status: str = "pending"
    notes: Optional[str] = None


class FollowUpCreate(FollowUpBase):
    pass


class FollowUpUpdate(BaseModel):
    title: Optional[str] = None
    type: Optional[str] = None
    assigned_user_id: Optional[int] = None
    due_date: Optional[datetime] = None
    due_time: Optional[str] = None
    priority: Optional[str] = None
    status: Optional[str] = None
    notes: Optional[str] = None
    outcome: Optional[str] = None


class FollowUpOut(FollowUpBase):
    id: int
    tenant_id: int
    outcome: Optional[str] = None
    completed_at: Optional[datetime] = None
    created_at: datetime
    lead_name: Optional[str] = None
    lead_phone: Optional[str] = None
    assigned_user_name: Optional[str] = None

    class Config:
        from_attributes = True


# --- Tasks ---
class TaskBase(BaseModel):
    title: str
    description: Optional[str] = None
    lead_id: Optional[int] = None
    customer_id: Optional[int] = None
    assigned_user_id: Optional[int] = None
    priority: str = "medium"
    due_date: Optional[datetime] = None
    status: str = "pending"


class TaskCreate(TaskBase):
    pass


class TaskUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    assigned_user_id: Optional[int] = None
    priority: Optional[str] = None
    due_date: Optional[datetime] = None
    status: Optional[str] = None


class TaskOut(TaskBase):
    id: int
    tenant_id: int
    created_by_id: Optional[int] = None
    completed_at: Optional[datetime] = None
    created_at: datetime
    lead_name: Optional[str] = None
    assigned_user_name: Optional[str] = None

    class Config:
        from_attributes = True


# --- Activities ---
class ActivityCreate(BaseModel):
    lead_id: Optional[int] = None
    customer_id: Optional[int] = None
    activity_type: str
    notes: str
    outcome: Optional[str] = None
    next_action: Optional[str] = None
    channel: Optional[str] = "Manual"
    direction: Optional[str] = "Outbound"


class ActivityOut(BaseModel):
    id: int
    tenant_id: int
    lead_id: Optional[int] = None
    customer_id: Optional[int] = None
    user_id: Optional[int] = None
    user_name: Optional[str] = None
    activity_type: str
    notes: str
    outcome: Optional[str] = None
    next_action: Optional[str] = None
    channel: str
    direction: str
    created_at: datetime

    class Config:
        from_attributes = True


# --- Quotations ---
class QuotationRequestCreate(BaseModel):
    customer_name: str
    customer_phone: str
    customer_email: Optional[str] = None
    origin_country: str = "India"
    origin_pincode: Optional[str] = None
    destination_country: str
    actual_weight: float
    length: Optional[float] = 10.0
    width: Optional[float] = 10.0
    height: Optional[float] = 10.0
    category: Optional[str] = "Document & Parcels"
    courier_name: Optional[str] = None
    notes: Optional[str] = None

    @field_validator("customer_name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        s = (v or "").strip()
        if len(s) < 2:
            raise ValueError("Customer name must be at least 2 characters.")
        return s

    @field_validator("customer_phone")
    @classmethod
    def validate_phone(cls, v: str) -> str:
        s = (v or "").strip()
        digits = re.sub(r"\D", "", s)
        if len(digits) < 7:
            raise ValueError("Phone number must contain at least 7 digits.")
        return s

    @field_validator("actual_weight")
    @classmethod
    def validate_weight(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("Actual weight must be greater than 0 kg.")
        return v


class QuotationCreate(BaseModel):
    lead_id: Optional[int] = None
    customer_id: Optional[int] = None
    origin_country: str = "India"
    destination_country: str
    actual_weight: float
    length: Optional[float] = 10.0
    width: Optional[float] = 10.0
    height: Optional[float] = 10.0
    category: str = "Document & Parcels"
    courier_name: Optional[str] = None
    service_name: Optional[str] = "Standard Express"
    discount_amount: Optional[float] = 0.0
    notes: Optional[str] = None

    @field_validator("actual_weight")
    @classmethod
    def validate_weight(cls, v: float) -> float:
        if v <= 0:
            raise ValueError("Actual weight must be greater than 0 kg.")
        return v

    @field_validator("discount_amount")
    @classmethod
    def validate_discount(cls, v: Optional[float]) -> Optional[float]:
        if v is not None and v < 0:
            raise ValueError("Discount cannot be negative.")
        return v


class QuotationUpdate(BaseModel):
    destination_country: Optional[str] = None
    actual_weight: Optional[float] = None
    length: Optional[float] = None
    width: Optional[float] = None
    height: Optional[float] = None
    category: Optional[str] = None
    courier_name: Optional[str] = None
    service_name: Optional[str] = None
    discount_amount: Optional[float] = None
    status: Optional[str] = None
    notes: Optional[str] = None
    recalculate: Optional[bool] = False


class QuotationStatusUpdate(BaseModel):
    status: str  # requested, sent, accepted, rejected, cancelled
    discount_amount: Optional[float] = None
    notes: Optional[str] = None


class QuotationBreakdownOut(BaseModel):
    quote_id: int
    quote_number: str
    status: str
    destination_country: str
    actual_weight: float
    volumetric_weight: float
    chargeable_weight: float
    courier_name: str
    service_name: str
    estimated_days: str
    
    # Vendor Cost Details
    vendor_base_cost: float
    fuel_surcharge: float
    gst_amount: float
    special_surcharges: float
    total_vendor_cost: float

    # Profit Margin & Protection Rules
    gross_margin_percentage: float
    gross_margin_amount: float
    requires_ceo_approval: bool
    margin_floor_status: str  # SAFE, MANAGER_APPROVAL_REQUIRED
    pickup_executive_payout: float

    # Customer Billing
    subtotal_before_discount: float
    discount_amount: float
    final_customer_price: float
    currency: str = "INR"


class QuotationOut(BaseModel):
    id: int
    tenant_id: int
    quote_number: str
    lead_id: Optional[int] = None
    customer_id: Optional[int] = None
    origin_country: str
    destination_country: str
    actual_weight: float
    length: float
    width: float
    height: float
    chargeable_weight: float
    category: str
    courier_name: Optional[str] = None
    service_name: str
    estimated_days: str
    base_rate: float
    fuel_surcharge: float
    gst_amount: float
    insurance_amount: float
    discount_amount: float
    final_total: float
    currency: str
    status: str
    notes: Optional[str] = None
    converted_shipment_id: Optional[int] = None
    created_at: datetime

    class Config:
        from_attributes = True


class QuotationAcceptRequest(BaseModel):
    sender_name: str
    sender_phone: str
    sender_address: str
    sender_city: str
    sender_state: str
    sender_pincode: str
    receiver_name: str
    receiver_phone: str
    receiver_address: str
    receiver_city: str
    receiver_country: str
    payment_mode: Optional[str] = "online"


# --- Dashboard Stats & 360 ---
class CrmDashboardStats(BaseModel):
    total_leads: int
    new_leads: int
    qualified_leads: int
    followups_today: int
    overdue_followups: int
    converted_leads: int
    lost_leads: int
    conversion_rate_pct: float
    pipeline_value_inr: float
    expected_revenue_inr: float
    leads_by_source: List[Dict[str, Any]]
    leads_by_stage: List[Dict[str, Any]]
    conversion_trend: List[Dict[str, Any]]
    salesperson_performance: List[Dict[str, Any]]


class Customer360Response(BaseModel):
    customer: Dict[str, Any]
    shipments: List[Dict[str, Any]]
    payments_summary: Dict[str, Any]
    crm_activities: List[Dict[str, Any]]
    followups: List[Dict[str, Any]]
    tasks: List[Dict[str, Any]]
    quotes: List[Dict[str, Any]]
    kyc_documents: List[Dict[str, Any]]
    support_tickets: List[Dict[str, Any]]
    timeline: List[Dict[str, Any]]
    addresses: List[Dict[str, Any]] = []
