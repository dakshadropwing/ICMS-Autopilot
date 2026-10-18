import datetime
from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any


class VendorBillPaymentCreate(BaseModel):
    amount_paid: float = Field(..., gt=0, description="Amount paid in INR")
    payment_method: str = Field("bank_transfer", description="bank_transfer | neft_rtgs | upi | cheque | cash | corporate_card")
    transaction_reference: Optional[str] = Field(None, description="UTR / Bank Ref / Cheque No")
    payment_date: datetime.date = Field(default_factory=datetime.date.today)
    receipt_attachment_url: Optional[str] = None
    notes: Optional[str] = None


class VendorBillPaymentOut(BaseModel):
    id: int
    vendor_bill_id: int
    amount_paid: float
    payment_method: str
    transaction_reference: Optional[str] = None
    payment_date: datetime.date
    receipt_attachment_url: Optional[str] = None
    notes: Optional[str] = None
    recorded_by_user_id: Optional[int] = None
    created_at: datetime.datetime

    model_config = {"from_attributes": True}


class VendorBillCreate(BaseModel):
    hub_id: Optional[int] = None
    vendor_code: str = Field(..., description="FEDEX | DHL | ARAMEX | ATLANTIC | SKYNET | UPS | CUSTOM")
    vendor_name: str = Field(..., description="Vendor / Dealer Display Name")
    bill_number: str = Field(..., description="Vendor Invoice / Bill Number")
    bill_date: datetime.date = Field(default_factory=datetime.date.today)
    due_date: Optional[datetime.date] = None
    period_start: Optional[datetime.date] = None
    period_end: Optional[datetime.date] = None
    currency: str = "INR"

    subtotal: float = Field(0.0, ge=0)
    tax_amount: float = Field(0.0, ge=0)
    other_charges: float = Field(0.0, ge=0)
    total_amount: float = Field(..., gt=0, description="Total amount payable")
    initial_paid_amount: float = Field(0.0, ge=0, description="Optional upfront payment if already paid")

    payment_method: Optional[str] = None
    payment_reference: Optional[str] = None
    attachment_url: Optional[str] = None
    attachment_name: Optional[str] = None
    notes: Optional[str] = None
    awb_count: int = Field(0, ge=0)
    awb_list: Optional[str] = None
    manifest_no: Optional[str] = None


class VendorBillUpdate(BaseModel):
    hub_id: Optional[int] = None
    vendor_code: Optional[str] = None
    vendor_name: Optional[str] = None
    bill_number: Optional[str] = None
    bill_date: Optional[datetime.date] = None
    due_date: Optional[datetime.date] = None
    period_start: Optional[datetime.date] = None
    period_end: Optional[datetime.date] = None
    currency: Optional[str] = None

    subtotal: Optional[float] = None
    tax_amount: Optional[float] = None
    other_charges: Optional[float] = None
    total_amount: Optional[float] = None
    payment_status: Optional[str] = None

    payment_method: Optional[str] = None
    payment_reference: Optional[str] = None
    attachment_url: Optional[str] = None
    attachment_name: Optional[str] = None
    notes: Optional[str] = None
    awb_count: Optional[int] = None
    awb_list: Optional[str] = None
    manifest_no: Optional[str] = None


class VendorBillOut(BaseModel):
    hub_id: Optional[int] = None
    id: int
    tenant_id: int
    vendor_code: str
    vendor_name: str
    bill_number: str
    bill_date: datetime.date
    due_date: Optional[datetime.date] = None
    period_start: Optional[datetime.date] = None
    period_end: Optional[datetime.date] = None
    currency: str

    subtotal: float
    tax_amount: float
    other_charges: float
    total_amount: float
    paid_amount: float
    balance_amount: float
    payment_status: str

    payment_method: Optional[str] = None
    payment_reference: Optional[str] = None
    paid_at: Optional[datetime.datetime] = None

    attachment_url: Optional[str] = None
    attachment_name: Optional[str] = None
    notes: Optional[str] = None
    awb_count: int
    awb_list: Optional[str] = None
    manifest_no: Optional[str] = None
    awbs: List[dict] = []

    created_by_user_id: Optional[int] = None
    created_at: datetime.datetime
    updated_at: datetime.datetime
    payments: List[VendorBillPaymentOut] = []

    model_config = {"from_attributes": True}

    def model_post_init(self, __context):
        if self.awb_list and not self.awbs:
            try:
                import json
                parsed = json.loads(self.awb_list)
                if isinstance(parsed, list):
                    self.awbs = parsed
            except Exception:
                pass


class VendorSummaryItem(BaseModel):
    vendor_code: str
    vendor_name: str
    total_bills: int
    total_billed: float
    total_paid: float
    total_due: float


class VendorBillSummaryOut(BaseModel):
    total_bills: int
    total_billed_amount: float
    total_paid_amount: float
    total_outstanding_due: float
    total_overdue_amount: float
    unpaid_count: int
    partially_paid_count: int
    paid_count: int
    overdue_count: int
    vendor_breakdown: List[VendorSummaryItem]


class VendorBillListResponse(BaseModel):
    items: List[VendorBillOut]
    total: int
    page: int
    page_size: int
    pages: int


class ReconciliationItem(BaseModel):
    awb_number: str
    carrier_awb: Optional[str] = None
    booking_number: Optional[str] = None
    measured_weight: float
    billed_weight: float
    weight_delta: float
    discrepancy_detected: bool
    measured_amount: Optional[float] = None
    billed_amount: Optional[float] = None
    rate_per_kg: float
    excess_cost: float
    reason: Optional[str] = None


class VendorBillReconciliationRequest(BaseModel):
    tolerance_kg: float = Field(0.1, ge=0.0, description="Tolerance threshold in kg above which a discrepancy alert is flagged")
    auto_flag_dispute: bool = Field(True, description="Automatically mark bill payment_status as 'disputed' if discrepancies found")
    rate_per_kg_default: float = Field(400.0, gt=0, description="Default rate per kg in INR if carrier rate cannot be deduced")
    carrier_data: Optional[List[Dict[str, Any]]] = Field(None, description="Optional carrier invoice data rows to reconcile against")


class VendorBillReconciliationResponse(BaseModel):
    bill_id: int
    bill_number: str
    vendor_code: str
    total_items: int
    matched_items: int
    discrepancy_count: int
    total_measured_weight: float
    total_billed_weight: float
    total_weight_delta: float
    total_excess_cost: float
    tolerance_kg: float
    status: str
    discrepancies: List[ReconciliationItem]
    all_items: List[ReconciliationItem]

