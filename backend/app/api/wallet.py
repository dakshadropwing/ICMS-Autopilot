"""
Customer Wallet API.

Provides endpoints for wallet balance, transaction ledger, top-ups, and checkout deductions.
"""
import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_current_user, get_tenant_id, require_role
from app.core.tenant import require_tenant_feature
from app.core.idempotency import get_cached_idempotency_response, save_idempotency_response
from app.models.audit_log import AuditLog
from app.models.finance_budget import BudgetAutomationAlert, BudgetChangeRequest, FinanceBudget
from app.models.user import User
from app.models.shipment import Shipment
from app.services import wallet_service, wallet_budget_service, audit_service, payment_service
from app.services.shipment_service import auto_assign_pickup

router = APIRouter(
    prefix="/wallet",
    tags=["wallet"],
    dependencies=[Depends(require_tenant_feature("wallet"))],
)


class WalletTransactionOut(BaseModel):
    id: int
    wallet_id: Optional[int] = None
    amount: float
    credit_amount: float = 0.0
    debit_amount: float = 0.0
    transaction_type: str
    status: str = "completed"
    reference_id: Optional[str] = None
    related_payment_id: Optional[int] = None
    related_invoice_id: Optional[int] = None
    description: Optional[str] = None
    balance_after: float
    created_at: str

    model_config = {"from_attributes": True}


class WalletSummaryOut(BaseModel):
    wallet_id: Optional[int] = None
    wallet_code: Optional[str] = None
    wallet_type: str = "customer"
    user_id: int
    balance: float
    reserved_balance: float = 0.0
    available_balance: float = 0.0
    currency: str
    is_active: bool
    last_transaction_date: Optional[str] = None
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
    from_date: Optional[str] = None,
    to_date: Optional[str] = None,
    transaction_type: Optional[str] = None,
    tx_status: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations")),
):
    """Admin/finance wallet lookup by Wallet ID (W-12 or 12), Employee ID (E-102),
    User ID, email, name, or phone with filtered transaction ledger."""
    scope_tenant = None if current_user.role == "superadmin" else tenant_id
    if current_user.role != "superadmin" and tenant_id is None:
        raise HTTPException(status_code=400, detail="Tenant context is required for wallet lookup.")

    user = wallet_budget_service._wallet_owner_lookup(db, scope_tenant, q)
    if not user:
        raise HTTPException(status_code=404, detail="No wallet or user found matching that identifier.")

    lookup_tenant_id = user.tenant_id
    wallet = wallet_service.get_or_create_wallet(db, user.id, lookup_tenant_id)
    tx_dicts = wallet_budget_service.get_filtered_wallet_transactions(
        db,
        user_id=user.id,
        tenant_id=lookup_tenant_id,
        from_date=from_date,
        to_date=to_date,
        transaction_type=transaction_type,
        tx_status=tx_status,
        search=search,
        limit=100,
    )
    reserved = round(float(wallet.reserved_balance or 0.0), 2)
    bal = round(float(wallet.balance or 0.0), 2)
    return AdminWalletLookupOut(
        wallet_id=wallet.id,
        wallet_code=f"W-{wallet.id}",
        wallet_type=wallet.wallet_type or ("staff" if user.role != "customer" else "customer"),
        user_id=user.id,
        full_name=user.full_name,
        email=user.email,
        phone=user.phone,
        role=user.role,
        balance=bal,
        reserved_balance=reserved,
        available_balance=round(max(0.0, bal - reserved), 2),
        currency=wallet.currency,
        is_active=wallet.is_active,
        last_transaction_date=wallet.last_transaction_at.isoformat() if wallet.last_transaction_at else None,
        transactions=[WalletTransactionOut(**d) for d in tx_dicts],
    )


@router.get("/admin/wallets")
def admin_list_wallets(
    q: Optional[str] = None,
    wallet_type: Optional[str] = None,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations")),
):
    scope_tenant = None if current_user.role == "superadmin" else tenant_id
    return wallet_budget_service.list_tenant_wallets(db, scope_tenant, q=q, wallet_type=wallet_type)


@router.get("/admin/transactions/export")
def export_admin_wallet_transactions(
    user_id: int,
    from_date: Optional[str] = None,
    to_date: Optional[str] = None,
    transaction_type: Optional[str] = None,
    tx_status: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("superadmin", "admin", "finance")),
):
    owner = db.query(User).filter(User.id == user_id).first()
    if not owner or (current_user.role != "superadmin" and owner.tenant_id != tenant_id):
        raise HTTPException(404, "Wallet owner not found.")
    csv_text = wallet_budget_service.export_wallet_transactions_csv(
        db,
        user_id=owner.id,
        tenant_id=owner.tenant_id,
        from_date=from_date,
        to_date=to_date,
        transaction_type=transaction_type,
        tx_status=tx_status,
        search=search,
    )
    return Response(
        content=csv_text,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="wallet-ledger-{owner.id}.csv"'},
    )


class BudgetUpsertIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    budget_name: Optional[str] = None
    category: str = "general"
    department: Optional[str] = None
    employee_id: Optional[int] = None
    vendor_code: Optional[str] = None
    fiscal_period: str
    currency: str = "INR"
    allocated_amount: float = Field(..., ge=0)
    warning_threshold_pct: float = Field(80.0, ge=1, le=100)
    hub_id: Optional[int] = None
    effective_from: Optional[str] = None
    effective_to: Optional[str] = None
    notes: Optional[str] = None


class BudgetSpendIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    amount: float = Field(..., gt=0)
    reference: Optional[str] = None
    notes: Optional[str] = None


class BudgetChangeReqIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    budget_id: int
    request_type: str = "increase"  # increase | transfer
    amount: float = Field(..., gt=0)
    reason: str = Field(..., min_length=3)
    target_budget_id: Optional[int] = None


class BudgetReqDecisionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: str  # approve | reject
    review_notes: Optional[str] = None


@router.get("/admin/budgets")
def admin_list_budgets(
    fiscal_period: Optional[str] = None,
    category: Optional[str] = None,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations", "hub_manager")),
):
    return wallet_budget_service.list_budgets(db, tenant_id, fiscal_period=fiscal_period, category=category)


@router.post("/admin/budgets", status_code=201)
def admin_upsert_budget(
    payload: BudgetUpsertIn,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("superadmin", "admin", "finance")),
):
    b = wallet_budget_service.create_or_update_budget(db, tenant_id, payload.model_dump(), current_user)
    return wallet_budget_service.serialize_budget(b)


@router.post("/admin/budgets/{budget_id}/spend")
def admin_spend_budget(
    budget_id: int,
    payload: BudgetSpendIn,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations")),
):
    b = wallet_budget_service.record_budget_expenditure(
        db, tenant_id, budget_id, payload.amount, payload.reference, payload.notes, current_user
    )
    return wallet_budget_service.serialize_budget(b)


@router.get("/admin/budgets/requests")
def admin_list_budget_requests(
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations", "hub_manager")),
):
    rows = (
        db.query(BudgetChangeRequest)
        .filter(BudgetChangeRequest.tenant_id == tenant_id)
        .order_by(BudgetChangeRequest.created_at.desc(), BudgetChangeRequest.id.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "budget_id": r.budget_id,
            "target_budget_id": r.target_budget_id,
            "request_type": r.request_type,
            "amount": r.amount,
            "reason": r.reason,
            "status": r.status,
            "review_notes": r.review_notes,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]


@router.post("/admin/budgets/requests", status_code=201)
def admin_request_budget_change(
    payload: BudgetChangeReqIn,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations", "hub_manager")),
):
    r = wallet_budget_service.request_budget_change(
        db,
        tenant_id=tenant_id,
        budget_id=payload.budget_id,
        request_type=payload.request_type,
        amount=payload.amount,
        reason=payload.reason,
        target_budget_id=payload.target_budget_id,
        actor=current_user,
    )
    return {"id": r.id, "budget_id": r.budget_id, "request_type": r.request_type, "amount": r.amount, "status": r.status}


@router.post("/admin/budgets/requests/{request_id}/decision")
def admin_decide_budget_request(
    request_id: int,
    payload: BudgetReqDecisionIn,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("superadmin", "admin", "finance")),
):
    r = wallet_budget_service.decide_budget_change_request(
        db,
        tenant_id=tenant_id,
        request_id=request_id,
        action=payload.action,
        review_notes=payload.review_notes,
        actor=current_user,
    )
    return {"id": r.id, "status": r.status, "amount": r.amount}


@router.post("/admin/budgets/scan")
def admin_scan_budgets(
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations")),
):
    return wallet_budget_service.run_budget_controls_scan(db, tenant_id, actor=current_user)


@router.get("/admin/budgets/alerts")
def admin_list_budget_alerts(
    include_resolved: bool = False,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations", "hub_manager")),
):
    q = db.query(BudgetAutomationAlert).filter(BudgetAutomationAlert.tenant_id == tenant_id)
    if not include_resolved:
        q = q.filter(BudgetAutomationAlert.is_resolved.is_(False))
    rows = q.order_by(BudgetAutomationAlert.created_at.desc(), BudgetAutomationAlert.id.desc()).all()
    return [
        {
            "id": a.id,
            "budget_id": a.budget_id,
            "alert_type": a.alert_type,
            "severity": a.severity,
            "title": a.title,
            "message": a.message,
            "is_resolved": a.is_resolved,
            "created_at": a.created_at.isoformat() if a.created_at else None,
        }
        for a in rows
    ]


@router.post("/admin/budgets/alerts/{alert_id}/resolve")
def admin_resolve_budget_alert(
    alert_id: int,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("superadmin", "admin", "finance", "operations")),
):
    a = db.query(BudgetAutomationAlert).filter(BudgetAutomationAlert.id == alert_id, BudgetAutomationAlert.tenant_id == tenant_id).first()
    if not a:
        raise HTTPException(404, "Budget alert not found.")
    a.is_resolved = True
    a.resolved_by_user_id = current_user.id
    a.resolved_at = datetime.datetime.utcnow()
    db.commit()
    return {"id": a.id, "is_resolved": True}


@router.get("/admin/audit-trail")
def admin_wallet_budget_audit(
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("superadmin", "admin", "finance")),
):
    rows = (
        db.query(AuditLog)
        .filter(
            AuditLog.tenant_id == tenant_id,
            AuditLog.entity_type.in_(("FinanceBudget", "BudgetChangeRequest", "wallet_account", "staff_incentive")),
        )
        .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": r.id,
            "action": r.action,
            "entity_type": r.entity_type,
            "entity_id": r.entity_id,
            "actor_email": getattr(r, "actor_email", None),
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]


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
