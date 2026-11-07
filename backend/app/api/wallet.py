"""
Customer Wallet API.

Provides endpoints for wallet balance, transaction ledger, top-ups, and checkout deductions.
"""
import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_current_user, get_tenant_id, require_role
from app.core.tenant import require_tenant_feature
from app.core.idempotency import get_cached_idempotency_response, save_idempotency_response
from app.models.user import User
from app.models.shipment import Shipment
from app.services import wallet_service, audit_service, payment_service
from app.services.shipment_service import auto_assign_pickup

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


class AdminWalletLookupOut(WalletSummaryOut):
    full_name: Optional[str] = None
    email: str
    phone: Optional[str] = None
    role: str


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


@router.get("/admin/lookup", response_model=AdminWalletLookupOut)
def admin_lookup_wallet(
    q: str,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations")),
):
    """Admin/finance wallet lookup for any user by id, email, or phone —
    the customer-facing endpoints above only ever look at the caller's own
    wallet. `q` is matched, in order: exact numeric id, then a partial
    (case-insensitive) match on email or phone. Superadmin searches across
    all tenants; every other role is scoped to their own tenant.
    """
    query = db.query(User)
    if current_user.role != "superadmin":
        if tenant_id is None:
            # `User.tenant_id == None` would match users with no tenant: refuse instead
            raise HTTPException(status_code=400, detail="Tenant context is required for wallet lookup.")
        query = query.filter(User.tenant_id == tenant_id)

    user: Optional[User] = None
    q_stripped = q.strip()
    if q_stripped.isdigit():
        user = query.filter(User.id == int(q_stripped)).first()
    if not user:
        like = f"%{q_stripped}%"
        user = query.filter((User.email.ilike(like)) | (User.phone.ilike(like))).first()

    if not user:
        raise HTTPException(status_code=404, detail="No user found matching that id, email, or phone.")

    lookup_tenant_id = user.tenant_id
    wallet = wallet_service.get_or_create_wallet(db, user.id, lookup_tenant_id)
    txs = wallet_service.get_wallet_history(db, user.id, lookup_tenant_id, limit=50)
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
    return AdminWalletLookupOut(
        user_id=user.id,
        full_name=user.full_name,
        email=user.email,
        phone=user.phone,
        role=user.role,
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
    current_user: User = Depends(require_role("customer")),
    tenant_id: int = Depends(get_tenant_id),
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
):
    """Apply wallet credits to pay for a shipment (tenant-scoped — IDOR safe).

    Customer-only: staff wallets hold incentive payouts, not funds meant to
    be spent down against a customer's shipment balance.

    Money-safety: the shipment row is locked for the whole read-modify-write so
    concurrent /pay calls serialise; an already-paid shipment is a no-op; the
    deduction is capped to the *remaining* balance due (never the full price
    again); and the debit + shipment update commit as one transaction. An
    optional Idempotency-Key makes client retries return the first result.
    """
    endpoint = "POST /wallet/pay"
    body_bytes = body.model_dump_json().encode("utf-8")
    cached = get_cached_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes)
    if cached:
        _status, data = cached
        return data

    # Ensure the wallet row exists BEFORE we take the shipment lock — first-time
    # wallet creation commits, which would otherwise release the shipment lock.
    wallet_service.get_or_create_wallet(db, current_user.id, current_user.tenant_id)

    # Lock the shipment so two concurrent /pay calls can't both read a stale
    # wallet_amount_used and double-charge.
    shipment = db.query(Shipment).filter(
        Shipment.id == body.shipment_id,
        Shipment.tenant_id == tenant_id,
    ).with_for_update().first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found.")

    if shipment.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to pay for this shipment.")

    total_price = round(shipment.total_price or 0.0, 2)

    # Already settled — idempotent no-op, never debit again.
    if shipment.payment_status == "paid":
        db.commit()  # release the lock
        result = {
            "success": True,
            "shipment_id": shipment.id,
            "booking_number": shipment.booking_number,
            "wallet_debited": 0.0,
            "already_paid": True,
            "payment_status": "paid",
        }
        if idempotency_key:
            save_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes, 200, result)
        return result

    already_used = round(shipment.wallet_amount_used or 0.0, 2)
    remaining = round(total_price - already_used, 2)
    # Cap to what is actually still due — prevents over-charging past the price.
    deduct_amount = round(min(body.amount, remaining), 2)
    if deduct_amount <= 0:
        raise HTTPException(status_code=400, detail="Nothing further is due on this shipment.")

    tx = wallet_service.debit_wallet(
        db,
        user_id=current_user.id,
        amount=deduct_amount,
        transaction_type="checkout_payment",
        reference_id=shipment.booking_number,
        description=f"Payment for shipment #{shipment.booking_number}",
        tenant_id=current_user.tenant_id,
        commit=False,  # fold into the single transaction below
    )

    shipment.wallet_amount_used = round(already_used + deduct_amount, 2)
    if shipment.wallet_amount_used >= total_price:
        shipment.payment_status = "paid"
        shipment.payment_mode = "wallet"
        if shipment.status in ("payment_pending", "pending"):
            shipment.status = "booked"
            from app.models.tracking import TrackingEvent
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
            auto_assign_pickup(db, shipment)

    # Single commit: wallet debit + shipment update are atomic.
    db.commit()
    db.refresh(shipment)
    db.refresh(tx)

    if shipment.payment_status == "paid":
        try:
            from app.services.notification_service import notification_service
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
        try:
            from app.services.release_service import evaluate_release_gate
            evaluate_release_gate(db, shipment)
        except Exception:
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
            "remaining_price": max(0.0, total_price - shipment.wallet_amount_used),
            "payment_status": shipment.payment_status,
        },
        commit=True,
    )

    result = {
        "success": True,
        "shipment_id": shipment.id,
        "booking_number": shipment.booking_number,
        "wallet_debited": deduct_amount,
        "wallet_balance_after": tx.balance_after,
        "payment_status": shipment.payment_status,
    }
    if idempotency_key:
        save_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes, 200, result)
    return result
