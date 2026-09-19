"""
Payment API endpoints.

POST /api/payments/create-order  — creates a Razorpay order for a shipment
POST /api/payments/verify        — verifies payment signature and marks paid
POST /api/payments/webhook       — Razorpay server-side webhook (async capture)
GET  /api/payments/{shipment_id} — returns payment status for a shipment
"""
import datetime
import hashlib
import hmac
import logging

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from typing import Optional

from app.core.config import settings
from app.core.deps import get_db, get_current_user
from app.core.idempotency import get_cached_idempotency_response, save_idempotency_response
from app.models.user import User
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.services import payment_service, notification_service
from app.services.email_service import send_payment_confirmation as send_payment_email

logger = logging.getLogger("icms.payments")

router = APIRouter(prefix="/payments", tags=["payments"])


class CreateOrderRequest(BaseModel):
    shipment_id: int


class VerifyPaymentRequest(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    # Signature is mandatory — empty string is not accepted.
    razorpay_signature: str = Field(..., min_length=1)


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
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
):
    """Verify Razorpay payment signature and mark shipment as paid."""
    # Idempotency: if same order already verified, return cached result
    endpoint = "POST /payments/verify"
    body_bytes = req.model_dump_json().encode("utf-8")
    cached = get_cached_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes)
    if cached:
        _, data = cached
        return data

    shipment = payment_service.verify_and_capture(
        razorpay_order_id=req.razorpay_order_id,
        razorpay_payment_id=req.razorpay_payment_id,
        razorpay_signature=req.razorpay_signature,
        db=db,
        customer_id=current_user.id,
        tenant_id=current_user.tenant_id,
    )

    # WhatsApp / SMS payment confirmation
    try:
        notification_service.send_payment_confirmation(
            phone=shipment.sender_phone,
            booking_number=shipment.booking_number,
            payment_id=shipment.payment_id or "—",
            amount=shipment.total_price or 0.0,
        )
    except Exception as exc:
        logger.warning("Payment WhatsApp notification failed for %s: %s", shipment.booking_number, exc)

    # Email payment receipt
    if current_user.email:
        try:
            send_payment_email(
                to_email=current_user.email,
                customer_name=current_user.full_name or current_user.email,
                booking_number=shipment.booking_number,
                payment_id=shipment.payment_id or "—",
                amount=shipment.total_price or 0.0,
            )
        except Exception as exc:
            logger.warning("Payment email failed for %s: %s", shipment.booking_number, exc)

    result = {
        "message": "Payment verified successfully",
        "booking_number": shipment.booking_number,
        "payment_status": shipment.payment_status,
        "payment_id": shipment.payment_id,
    }

    if idempotency_key:
        save_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes, 200, result)

    return result


@router.post("/webhook", include_in_schema=False)
async def razorpay_webhook(request: Request, db: Session = Depends(get_db)):
    """
    Razorpay server-side webhook for async payment events.

    Razorpay signs each webhook with HMAC-SHA256 using the webhook secret
    configured in the Razorpay dashboard. Set RAZORPAY_WEBHOOK_SECRET in .env.

    This endpoint handles the `payment.captured` event to mark a shipment paid
    even when the client tab closes before calling /verify.
    """
    webhook_secret = getattr(settings, "RAZORPAY_WEBHOOK_SECRET", "").strip()
    if not webhook_secret:
        # If no webhook secret is configured we cannot validate — reject all.
        logger.warning("RAZORPAY_WEBHOOK_SECRET not set; rejecting webhook call.")
        raise HTTPException(status_code=400, detail="Webhook not configured")

    body_bytes = await request.body()
    received_sig = request.headers.get("x-razorpay-signature", "")

    # Validate HMAC-SHA256
    expected_sig = hmac.new(
        webhook_secret.encode("utf-8"),
        body_bytes,
        hashlib.sha256,
    ).hexdigest()

    if not hmac.compare_digest(expected_sig, received_sig):
        logger.warning("Razorpay webhook signature mismatch — possible forgery.")
        raise HTTPException(status_code=400, detail="Invalid webhook signature")

    import json
    try:
        payload = json.loads(body_bytes)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    event = payload.get("event", "")
    logger.info("Razorpay webhook event received: %s", event)

    if event == "payment.captured":
        payment_entity = payload.get("payload", {}).get("payment", {}).get("entity", {})
        order_id = payment_entity.get("order_id")
        payment_id = payment_entity.get("id")

        if order_id and payment_id:
            notes = payment_entity.get("notes", {})
            tenant_id_str = notes.get("tenant_id")
            
            q = db.query(Shipment).filter(
                Shipment.razorpay_order_id == order_id,
                Shipment.payment_status != "paid",
            )
            
            if tenant_id_str and tenant_id_str.isdigit():
                q = q.filter(Shipment.tenant_id == int(tenant_id_str))
                
            shipment = q.first()

            if shipment:
                shipment.payment_status = "paid"
                shipment.payment_id = payment_id
                if shipment.status in ("payment_pending", "pending"):
                    shipment.status = "booked"
                    event = TrackingEvent(
                        shipment_id=shipment.id,
                        status="booked",
                        title="Booking Confirmed",
                        source="Payment Gateway",
                        location="India",
                        description="Payment captured via Razorpay. Shipment booked and awaiting pickup.",
                        timestamp=datetime.datetime.utcnow(),
                    )
                    db.add(event)
                db.commit()
                logger.info(
                    "Webhook: marked shipment %s (order %s) as paid via payment %s",
                    shipment.booking_number, order_id, payment_id,
                )
                try:
                    from app.services.release_service import evaluate_release_gate
                    evaluate_release_gate(db, shipment)
                except Exception as gate_err:
                    logger.warning("Release gate evaluation failed in webhook: %s", gate_err)
                try:
                    notification_service.send_payment_confirmation(
                        phone=shipment.sender_phone,
                        booking_number=shipment.booking_number,
                        payment_id=payment_id,
                        amount=shipment.total_price or 0.0,
                    )
                except Exception as exc:
                    logger.warning("Webhook notification failed for %s: %s", order_id, exc)

    return {"status": "ok"}


@router.get("/{shipment_id}", response_model=PaymentStatusOut)
def get_payment_status(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get payment status for a shipment."""
    q = db.query(Shipment).filter(
        Shipment.id == shipment_id,
        Shipment.tenant_id == current_user.tenant_id,
    )
    # Customers may only read their own shipment's payment status — without this
    # any customer could enumerate other customers' payment_id / order id / price
    # within the tenant.
    if current_user.role == "customer":
        q = q.filter(Shipment.customer_id == current_user.id)
    shipment = q.first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")
    return PaymentStatusOut(
        shipment_id=shipment.id,
        booking_number=shipment.booking_number,
        payment_status=shipment.payment_status or "pending",
        payment_id=shipment.payment_id,
        razorpay_order_id=shipment.razorpay_order_id,
        total_price=shipment.total_price,
    )
