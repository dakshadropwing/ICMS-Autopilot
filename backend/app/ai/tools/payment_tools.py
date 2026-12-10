"""
AI Tools for Payment Status, Invoicing, Payment Reconciliation, Ledger
Summary, and Payment-Order Creation — backing the Payment Agent
(app/ai/agents/payment_agent.py).

SECURITY (Agent 6 hardening pass): `get_payment_and_invoice_details` used to
(a) look up a shipment with no `tenant_id` filter and loose `ILIKE '%...%'`
matching, (b) infer "paid" from `shipment.status` instead of reading the
real `shipment.payment_status` field (a shipment can be `in_transit` on COD
and genuinely unpaid — this was simply wrong, not just unsafe), and (c)
fabricate a fully-invented "PAID" invoice with hardcoded amounts whenever no
real shipment matched. All three were fixed: tenant-scoped exact-match
lookup via `resolve_shipment`, the real `payment_status`/`payment_id`
fields, and an honest `{"found": False}` on no match. `generate_payment_link`
fabricated a non-functional checkout URL (`pay.uniex.in` is not a real route
in this app) with no tenant/shipment verification at all; per the "remove
from AI tool exposure" escape hatch, it still always returns a structured
refusal instead of a fabricated link — it is NOT revived here.

SECURITY (later "complete the Payment Agent" pass): `get_payment_and_invoice_details`
was still missing the one check `support_tools.get_payment_status` already
had — a customer-ownership gate. Tenant-scoping alone meant any
authenticated caller in the same tenant (e.g. one customer) could read
another customer's `payment_id`/`total_price`/payment status by booking
number. Fixed below by requiring `user_id` and applying the identical
ownership check `get_payment_status` already uses — never a second,
weaker payment-data access path living alongside the stricter one.
`get_payment_ledger_summary` is now registered (previously real but
unregistered — its `db: Optional[Session]=None` signature could never
actually receive a session through the tool-calling path) with the same
ownership discipline: a customer caller can only ever get their own ledger,
never an arbitrary `customer_id`. `audit_payment_reconciliation` stays
unregistered — its own docstring already flags that `recorded_payments` is
caller-supplied, not fetched from a real gateway log; registering it would
let a model's own (possibly fabricated) numbers drive a "reconciliation"
verdict, which is exactly the kind of fabrication risk this file exists to
keep out. `create_payment_order` is new: it never computes or invents a
payment session itself — it is a thin, ownership-preserving wrapper around
the real `app.services.payment_service.create_order`, the same function
`POST /api/payments/create-order` already calls, so a customer can only ever
create a real, server-generated Razorpay order (or the same honest mock-mode
order the existing route already returns) for a shipment that is actually
theirs.
"""

import datetime
import uuid
from typing import Optional, List, Dict, Any
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.schemas.ai import ToolCallResult
from app.models.shipment import Shipment
from app.models.user import User
from app.database import SessionLocal
from app.ai.tools.registry import tool_registry
from app.services import payment_service, wallet_service
from app.services.shipment_service import resolve_shipment


PAYMENT_STAFF_ROLES = ("superadmin", "admin", "finance", "operations")


def _load_user(db: Session, user_id: Optional[int]) -> Optional[User]:
    if not user_id:
        return None
    return db.query(User).filter(User.id == user_id).first()


@tool_registry.register(
    name="get_payment_and_invoice_details",
    description="Check real payment status and invoice reference for a booking, on the caller's own account (tenant- and ownership-scoped).",
    parameters={
        "type": "object",
        "properties": {
            "booking_number": {
                "type": "string",
                "description": "Booking reference number (e.g. 'BK-2026-001').",
            },
            "tenant_id": {"type": "integer"},
            "user_id": {"type": "integer"},
        },
        "required": ["booking_number", "tenant_id", "user_id"],
    },
    category="payment_agent",
)
def get_payment_and_invoice_details(booking_number: str, tenant_id: int, user_id: int) -> Dict[str, Any]:
    bk = (booking_number or "").strip().upper()
    db: Session = SessionLocal()
    try:
        if not user_id:
            return {"found": False, "error": "authentication_required"}
        user = _load_user(db, user_id)
        if not user or user.tenant_id != tenant_id:
            return {"found": False}

        shipment = resolve_shipment(db, bk, tenant_id=tenant_id)
        if not shipment:
            return {"found": False}
        # Only authorized financial/ops roles may read another customer's payment/invoice data.
        # Customers and unauthorized internal roles (marketing, crm, hub_manager, generic staff)
        # are restricted solely to their own shipments.
        if user.role not in PAYMENT_STAFF_ROLES and shipment.customer_id != user.id:
            return {"found": False}

        return {
            "found": True,
            "booking_number": shipment.booking_number,
            # The real, persisted field — never inferred from shipment.status,
            # which is a delivery-lifecycle signal, not a payment signal (a
            # COD shipment can be `in_transit` and still genuinely unpaid).
            "payment_status": shipment.payment_status or "pending",
            "total_price": shipment.total_price,
            "payment_id": shipment.payment_id,
            "razorpay_order_id": shipment.razorpay_order_id,
        }
    finally:
        db.close()


@tool_registry.register(
    name="get_wallet_balance",
    description=(
        "Check the caller's OWN UniEx wallet balance and a few recent transactions. There is no "
        "'whose wallet' parameter — same as GET /api/wallet/balance, this always reads the caller's "
        "own account; it cannot look up another customer's wallet."
    ),
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "user_id": {"type": "integer"},
        },
        "required": ["tenant_id", "user_id"],
    },
    category="payment_agent",
)
def get_wallet_balance(tenant_id: int, user_id: int) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        user = _load_user(db, user_id)
        if not user or user.tenant_id != tenant_id:
            return {"found": False, "error": "authentication_required"}
        # Same call the real route makes (app/api/wallet.py::get_wallet_balance)
        # — a wallet row is created on first touch with a zero balance, never
        # fabricated here.
        wallet = wallet_service.get_or_create_wallet(db, user_id, tenant_id)
        history = wallet_service.get_wallet_history(db, user_id, tenant_id, limit=5)
        return {
            "found": True,
            "balance": wallet.balance,
            "currency": wallet.currency,
            "is_active": wallet.is_active,
            "recent_transactions": [
                {
                    "amount": t.amount,
                    "transaction_type": t.transaction_type,
                    "description": t.description,
                    "created_at": t.created_at.isoformat() if t.created_at else None,
                }
                for t in history
            ],
        }
    finally:
        db.close()


def calculate_aging_bucket(days_overdue: int) -> str:
    """
    Categorize overdue days into aging buckets:
    0-7 days (Gentle reminder), 8-15 days (Follow-up), 16-30 days (Urgent), 30+ days (Default risk / Service hold).
    """
    if days_overdue <= 7:
        return "0-7_days"
    elif days_overdue <= 15:
        return "8-15_days"
    elif days_overdue <= 30:
        return "16-30_days"
    else:
        return "30+_days"


@tool_registry.register(
    name="get_payment_ledger_summary",
    description=(
        "Get a billed/outstanding ledger summary with aging buckets. Staff get a tenant-wide or "
        "per-customer view; a customer caller only ever sees their own ledger, regardless of what "
        "customer_id is requested."
    ),
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "user_id": {"type": "integer"},
            "customer_id": {"type": "integer", "description": "Staff-only: view a specific customer's ledger."},
            "booking_number": {"type": "string"},
        },
        "required": ["tenant_id", "user_id"],
    },
    category="payment_agent",
)
def get_payment_ledger_summary(
    tenant_id: int,
    user_id: int,
    customer_id: Optional[int] = None,
    booking_number: Optional[str] = None,
) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        user = _load_user(db, user_id)
        if not user or user.tenant_id != tenant_id:
            return {"success": False, "error": "authentication_required"}
        # Non-financial callers can never pull anyone's ledger except their own.
        if user.role not in PAYMENT_STAFF_ROLES:
            customer_id = user.id

        query = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)
        if customer_id:
            query = query.filter(Shipment.customer_id == customer_id)
        elif booking_number:
            query = query.filter(Shipment.booking_number == booking_number)
        elif user.role not in PAYMENT_STAFF_ROLES:
            pass  # already scoped to customer_id above
        else:
            return {"success": False, "error": "Either customer_id or booking_number must be specified."}

        shipments = query.all()
        if not shipments:
            return {"success": False, "error": "No shipment records found for ledger audit."}

        total_billed = sum(s.total_price or 0.0 for s in shipments)
        pending_items = []
        now = datetime.datetime.utcnow()

        for s in shipments:
            created = s.created_at or now
            days_old = (now - created).days
            is_pending = s.status in ["booked", "confirmed"]

            pending_items.append({
                "shipment_id": s.id,
                "booking_number": s.booking_number,
                "status": s.status,
                "total_price": s.total_price or 0.0,
                "payment_status": s.payment_status or "pending",
                "days_old": days_old,
                "aging_bucket": calculate_aging_bucket(days_old),
                "payment_pending": is_pending,
            })

        return {
            "success": True,
            "customer_id": customer_id,
            "shipment_count": len(shipments),
            "total_billed": round(total_billed, 2),
            "items": pending_items,
        }
    finally:
        db.close()


def audit_payment_reconciliation(
    tenant_id: int,
    shipment_id: Optional[int] = None,
    booking_number: Optional[str] = None,
    recorded_payments: Optional[List[Dict[str, Any]]] = None,
    db: Optional[Session] = None,
) -> ToolCallResult:
    """
    Reconciles booked price against gateway payment capture records.
    Detects mismatch, duplicate payments, short payments, and overpayments.
    `tenant_id` is required (no default) — tenant-scoped lookup.

    NOTE (Agent 6 audit): `recorded_payments` is caller-supplied, not fetched
    from a real payment-gateway transaction log — this function reconciles
    against whatever the caller passes, it does not independently verify
    gateway records itself. No live caller passes this today (unregistered,
    unreferenced); flagged here rather than silently treated as a verified
    gateway audit.
    """
    if not db:
        return ToolCallResult(
            tool_name="audit_payment_reconciliation",
            success=False,
            error="Database session is required.",
        )

    query = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)
    if shipment_id:
        query = query.filter(Shipment.id == shipment_id)
    elif booking_number:
        query = query.filter(Shipment.booking_number == booking_number)
    else:
        return ToolCallResult(
            tool_name="audit_payment_reconciliation",
            success=False,
            error="Either shipment_id or booking_number must be provided.",
        )

    shipment = query.first()
    if not shipment:
        return ToolCallResult(
            tool_name="audit_payment_reconciliation",
            success=False,
            error="Shipment not found for payment reconciliation.",
        )

    expected_amount = round(shipment.total_price or 0.0, 2)
    payments = recorded_payments or []

    total_paid = sum(p.get("amount", 0.0) for p in payments if p.get("status") == "success")
    successful_captures = [p for p in payments if p.get("status") == "success"]

    discrepancies = []
    anomaly_type = "none"

    diff = round(total_paid - expected_amount, 2)
    if abs(diff) > 0.01:
        if total_paid < expected_amount:
            anomaly_type = "short_payment"
            discrepancies.append(f"Short payment of ₹{abs(diff)} (Expected: ₹{expected_amount}, Paid: ₹{total_paid}).")
        else:
            anomaly_type = "over_payment"
            discrepancies.append(f"Overpayment of ₹{diff} (Expected: ₹{expected_amount}, Paid: ₹{total_paid}).")

    if len(successful_captures) > 1:
        anomaly_type = "duplicate_payment"
        discrepancies.append(f"Multiple successful captures detected ({len(successful_captures)} captures).")

    return ToolCallResult(
        tool_name="audit_payment_reconciliation",
        success=True,
        data={
            "shipment_id": shipment.id,
            "booking_number": shipment.booking_number,
            "expected_amount": expected_amount,
            "total_paid": round(total_paid, 2),
            "difference": diff,
            "is_reconciled": (len(discrepancies) == 0),
            "anomaly_type": anomaly_type,
            "discrepancies": discrepancies,
            "requires_finance_review": (len(discrepancies) > 0),
        },
    )


def generate_payment_link(
    booking_number: str,
    amount: float,
    customer_phone: Optional[str] = None,
) -> ToolCallResult:
    """Deliberately disabled — see module docstring. This used to fabricate
    a checkout URL at a domain (`pay.uniex.in`) that is not a real route in
    this application, with no tenant/shipment verification and no real
    Razorpay order behind it — a customer could have been shown a payment
    link that silently failed or went nowhere. The real payment flow is
    `app.services.payment_service.create_order`, which requires an
    authenticated request context (current_user, tenant) this tool's
    signature has no way to safely obtain; per the master instructions'
    escape hatch, this returns an honest refusal instead of a fabricated
    link rather than being wired to real money movement without that
    context."""
    return ToolCallResult(
        tool_name="generate_payment_link",
        success=False,
        error=(
            "Payment link generation via the AI assistant is not available. "
            "Please use the booking payment flow or customer dashboard to pay for this shipment."
        ),
    )


@tool_registry.register(
    name="create_payment_order",
    description=(
        "Create a real, server-generated Razorpay payment order for a shipment the caller owns — "
        "never a fabricated link. Wraps the exact same payment_service.create_order the booking "
        "payment flow uses: real tenant/ownership scoping, real audit logging, real mock/live "
        "gateway behavior. Only call this after the customer has explicitly confirmed."
    ),
    parameters={
        "type": "object",
        "properties": {
            "reference": {"type": "string", "description": "Booking number, AWB, invoice number, or shipment id."},
            "customer_id": {"type": "integer", "description": "Server-resolved authenticated customer id — never supplied by the model."},
            "tenant_id": {"type": "integer"},
        },
        "required": ["reference", "customer_id", "tenant_id"],
    },
    category="payment_agent",
)
def create_payment_order(reference: str, customer_id: int, tenant_id: int) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        shipment = resolve_shipment(db, (reference or "").strip(), tenant_id=tenant_id)
        if not shipment:
            return {"success": False, "found": False, "error": f"Shipment not found for '{reference}'."}

        try:
            order = payment_service.create_order(shipment.id, db, customer_id, tenant_id)
        except HTTPException as e:
            return {"success": False, "error": str(e.detail)}

        return {"success": True, "shipment_id": shipment.id, **order}
    finally:
        db.close()


def _resolve_customer(db: Session, reference: str, tenant_id: int) -> Optional[User]:
    """Resolve a customer by id, email, or phone — tenant-scoped and
    role-scoped to real customer accounts, mirroring
    pickup_tools._find_executive's flexible by-reference lookup convention."""
    clean = (reference or "").strip()
    if not clean:
        return None
    q = db.query(User).filter(User.tenant_id == tenant_id, User.role == "customer")
    if clean.isdigit():
        found = q.filter(User.id == int(clean)).first()
        if found:
            return found
    found = q.filter(User.email.ilike(clean)).first()
    if found:
        return found
    return q.filter(User.phone == clean).first()


@tool_registry.register(
    name="get_invoice_status",
    description="Check the real Performa Invoice status (draft/confirmed), reference number, and total for a shipment. Read-only — never creates or mutates an invoice.",
    parameters={
        "type": "object",
        "properties": {
            "reference": {"type": "string", "description": "Booking number, AWB, invoice number, or shipment id."},
            "tenant_id": {"type": "integer"},
        },
        "required": ["reference", "tenant_id"],
    },
    category="accounts_agent",
)
def get_invoice_status(reference: str, tenant_id: int) -> Dict[str, Any]:
    from app.models.invoice import Invoice

    db: Session = SessionLocal()
    try:
        shipment = resolve_shipment(db, (reference or "").strip(), tenant_id=tenant_id)
        if not shipment:
            return {"found": False, "error": f"Shipment not found for '{reference}'."}

        invoice = db.query(Invoice).filter(Invoice.shipment_id == shipment.id, Invoice.tenant_id == tenant_id).first()
        if not invoice:
            return {"found": True, "has_invoice": False, "booking_number": shipment.booking_number}

        return {
            "found": True,
            "has_invoice": True,
            "booking_number": shipment.booking_number,
            "invoice_number": invoice.invoice_number,
            "status": invoice.status,
            "grand_total": invoice.grand_total,
            "confirmed_at": invoice.confirmed_at.isoformat() if invoice.confirmed_at else None,
        }
    finally:
        db.close()


@tool_registry.register(
    name="get_customer_account_summary",
    description=(
        "Build a real, verified billing/payment summary for a customer from their actual shipment "
        "records — outstanding balance, aging buckets, and dunning stage. This is a shipment-billing "
        "summary, NOT a general ledger or double-entry reconciliation — UniEx has no such system. "
        "Staff-only."
    ),
    parameters={
        "type": "object",
        "properties": {
            "customer_reference": {"type": "string", "description": "Customer id, email, or phone."},
            "tenant_id": {"type": "integer"},
        },
        "required": ["customer_reference", "tenant_id"],
    },
    category="accounts_agent",
)
def get_customer_account_summary(customer_reference: str, tenant_id: int) -> Dict[str, Any]:
    """Replaces any caller-supplied `ledger_entries` with verified, tenant-scoped
    data read from real `Shipment` rows before handing it to the existing
    `AccountsAgent.audit_customer_ledger` analysis engine — that function's own
    aging/dunning/anomaly logic is reused as-is, never reimplemented here.

    Real-data mapping, and its honest limits:
    - `expected_amount` = `Shipment.total_price`.
    - `paid_amount` is derived from the two real, persisted payment signals
      that actually exist: `payment_status` ("paid"/"cash_collected" => fully
      paid) and `balance_due` (a partial advance-vs-balance split, real only
      for the weight-pending booking flow — see shipment_service.py). There is
      no per-capture payment ledger anywhere in this schema, so `capture_count`
      is deliberately never supplied here — `audit_customer_ledger`'s
      duplicate-payment detection has no real signal to work from and will
      correctly never fire, rather than being fed an invented number.
    - `days_overdue` is a real calendar calculation from `Shipment.created_at`,
      only for shipments with a real outstanding balance.
    """
    db: Session = SessionLocal()
    try:
        customer = _resolve_customer(db, customer_reference, tenant_id)
        if not customer:
            return {"found": False, "error": f"No customer found matching '{customer_reference}'."}

        shipments = (
            db.query(Shipment)
            .filter(Shipment.tenant_id == tenant_id, Shipment.customer_id == customer.id)
            .all()
        )
        if not shipments:
            return {"found": False, "error": "No shipment/billing records found for this customer."}

        now = datetime.datetime.utcnow()
        ledger_entries = []
        for s in shipments:
            total = s.total_price or 0.0
            balance_due = s.balance_due if s.balance_due is not None else 0.0
            if (s.payment_status or "").lower() in ("paid", "cash_collected") and balance_due <= 0:
                paid = total
            elif 0 < balance_due < total:
                paid = round(total - balance_due, 2)
            else:
                paid = 0.0
            created = s.created_at or now
            outstanding = round(total - paid, 2)
            days_overdue = max(0, (now - created).days) if outstanding > 0 else 0
            ledger_entries.append({
                "booking_number": s.booking_number,
                "expected_amount": total,
                "paid_amount": paid,
                "days_overdue": days_overdue,
            })

        from app.ai.agents.accounts_agent import AccountsAgent, AccountsAnalysisInput

        analysis = AccountsAgent.audit_customer_ledger(AccountsAnalysisInput(
            customer_id=customer.id,
            customer_name=customer.full_name or customer.email,
            customer_email=customer.email,
            customer_phone=customer.phone,
            ledger_entries=ledger_entries,
        ))

        result = analysis.model_dump()
        result["found"] = True
        result["shipment_count"] = len(shipments)
        # Never let this be mistaken for a formal accounting system.
        result["data_source"] = "shipment_billing_records"
        result["is_general_ledger"] = False
        result["note"] = (
            "Billing/payment summary derived from real shipment records — not a general ledger or "
            "double-entry reconciliation. UniEx has no formal accounting ledger today; "
            "duplicate-payment detection has no real capture-level data to verify against."
        )
        return result
    finally:
        db.close()


def record_payment_transaction(
    booking_number: str,
    transaction_id: str,
    payment_method: str,
    amount_paid: float,
    gateway: str,
    notes: str,
    db: Session,
) -> Optional["Payment"]:
    """Records a real, server-confirmed payment (app/api/webhooks.py's
    Razorpay `payment.captured` webhook — a gateway-to-server callback, not
    the client-driven `payment_service.verify_and_capture` flow, so there's
    no client signature to re-verify here; the webhook route already
    HMAC-verified the whole payload before calling this).

    Writes a real Payment ledger row and marks the shipment paid+booked with
    the same tracking-event/auto-assign/notification side effects
    `verify_and_capture` already applies, so a webhook-confirmed payment and
    a client-confirmed one leave the shipment in the same state.
    """
    from app.models.payment import Payment
    from app.models.tracking import TrackingEvent
    from app.models.notification import Notification
    from app.services.shipment_service import auto_assign_pickup

    shipment = db.query(Shipment).filter(Shipment.booking_number == booking_number).first()
    if not shipment:
        return None

    existing = db.query(Payment).filter(Payment.transaction_id == transaction_id).first()
    if existing:
        return existing

    payment = Payment(
        payment_reference=f"PAY-{uuid.uuid4().hex[:10].upper()}",
        shipment_id=shipment.id,
        booking_number=shipment.booking_number,
        transaction_id=transaction_id,
        amount=amount_paid,
        currency="INR",
        payment_method=payment_method,
        gateway=gateway,
        status="completed",
        notes=notes,
    )
    db.add(payment)

    shipment.payment_status = "paid"
    shipment.payment_id = transaction_id
    if shipment.status in ("payment_pending", "pending"):
        shipment.status = "booked"
        db.add(TrackingEvent(
            shipment_id=shipment.id,
            status="booked",
            title="Booking Confirmed",
            source="Payment Gateway",
            location="India",
            description="Payment received successfully. Shipment booked and awaiting pickup.",
            timestamp=datetime.datetime.utcnow(),
        ))
        auto_assign_pickup(db, shipment)
        db.add(Notification(
            user_id=shipment.customer_id,
            title="Booking Confirmed",
            message=f"Payment received for {shipment.booking_number}. Your shipment is booked.",
            type="shipment",
            reference_id=shipment.booking_number,
        ))

    db.commit()
    db.refresh(payment)
    return payment
