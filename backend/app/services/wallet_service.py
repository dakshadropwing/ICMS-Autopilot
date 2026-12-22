"""
Customer Wallet Service.

Provides authoritative database balance tracking, credits, debits,
and atomic checkout payments with transaction ledger auditing.
"""
import datetime
import logging
from typing import Optional, Dict, Any, List
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.wallet import WalletAccount, WalletTransaction
from app.models.user import User

logger = logging.getLogger("icms.wallet")


def get_or_create_wallet(db: Session, user_id: int, tenant_id: int, for_update: bool = False) -> WalletAccount:
    """Retrieve user's wallet account or initialize it with default balance. Tenant-isolated.

    `for_update` locks the wallet row (SELECT ... FOR UPDATE) so concurrent
    credit/debit calls for the same wallet serialize instead of racing on a
    stale in-memory balance.
    """
    query = (
        db.query(WalletAccount)
        .join(User)
        .filter(WalletAccount.user_id == user_id, User.tenant_id == tenant_id)
    )
    if for_update:
        query = query.with_for_update()
    wallet = query.first()
    if not wallet:
        owner = db.query(User).filter(User.id == user_id).first()
        w_type = "staff" if (owner and owner.role in ("pickup_executive", "driver", "rider", "operations", "sales", "hub_manager", "finance", "admin", "superadmin")) else "customer"
        wallet = WalletAccount(
            tenant_id=tenant_id or (owner.tenant_id if owner else None),
            user_id=user_id,
            wallet_type=w_type,
            balance=0.0,
            reserved_balance=0.0,
            currency="INR",
            is_active=True,
        )
        db.add(wallet)
        db.commit()
        db.refresh(wallet)

    return wallet


def credit_wallet(
    db: Session,
    user_id: int,
    amount: float,
    transaction_type: str = "credit",
    reference_id: Optional[str] = None,
    description: Optional[str] = None,
    tenant_id: Optional[int] = None,
    commit: bool = True,
) -> WalletTransaction:
    """Add funds to user's wallet and record transaction. Tenant-isolated.

    When `commit` is False the caller owns the transaction boundary (the row is
    flushed, not committed) so the credit can be part of a larger atomic unit
    such as a cancellation refund.
    """
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Credit amount must be positive.")

    # If tenant_id not provided, fetch it from user
    if tenant_id is None:
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        tenant_id = user.tenant_id

    wallet = get_or_create_wallet(db, user_id, tenant_id, for_update=True)
    if not wallet.is_active:
        raise HTTPException(status_code=400, detail="Wallet account is suspended.")

    # Re-check idempotency under the row lock: a concurrent request for the
    # same reference (e.g. a Razorpay order retried) may have committed while
    # we were waiting for the lock.
    if reference_id:
        dup = (
            db.query(WalletTransaction)
            .filter(
                WalletTransaction.user_id == user_id,
                WalletTransaction.reference_id == reference_id,
                WalletTransaction.transaction_type == transaction_type,
            )
            .first()
        )
        if dup:
            return dup

    now = datetime.datetime.utcnow()
    wallet.balance = round(wallet.balance + amount, 2)
    wallet.last_transaction_at = now
    wallet.updated_at = now

    tx = WalletTransaction(
        tenant_id=wallet.tenant_id or tenant_id,
        wallet_id=wallet.id,
        user_id=user_id,
        amount=amount,
        transaction_type=transaction_type,
        status="completed",
        reference_id=reference_id,
        description=description or f"Wallet credit of ₹{amount:,.2f}",
        balance_after=wallet.balance,
    )
    db.add(tx)
    if commit:
        db.commit()
        db.refresh(tx)
        db.refresh(wallet)
    else:
        db.flush()
    return tx


def debit_wallet(
    db: Session,
    user_id: int,
    amount: float,
    transaction_type: str = "debit",
    reference_id: Optional[str] = None,
    description: Optional[str] = None,
    tenant_id: Optional[int] = None,
    commit: bool = True,
    dedupe: bool = False,
) -> WalletTransaction:
    """Debit funds from user's wallet for checkout or order deduction. Tenant-isolated.

    `commit=False` lets the caller fold the debit into a larger atomic unit
    (e.g. debit + shipment status update in one transaction).

    `dedupe=True` makes the debit idempotent on `(user_id, reference_id,
    transaction_type)` — if a matching transaction already exists (a retry), the
    existing one is returned instead of debiting again. Only enable this where
    the reference identifies a single logical charge; do NOT enable it for
    references reused across multiple legitimate partial debits.
    """
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Debit amount must be positive.")

    # If tenant_id not provided, fetch it from user
    if tenant_id is None:
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        tenant_id = user.tenant_id

    wallet = get_or_create_wallet(db, user_id, tenant_id, for_update=True)
    if not wallet.is_active:
        raise HTTPException(status_code=400, detail="Wallet account is suspended.")

    # Idempotency re-check under the row lock: a concurrent/retried debit for the
    # same reference may have already committed while we waited for the lock.
    if dedupe and reference_id:
        dup = (
            db.query(WalletTransaction)
            .filter(
                WalletTransaction.user_id == user_id,
                WalletTransaction.reference_id == reference_id,
                WalletTransaction.transaction_type == transaction_type,
            )
            .first()
        )
        if dup:
            return dup

    if wallet.balance < amount:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Insufficient wallet balance. Available: ₹{wallet.balance:,.2f}, Required: ₹{amount:,.2f}",
        )

    now = datetime.datetime.utcnow()
    wallet.balance = round(wallet.balance - amount, 2)
    wallet.last_transaction_at = now
    wallet.updated_at = now

    tx = WalletTransaction(
        tenant_id=wallet.tenant_id or tenant_id,
        wallet_id=wallet.id,
        user_id=user_id,
        amount=-amount,
        transaction_type=transaction_type,
        status="completed",
        reference_id=reference_id,
        description=description or f"Wallet debit for booking {reference_id}",
        balance_after=wallet.balance,
    )
    db.add(tx)
    if commit:
        db.commit()
        db.refresh(tx)
        db.refresh(wallet)
    else:
        db.flush()
    return tx


def get_wallet_history(db: Session, user_id: int, tenant_id: int, limit: int = 50) -> List[WalletTransaction]:
    """Return transaction history for user's wallet. Tenant-isolated."""
    return (
        db.query(WalletTransaction)
        .join(User, WalletTransaction.user_id == User.id)
        .filter(WalletTransaction.user_id == user_id, User.tenant_id == tenant_id)
        .order_by(WalletTransaction.created_at.desc())
        .limit(limit)
        .all()
    )
