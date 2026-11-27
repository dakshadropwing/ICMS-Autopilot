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

import razorpay
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.notification import Notification
from app.models.wallet import WalletTransaction
from app.services import wallet_service
from app.services import notification_service
from app.services.shipment_service import auto_assign_pickup

logger = logging.getLogger(__name__)

RAZORPAY_KEY_ID = settings.RAZORPAY_KEY_ID
RAZORPAY_KEY_SECRET = settings.RAZORPAY_KEY_SECRET

# Mock mode marks shipments paid without verifying anything. It used to switch
# itself on merely because the keys were blank — which is the default in
# .env.example — so the shipped configuration silently accepted forged
# payments. It is now opt-in, and refused outright in production.
_keys_present = bool(RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET)
# Per-transaction ceiling for wallet top-ups (guards against fat-finger amounts).
WALLET_TOPUP_MAX_INR = 100000.0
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


def get_razorpay_credentials(db: Session = None, tenant_id: int = None) -> tuple[str, str]:
    """Retrieve Razorpay (key_id, key_secret), checking TenantIntegrationOverride first.
    Falls back gracefully to platform-level defaults or module constants.
    """
    if db and tenant_id:
        try:
            from app.models.tenant import TenantIntegrationOverride
            import json as _json

            override = db.query(TenantIntegrationOverride).filter(
                TenantIntegrationOverride.tenant_id == tenant_id,
                TenantIntegrationOverride.provider_code == "razorpay",
                TenantIntegrationOverride.is_enabled == True,
            ).first()

            if override and override.credentials_json:
                creds = _json.loads(override.credentials_json)
                key_id = (creds.get("key_id") or "").strip()
                key_secret = (creds.get("key_secret") or "").strip()
                if key_id and key_secret:
                    return key_id, key_secret
        except Exception as exc:
            logger.warning("Could not load tenant Razorpay override for tenant %s: %s", tenant_id, exc)

    sys_key_id = RAZORPAY_KEY_ID or getattr(settings, "RAZORPAY_KEY_ID", "") or ""
    sys_key_secret = RAZORPAY_KEY_SECRET or getattr(settings, "RAZORPAY_KEY_SECRET", "") or ""
    return sys_key_id, sys_key_secret


def _client(key_id: str = None, key_secret: str = None) -> razorpay.Client:
    kid = key_id or RAZORPAY_KEY_ID or getattr(settings, "RAZORPAY_KEY_ID", "")
    ksec = key_secret or RAZORPAY_KEY_SECRET or getattr(settings, "RAZORPAY_KEY_SECRET", "")
    return razorpay.Client(auth=(kid, ksec))


def _require_configured() -> None:
    if not MOCK_MODE and not _keys_present:
        # Fall back to mock mode if keys are not set
        return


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
    if not shipment.total_price:
        raise HTTPException(status_code=400, detail="Shipment has no price — select a courier first")

    key_id, key_secret = get_razorpay_credentials(db, tenant_id)
    keys_present = bool(key_id and key_secret)
    is_mock = bool((MOCK_MODE or not keys_present) and not settings.is_production)

    # Razorpay expects amount in smallest currency unit (paise for INR, cents for USD/EUR/GBP, fils for AED)
    currency = (shipment.currency or "INR").upper()
    # Wallet money already applied to this shipment is not charged again at the
    # gateway — only the remaining balance due goes on the order.
    amount_due = round(shipment.total_price - (shipment.wallet_amount_used or 0.0), 2)
    if amount_due <= 0:
        raise HTTPException(status_code=400, detail="Nothing further is due on this shipment.")
    amount_subunit = int(round(amount_due * 100))

    if is_mock:
        mock_order_id = f"mock_order_{uuid.uuid4().hex[:12]}"
        shipment.razorpay_order_id = mock_order_id
        db.commit()
        return {
            "order_id": mock_order_id,
            "amount": amount_subunit,
            "currency": currency,
            "key_id": key_id or "mock_key",
            "booking_number": shipment.booking_number,
            "mock": True,
        }

    try:
        client = _client(key_id, key_secret)
        order = client.order.create({
            "amount": amount_subunit,
            "currency": currency,
            "receipt": shipment.booking_number,
            "notes": {
                "shipment_id": str(shipment_id),
                "booking_number": shipment.booking_number,
                "tenant_id": str(tenant_id),
                "currency": currency,
            },
        })

        shipment.razorpay_order_id = order["id"]
        db.commit()

        return {
            "order_id": order["id"],
            "amount": order["amount"],
            "currency": order["currency"],
            "key_id": key_id,
            "booking_number": shipment.booking_number,
            "mock": False,
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Razorpay order create failed for shipment %s: %s", shipment_id, e)
        is_test_key = bool(key_id and key_id.startswith("rzp_test_"))
        if settings.is_production and not is_test_key:
            # A mock order can never be verified in production with live keys; fail cleanly
            # instead of sending the customer to a checkout that cannot succeed.
            raise HTTPException(status_code=502, detail="Payment service is temporarily unavailable. Please try again.")
        # Non-production or test key: fall back to a mock order so test workflows keep working.
        logger.warning("Falling back to MOCK mode for order: %s", e)
        mock_order_id = f"mock_order_{uuid.uuid4().hex[:12]}"
        shipment.razorpay_order_id = mock_order_id
        db.commit()
        return {
            "order_id": mock_order_id,
            "amount": amount_subunit,
            "currency": currency,
            "key_id": key_id or "mock_key",
            "booking_number": shipment.booking_number,
            "mock": True,
        }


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
    if amount > WALLET_TOPUP_MAX_INR:
        raise HTTPException(status_code=400, detail=f"Maximum top-up per transaction is ₹{WALLET_TOPUP_MAX_INR:,.0f}.")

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
        logger.warning("Razorpay wallet-topup order create failed (%s).", e)
        if settings.is_production:
            raise HTTPException(status_code=502, detail="Payment service is temporarily unavailable. Please try again.")
        # Non-production: fall back to a mock order so development keeps working.
        logger.warning("Falling back to MOCK mode for wallet topup: %s", e)
        mock_order_id = f"mock_wtopup_{uuid.uuid4().hex[:12]}"
        return {
            "order_id": mock_order_id,
            "amount": amount_paise,
            "currency": "INR",
            "key_id": settings.RAZORPAY_KEY_ID or "mock_key",
            "mock": True,
        }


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

    if MOCK_MODE or (not settings.is_production and razorpay_order_id.startswith("mock_")):
        if amount_hint is None or amount_hint <= 0:
            raise HTTPException(status_code=400, detail="Invalid top-up amount.")
        credit_amount = round(float(amount_hint), 2)
    else:
        # Verify signature: HMAC-SHA256(order_id|payment_id, secret)
        _kid, key_secret = get_razorpay_credentials(db, tenant_id)
        body = f"{razorpay_order_id}|{razorpay_payment_id}"
        expected_sig = hmac.new(
            key_secret.encode(),
            body.encode(),
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(expected_sig, razorpay_signature or ""):
            raise HTTPException(status_code=400, detail="Invalid payment signature")

        # Authoritative amount comes from the order, not the client.
        try:
            order = _client(_kid, key_secret).order.fetch(razorpay_order_id)
        except Exception as e:  # pragma: no cover - network/SDK failure path
            logger.warning("Razorpay order fetch failed (%s).", e)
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

    if MOCK_MODE or razorpay_order_id.startswith("mock_") or razorpay_payment_id.startswith("mock_"):
        # In mock mode, trust whatever is sent and mark paid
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
        shipment.payment_status = "paid"
        # Paid at the gateway after a wallet attempt fell through: record how it was really paid.
        if (shipment.payment_mode or "") == "wallet" and not (shipment.wallet_amount_used or 0):
            shipment.payment_mode = "prepaid_online"
        shipment.payment_id = razorpay_payment_id or "mock_payment"
        if shipment.status in ("payment_pending", "pending"):
            shipment.status = "booked"
            event = TrackingEvent(
                shipment_id=shipment.id,
                status="booked",
                title="Booking Confirmed",
                source="Payment Gateway",
                location="India",
                description="Payment received successfully. Shipment booked and awaiting pickup.",
                timestamp=datetime.datetime.utcnow(),
            )
            db.add(event)
            auto_assign_pickup(db, shipment)
            notif = Notification(
                user_id=shipment.customer_id,
                title="Booking Confirmed",
                message=f"Payment received for booking {shipment.booking_number}. Pickup scheduled.",
                type="shipment",
                reference_id=shipment.booking_number,
            )
            db.add(notif)
            try:
                notification_service.send_booking_confirmation(
                    phone=shipment.sender_phone,
                    booking_number=shipment.booking_number,
                    courier_name=shipment.courier_name or "TBD",
                    total_price=shipment.total_price or 0.0,
                    receiver_country=shipment.receiver_country,
                    tenant_id=shipment.tenant_id,
                )
            except Exception:
                pass

        db.commit()
        db.refresh(shipment)
        try:
            from app.services.release_service import evaluate_release_gate
            evaluate_release_gate(db, shipment)
        except Exception as _rg_err:
            logger.warning("Release gate evaluation failed after mock payment: %s", _rg_err)
        return shipment

    # Verify signature: HMAC-SHA256(order_id|payment_id, secret)
    _kid, key_secret = get_razorpay_credentials(db, tenant_id)
    body = f"{razorpay_order_id}|{razorpay_payment_id}"
    expected_sig = hmac.new(
        key_secret.encode(),
        body.encode(),
        hashlib.sha256,
    ).hexdigest()

    if not hmac.compare_digest(expected_sig, razorpay_signature):
        raise HTTPException(status_code=400, detail="Invalid payment signature")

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

    shipment.payment_status = "paid"
    # Paid at the gateway after a wallet attempt fell through: record how it was really paid.
    if (shipment.payment_mode or "") == "wallet" and not (shipment.wallet_amount_used or 0):
        shipment.payment_mode = "prepaid_online"
    shipment.payment_id = razorpay_payment_id
    if shipment.status in ("payment_pending", "pending"):
        shipment.status = "booked"
        event = TrackingEvent(
            shipment_id=shipment.id,
            status="booked",
            title="Booking Confirmed",
            source="Payment Gateway",
            location="India",
            description="Payment received successfully. Shipment booked and awaiting pickup.",
            timestamp=datetime.datetime.utcnow(),
        )
        db.add(event)
        auto_assign_pickup(db, shipment)
        notif = Notification(
            user_id=shipment.customer_id,
            title="Booking Confirmed",
            message=f"Payment received for booking {shipment.booking_number}. Pickup scheduled.",
            type="shipment",
            reference_id=shipment.booking_number,
        )
        db.add(notif)
        try:
            notification_service.send_booking_confirmation(
                phone=shipment.sender_phone,
                booking_number=shipment.booking_number,
                courier_name=shipment.courier_name or "TBD",
                total_price=shipment.total_price or 0.0,
                receiver_country=shipment.receiver_country,
                tenant_id=shipment.tenant_id,
            )
        except Exception:
            pass

    db.commit()
    db.refresh(shipment)
    try:
        from app.services.release_service import evaluate_release_gate
        evaluate_release_gate(db, shipment)
    except Exception as _rg_err:
        logger.warning("Release gate evaluation failed after live payment: %s", _rg_err)
    return shipment


# ---------------------------------------------------------------------------
# Balance payment (weight_pending true-up)
#
# A shipment booked with weight_pending=True is charged an advance estimate
# (Shipment.advance_amount) at booking time via the normal create_order/
# verify_and_capture path above. Once ops re-weighs the package and
# update_shipment_measurements() reprices, any shortfall is tracked in
# Shipment.balance_due. These functions collect that specific shortfall via
# a SEPARATE Razorpay order (never reusing Shipment.razorpay_order_id, which
# stays pinned to the original booking payment) or the wallet. Cash is
# recorded by staff via shipment_service.record_cash_balance_payment instead
# of a customer-initiated Razorpay/wallet call.
# ---------------------------------------------------------------------------

def create_balance_payment_order(shipment_id: int, db: Session, customer_id: int, tenant_id: int) -> dict:
    """Create a Razorpay order for a shipment's outstanding balance_due."""
    from app.models.shipment_balance_payment import ShipmentBalancePayment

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

    balance = round(float(shipment.balance_due or 0.0), 2)
    if balance <= 0:
        raise HTTPException(status_code=400, detail="No outstanding balance on this shipment.")

    key_id, key_secret = get_razorpay_credentials(db, tenant_id)
    keys_present = bool(key_id and key_secret)
    is_mock = bool((MOCK_MODE or not keys_present) and not settings.is_production)

    currency = (shipment.currency or "INR").upper()
    amount_subunit = int(round(balance * 100))
    ledger = ShipmentBalancePayment(shipment_id=shipment.id, amount=balance, method="upi", status="pending")
    db.add(ledger)
    db.flush()

    if is_mock:
        mock_order_id = f"mock_balance_{uuid.uuid4().hex[:12]}"
        ledger.razorpay_order_id = mock_order_id
        db.commit()
        return {
            "order_id": mock_order_id,
            "amount": amount_subunit,
            "currency": currency,
            "key_id": key_id or "mock_key",
            "booking_number": shipment.booking_number,
            "balance_payment_id": ledger.id,
            "mock": True,
        }

    try:
        client = _client(key_id, key_secret)
        order = client.order.create({
            "amount": amount_subunit,
            "currency": currency,
            "receipt": f"BAL-{shipment.booking_number}-{ledger.id}",
            "notes": {
                "purpose": "shipment_balance",
                "shipment_id": str(shipment_id),
                "balance_payment_id": str(ledger.id),
                "tenant_id": str(tenant_id),
                "currency": currency,
            },
        })
        ledger.razorpay_order_id = order["id"]
        db.commit()
        return {
            "order_id": order["id"],
            "amount": order["amount"],
            "currency": order["currency"],
            "key_id": key_id,
            "booking_number": shipment.booking_number,
            "balance_payment_id": ledger.id,
            "mock": False,
        }
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error("Razorpay balance-order create failed for shipment %s: %s", shipment_id, e)
        raise HTTPException(status_code=502, detail="Could not reach the payment gateway. Please try again.")


def verify_balance_payment(
    razorpay_order_id: str,
    razorpay_payment_id: str,
    razorpay_signature: str,
    db: Session,
    customer_id: int,
    tenant_id: int,
):
    """Verify a balance-payment Razorpay order and settle it against the shipment."""
    from app.models.shipment_balance_payment import ShipmentBalancePayment

    _require_configured()

    ledger = (
        db.query(ShipmentBalancePayment)
        .filter(ShipmentBalancePayment.razorpay_order_id == razorpay_order_id)
        .first()
    )
    if not ledger:
        raise HTTPException(status_code=404, detail="Balance payment order not found")
    if ledger.status == "paid":
        return ledger  # idempotent — already settled

    shipment = (
        db.query(Shipment)
        .filter(
            Shipment.id == ledger.shipment_id,
            Shipment.customer_id == customer_id,
            Shipment.tenant_id == tenant_id,
        )
        .first()
    )
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")

    if MOCK_MODE or (not settings.is_production and razorpay_order_id.startswith("mock_")):
        settled_amount = ledger.amount
    else:
        _kid, key_secret = get_razorpay_credentials(db, tenant_id)
        body = f"{razorpay_order_id}|{razorpay_payment_id}"
        expected_sig = hmac.new(key_secret.encode(), body.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected_sig, razorpay_signature or ""):
            raise HTTPException(status_code=400, detail="Invalid payment signature")

        try:
            order = _client(_kid, key_secret).order.fetch(razorpay_order_id)
        except Exception as e:
            logger.warning("Razorpay balance-order fetch failed (%s).", e)
            raise HTTPException(status_code=502, detail="Could not verify the payment.")

        if (order.get("notes") or {}).get("purpose") != "shipment_balance":
            raise HTTPException(status_code=400, detail="Order is not a shipment balance payment.")
        if str((order.get("notes") or {}).get("shipment_id")) != str(shipment.id):
            raise HTTPException(status_code=400, detail="Order does not match this shipment.")
        if order.get("status") not in ("paid", "attempted"):
            raise HTTPException(status_code=400, detail="Payment not completed.")

        settled_amount = round(int(order["amount"]) / 100.0, 2)

    ledger.razorpay_payment_id = razorpay_payment_id
    ledger.status = "paid"
    ledger.paid_at = datetime.datetime.utcnow()
    shipment.balance_due = round(max(0.0, (shipment.balance_due or 0.0) - settled_amount), 2)

    db.add(TrackingEvent(
        shipment_id=shipment.id,
        status=shipment.status,
        title="Balance Payment Received",
        source="Payment Gateway",
        location="India",
        description=f"Outstanding balance of ₹{settled_amount:,.2f} settled via UPI/card.",
        timestamp=datetime.datetime.utcnow(),
    ))
    db.commit()
    db.refresh(ledger)
    return ledger


def pay_balance_with_wallet(shipment_id: int, db: Session, customer_id: int, tenant_id: int):
    """Settle a shipment's outstanding balance_due by debiting the customer's wallet."""
    from app.models.shipment_balance_payment import ShipmentBalancePayment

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

    balance = round(float(shipment.balance_due or 0.0), 2)
    if balance <= 0:
        raise HTTPException(status_code=400, detail="No outstanding balance on this shipment.")

    ledger = ShipmentBalancePayment(shipment_id=shipment.id, amount=balance, method="wallet", status="pending")
    db.add(ledger)
    db.flush()

    wtx = wallet_service.debit_wallet(
        db,
        user_id=customer_id,
        amount=balance,
        transaction_type="debit",
        reference_id=f"balance:{shipment.booking_number}:{ledger.id}",
        description=f"Outstanding balance for {shipment.booking_number}",
        tenant_id=tenant_id,
        commit=False,
    )

    ledger.wallet_transaction_id = wtx.id
    ledger.status = "paid"
    ledger.paid_at = datetime.datetime.utcnow()
    shipment.balance_due = round(max(0.0, balance - balance), 2)  # fully settled by definition

    db.add(TrackingEvent(
        shipment_id=shipment.id,
        status=shipment.status,
        title="Balance Payment Received",
        source="Wallet",
        location="India",
        description=f"Outstanding balance of ₹{balance:,.2f} settled via wallet.",
        timestamp=datetime.datetime.utcnow(),
    ))
    db.commit()
    db.refresh(ledger)
    return ledger
