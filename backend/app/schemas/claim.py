from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, Field, field_validator


class ClaimCreate(BaseModel):
    shipment_id: int
    claim_type: str = Field(..., description="DAMAGED, LOST, DELAYED, PILFERED, or WRONG_DELIVERY")
    amount_claimed: float = Field(..., gt=0, description="Amount claimed by customer")
    currency: Optional[str] = "INR"
    description: str = Field(..., min_length=10, description="Detailed explanation of the incident")
    evidence_urls: Optional[List[str]] = Field(default_factory=list, max_length=10, description="URLs to damage photos or invoices")

    @field_validator("evidence_urls")
    @classmethod
    def _http_urls_only(cls, urls):
        for u in urls or []:
            if not u.lower().startswith(("http://", "https://")) or len(u) > 2000:
                raise ValueError("evidence_urls must be http(s) URLs")
        return urls


class ClaimAdjudicate(BaseModel):
    status: str = Field(..., description="APPROVED, REJECTED, UNDER_REVIEW, or SETTLED")
    amount_approved: Optional[float] = Field(None, ge=0)
    resolution_notes: Optional[str] = Field(None, description="Explanation for approval, reduction, or rejection")
    insurer_reference: Optional[str] = Field(None, description="Insurance claim reference or carrier reference")
    settlement_type: Optional[str] = Field("WALLET_REFUND", description="WALLET_REFUND, DIRECT_BANK, or CREDIT_NOTE")


class ClaimOut(BaseModel):
    id: int
    tenant_id: int
    claim_number: str
    shipment_id: int
    customer_id: int
    claim_type: str
    status: str
    amount_claimed: float
    amount_approved: Optional[float] = None
    currency: str = "INR"
    description: str
    evidence_urls: Optional[List[str]] = None
    insurer_reference: Optional[str] = None
    resolution_notes: Optional[str] = None
    settlement_type: Optional[str] = None
    refund_wallet_tx_id: Optional[int] = None
    adjudicated_by_id: Optional[int] = None
    adjudicated_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime

    # Denormalized context fields for UI
    booking_number: Optional[str] = None
    customer_name: Optional[str] = None
    customer_email: Optional[str] = None
    customer_phone: Optional[str] = None
    adjudicator_name: Optional[str] = None

    class Config:
        from_attributes = True


class ClaimListSummaryOut(BaseModel):
    total_claims: int
    open_pending: int
    approved_count: int
    rejected_count: int
    settled_amount: float
    claims: List[ClaimOut]
