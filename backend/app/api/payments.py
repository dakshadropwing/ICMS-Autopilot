"""
Payment API endpoints.

POST /api/payments/create-order  — creates a Razorpay order for a shipment
POST /api/payments/verify        — verifies payment signature and marks paid
GET  /api/payments/{shipment_id} — returns payment status for a shipment
"""
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session
from typing import Optional

from app.core.deps import get_db, get_current_user
from app.models.user import User
from app.models.shipment import Shipment
from app.services import payment_service, notification_service

router = APIRouter(prefix="/payments", tags=["payments"])


class CreateOrderRequest(BaseModel):
    shipment_id: int


class VerifyPaymentRequest(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str = ""   # empty string is fine in mock mode


class PaymentStatusOut(BaseModel):
    shipment_id: int
    booking_number: str
    payment_status: str
    payment_id: Optional[str] = None
    razorpay_order_id: Optional[str] = None
    total_price: Optional[float] = None


@router.post("/create-order")
def create_order(
    req: CreateOrderRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Create a Razorpay order for the given shipment. Returns order details for the frontend checkout."""
    return payment_service.create_order(req.shipment_id, db, current_user.id, current_user.tenant_id)


@router.post("/verify")
def verify_payment(
    req: VerifyPaymentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Verify Razorpay payment signature and mark shipment as paid."""
    shipment = payment_service.verify_and_capture(
        razorpay_order_id=req.razorpay_order_id,
        razorpay_payment_id=req.razorpay_payment_id,
        razorpay_signature=req.razorpay_signature,
        db=db,
        customer_id=current_user.id,
        tenant_id=current_user.tenant_id,
    )
    # Send payment confirmation notification
    try:
        notification_service.send_payment_confirmation(
            phone=shipment.sender_phone,
            booking_number=shipment.booking_number,
            payment_id=shipment.payment_id or "—",
            amount=shipment.total_price or 0.0,
        )
    except Exception:
        pass

    return {
        "message": "Payment verified successfully",
        "booking_number": shipment.booking_number,
        "payment_status": shipment.payment_status,
        "payment_id": shipment.payment_id,
    }


@router.get("/{shipment_id}", response_model=PaymentStatusOut)
def get_payment_status(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get payment status for a shipment."""
    shipment = db.query(Shipment).filter(
        Shipment.id == shipment_id,
        Shipment.tenant_id == current_user.tenant_id,
    ).first()
    if not shipment:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Shipment not found")
    return PaymentStatusOut(
        shipment_id=shipment.id,
        booking_number=shipment.booking_number,
        payment_status=shipment.payment_status or "pending",
        payment_id=shipment.payment_id,
        razorpay_order_id=shipment.razorpay_order_id,
        total_price=shipment.total_price,
    )
