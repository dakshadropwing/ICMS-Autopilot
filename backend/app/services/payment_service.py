"""
Razorpay payment service.

Uses the Razorpay Python SDK to:
  - Create an order (before showing checkout)
  - Verify webhook signature (after payment success)
  - Mark shipment as paid

Credentials are loaded from env vars:
  RAZORPAY_KEY_ID   — your key_id (test or live)
  RAZORPAY_KEY_SECRET — your key_secret

If credentials are not set, the service falls back to MOCK mode,
which auto-approves payments without calling Razorpay (useful for local demo).
"""
import hashlib
import hmac
import logging
import os
import uuid

import razorpay
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.shipment import Shipment

logger = logging.getLogger(__name__)

RAZORPAY_KEY_ID = os.getenv("RAZORPAY_KEY_ID", "")
RAZORPAY_KEY_SECRET = os.getenv("RAZORPAY_KEY_SECRET", "")
MOCK_MODE = not (RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET)

if MOCK_MODE:
    logger.warning(
        "RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET not set — running in MOCK payment mode. "
        "Set these env vars with your Razorpay test credentials to enable live checkout."
    )


def _client() -> razorpay.Client:
    return razorpay.Client(auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET))


def create_order(shipment_id: int, db: Session) -> dict:
    """
    Create a Razorpay order for the given shipment.
    Returns a dict with order_id, amount, currency, key_id for the frontend.
    """
    shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")
    if shipment.payment_status == "paid":
        raise HTTPException(status_code=400, detail="Shipment already paid")
    if not shipment.total_price:
        raise HTTPException(status_code=400, detail="Shipment has no price — select a courier first")

    # Razorpay expects amount in paise (integer)
    amount_paise = int(shipment.total_price * 100)

    if MOCK_MODE:
        mock_order_id = f"mock_order_{uuid.uuid4().hex[:12]}"
        shipment.razorpay_order_id = mock_order_id
        db.commit()
        return {
            "order_id": mock_order_id,
            "amount": amount_paise,
            "currency": "INR",
            "key_id": "mock_key",
            "booking_number": shipment.booking_number,
            "mock": True,
        }

    client = _client()
    order = client.order.create({
        "amount": amount_paise,
        "currency": "INR",
        "receipt": shipment.booking_number,
        "notes": {
            "shipment_id": str(shipment_id),
            "booking_number": shipment.booking_number,
        },
    })

    shipment.razorpay_order_id = order["id"]
    db.commit()

    return {
        "order_id": order["id"],
        "amount": amount_paise,
        "currency": "INR",
        "key_id": RAZORPAY_KEY_ID,
        "booking_number": shipment.booking_number,
        "mock": False,
    }


def verify_and_capture(
    razorpay_order_id: str,
    razorpay_payment_id: str,
    razorpay_signature: str,
    db: Session,
) -> Shipment:
    """
    Verify the Razorpay webhook/callback signature and mark the shipment as paid.
    Called from the frontend after successful payment.
    """
    if MOCK_MODE:
        # In mock mode, trust whatever is sent and mark paid
        shipment = (
            db.query(Shipment)
            .filter(Shipment.razorpay_order_id == razorpay_order_id)
            .first()
        )
        if not shipment:
            raise HTTPException(status_code=404, detail="Shipment not found for this order")
        shipment.payment_status = "paid"
        shipment.payment_id = razorpay_payment_id or "mock_payment"
        db.commit()
        db.refresh(shipment)
        return shipment

    # Verify signature: HMAC-SHA256(order_id|payment_id, secret)
    body = f"{razorpay_order_id}|{razorpay_payment_id}"
    expected_sig = hmac.new(
        RAZORPAY_KEY_SECRET.encode(),
        body.encode(),
        hashlib.sha256,
    ).hexdigest()

    if not hmac.compare_digest(expected_sig, razorpay_signature):
        raise HTTPException(status_code=400, detail="Invalid payment signature")

    shipment = (
        db.query(Shipment)
        .filter(Shipment.razorpay_order_id == razorpay_order_id)
        .first()
    )
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found for this order")

    shipment.payment_status = "paid"
    shipment.payment_id = razorpay_payment_id
    db.commit()
    db.refresh(shipment)
    return shipment
