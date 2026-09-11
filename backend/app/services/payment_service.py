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
import datetime
import hashlib
import hmac
import logging
import os
import uuid
from typing import Optional

import razorpay
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.notification import Notification
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.wallet import WalletTransaction
from app.services import wallet_service

logger = logging.getLogger(__name__)

RAZORPAY_KEY_ID = settings.RAZORPAY_KEY_ID
RAZORPAY_KEY_SECRET = settings.RAZORPAY_KEY_SECRET

# Mock mode marks shipments paid without verifying anything. It used to switch
# itself on merely because the keys were blank — which is the default in
# .env.example — so the shipped configuration silently accepted forged
# payments. It is now opt-in, and refused outright in production.
_keys_present = bool(RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET)
# In development, MOCK_MODE is enabled if explicitly set or if keys are missing.
MOCK_MODE = bool((settings.PAYMENT_MOCK_MODE or not _keys_present) and not settings.is_production)

if settings.is_production and not _keys_present:
    raise RuntimeError(
        "Refusing to start in production without RAZORPAY_KEY_ID and "
        "RAZORPAY_KEY_SECRET. Payments cannot be verified without them."
    )

if MOCK_MODE:
    logger.warning(
        "PAYMENT MOCK MODE IS ON — payments are marked paid WITHOUT signature "
        "verification. Never enable this outside local development."
    )
elif not _keys_present:
    logger.warning(
        "RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET not set and PAYMENT_MOCK_MODE is "
        "off — payment endpoints will refuse requests."
    )


def _client() -> razorpay.Client:
    if not _keys_present:
        raise HTTPException(
            status_code=503,
            detail="Payment gateway credentials are not configured.",
        )
    return razorpay.Client(auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET))


def _require_configured() -> None:
    if not MOCK_MODE and not _keys_present:
        raise HTTPException(
            status_code=503,
            detail="Payment gateway is not configured.",
        )


def create_order(shipment_id: int, db: Session, customer_id: int, tenant_id: int) -> dict:
    """
    Create a Razorpay order for the given shipment.
    Returns a dict with order_id, amount, currency, key_id for the frontend.

    Tenant-isolated: ensures customer can only create orders for shipments within their tenant.
    """
    _require_configured()

    shipment = (
        db.query(Shipment)
        .filter(
            Shipment.id == shipment_id,
            Shipment.customer_id == customer_id,
            Shipment.tenant_id == tenant_id,
        )
        .first()
    )
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")
    if shipment.payment_status == "paid":
        raise HTTPException(status_code=400, detail="Shipment already paid")
    if not shipment.total_price or shipment.total_price <= 0:
        raise HTTPException(status_code=400, detail="Shipment has no valid price — select a courier first")

    # Razorpay expects amount in paise (integer)
    amount_paise = int(round(shipment.total_price * 100))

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

    try:
        client = _client()
        order = client.order.create({
            "amount": amount_paise,
            "currency": "INR",
            "receipt": shipment.booking_number,
            "notes": {
                "shipment_id": str(shipment_id),
                "booking_number": shipment.booking_number,
                "tenant_id": str(tenant_id),
            },
        })

        shipment.razorpay_order_id = order["id"]
        db.commit()

        return {
            "order_id": order["id"],
            "amount": order["amount"],
            "currency": order["currency"],
            "key_id": settings.RAZORPAY_KEY_ID,
            "booking_number": shipment.booking_number,
            "mock": False,
        }
    except HTTPException:
        raise
    except Exception as e:
        err_msg = str(e)
        logger.error("Razorpay order create failed for shipment %s: %s", shipment_id, err_msg)
        if not settings.is_production:
            logger.warning("Falling back to MOCK mode for local development: %s", err_msg)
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
        if "Authentication failed" in err_msg or "BAD_REQUEST_ERROR" in err_msg:
            raise HTTPException(
                status_code=503,
                detail="Payment gateway authentication failed. Please verify Razorpay API keys in settings.",
            )
        raise HTTPException(status_code=502, detail="Could not reach the payment gateway. Please try again.")


# ---------------------------------------------------------------------------
# Wallet top-up (Razorpay-backed)
# ---------------------------------------------------------------------------

def create_wallet_topup_order(amount: float, db: Session, customer_id: int) -> dict:
    """Create a Razorpay order to top up the customer's wallet by `amount` (INR).

    Unlike shipment orders this is not tied to a shipment; the order id is the
    reference the wallet is later credited against (idempotently) on verify.
    """
    _require_configured()

    if amount is None or amount <= 0:
        raise HTTPException(status_code=400, detail="Top-up amount must be positive.")
    if amount < 1:
        raise HTTPException(status_code=400, detail="Minimum top-up is ₹1.")

    amount_paise = int(round(amount * 100))

    if MOCK_MODE:
        mock_order_id = f"mock_wtopup_{uuid.uuid4().hex[:12]}"
        return {
            "order_id": mock_order_id,
            "amount": amount_paise,
            "currency": "INR",
            "key_id": "mock_key",
            "mock": True,
        }

    try:
        client = _client()
        order = client.order.create({
            "amount": amount_paise,
            "currency": "INR",
            "receipt": f"WTOPUP-{customer_id}-{uuid.uuid4().hex[:8]}",
            "notes": {
                "purpose": "wallet_topup",
                "user_id": str(customer_id),
            },
        })
        return {
            "order_id": order["id"],
            "amount": order["amount"],
            "currency": order["currency"],
            "key_id": settings.RAZORPAY_KEY_ID,
            "mock": False,
        }
    except HTTPException:
        raise
    except Exception as e:  # pragma: no cover - network/SDK failure path
        err_msg = str(e)
        logger.warning("Razorpay wallet-topup order create failed: %s", err_msg)
        if not settings.is_production:
            logger.warning("Falling back to MOCK mode for wallet topup in local development: %s", err_msg)
            mock_order_id = f"mock_wtopup_{uuid.uuid4().hex[:12]}"
            return {
                "order_id": mock_order_id,
                "amount": amount_paise,
                "currency": "INR",
                "key_id": "mock_key",
                "mock": True,
            }
        if "Authentication failed" in err_msg or "BAD_REQUEST_ERROR" in err_msg:
            raise HTTPException(
                status_code=503,
                detail="Payment gateway authentication failed. Please verify Razorpay API keys in settings.",
            )
        raise HTTPException(status_code=502, detail="Could not reach the payment gateway.")


def verify_wallet_topup(
    razorpay_order_id: str,
    razorpay_payment_id: str,
    razorpay_signature: str,
    db: Session,
    customer_id: int,
    tenant_id: int,
    amount_hint: float | None = None,
) -> WalletTransaction:
    """Verify a wallet top-up payment and credit the wallet — idempotently.

    The credited amount is authoritative from Razorpay in live mode (fetched
    from the order), never trusted from the client. `amount_hint` is only used
    in MOCK mode where no real order exists.
    """
    _require_configured()

    if not razorpay_order_id:
        raise HTTPException(status_code=400, detail="Missing order id.")

    # Idempotency: never credit the same order twice, even on retries.
    existing = (
        db.query(WalletTransaction)
        .filter(
            WalletTransaction.user_id == customer_id,
            WalletTransaction.reference_id == razorpay_order_id,
        )
        .first()
    )
    if existing:
        return existing

    is_mock = MOCK_MODE or (
        not settings.is_production
        and (
            razorpay_order_id.startswith("mock_")
            or (bool(razorpay_payment_id) and razorpay_payment_id.startswith("mock_"))
        )
    )

    if is_mock:
        if amount_hint is None or amount_hint <= 0:
            raise HTTPException(status_code=400, detail="Invalid top-up amount.")
        credit_amount = round(float(amount_hint), 2)
    else:
        if not RAZORPAY_KEY_SECRET:
            raise HTTPException(status_code=503, detail="Payment gateway secret is not configured.")
        if not razorpay_payment_id or not razorpay_signature:
            raise HTTPException(status_code=400, detail="Missing payment ID or signature.")

        # Verify signature: HMAC-SHA256(order_id|payment_id, secret)
        body = f"{razorpay_order_id}|{razorpay_payment_id}"
        expected_sig = hmac.new(
            RAZORPAY_KEY_SECRET.encode("utf-8"),
            body.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(expected_sig, razorpay_signature or ""):
            raise HTTPException(status_code=400, detail="Invalid payment signature")

        # Authoritative amount comes from the order, not the client.
        try:
            order = _client().order.fetch(razorpay_order_id)
        except Exception as e:  # pragma: no cover - network/SDK failure path
            logger.warning("Razorpay order fetch failed: %s", e)
            raise HTTPException(status_code=502, detail="Could not verify the payment.")

        if (order.get("notes") or {}).get("purpose") != "wallet_topup":
            raise HTTPException(status_code=400, detail="Order is not a wallet top-up.")
        if str((order.get("notes") or {}).get("user_id")) != str(customer_id):
            raise HTTPException(status_code=403, detail="Top-up order does not belong to you.")
        if order.get("status") not in ("paid", "attempted"):
            raise HTTPException(status_code=400, detail="Payment not completed.")

        credit_amount = round(int(order["amount"]) / 100.0, 2)

    return wallet_service.credit_wallet(
        db,
        user_id=customer_id,
        amount=credit_amount,
        transaction_type="credit",
        reference_id=razorpay_order_id,
        description=f"Wallet top-up of ₹{credit_amount:,.2f} (Razorpay)",
        tenant_id=tenant_id,
    )


# ---------------------------------------------------------------------------
# Shipment payment capture & verification
# ---------------------------------------------------------------------------

def capture_shipment_payment(
    db: Session,
    shipment: Shipment,
    payment_id: str,
    source: str = "Payment Gateway",
) -> Shipment:
    """
    Mark shipment as paid, advance status to 'booked' if pending,
    record tracking event, notify user, and evaluate release gates.
    """
    shipment.payment_status = "paid"
    shipment.payment_id = payment_id

    if shipment.status in ("payment_pending", "pending"):
        shipment.status = "booked"
        now = datetime.datetime.utcnow()
        event = TrackingEvent(
            shipment_id=shipment.id,
            status="booked",
            title="Booking Confirmed",
            source=source,
            location="India",
            description="Payment received successfully. Shipment booked and awaiting pickup.",
            timestamp=now,
        )
        db.add(event)

        notif = Notification(
            user_id=shipment.customer_id,
            title="Booking Confirmed",
            message=f"Payment received for booking {shipment.booking_number}. Pickup scheduled.",
            type="shipment",
            reference_id=shipment.booking_number,
            created_at=now,
        )
        db.add(notif)

        try:
            from app.services.notification_service import notification_service
            notification_service.send_booking_confirmation(
                phone=shipment.sender_phone,
                booking_number=shipment.booking_number,
                courier_name=shipment.courier_name or "TBD",
                total_price=shipment.total_price or 0.0,
                receiver_country=shipment.receiver_country,
            )
        except Exception as notif_err:
            logger.warning(
                "Booking confirmation notification failed for %s: %s",
                shipment.booking_number,
                notif_err,
            )

    db.commit()
    db.refresh(shipment)

    try:
        from app.services.release_service import evaluate_release_gate
        evaluate_release_gate(db, shipment)
    except Exception as gate_err:
        logger.warning(
            "Release gate evaluation failed after payment capture for %s: %s",
            shipment.booking_number,
            gate_err,
        )

    return shipment


def verify_and_capture(
    razorpay_order_id: str,
    razorpay_payment_id: str,
    razorpay_signature: str,
    db: Session,
    customer_id: int,
    tenant_id: int,
) -> Shipment:
    """
    Verify the Razorpay callback signature and mark the shipment as paid.

    Tenant-isolated: ensures payment can only be captured for shipments within the customer's tenant.
    """
    _require_configured()

    if not razorpay_order_id:
        raise HTTPException(status_code=400, detail="Missing order ID.")

    is_mock = MOCK_MODE or (
        not settings.is_production
        and (
            razorpay_order_id.startswith("mock_")
            or (bool(razorpay_payment_id) and razorpay_payment_id.startswith("mock_"))
        )
    )

    shipment = (
        db.query(Shipment)
        .filter(
            Shipment.razorpay_order_id == razorpay_order_id,
            Shipment.customer_id == customer_id,
            Shipment.tenant_id == tenant_id,
        )
        .first()
    )
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found for this order")

    # Idempotent: return immediately if already marked paid
    if shipment.payment_status == "paid":
        return shipment

    if is_mock:
        return capture_shipment_payment(
            db=db,
            shipment=shipment,
            payment_id=razorpay_payment_id or "mock_payment",
            source="Mock Gateway",
        )

    # Live signature verification
    if not RAZORPAY_KEY_SECRET:
        raise HTTPException(status_code=503, detail="Payment gateway secret is not configured.")
    if not razorpay_payment_id or not razorpay_signature:
        raise HTTPException(status_code=400, detail="Missing payment ID or signature.")

    body = f"{razorpay_order_id}|{razorpay_payment_id}"
    expected_sig = hmac.new(
        RAZORPAY_KEY_SECRET.encode("utf-8"),
        body.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

    if not hmac.compare_digest(expected_sig, razorpay_signature):
        raise HTTPException(status_code=400, detail="Invalid payment signature")

    return capture_shipment_payment(
        db=db,
        shipment=shipment,
        payment_id=razorpay_payment_id,
        source="Razorpay Gateway",
    )
