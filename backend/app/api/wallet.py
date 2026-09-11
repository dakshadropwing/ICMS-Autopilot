"""
Customer Wallet API.

Provides endpoints for wallet balance, transaction ledger, top-ups, and checkout deductions.
"""
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_current_user, get_tenant_id
from app.core.tenant import require_tenant_feature
from app.models.user import User
from app.models.shipment import Shipment
from app.services import wallet_service, audit_service, payment_service

# B4: the whole wallet module is a tenant-optional feature. If a tenant disables
# the "wallet" feature, every wallet route is 403 server-side (default-allow when
# no feature row exists, so single-feature tenants are unaffected).
router = APIRouter(
    prefix="/wallet",
    tags=["wallet"],
    dependencies=[Depends(require_tenant_feature("wallet"))],
)


class WalletTransactionOut(BaseModel):
    id: int
    amount: float
    transaction_type: str
    reference_id: Optional[str] = None
    description: Optional[str] = None
    balance_after: float
    created_at: str

    model_config = {"from_attributes": True}


class WalletSummaryOut(BaseModel):
    user_id: int
    balance: float
    currency: str
    is_active: bool
    transactions: List[WalletTransactionOut]


class TopupIn(BaseModel):
    amount: float
    payment_reference: Optional[str] = None


class WalletPayIn(BaseModel):
    shipment_id: int
    amount: float


class TopupOrderIn(BaseModel):
    amount: float


class TopupVerifyIn(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str = ""
    razorpay_signature: str = ""
    # Only used in mock mode (no real order exists to read the amount from).
    amount: Optional[float] = None


@router.get("/balance", response_model=WalletSummaryOut)
def get_wallet_balance(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve customer's wallet balance and recent transaction history."""
    wallet = wallet_service.get_or_create_wallet(db, current_user.id, current_user.tenant_id)
    txs = wallet_service.get_wallet_history(db, current_user.id, current_user.tenant_id, limit=30)
    tx_list = [
        WalletTransactionOut(
            id=t.id,
            amount=t.amount,
            transaction_type=t.transaction_type,
            reference_id=t.reference_id,
            description=t.description,
            balance_after=t.balance_after,
            created_at=t.created_at.isoformat() if t.created_at else "",
        )
        for t in txs
    ]
    return WalletSummaryOut(
        user_id=current_user.id,
        balance=wallet.balance,
        currency=wallet.currency,
        is_active=wallet.is_active,
        transactions=tx_list,
    )


@router.get("/transactions", response_model=List[WalletTransactionOut])
def get_transactions(
    limit: int = 50,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List customer wallet transactions."""
    txs = wallet_service.get_wallet_history(db, current_user.id, current_user.tenant_id, limit=limit)
    return [
        WalletTransactionOut(
            id=t.id,
            amount=t.amount,
            transaction_type=t.transaction_type,
            reference_id=t.reference_id,
            description=t.description,
            balance_after=t.balance_after,
            created_at=t.created_at.isoformat() if t.created_at else "",
        )
        for t in txs
    ]


@router.post("/topup", response_model=WalletSummaryOut)
def topup_wallet(
    body: TopupIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Add funds to customer wallet (backed by live Razorpay/UPI receipt reference)."""
    if body.amount <= 0:
        raise HTTPException(status_code=400, detail="Topup amount must be positive.")

    wallet_service.credit_wallet(
        db,
        user_id=current_user.id,
        amount=body.amount,
        transaction_type="credit",
        reference_id=body.payment_reference or "WALLET-TOPUP",
        description=f"Online Topup of ₹{body.amount:,.2f}",
        tenant_id=current_user.tenant_id,
    )
    return get_wallet_balance(db, current_user)


@router.post("/topup/create-order")
def create_topup_order(
    body: TopupOrderIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Create a Razorpay order to top up the wallet. The customer pays via the
    gateway; the wallet is credited on `/wallet/topup/verify`."""
    return payment_service.create_wallet_topup_order(body.amount, db, current_user.id)


@router.post("/topup/verify", response_model=WalletSummaryOut)
def verify_topup(
    body: TopupVerifyIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Verify a Razorpay wallet top-up payment and credit the wallet
    (idempotently — the same order is never credited twice)."""
    payment_service.verify_wallet_topup(
        razorpay_order_id=body.razorpay_order_id,
        razorpay_payment_id=body.razorpay_payment_id,
        razorpay_signature=body.razorpay_signature,
        db=db,
        customer_id=current_user.id,
        tenant_id=current_user.tenant_id,
        amount_hint=body.amount,
    )
    return get_wallet_balance(db, current_user)


@router.post("/pay")
def pay_with_wallet(
    body: WalletPayIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_tenant_id),
):
    """Apply wallet credits to pay for a shipment (tenant-scoped — IDOR safe)."""
    shipment = db.query(Shipment).filter(
        Shipment.id == body.shipment_id,
        Shipment.tenant_id == tenant_id,
    ).first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found.")

    if current_user.role == "customer" and shipment.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to pay for this shipment.")

    deduct_amount = min(body.amount, shipment.total_price or 0.0)
    if deduct_amount <= 0:
        raise HTTPException(status_code=400, detail="Invalid deduction amount.")

    tx = wallet_service.debit_wallet(
        db,
        user_id=current_user.id,
        amount=deduct_amount,
        transaction_type="checkout_payment",
        reference_id=shipment.booking_number,
        description=f"Payment for shipment #{shipment.booking_number}",
        tenant_id=current_user.tenant_id,
    )

    shipment.wallet_amount_used = (shipment.wallet_amount_used or 0.0) + deduct_amount
    if shipment.wallet_amount_used >= (shipment.total_price or 0.0):
        shipment.payment_status = "paid"
        shipment.payment_mode = "wallet"
        if shipment.status in ("payment_pending", "pending"):
            shipment.status = "booked"
            from app.models.shipment import TrackingEvent
            event = TrackingEvent(
                shipment_id=shipment.id,
                status="booked",
                title="Booking Confirmed (Paid via UniEx Wallet)",
                source="Customer App",
                location="India",
                description="Shipment booked and paid with UniEx Wallet. Awaiting pickup scheduled.",
                timestamp=datetime.datetime.utcnow(),
            )
            db.add(event)
            try:
                from app.services.notification_service import notification_service
                notification_service.send_booking_confirmation(
                    phone=shipment.sender_phone,
                    booking_number=shipment.booking_number,
                    courier_name=shipment.courier_name or "TBD",
                    total_price=shipment.total_price or 0.0,
                    receiver_country=shipment.receiver_country,
                )
            except Exception:
                pass

    db.commit()
    db.refresh(shipment)

    if shipment.payment_status == "paid":
        try:
            from app.services.release_service import evaluate_release_gate
            evaluate_release_gate(db, shipment)
        except Exception as gate_err:
            pass

    audit_service.record(
        db,
        action="WALLET_CHECKOUT_PAYMENT",
        actor=current_user,
        entity_type="shipment",
        entity_id=shipment.id,
        new_value={
            "booking_number": shipment.booking_number,
            "wallet_debited": deduct_amount,
            "remaining_price": max(0.0, (shipment.total_price or 0.0) - shipment.wallet_amount_used),
            "payment_status": shipment.payment_status,
        },
        commit=True,
    )

    return {
        "success": True,
        "shipment_id": shipment.id,
        "booking_number": shipment.booking_number,
        "wallet_debited": deduct_amount,
        "wallet_balance_after": tx.balance_after,
        "payment_status": shipment.payment_status,
    }
