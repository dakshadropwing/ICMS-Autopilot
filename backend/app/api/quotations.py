"""
UniEx ICMS - Quotations API Router
Commercial quotation management, discounting, acceptance, and 1-click booking conversion.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.ai.automation.engine import automation_engine
from app.ai.tools.quotation_tools import (
    accept_quotation,
    apply_quotation_discount,
    generate_quotation,
    get_quotation,
    render_quotation_summary,
)
from app.core.deps import get_tenant_id, require_role
from app.database import SessionLocal
from app.models.user import User

# Quotation management (create, discount, accept, convert) is staff-only and
# always scoped to the caller's tenant. Customer-facing quote requests go
# through /api/ai/quotations/request and /api/crm/quotes/request.
_require_staff = require_role("superadmin", "admin", "finance", "operations")

router = APIRouter(prefix="/quotations", tags=["Commercial Quotations"])


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


class QuotationCreateRequest(BaseModel):
    customer_name: str
    destination_country: str
    actual_weight: float
    customer_email: Optional[str] = None
    customer_phone: Optional[str] = None
    company_name: Optional[str] = None
    origin_city: str = "Chennai"
    length: Optional[float] = None
    width: Optional[float] = None
    height: Optional[float] = None
    selected_courier: Optional[str] = None
    discount_percent: float = 0.0
    notes: Optional[str] = None


class ApplyDiscountRequest(BaseModel):
    discount_percent: float = Field(..., ge=0, le=50)
    approval_code: Optional[str] = None
    approver_name: Optional[str] = None


class ConvertQuoteRequest(BaseModel):
    customer_id: int
    sender_address: str
    receiver_address: str
    receiver_city: str
    sender_phone: Optional[str] = None
    receiver_phone: Optional[str] = None
    sender_pincode: str = "600001"
    pickup_date: Optional[str] = None
    pickup_slot: str = "10:00 AM - 01:00 PM"


@router.post("", summary="Generate a new commercial quotation")
def create_quote_endpoint(
    req: QuotationCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_staff),
    tenant_id: int = Depends(get_tenant_id),
):
    """Generate a formal quotation record and trigger automated multi-channel quote delivery."""
    res = generate_quotation(
        customer_name=req.customer_name,
        destination_country=req.destination_country,
        actual_weight=req.actual_weight,
        customer_email=req.customer_email,
        customer_phone=req.customer_phone,
        company_name=req.company_name,
        origin_city=req.origin_city,
        length=req.length,
        width=req.width,
        height=req.height,
        selected_courier=req.selected_courier,
        discount_percent=req.discount_percent,
        notes=req.notes,
        db=db,
        tenant_id=tenant_id,
    )
    if not res["success"]:
        raise HTTPException(status_code=400, detail=res["error"])

    # Trigger Automation 7: Quote Delivery (only when AUTO-FLOW automation_workflows is enabled)
    from app.core.tenant import has_tenant_feature
    quote_no = res["data"]["quote_number"]
    if has_tenant_feature(db, tenant_id, "automation_workflows"):
        automation_engine.run_quote_delivery(quote_number=quote_no, db=db)

    return res["data"]


@router.get("/{quote_number}", summary="Retrieve quotation details")
def get_quote_endpoint(
    quote_number: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_staff),
    tenant_id: int = Depends(get_tenant_id),
):
    """Retrieve quotation by quote number (QT-YYYYMMDD-XXXX) or ID."""
    res = get_quotation(quote_number_or_id=quote_number, db=db, tenant_id=tenant_id)
    if not res["success"]:
        raise HTTPException(status_code=404, detail=res["error"])
    return res["data"]


@router.get("/{quote_number}/summary", summary="Render quotation summary")
def get_quote_summary_endpoint(
    quote_number: str,
    format: str = "text",
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_staff),
    tenant_id: int = Depends(get_tenant_id),
):
    """Render customer-ready quotation summary in text markdown or HTML."""
    res = render_quotation_summary(quote_number_or_id=quote_number, format_type=format, db=db, tenant_id=tenant_id)
    if not res["success"]:
        raise HTTPException(status_code=404, detail=res["error"])
    return res["data"]


@router.post("/{quote_number}/discount", summary="Apply discount to quotation")
def apply_discount_endpoint(
    quote_number: str,
    req: ApplyDiscountRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_staff),
    tenant_id: int = Depends(get_tenant_id),
):
    """Apply discount percentage with margin governance."""
    res = apply_quotation_discount(
        quote_number_or_id=quote_number,
        discount_percent=req.discount_percent,
        approval_code=req.approval_code,
        approver_name=req.approver_name,
        db=db,
        tenant_id=tenant_id,
    )
    if not res["success"]:
        raise HTTPException(status_code=400, detail=res["error"])
    return res["data"]


@router.post("/{quote_number}/accept", summary="Accept quotation")
def accept_quote_endpoint(
    quote_number: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_staff),
    tenant_id: int = Depends(get_tenant_id),
):
    """Mark quotation as accepted by customer."""
    res = accept_quotation(quote_number_or_id=quote_number, db=db, tenant_id=tenant_id)
    if not res["success"]:
        raise HTTPException(status_code=400, detail=res["error"])
    return res["data"]


@router.post("/{quote_number}/convert", summary="Convert quotation to shipment booking (1-Click)")
def convert_quote_endpoint(
    quote_number: str,
    req: ConvertQuoteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_staff),
    tenant_id: int = Depends(get_tenant_id),
):
    """Execute 1-Click Quote-to-Booking conversion (Automation 10)."""
    # Both the quote and the customer being booked for must belong to the caller's tenant.
    if get_quotation(quote_number_or_id=quote_number, db=db, tenant_id=tenant_id)["success"] is False:
        raise HTTPException(status_code=404, detail="Quotation not found.")
    customer = db.query(User).filter(User.id == req.customer_id, User.tenant_id == tenant_id).first()
    if customer is None:
        raise HTTPException(status_code=404, detail="Customer not found.")
    res = automation_engine.run_quote_to_booking(
        quote_number=quote_number,
        customer_id=req.customer_id,
        sender_address=req.sender_address,
        receiver_address=req.receiver_address,
        receiver_city=req.receiver_city,
        pickup_date=req.pickup_date,
        pickup_slot=req.pickup_slot,
        db=db,
    )
    if not res["success"]:
        raise HTTPException(status_code=400, detail=res.get("error", "Conversion failed"))
    return res["data"]
