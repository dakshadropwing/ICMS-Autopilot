import datetime
import json
import csv
import io
from typing import List, Optional, Tuple, Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import func, or_, desc, asc

from app.models.vendor_bill import VendorBill, VendorBillPayment
from app.models.delivery_partner import DeliveryPartner
from app.models.shipment import Shipment
from app.schemas.vendor_bill import (
    VendorBillCreate, VendorBillUpdate, VendorBillPaymentCreate,
    VendorBillSummaryOut, VendorSummaryItem,
    ReconciliationItem, VendorBillReconciliationRequest, VendorBillReconciliationResponse,
)


def create_vendor_bill(
    db: Session,
    payload: VendorBillCreate,
    tenant_id: int = 1, hub_id: Optional[int] = None,
    user_id: Optional[int] = None,
) -> VendorBill:
    """Create a new vendor bill and handle optional initial payment."""
    total = round(float(payload.total_amount), 2)
    paid = round(float(payload.initial_paid_amount or 0.0), 2)
    if paid > total:
        paid = total

    balance = round(total - paid, 2)

    # Determine status
    today = datetime.date.today()
    if paid >= total:
        status = "paid"
    elif paid > 0:
        status = "partially_paid"
    elif payload.due_date and payload.due_date < today:
        status = "overdue"
    else:
        status = "unpaid"

    bill = VendorBill(
        tenant_id=tenant_id,
        hub_id=hub_id,
        vendor_code=payload.vendor_code.strip().upper(),
        vendor_name=payload.vendor_name.strip(),
        bill_number=payload.bill_number.strip(),
        bill_date=payload.bill_date or today,
        due_date=payload.due_date,
        period_start=payload.period_start,
        period_end=payload.period_end,
        currency=payload.currency or "INR",
        subtotal=round(float(payload.subtotal or 0.0), 2),
        tax_amount=round(float(payload.tax_amount or 0.0), 2),
        other_charges=round(float(payload.other_charges or 0.0), 2),
        total_amount=total,
        paid_amount=paid,
        balance_amount=balance,
        payment_status=status,
        payment_method=payload.payment_method,
        payment_reference=payload.payment_reference,
        paid_at=datetime.datetime.utcnow() if paid >= total else None,
        attachment_url=payload.attachment_url,
        attachment_name=payload.attachment_name,
        notes=payload.notes,
        awb_count=payload.awb_count or 0,
        awb_list=payload.awb_list,
        manifest_no=payload.manifest_no,
        created_by_user_id=user_id,
    )
    db.add(bill)
    db.flush()

    # If initial payment was made, add a payment record
    if paid > 0:
        pmt = VendorBillPayment(
            vendor_bill_id=bill.id,
            amount_paid=paid,
            payment_method=payload.payment_method or "bank_transfer",
            transaction_reference=payload.payment_reference,
            payment_date=payload.bill_date or today,
            notes="Initial payment recorded upon bill entry",
            recorded_by_user_id=user_id,
        )
        db.add(pmt)

    db.commit()
    db.refresh(bill)
    return bill


def record_bill_payment(
    db: Session,
    bill_id: int,
    payload: VendorBillPaymentCreate,
    tenant_id: int = 1, hub_id: Optional[int] = None,
    user_id: Optional[int] = None,
) -> Tuple[VendorBill, VendorBillPayment]:
    """Record a payment installment against an existing vendor bill."""
    bill = db.query(VendorBill).filter(
        VendorBill.id == bill_id,
        VendorBill.tenant_id == tenant_id
    ).first()

    if not bill:
        raise ValueError("Vendor bill not found")

    amount = round(float(payload.amount_paid), 2)
    if amount <= 0:
        raise ValueError("Payment amount must be greater than zero")

    remaining = round(bill.total_amount - (bill.paid_amount or 0.0), 2)
    if amount > remaining + 0.01:
        raise ValueError(
            f"Payment of {amount} exceeds the outstanding balance of {max(remaining, 0.0)} on this bill."
        )

    # Guard against a duplicate submission (double-click / network retry) of the
    # exact same payment landing twice — same bill, amount, and reference within
    # a short window. transaction_reference is optional, so this only fires when
    # one was actually provided; unreferenced payments fall back to the amount
    # check above as the sole guard.
    if payload.transaction_reference:
        dup_cutoff = datetime.datetime.utcnow() - datetime.timedelta(minutes=5)
        existing = db.query(VendorBillPayment).filter(
            VendorBillPayment.vendor_bill_id == bill.id,
            VendorBillPayment.amount_paid == amount,
            VendorBillPayment.transaction_reference == payload.transaction_reference,
            VendorBillPayment.created_at >= dup_cutoff,
        ).first()
        if existing:
            raise ValueError(
                "A payment with this amount and reference was already recorded for this bill moments ago."
            )

    pmt = VendorBillPayment(
        vendor_bill_id=bill.id,
        amount_paid=amount,
        payment_method=payload.payment_method,
        transaction_reference=payload.transaction_reference,
        payment_date=payload.payment_date or datetime.date.today(),
        receipt_attachment_url=payload.receipt_attachment_url,
        notes=payload.notes,
        recorded_by_user_id=user_id,
    )
    db.add(pmt)

    # Recalculate bill balance and status
    new_paid = round((bill.paid_amount or 0.0) + amount, 2)
    bill.paid_amount = new_paid
    bill.balance_amount = max(0.0, round(bill.total_amount - new_paid, 2))
    bill.payment_method = payload.payment_method
    bill.payment_reference = payload.transaction_reference

    today = datetime.date.today()
    if bill.balance_amount <= 0.01:
        bill.payment_status = "paid"
        bill.paid_at = datetime.datetime.utcnow()
    elif new_paid > 0:
        bill.payment_status = "partially_paid"
    elif bill.due_date and bill.due_date < today:
        bill.payment_status = "overdue"
    else:
        bill.payment_status = "unpaid"

    bill.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(bill)
    db.refresh(pmt)
    return bill, pmt


def update_vendor_bill(
    db: Session,
    bill_id: int,
    payload: VendorBillUpdate,
    tenant_id: int = 1, hub_id: Optional[int] = None,
) -> VendorBill:
    """Update editable fields on a vendor bill."""
    bill = db.query(VendorBill).filter(
        VendorBill.id == bill_id,
        VendorBill.tenant_id == tenant_id
    ).first()

    if not bill:
        raise ValueError("Vendor bill not found")

    data = payload.model_dump(exclude_unset=True)

    # Handle total amount change
    if "total_amount" in data and data["total_amount"] is not None:
        new_total = round(float(data["total_amount"]), 2)
        bill.total_amount = new_total
        bill.balance_amount = max(0.0, round(new_total - (bill.paid_amount or 0.0), 2))
        if bill.balance_amount <= 0.01:
            bill.payment_status = "paid"
        elif (bill.paid_amount or 0.0) > 0:
            bill.payment_status = "partially_paid"

    for field, val in data.items():
        if field != "total_amount" and hasattr(bill, field):
            setattr(bill, field, val)

    bill.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(bill)
    return bill


def list_vendor_bills(
    db: Session,
    tenant_id: int = 1, hub_id: Optional[int] = None,
    vendor_code: Optional[str] = None,
    payment_status: Optional[str] = None,
    search: Optional[str] = None,
    date_from: Optional[datetime.date] = None,
    date_to: Optional[datetime.date] = None,
    page: int = 1,
    page_size: int = 20,
) -> Tuple[List[VendorBill], int]:
    """List vendor bills with multi-dimensional filtering, searching and pagination."""
    query = db.query(VendorBill).filter(VendorBill.tenant_id == tenant_id)
    if hub_id:
        query = query.filter(VendorBill.hub_id == hub_id)

    if vendor_code and vendor_code.upper() != "ALL":
        query = query.filter(VendorBill.vendor_code == vendor_code.strip().upper())

    if payment_status and payment_status.lower() != "all":
        st = payment_status.strip().lower()
        if st == "overdue":
            today = datetime.date.today()
            query = query.filter(
                VendorBill.payment_status != "paid",
                VendorBill.due_date < today
            )
        else:
            query = query.filter(VendorBill.payment_status == st)

    if date_from:
        query = query.filter(VendorBill.bill_date >= date_from)
    if date_to:
        query = query.filter(VendorBill.bill_date <= date_to)

    if search:
        s_term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                VendorBill.bill_number.ilike(s_term),
                VendorBill.vendor_name.ilike(s_term),
                VendorBill.payment_reference.ilike(s_term),
                VendorBill.notes.ilike(s_term),
            )
        )

    total = query.count()
    items = query.order_by(desc(VendorBill.bill_date), desc(VendorBill.id)).offset((page - 1) * page_size).limit(page_size).all()

    return items, total


def get_vendor_bill_summary(
    db: Session,
    tenant_id: int = 1, hub_id: Optional[int] = None,
) -> VendorBillSummaryOut:
    """Calculate high-level KPI metrics and vendor-by-vendor cost breakdown."""
    bills = db.query(VendorBill).filter(VendorBill.tenant_id == tenant_id).all()
    today = datetime.date.today()

    total_billed = 0.0
    total_paid = 0.0
    total_due = 0.0
    total_overdue = 0.0

    unpaid_cnt = 0
    part_cnt = 0
    paid_cnt = 0
    overdue_cnt = 0

    vendor_map = {}

    for b in bills:
        b_total = b.total_amount or 0.0
        b_paid = b.paid_amount or 0.0
        b_due = max(0.0, (b.balance_amount if b.balance_amount is not None else (b_total - b_paid)))

        total_billed += b_total
        total_paid += b_paid
        total_due += b_due

        is_overdue = (b.due_date and b.due_date < today and b_due > 0.01)
        if is_overdue:
            total_overdue += b_due
            overdue_cnt += 1

        if b_due <= 0.01 or b.payment_status == "paid":
            paid_cnt += 1
        elif b_paid > 0:
            part_cnt += 1
        else:
            unpaid_cnt += 1

        # Vendor aggregation
        v_code = b.vendor_code.upper()
        if v_code not in vendor_map:
            vendor_map[v_code] = {
                "vendor_code": v_code,
                "vendor_name": b.vendor_name,
                "total_bills": 0,
                "total_billed": 0.0,
                "total_paid": 0.0,
                "total_due": 0.0,
            }
        vendor_map[v_code]["total_bills"] += 1
        vendor_map[v_code]["total_billed"] += b_total
        vendor_map[v_code]["total_paid"] += b_paid
        vendor_map[v_code]["total_due"] += b_due

    breakdown = [
        VendorSummaryItem(
            vendor_code=v["vendor_code"],
            vendor_name=v["vendor_name"],
            total_bills=v["total_bills"],
            total_billed=round(v["total_billed"], 2),
            total_paid=round(v["total_paid"], 2),
            total_due=round(v["total_due"], 2),
        )
        for v in vendor_map.values()
    ]
    # Sort breakdown by highest billed
    breakdown.sort(key=lambda x: x.total_billed, reverse=True)

    return VendorBillSummaryOut(
        total_bills=len(bills),
        total_billed_amount=round(total_billed, 2),
        total_paid_amount=round(total_paid, 2),
        total_outstanding_due=round(total_due, 2),
        total_overdue_amount=round(total_overdue, 2),
        unpaid_count=unpaid_cnt,
        partially_paid_count=part_cnt,
        paid_count=paid_cnt,
        overdue_count=overdue_cnt,
        vendor_breakdown=breakdown,
    )


def parse_carrier_invoice_csv(csv_text: str) -> List[Dict[str, Any]]:
    """
    Parse a carrier billing CSV export (DHL, FedEx, Atlantic, Shiprocket, etc.)
    into a standardized list of shipment AWB item rows.
    """
    f = io.StringIO(csv_text.strip())
    reader = csv.DictReader(f)
    if not reader.fieldnames:
        return []

    norm_headers = {h.strip().lower().replace(" ", "_").replace("-", "_"): h for h in reader.fieldnames if h}

    def _get_val(row, *aliases):
        for a in aliases:
            for k in norm_headers:
                if a in k:
                    val = row.get(norm_headers[k])
                    if val is not None and str(val).strip():
                        return str(val).strip()
        return None

    items = []
    for r in reader:
        awb = _get_val(r, "awb_number", "awb", "tracking_number", "waybill", "consignment", "docket")
        if not awb:
            continue

        weight_str = _get_val(r, "billed_weight", "chargeable_weight", "gross_weight", "actual_weight", "weight_kg", "weight")
        try:
            billed_weight = float(weight_str) if weight_str else 1.0
        except ValueError:
            billed_weight = 1.0

        amt_str = _get_val(r, "billed_amount", "amount", "total_amount", "total_price", "freight_charges", "cost", "total")
        try:
            billed_amt = float(amt_str) if amt_str else 0.0
        except ValueError:
            billed_amt = 0.0

        consignee = _get_val(r, "consignee_name", "consignee", "receiver_name", "receiver", "destination_name")
        destination = _get_val(r, "destination_country", "destination", "country", "city")
        service = _get_val(r, "service", "product", "courier", "network")

        items.append({
            "awb_number": awb,
            "carrier_awb": awb,
            "billed_weight": billed_weight,
            "weight": billed_weight,
            "amount": billed_amt,
            "billed_amount": billed_amt,
            "consignee_name": consignee,
            "destination": destination,
            "service": service,
        })
    return items


def reconcile_vendor_bill(
    db: Session,
    bill_id: int,
    payload: VendorBillReconciliationRequest,
    tenant_id: int = 1,
) -> VendorBillReconciliationResponse:
    """
    Audit and reconcile vendor billed weights and costs against warehouse-measured weights
    from official consignments and manifests.
    Flags weight discrepancy alerts when (billed_weight - measured_weight) > tolerance_kg,
    computes excess freight costs, and automatically transitions status to 'disputed' if required.
    """
    bill = db.query(VendorBill).filter(
        VendorBill.id == bill_id,
        VendorBill.tenant_id == tenant_id,
    ).first()
    if not bill:
        raise ValueError(f"Vendor bill with ID {bill_id} not found")

    raw_items = []
    if payload.carrier_data:
        raw_items = payload.carrier_data
    elif bill.awb_list:
        try:
            parsed = json.loads(bill.awb_list)
            if isinstance(parsed, list):
                raw_items = parsed
        except Exception:
            raw_items = []

    reconciled_items: List[ReconciliationItem] = []
    discrepancy_items: List[ReconciliationItem] = []

    total_measured_w = 0.0
    total_billed_w = 0.0
    total_weight_delta = 0.0
    total_excess_cost = 0.0
    matched_count = 0

    tolerance = float(payload.tolerance_kg)
    rate_default = float(payload.rate_per_kg_default)

    for item in raw_items:
        awb_raw = str(item.get("awb_number") or item.get("carrier_awb") or item.get("awb") or item.get("tracking_number") or "").strip()
        if not awb_raw:
            continue

        shp = db.query(Shipment).filter(
            Shipment.tenant_id == tenant_id,
            or_(
                Shipment.awb_number == awb_raw,
                Shipment.carrier_awb == awb_raw,
                Shipment.booking_number == awb_raw,
            ),
        ).first()

        if shp:
            matched_count += 1
            measured_w = float(shp.chargeable_weight or shp.actual_weight or 1.0)
            c_awb = shp.carrier_awb or item.get("carrier_awb")
            b_no = shp.booking_number
            measured_cost = float(shp.base_price or (shp.total_price * 0.7 if shp.total_price else 0.0))
        else:
            measured_w = float(item.get("measured_weight") or item.get("weight") or 1.0)
            c_awb = item.get("carrier_awb")
            b_no = item.get("booking_number")
            measured_cost = float(item.get("measured_amount") or item.get("amount") or 0.0)

        billed_w = float(item.get("billed_weight") or item.get("weight") or measured_w)
        billed_cost = float(item.get("billed_amount") or item.get("amount") or measured_cost)

        w_delta = round(billed_w - measured_w, 3)
        has_discrepancy = w_delta > tolerance

        if billed_w > 0 and billed_cost > 0:
            rate_kg = round(billed_cost / billed_w, 2)
        elif measured_w > 0 and measured_cost > 0:
            rate_kg = round(measured_cost / measured_w, 2)
        else:
            rate_kg = rate_default

        excess_c = round(w_delta * rate_kg, 2) if has_discrepancy else 0.0

        if has_discrepancy:
            reason = f"Weight discrepancy alert: billed {billed_w:.2f} kg vs measured {measured_w:.2f} kg (+{w_delta:.2f} kg). Excess cost: INR {excess_c:.2f}"
            total_weight_delta += w_delta
            total_excess_cost += excess_c
        else:
            reason = "Weight verified within tolerance"

        total_measured_w += measured_w
        total_billed_w += billed_w

        rec_item = ReconciliationItem(
            awb_number=awb_raw,
            carrier_awb=c_awb,
            booking_number=b_no,
            measured_weight=round(measured_w, 3),
            billed_weight=round(billed_w, 3),
            weight_delta=w_delta,
            discrepancy_detected=has_discrepancy,
            measured_amount=round(measured_cost, 2),
            billed_amount=round(billed_cost, 2),
            rate_per_kg=rate_kg,
            excess_cost=excess_c,
            reason=reason,
        )
        reconciled_items.append(rec_item)
        if has_discrepancy:
            discrepancy_items.append(rec_item)

    status_str = "clean"
    if discrepancy_items:
        status_str = "disputed" if payload.auto_flag_dispute else "discrepancies_detected"
        if payload.auto_flag_dispute:
            bill.payment_status = "disputed"
            note_line = f"[Weight Audit Alert] {len(discrepancy_items)} consignment(s) billed overweight by {round(total_weight_delta, 2)} kg (Excess cost: INR {round(total_excess_cost, 2)}). Status set to disputed."
            if bill.notes:
                if "[Weight Audit Alert]" not in bill.notes:
                    bill.notes = f"{bill.notes}\n{note_line}"
            else:
                bill.notes = note_line
            db.commit()
            db.refresh(bill)
    elif bill.payment_status == "disputed" and not discrepancy_items:
        bill.payment_status = "unpaid" if (bill.paid_amount or 0.0) <= 0 else "partially_paid"
        db.commit()
        db.refresh(bill)

    return VendorBillReconciliationResponse(
        bill_id=bill.id,
        bill_number=bill.bill_number,
        vendor_code=bill.vendor_code,
        total_items=len(reconciled_items),
        matched_items=matched_count,
        discrepancy_count=len(discrepancy_items),
        total_measured_weight=round(total_measured_w, 3),
        total_billed_weight=round(total_billed_w, 3),
        total_weight_delta=round(total_weight_delta, 3),
        total_excess_cost=round(total_excess_cost, 2),
        tolerance_kg=tolerance,
        status=status_str,
        discrepancies=discrepancy_items,
        all_items=reconciled_items,
    )

