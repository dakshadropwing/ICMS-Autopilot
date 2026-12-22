"""
Payment API endpoints.

POST /api/payments/create-order  — creates a Razorpay order for a shipment
POST /api/payments/verify        — verifies payment signature and marks paid
POST /api/payments/webhook       — Razorpay server-side webhook (async capture)
GET  /api/payments/{shipment_id} — returns payment status for a shipment
"""
import csv
import datetime
import hashlib
import hmac
import io
import logging

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from typing import Any, Dict, List, Optional

from app.core.config import settings
from app.core.deps import get_db, get_current_user, require_role
from app.core.idempotency import get_cached_idempotency_response, save_idempotency_response
from app.models.user import User
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.services import payment_service, notification_service, shipment_service, cash_service, finance_payment_service, audit_service
from app.services.email_service import send_payment_confirmation as send_payment_email

# Staff roles permitted to record a manual cash balance payment — same set
# used for AWB/tracking-grade operations in api/shipments.py.
BALANCE_CASH_ROLES = (
    "superadmin", "admin", "pickup_executive", "operations", "driver",
    "staff", "crm", "finance", "manager", "branch_admin", "tenant_admin",
)
PAYMENT_READ_ROLES = ("superadmin", "admin", "finance", "hub_manager")
PAYMENT_WRITE_ROLES = ("superadmin", "admin", "finance")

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
                # Paid at the gateway after a wallet attempt fell through: record how it was really paid.
                if (shipment.payment_mode or "") == "wallet" and not (shipment.wallet_amount_used or 0):
                    shipment.payment_mode = "prepaid_online"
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


class RecordPaymentRequest(BaseModel):
    direction: str = "incoming"
    amount: float = Field(..., gt=0)
    paid_amount: Optional[float] = Field(None, ge=0)
    shipment_id: Optional[int] = None
    invoice_id: Optional[int] = None
    vendor_bill_id: Optional[int] = None
    customer_id: Optional[int] = None
    counterparty_name: Optional[str] = None
    invoice_number: Optional[str] = None
    booking_number: Optional[str] = None
    payment_method: str = "bank_transfer"
    transaction_reference: Optional[str] = None
    due_date: Optional[datetime.date] = None
    evidence_note: Optional[str] = None
    attachment_url: Optional[str] = None
    failure_reason: Optional[str] = None
    status: str = "pending"
    notes: Optional[str] = None


class UpdatePaymentRequest(BaseModel):
    add_paid_amount: Optional[float] = Field(None, ge=0)
    status: Optional[str] = None
    payment_method: Optional[str] = None
    transaction_reference: Optional[str] = None
    due_date: Optional[datetime.date] = None
    evidence_note: Optional[str] = None
    attachment_url: Optional[str] = None
    failure_reason: Optional[str] = None
    notes: Optional[str] = None


class ReconcilePaymentRequest(BaseModel):
    expected_reference: Optional[str] = None


@router.get("/ledger")
def get_payments_ledger(
    q: Optional[str] = Query(None),
    direction: str = Query("all"),
    status: str = Query("all"),
    method: str = Query("all"),
    customer_id: Optional[int] = Query(None),
    vendor_code: Optional[str] = Query(None),
    from_date: Optional[str] = Query(None),
    to_date: Optional[str] = Query(None),
    sort_by: str = Query("created_at"),
    sort_dir: str = Query("desc"),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*PAYMENT_READ_ROLES)),
):
    """Unified incoming & outgoing payments ledger with KPIs, filtering, sorting, and pagination."""
    return finance_payment_service.list_payment_ledger(
        db,
        tenant_id=current_user.tenant_id,
        query=q,
        direction=direction,
        status_filter=status,
        method_filter=method,
        customer_id=customer_id,
        vendor_code=vendor_code,
        from_date=from_date,
        to_date=to_date,
        sort_by=sort_by,
        sort_dir=sort_dir,
        page=page,
        page_size=page_size,
    )


@router.get("/ledger/export")
def export_payments_ledger(
    q: Optional[str] = Query(None),
    direction: str = Query("all"),
    status: str = Query("all"),
    method: str = Query("all"),
    customer_id: Optional[int] = Query(None),
    vendor_code: Optional[str] = Query(None),
    from_date: Optional[str] = Query(None),
    to_date: Optional[str] = Query(None),
    sort_by: str = Query("created_at"),
    sort_dir: str = Query("desc"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*PAYMENT_READ_ROLES)),
):
    """Export filtered payment ledger rows as CSV."""
    res = finance_payment_service.list_payment_ledger(
        db,
        tenant_id=current_user.tenant_id,
        query=q,
        direction=direction,
        status_filter=status,
        method_filter=method,
        customer_id=customer_id,
        vendor_code=vendor_code,
        from_date=from_date,
        to_date=to_date,
        sort_by=sort_by,
        sort_dir=sort_dir,
        page=1,
        page_size=5000,
    )
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "Payment ID", "Invoice Ref", "Booking / Manifest", "Counterparty", "Direction",
        "Amount (INR)", "Paid (INR)", "Outstanding (INR)", "Currency", "Method",
        "Transaction Ref", "Payment Date", "Due Date", "Status", "Overdue",
        "Reconciliation Status", "Recorded By", "Failure Reason",
    ])
    for item in res["items"]:
        writer.writerow([
            item.get("payment_id_code", ""),
            item.get("invoice_number") or "",
            item.get("booking_number") or "",
            item.get("counterparty_name") or "",
            item.get("direction") or "",
            item.get("amount", 0.0),
            item.get("paid_amount", 0.0),
            item.get("outstanding_amount", 0.0),
            item.get("currency") or "INR",
            item.get("payment_method") or "",
            item.get("transaction_reference") or "",
            item.get("payment_date") or "",
            item.get("due_date") or "",
            item.get("status") or "",
            "Yes" if item.get("is_overdue") else "No",
            item.get("reconciliation_status") or "",
            item.get("recorded_by_name") or "",
            item.get("failure_reason") or "",
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="payments_ledger.csv"'},
    )


@router.post("/record", status_code=201)
def record_payment_endpoint(
    req: RecordPaymentRequest,
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*PAYMENT_WRITE_ROLES)),
):
    """Record a full, partial, pending, or failed payment with duplicate-ref & evidence validation."""
    endpoint = "POST:/api/payments/record"
    body_bytes = req.model_dump_json().encode("utf-8")
    if idempotency_key:
        cached = get_cached_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes)
        if cached is not None:
            _, data = cached
            return data

    result = finance_payment_service.record_ledger_payment(
        db,
        tenant_id=current_user.tenant_id,
        actor=current_user,
        direction=req.direction,
        amount=req.amount,
        paid_amount=req.paid_amount,
        shipment_id=req.shipment_id,
        invoice_id=req.invoice_id,
        vendor_bill_id=req.vendor_bill_id,
        customer_id=req.customer_id,
        counterparty_name=req.counterparty_name,
        invoice_number=req.invoice_number,
        booking_number=req.booking_number,
        payment_method=req.payment_method,
        transaction_reference=req.transaction_reference,
        due_date=req.due_date,
        evidence_note=req.evidence_note,
        attachment_url=req.attachment_url,
        failure_reason=req.failure_reason,
        status=req.status,
        notes=req.notes,
    )
    if idempotency_key:
        save_idempotency_response(db, current_user.id, endpoint, idempotency_key, body_bytes, 201, result)
    return result


@router.patch("/{payment_id}")
def update_payment_endpoint(
    payment_id: int,
    req: UpdatePaymentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*PAYMENT_WRITE_ROLES)),
):
    """Update payment details, record an incremental partial settlement, or log failure/evidence."""
    return finance_payment_service.update_ledger_payment(
        db,
        tenant_id=current_user.tenant_id,
        payment_id=payment_id,
        actor=current_user,
        add_paid_amount=req.add_paid_amount,
        status=req.status,
        payment_method=req.payment_method,
        transaction_reference=req.transaction_reference,
        due_date=req.due_date,
        evidence_note=req.evidence_note,
        attachment_url=req.attachment_url,
        failure_reason=req.failure_reason,
        notes=req.notes,
    )


@router.get("/{payment_id}/history")
def get_payment_history_endpoint(
    payment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*PAYMENT_READ_ROLES)),
):
    """Audit trail for a ledger Payment record."""
    return {"items": finance_payment_service.get_payment_history(db, tenant_id=current_user.tenant_id, payment_id=payment_id)}


@router.post("/{payment_id}/reconcile")
def reconcile_payment_endpoint(
    payment_id: int,
    req: ReconcilePaymentRequest = ReconcilePaymentRequest(),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*PAYMENT_WRITE_ROLES)),
):
    """Reconcile a Payment row against shipment total, duplicate refs, and gateway status."""
    return finance_payment_service.reconcile_payment(
        db,
        tenant_id=current_user.tenant_id,
        payment_id=payment_id,
        actor=current_user,
        expected_reference=req.expected_reference,
    )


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


# ---------------------------------------------------------------------------
# Balance payment (weight_pending true-up)
# ---------------------------------------------------------------------------

class BalanceOrderRequest(BaseModel):
    shipment_id: int


class VerifyBalancePaymentRequest(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str = Field(..., min_length=1)


class CashBalancePaymentRequest(BaseModel):
    amount: float
    notes: Optional[str] = None


@router.post("/balance/create-order")
def create_balance_order(
    req: BalanceOrderRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Create a Razorpay order for a shipment's outstanding balance_due
    (the gap between the weight-pending advance estimate and the true price
    once ops re-weighs the package)."""
    return payment_service.create_balance_payment_order(req.shipment_id, db, current_user.id, current_user.tenant_id)


@router.post("/balance/verify")
def verify_balance_order(
    req: VerifyBalancePaymentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Verify a balance-payment Razorpay order and settle it against the shipment."""
    ledger = payment_service.verify_balance_payment(
        razorpay_order_id=req.razorpay_order_id,
        razorpay_payment_id=req.razorpay_payment_id,
        razorpay_signature=req.razorpay_signature,
        db=db,
        customer_id=current_user.id,
        tenant_id=current_user.tenant_id,
    )
    return {"message": "Balance payment verified successfully", "status": ledger.status, "amount": ledger.amount}


@router.post("/balance/{shipment_id}/wallet")
def pay_balance_via_wallet(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Settle a shipment's outstanding balance_due from the customer's wallet."""
    ledger = payment_service.pay_balance_with_wallet(shipment_id, db, current_user.id, current_user.tenant_id)
    return {"message": "Balance settled from wallet", "status": ledger.status, "amount": ledger.amount}


@router.post("/balance/{shipment_id}/cash")
def record_balance_cash_payment(
    shipment_id: int,
    req: CashBalancePaymentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*BALANCE_CASH_ROLES)),
):
    """Staff-only: record a shipment balance payment collected in cash."""
    shipment = shipment_service.record_cash_balance_payment(
        db,
        shipment_id=shipment_id,
        amount=req.amount,
        actor=current_user,
        tenant_id=current_user.tenant_id,
        notes=req.notes,
    )
    return {"message": "Cash balance payment recorded", "balance_due": shipment.balance_due}


class ManualPaymentRequest(BaseModel):
    payment_mode: str = "cash"
    payment_reference: Optional[str] = None
    notes: Optional[str] = None

@router.post("/{shipment_id}/mark-paid")
def mark_shipment_paid_manual(
    shipment_id: int,
    req: ManualPaymentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*BALANCE_CASH_ROLES)),
):
    """Staff-only: manually mark a shipment's primary payment as paid (e.g. offline cash or bank transfer)."""
    shipment = db.query(Shipment).filter(Shipment.id == shipment_id).first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")
        
    if shipment.tenant_id and current_user.role != "superadmin" and shipment.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=403, detail="Not authorized")
        
    if shipment.payment_status == "paid":
        return {"message": "Shipment is already paid", "shipment_id": shipment.id}

    if "cash" not in (req.payment_mode or "").lower() and not (req.payment_reference or "").strip():
        raise HTTPException(status_code=400, detail="Transaction reference is required for non-cash settlement.")

    shipment.payment_status = "paid"
    shipment.payment_mode = req.payment_mode
    shipment.payment_reference = req.payment_reference
    # Cash taken at the counter / on the road belongs in the cash ledger for reconciliation.
    cash_service.record_cod_collection(db, shipment, current_user.id, f"Recorded by manual mark-paid ({req.payment_mode})")

    # Also log a tracking event and audit record
    db.add(TrackingEvent(
        shipment_id=shipment.id,
        status=shipment.status,
        location="Office / Hub",
        description=f"Payment received manually via {req.payment_mode}. {req.notes or ''}".strip(),
        timestamp=datetime.datetime.utcnow(),
    ))
    audit_service.record(
        db,
        action="finance.shipment_marked_paid",
        actor=current_user,
        entity_type="Shipment",
        entity_id=shipment.id,
        new_value={"payment_mode": req.payment_mode, "payment_reference": req.payment_reference, "notes": req.notes},
        tenant_id=shipment.tenant_id or current_user.tenant_id,
    )

    db.commit()
    return {"message": "Shipment marked as paid successfully", "shipment_id": shipment.id}
