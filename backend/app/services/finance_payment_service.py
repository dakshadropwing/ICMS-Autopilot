"""Authoritative Payment Ledger, Recording, Partial Payments, Overdue Aging & Reconciliation Service."""
from __future__ import annotations

import datetime
import uuid
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException
from sqlalchemy import desc, func
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.models.cash import CashTransaction
from app.models.invoice import Invoice
from app.models.payment import Payment
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.user import User
from app.models.vendor_bill import VendorBill, VendorBillPayment
from app.services import audit_service, cash_service, vendor_bill_service


def _effective_status(
    *,
    raw_status: str,
    amount: float,
    paid_amount: float,
    due_date: Optional[datetime.date],
    today: datetime.date,
) -> Tuple[str, bool]:
    st = (raw_status or "pending").lower()
    if st in ("completed", "paid"):
        if paid_amount > 0 and paid_amount + 0.01 < amount:
            st = "partially_paid"
        else:
            st = "paid"
    elif st == "partially_paid":
        if paid_amount + 0.01 >= amount and amount > 0:
            st = "paid"
    elif st in ("pending", "unpaid"):
        st = "unpaid" if st == "unpaid" else "pending"

    is_overdue = bool(
        due_date is not None
        and due_date < today
        and st in ("pending", "unpaid", "partially_paid", "failed")
        and max(0.0, amount - paid_amount) > 0.01
    )
    return st, is_overdue


def list_payment_ledger(
    db: Session,
    *,
    tenant_id: Optional[int],
    query: Optional[str] = None,
    direction: Optional[str] = None,
    status_filter: Optional[str] = None,
    method_filter: Optional[str] = None,
    customer_id: Optional[int] = None,
    vendor_code: Optional[str] = None,
    from_date: Optional[str] = None,
    to_date: Optional[str] = None,
    sort_by: str = "created_at",
    sort_dir: str = "desc",
    page: int = 1,
    page_size: int = 25,
) -> Dict[str, Any]:
    today = datetime.date.today()
    start_dt: Optional[datetime.datetime] = None
    end_dt: Optional[datetime.datetime] = None
    if from_date:
        try:
            start_dt = datetime.datetime.fromisoformat(from_date[:10])
        except ValueError:
            pass
    if to_date:
        try:
            end_dt = datetime.datetime.fromisoformat(to_date[:10]) + datetime.timedelta(days=1)
        except ValueError:
            pass

    # Staff & User name caches scoped by tenant
    user_q = db.query(User)
    if tenant_id is not None:
        user_q = user_q.filter(User.tenant_id == tenant_id)
    users_map = {u.id: u for u in user_q.all()}

    # 1. Explicit Payment rows scoped by tenant (or linked shipment tenant)
    pay_q = db.query(Payment).outerjoin(Shipment, Payment.shipment_id == Shipment.id)
    if tenant_id is not None:
        pay_q = pay_q.filter((Payment.tenant_id == tenant_id) | (Shipment.tenant_id == tenant_id))
    payments = pay_q.order_by(desc(Payment.created_at)).all()

    covered_shipment_ids = {p.shipment_id for p in payments if p.shipment_id}

    # Cash reconciliation lookup per shipment
    cash_q = db.query(CashTransaction).join(Shipment, CashTransaction.shipment_id == Shipment.id)
    if tenant_id is not None:
        cash_q = cash_q.filter(Shipment.tenant_id == tenant_id)
    cash_by_ship: Dict[int, List[CashTransaction]] = {}
    for cx in cash_q.all():
        cash_by_ship.setdefault(cx.shipment_id, []).append(cx)

    # Invoices lookup per shipment
    inv_q = db.query(Invoice)
    if tenant_id is not None:
        inv_q = inv_q.filter(Invoice.tenant_id == tenant_id)
    inv_by_ship = {iv.shipment_id: iv for iv in inv_q.all()}

    rows: List[Dict[str, Any]] = []
    for p in payments:
        ship = p.shipment
        amt = float(p.amount or 0.0)
        raw_st = (p.status or "pending").lower()
        paid_amt = float(p.paid_amount if p.paid_amount else (amt if raw_st in ("completed", "paid") else 0.0))
        due_d = p.due_date
        if due_d is None and p.customer_id and p.customer_id in users_map and users_map[p.customer_id].credit_expiry:
            due_d = users_map[p.customer_id].credit_expiry.date()
        st, is_overdue = _effective_status(raw_status=raw_st, amount=amt, paid_amount=paid_amt, due_date=due_d, today=today)
        rec_by = users_map.get(p.recorded_by_id) if p.recorded_by_id else None
        cash_reconciled = any(c.is_reconciled for c in cash_by_ship.get(p.shipment_id or -1, []))
        is_rec = bool(p.is_reconciled or cash_reconciled)
        rec_status = p.reconciliation_status if p.reconciliation_status != "unreconciled" else ("matched" if is_rec else "unreconciled")
        inv = inv_by_ship.get(p.shipment_id or -1)
        rows.append({
            "id": p.id,
            "payment_id_code": p.payment_reference,
            "source_type": "payment",
            "shipment_id": p.shipment_id,
            "vendor_bill_id": p.vendor_bill_id,
            "customer_id": p.customer_id or (ship.customer_id if ship else None),
            "invoice_number": p.invoice_number or (inv.invoice_number if inv else None) or (ship.invoice_number if ship else None),
            "booking_number": p.booking_number,
            "counterparty_name": p.counterparty_name or (ship.sender_name if ship else "Customer"),
            "direction": p.direction or "incoming",
            "amount": round(amt, 2),
            "paid_amount": round(paid_amt, 2),
            "outstanding_amount": round(max(0.0, amt - paid_amt), 2),
            "currency": p.currency or "INR",
            "payment_method": p.payment_method or (ship.payment_mode if ship else "Online"),
            "transaction_reference": p.transaction_id or p.payment_reference,
            "payment_date": (p.payment_date or p.created_at).isoformat() if (p.payment_date or p.created_at) else None,
            "due_date": due_d.isoformat() if due_d else None,
            "is_overdue": is_overdue,
            "status": st,
            "recorded_by_name": (rec_by.full_name or rec_by.email) if rec_by else "System / Gateway",
            "reconciliation_status": rec_status,
            "is_reconciled": is_rec,
            "evidence_note": p.evidence_note,
            "attachment_url": p.attachment_url,
            "failure_reason": p.failure_reason,
            "notes": p.notes,
            "created_at": p.created_at.isoformat() if p.created_at else None,
            "can_mutate": True,
        })

    # 2. Shipments without an explicit Payment row (pending/unpaid/COD/paid legacy receivables)
    ship_q = db.query(Shipment).filter(Shipment.status != "cancelled")
    if tenant_id is not None:
        ship_q = ship_q.filter(Shipment.tenant_id == tenant_id)
    for s in ship_q.order_by(desc(Shipment.created_at)).all():
        if s.id in covered_shipment_ids:
            continue
        amt = float(s.total_price or 0.0)
        raw_st = (s.payment_status or "pending").lower()
        paid_amt = amt if raw_st in ("paid", "success") else max(0.0, amt - float(s.balance_due or amt)) if raw_st == "weight_pending" else 0.0
        if raw_st == "paid":
            raw_st = "paid"
        elif s.payment_mode == "cash_on_pickup" and raw_st in ("pending", "payment_pending"):
            raw_st = "unpaid"
        due_d = (s.created_at + datetime.timedelta(days=7)).date() if s.created_at and raw_st not in ("paid", "success") else None
        st, is_overdue = _effective_status(raw_status=raw_st, amount=amt, paid_amount=paid_amt, due_date=due_d, today=today)
        inv = inv_by_ship.get(s.id)
        cash_rows = cash_by_ship.get(s.id, [])
        cash_reconciled = any(c.is_reconciled for c in cash_rows)
        rows.append({
            "id": -s.id,  # virtual receivable id backed by Shipment.id
            "payment_id_code": f"SHP-{s.booking_number}",
            "source_type": "shipment_receivable",
            "shipment_id": s.id,
            "vendor_bill_id": None,
            "customer_id": s.customer_id,
            "invoice_number": (inv.invoice_number if inv else None) or s.invoice_number,
            "booking_number": s.booking_number,
            "counterparty_name": s.sender_name or s.user_email or "Customer",
            "direction": "incoming",
            "amount": round(amt, 2),
            "paid_amount": round(paid_amt, 2),
            "outstanding_amount": round(max(0.0, amt - paid_amt), 2),
            "currency": "INR",
            "payment_method": s.payment_mode or "online",
            "transaction_reference": s.payment_id or s.razorpay_order_id or s.payment_reference or (cash_rows[0].transaction_ref if cash_rows else None),
            "payment_date": s.created_at.isoformat() if st == "paid" and s.created_at else None,
            "due_date": due_d.isoformat() if due_d else None,
            "is_overdue": is_overdue,
            "status": st,
            "recorded_by_name": "Booking Engine",
            "reconciliation_status": "matched" if cash_reconciled else ("unreconciled"),
            "is_reconciled": cash_reconciled,
            "evidence_note": None,
            "attachment_url": None,
            "failure_reason": None,
            "notes": None,
            "created_at": s.created_at.isoformat() if s.created_at else None,
            "can_mutate": False,
        })

    # 3. Outgoing VendorBillPayment records
    vb_q = db.query(VendorBillPayment).join(VendorBill, VendorBillPayment.vendor_bill_id == VendorBill.id)
    if tenant_id is not None:
        vb_q = vb_q.filter(VendorBill.tenant_id == tenant_id)
    for vp in vb_q.order_by(desc(VendorBillPayment.created_at)).all():
        vb = vp.bill
        rec_u = users_map.get(vp.recorded_by_id if hasattr(vp, "recorded_by_id") else getattr(vp, "recorded_by_user_id", None))
        rows.append({
            "id": 1000000 + vp.id,
            "payment_id_code": f"VBP-{vp.id:05d}",
            "source_type": "vendor_payment",
            "shipment_id": None,
            "vendor_bill_id": vb.id if vb else None,
            "vendor_code": vb.vendor_code if vb else None,
            "customer_id": None,
            "invoice_number": vb.bill_number if vb else None,
            "booking_number": vb.manifest_no or (vb.bill_number if vb else ""),
            "counterparty_name": vb.vendor_name if vb else "Vendor",
            "direction": "outgoing",
            "amount": round(float(vb.total_amount or vp.amount_paid), 2) if vb else round(float(vp.amount_paid), 2),
            "paid_amount": round(float(vp.amount_paid or 0.0), 2),
            "outstanding_amount": round(float(vb.balance_amount or 0.0), 2) if vb else 0.0,
            "currency": vb.currency if vb else "INR",
            "payment_method": vp.payment_method or "bank_transfer",
            "transaction_reference": vp.transaction_reference,
            "payment_date": vp.payment_date.isoformat() if vp.payment_date else None,
            "due_date": vb.due_date.isoformat() if vb and vb.due_date else None,
            "is_overdue": bool(vb and vb.due_date and vb.due_date < today and (vb.balance_amount or 0) > 0),
            "status": "paid" if (not vb or (vb.balance_amount or 0) <= 0.01) else "partially_paid",
            "recorded_by_name": (rec_u.full_name or rec_u.email) if rec_u else "Finance Staff",
            "reconciliation_status": "matched" if vp.transaction_reference else "unreconciled",
            "is_reconciled": bool(vp.transaction_reference),
            "evidence_note": vp.notes,
            "attachment_url": vp.receipt_attachment_url,
            "failure_reason": None,
            "notes": vp.notes,
            "created_at": vp.created_at.isoformat() if vp.created_at else None,
            "can_mutate": False,
        })

    # Apply Filters
    q_clean = (query or "").strip().lower()
    filtered: List[Dict[str, Any]] = []
    for r in rows:
        if direction and direction != "all" and r["direction"] != direction:
            continue
        if status_filter and status_filter != "all":
            if status_filter == "overdue":
                if not r["is_overdue"]:
                    continue
            elif r["status"] != status_filter:
                continue
        if method_filter and method_filter != "all" and method_filter.lower() not in (r.get("payment_method") or "").lower():
            continue
        if customer_id is not None and r.get("customer_id") != customer_id:
            continue
        if vendor_code and vendor_code != "ALL" and (r.get("vendor_code") or "").upper() != vendor_code.upper():
            continue
        if start_dt and r.get("created_at"):
            try:
                if datetime.datetime.fromisoformat(r["created_at"]) < start_dt:
                    continue
            except ValueError:
                pass
        if end_dt and r.get("created_at"):
            try:
                if datetime.datetime.fromisoformat(r["created_at"]) >= end_dt:
                    continue
            except ValueError:
                pass
        if q_clean:
            hay = " ".join(
                str(r.get(k) or "")
                for k in ("payment_id_code", "invoice_number", "booking_number", "counterparty_name", "transaction_reference", "payment_method", "status")
            ).lower()
            if q_clean not in hay:
                continue
        filtered.append(r)

    # Summary computed on filtered ledger (strictly distinguishing incoming collected vs outstanding)
    summary = {
        "total_payments": len(filtered),
        "paid_count": sum(1 for r in filtered if r["status"] == "paid"),
        "unpaid_count": sum(1 for r in filtered if r["status"] == "unpaid"),
        "partially_paid_count": sum(1 for r in filtered if r["status"] == "partially_paid"),
        "pending_count": sum(1 for r in filtered if r["status"] == "pending"),
        "failed_count": sum(1 for r in filtered if r["status"] == "failed"),
        "overdue_count": sum(1 for r in filtered if r["is_overdue"]),
        "total_collected_inr": round(sum(r["paid_amount"] for r in filtered if r["direction"] == "incoming"), 2),
        "total_outstanding_inr": round(sum(r["outstanding_amount"] for r in filtered if r["direction"] == "incoming"), 2),
        "total_outgoing_paid_inr": round(sum(r["paid_amount"] for r in filtered if r["direction"] == "outgoing"), 2),
    }

    reverse = sort_dir.lower() != "asc"
    def _sort_key(item: Dict[str, Any]):
        if sort_by == "amount":
            return float(item.get("amount") or 0.0)
        if sort_by == "due_date":
            return item.get("due_date") or ""
        if sort_by == "status":
            return item.get("status") or ""
        if sort_by == "counterparty_name":
            return (item.get("counterparty_name") or "").lower()
        return item.get("created_at") or ""

    filtered.sort(key=_sort_key, reverse=reverse)
    total = len(filtered)
    total_pages = max(1, (total + page_size - 1) // page_size)
    safe_page = min(max(1, page), total_pages)
    start_idx = (safe_page - 1) * page_size
    paged = filtered[start_idx : start_idx + page_size]

    return {
        "summary": summary,
        "items": paged,
        "total": total,
        "page": safe_page,
        "page_size": page_size,
        "total_pages": total_pages,
    }


def record_ledger_payment(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    direction: str,
    amount: float,
    paid_amount: Optional[float] = None,
    shipment_id: Optional[int] = None,
    invoice_id: Optional[int] = None,
    vendor_bill_id: Optional[int] = None,
    customer_id: Optional[int] = None,
    counterparty_name: Optional[str] = None,
    invoice_number: Optional[str] = None,
    booking_number: Optional[str] = None,
    payment_method: str = "bank_transfer",
    transaction_reference: Optional[str] = None,
    due_date: Optional[datetime.date] = None,
    evidence_note: Optional[str] = None,
    attachment_url: Optional[str] = None,
    failure_reason: Optional[str] = None,
    status: str = "paid",
    notes: Optional[str] = None,
) -> Dict[str, Any]:
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Payment total amount must be greater than zero.")
    actual_paid = float(paid_amount if paid_amount is not None else (amount if status in ("paid", "completed") else 0.0))
    if actual_paid < 0:
        raise HTTPException(status_code=400, detail="Paid amount cannot be negative.")
    if actual_paid > amount + 0.01:
        raise HTTPException(status_code=400, detail="Paid amount cannot exceed total payable amount.")

    # Never allow marking a payment paid without verification evidence / transaction reference
    if status in ("paid", "completed") and not (transaction_reference or "").strip() and not (evidence_note or "").strip():
        raise HTTPException(
            status_code=400,
            detail="Payment cannot be marked as paid without a transaction reference or verification evidence note.",
        )

    # Duplicate transaction reference check within tenant
    if transaction_reference and transaction_reference.strip():
        dup = (
            db.query(Payment)
            .filter(Payment.tenant_id == tenant_id, Payment.transaction_id == transaction_reference.strip())
            .first()
        )
        if dup:
            raise HTTPException(
                status_code=409,
                detail=f"Duplicate transaction reference '{transaction_reference.strip()}' already recorded on Payment #{dup.id} ({dup.payment_reference}).",
            )

    if direction == "outgoing" and vendor_bill_id:
        bill = db.query(VendorBill).filter(VendorBill.id == vendor_bill_id, VendorBill.tenant_id == tenant_id).first()
        if not bill:
            raise HTTPException(status_code=404, detail="Vendor bill not found in this tenant.")
        updated_bill = vendor_bill_service.record_bill_payment(
            db,
            bill=bill,
            amount_paid=actual_paid or amount,
            payment_method=payment_method,
            payment_date=datetime.date.today(),
            transaction_reference=transaction_reference,
            notes=notes or evidence_note,
            recorded_by_user_id=actor.id,
        )
        audit_service.record(
            db,
            action="finance.vendor_payment_recorded",
            actor=actor,
            entity_type="VendorBill",
            entity_id=updated_bill.id,
            new_value={"amount_paid": actual_paid or amount, "tx_ref": transaction_reference},
            tenant_id=tenant_id,
            commit=True,
        )
        return {"id": 1000000 + updated_bill.id, "vendor_bill_id": updated_bill.id, "status": updated_bill.payment_status, "paid_amount": updated_bill.paid_amount}

    ship = None
    if shipment_id:
        ship = db.query(Shipment).filter(Shipment.id == shipment_id, Shipment.tenant_id == tenant_id).first()
        if not ship:
            raise HTTPException(status_code=404, detail="Shipment not found in this tenant.")
        customer_id = customer_id or ship.customer_id
        booking_number = booking_number or ship.booking_number
        invoice_number = invoice_number or ship.invoice_number
        counterparty_name = counterparty_name or ship.sender_name

    inv = None
    if invoice_id:
        inv = db.query(Invoice).filter(Invoice.id == invoice_id, Invoice.tenant_id == tenant_id).first()
        if not inv:
            raise HTTPException(status_code=404, detail="Proforma invoice not found in this tenant.")
    elif invoice_number:
        inv = db.query(Invoice).filter(Invoice.invoice_number == invoice_number.strip(), Invoice.tenant_id == tenant_id).first()

    if inv:
        invoice_number = inv.invoice_number
        customer_id = customer_id or inv.customer_id
        counterparty_name = counterparty_name or inv.customer_name or inv.shipper_name
        if inv.invoice_type == "commercial_proforma" and (inv.outstanding_amount or 0.0) >= 0 and actual_paid > float(inv.outstanding_amount or 0.0) + 0.01 and float(inv.grand_total or 0.0) > 0:
            if float(inv.paid_amount or 0.0) > 0:
                raise HTTPException(
                    status_code=400,
                    detail=f"Paid amount exceeds remaining invoice balance (INR {inv.outstanding_amount:.2f}).",
                )

    # Compute derived status strictly (never mark paid if partial!)
    derived_status = status.lower()
    if derived_status in ("paid", "completed") and actual_paid + 0.01 < amount:
        derived_status = "partially_paid"
    elif derived_status == "partially_paid" and actual_paid + 0.01 >= amount:
        derived_status = "paid"

    pay_ref = f"PAY-{datetime.datetime.utcnow().strftime('%Y%m%d')}-{uuid.uuid4().hex[:8].upper()}"
    pay = Payment(
        tenant_id=tenant_id,
        payment_reference=pay_ref,
        shipment_id=shipment_id,
        invoice_id=inv.id if inv else None,
        vendor_bill_id=vendor_bill_id,
        customer_id=customer_id,
        booking_number=booking_number or invoice_number or pay_ref,
        transaction_id=transaction_reference.strip() if transaction_reference else None,
        counterparty_name=counterparty_name or "Customer",
        direction=direction,
        amount=round(amount, 2),
        paid_amount=round(actual_paid, 2),
        currency="INR",
        payment_method=payment_method,
        gateway="manual" if payment_method in ("cash", "manual_cash", "bank_transfer", "neft_rtgs", "cheque") else "Razorpay",
        status=derived_status,
        invoice_number=invoice_number,
        due_date=due_date,
        payment_date=datetime.datetime.utcnow() if actual_paid > 0 else None,
        is_reconciled=False,
        reconciliation_status="unreconciled",
        evidence_note=evidence_note,
        attachment_url=attachment_url,
        failure_reason=failure_reason,
        recorded_by_id=actor.id,
        notes=notes,
    )
    db.add(pay)

    if ship and derived_status in ("paid", "partially_paid"):
        ship.payment_mode = payment_method
        ship.payment_reference = transaction_reference or pay_ref
        if derived_status == "paid":
            ship.payment_status = "paid"
            ship.balance_due = 0.0
            if "cash" in payment_method.lower():
                cash_service.record_cod_collection(db, ship, actor.id, f"Recorded on Payments Ledger ({pay_ref})")
        else:
            ship.balance_due = round(max(0.0, amount - actual_paid), 2)
        db.add(TrackingEvent(
            shipment_id=ship.id,
            status=ship.status,
            location="Finance Desk",
            description=f"Payment {derived_status}: INR {actual_paid:,.2f} via {payment_method} (Ref: {transaction_reference or pay_ref}).",
            timestamp=datetime.datetime.utcnow(),
        ))

    db.flush()
    if pay.invoice_id:
        from app.services import proforma_invoice_service
        proforma_invoice_service.sync_invoice_payments(db, tenant_id=tenant_id, invoice_id=pay.invoice_id)

    audit_service.record(
        db,
        action="finance.payment_recorded",
        actor=actor,
        entity_type="Payment",
        entity_id=pay.id,
        new_value={"payment_reference": pay_ref, "status": derived_status, "amount": amount, "paid_amount": actual_paid},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(pay)
    return {
        "id": pay.id,
        "payment_reference": pay.payment_reference,
        "status": pay.status,
        "amount": pay.amount,
        "paid_amount": pay.paid_amount,
        "outstanding_amount": round(max(0.0, pay.amount - pay.paid_amount), 2),
    }


def update_ledger_payment(
    db: Session,
    *,
    tenant_id: int,
    payment_id: int,
    actor: User,
    add_paid_amount: Optional[float] = None,
    status: Optional[str] = None,
    payment_method: Optional[str] = None,
    transaction_reference: Optional[str] = None,
    due_date: Optional[datetime.date] = None,
    evidence_note: Optional[str] = None,
    attachment_url: Optional[str] = None,
    failure_reason: Optional[str] = None,
    notes: Optional[str] = None,
) -> Dict[str, Any]:
    pay = db.query(Payment).filter(Payment.id == payment_id).first()
    if not pay or (pay.tenant_id is not None and pay.tenant_id != tenant_id):
        raise HTTPException(status_code=404, detail="Payment record not found in this tenant.")

    old_snap = audit_service.snapshot(pay, ("status", "paid_amount", "transaction_id", "due_date", "failure_reason"))

    if transaction_reference is not None:
        ref_clean = transaction_reference.strip()
        if ref_clean:
            dup = db.query(Payment).filter(Payment.tenant_id == tenant_id, Payment.transaction_id == ref_clean, Payment.id != pay.id).first()
            if dup:
                raise HTTPException(status_code=409, detail=f"Duplicate transaction reference '{ref_clean}' found on Payment #{dup.id}.")
        pay.transaction_id = ref_clean or None

    if add_paid_amount is not None:
        if add_paid_amount < 0:
            raise HTTPException(status_code=400, detail="Additional payment amount cannot be negative.")
        if pay.paid_amount + add_paid_amount > pay.amount + 0.01:
            raise HTTPException(status_code=400, detail="Total paid amount cannot exceed billed amount.")
        pay.paid_amount = round(pay.paid_amount + add_paid_amount, 2)
        if add_paid_amount > 0:
            pay.payment_date = datetime.datetime.utcnow()

    if evidence_note is not None:
        pay.evidence_note = evidence_note
    if attachment_url is not None:
        pay.attachment_url = attachment_url
    if payment_method is not None:
        pay.payment_method = payment_method
    if due_date is not None:
        pay.due_date = due_date
    if failure_reason is not None:
        pay.failure_reason = failure_reason
    if notes is not None:
        pay.notes = notes

    target_status = (status or pay.status or "pending").lower()
    if target_status in ("paid", "completed"):
        if not (pay.transaction_id or pay.evidence_note):
            raise HTTPException(status_code=400, detail="Cannot mark paid without transaction reference or evidence note.")
        if pay.paid_amount + 0.01 < pay.amount and add_paid_amount is None:
            target_status = "partially_paid"
        elif pay.paid_amount + 0.01 >= pay.amount:
            target_status = "paid"
    elif add_paid_amount is not None and add_paid_amount > 0:
        target_status = "paid" if pay.paid_amount + 0.01 >= pay.amount else "partially_paid"

    pay.status = target_status
    if pay.shipment_id and target_status in ("paid", "partially_paid"):
        ship = db.query(Shipment).filter(Shipment.id == pay.shipment_id, Shipment.tenant_id == tenant_id).first()
        if ship:
            ship.balance_due = round(max(0.0, pay.amount - pay.paid_amount), 2)
            if target_status == "paid":
                ship.payment_status = "paid"
                ship.payment_reference = pay.transaction_id or pay.payment_reference

    if pay.invoice_id:
        from app.services import proforma_invoice_service
        proforma_invoice_service.sync_invoice_payments(db, tenant_id=tenant_id, invoice_id=pay.invoice_id)

    new_snap = audit_service.snapshot(pay, ("status", "paid_amount", "transaction_id", "due_date", "failure_reason"))
    audit_service.record(
        db,
        action="finance.payment_updated",
        actor=actor,
        entity_type="Payment",
        entity_id=pay.id,
        old_value=old_snap,
        new_value=new_snap,
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(pay)
    return {
        "id": pay.id,
        "payment_reference": pay.payment_reference,
        "status": pay.status,
        "amount": pay.amount,
        "paid_amount": pay.paid_amount,
        "outstanding_amount": round(max(0.0, pay.amount - pay.paid_amount), 2),
    }


def reconcile_payment(
    db: Session,
    *,
    tenant_id: int,
    payment_id: int,
    actor: User,
    expected_reference: Optional[str] = None,
) -> Dict[str, Any]:
    pay = db.query(Payment).filter(Payment.id == payment_id).first()
    if not pay or (pay.tenant_id is not None and pay.tenant_id != tenant_id):
        raise HTTPException(status_code=404, detail="Payment record not found in this tenant.")

    issues: List[str] = []
    rec_status = "matched"
    tx_ref = (expected_reference or pay.transaction_id or "").strip()

    if not tx_ref:
        issues.append("Missing transaction / gateway reference")
        rec_status = "mismatch"
    else:
        dup_cnt = (
            db.query(func.count(Payment.id))
            .filter(Payment.tenant_id == tenant_id, Payment.transaction_id == tx_ref, Payment.id != pay.id)
            .scalar()
            or 0
        )
        if dup_cnt > 0:
            issues.append(f"Duplicate transaction reference '{tx_ref}' found on {dup_cnt} other payment(s)")
            rec_status = "duplicate"

    if (pay.status or "").lower() in ("refunded", "failed"):
        issues.append(f"Payment status is '{pay.status}'")
        if rec_status == "matched":
            rec_status = "discrepancy"

    expected_amt = float(pay.amount or 0.0)
    if pay.shipment_id:
        ship = db.query(Shipment).filter(Shipment.id == pay.shipment_id, Shipment.tenant_id == tenant_id).first()
        if ship and abs(float(ship.total_price or 0.0) - expected_amt) > 0.5:
            issues.append(f"Shipment billed total (INR {ship.total_price:.2f}) mismatches payment total (INR {expected_amt:.2f})")
            rec_status = "mismatch"

    if abs(float(pay.paid_amount or 0.0) - expected_amt) > 0.5:
        issues.append(f"Paid INR {pay.paid_amount:.2f} differs from expected INR {expected_amt:.2f}")
        if rec_status == "matched":
            rec_status = "mismatch"

    pay.reconciliation_status = rec_status
    pay.is_reconciled = len(issues) == 0
    if pay.is_reconciled:
        pay.reconciled_by_id = actor.id
        pay.reconciled_at = datetime.datetime.utcnow()

    audit_service.record(
        db,
        action="finance.payment_reconciled",
        actor=actor,
        entity_type="Payment",
        entity_id=pay.id,
        new_value={"reconciliation_status": rec_status, "is_reconciled": pay.is_reconciled, "issues": issues},
        tenant_id=tenant_id,
    )
    db.commit()
    return {
        "id": pay.id,
        "payment_reference": pay.payment_reference,
        "is_reconciled": pay.is_reconciled,
        "reconciliation_status": rec_status,
        "issues": issues,
    }


def get_payment_history(db: Session, *, tenant_id: int, payment_id: int) -> List[Dict[str, Any]]:
    pay = db.query(Payment).filter(Payment.id == payment_id).first()
    if not pay or (pay.tenant_id is not None and pay.tenant_id != tenant_id):
        raise HTTPException(status_code=404, detail="Payment record not found.")

    logs = (
        db.query(AuditLog)
        .filter(AuditLog.tenant_id == tenant_id, AuditLog.entity_type == "Payment", AuditLog.entity_id == str(payment_id))
        .order_by(desc(AuditLog.created_at))
        .all()
    )
    history = [
        {
            "timestamp": l.created_at.isoformat() if l.created_at else None,
            "action": l.action,
            "actor": l.actor_email or "System",
            "details": l.new_value or l.reason,
        }
        for l in logs
    ]
    if not history and pay.created_at:
        history.append({
            "timestamp": pay.created_at.isoformat(),
            "action": "payment.created",
            "actor": "Gateway / System",
            "details": f"Status={pay.status}, Amount={pay.amount}",
        })
    return history
