"""Authoritative Commercial & Lifecycle Proforma Invoice service."""
from __future__ import annotations

import datetime
import json
import uuid
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException
from sqlalchemy import desc, or_
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.models.crm import CRMQuotation
from app.models.invoice import Invoice, InvoiceRevision
from app.models.payment import Payment
from app.models.shipment import Shipment
from app.models.user import User
from app.schemas.pricing import PricingRequest
from app.services import audit_service, pricing_service
from app.services.document_service import num_to_words_inr


APPROVER_ROLES = ("superadmin", "admin", "finance")
WORKFLOW_STATUSES = (
    "draft",
    "pending_review",
    "pending_approval",
    "corrections_requested",
    "approved",
    "sent",
    "rejected",
    "cancelled",
    "expired",
)


def _safe_parse_items(raw: Optional[str]) -> List[Dict[str, Any]]:
    if not raw:
        return []
    try:
        data = json.loads(raw)
        return data if isinstance(data, list) else []
    except Exception:
        return []


def _snapshot_invoice(inv: Invoice) -> str:
    return json.dumps({
        "invoice_number": inv.invoice_number,
        "invoice_type": inv.invoice_type,
        "version": inv.version,
        "workflow_status": inv.workflow_status,
        "approval_status": inv.approval_status,
        "payment_status": inv.payment_status,
        "customer_id": inv.customer_id,
        "customer_name": inv.customer_name or inv.shipper_name,
        "quotation_id": inv.quotation_id,
        "lead_id": inv.lead_id,
        "invoice_date": inv.invoice_date.isoformat() if inv.invoice_date else None,
        "due_date": inv.due_date.isoformat() if inv.due_date else None,
        "origin": inv.origin,
        "destination": inv.destination,
        "service_description": inv.service_description,
        "subtotal": inv.subtotal,
        "tax_rate": inv.tax_rate,
        "tax_amount": inv.tax_amount,
        "additional_charges": inv.additional_charges,
        "discount_amount": inv.discount_amount,
        "grand_total": inv.grand_total,
        "paid_amount": inv.paid_amount,
        "outstanding_amount": inv.outstanding_amount,
        "currency": inv.currency,
        "items": _safe_parse_items(inv.items_json),
    })


def _record_revision(
    db: Session,
    *,
    tenant_id: int,
    inv: Invoice,
    actor: User,
    summary: str,
) -> None:
    db.add(InvoiceRevision(
        tenant_id=tenant_id,
        invoice_id=inv.id,
        version=inv.version or 1,
        workflow_status=inv.workflow_status or inv.status or "draft",
        snapshot_json=_snapshot_invoice(inv),
        change_summary=summary,
        actor_user_id=actor.id,
        actor_email=actor.email,
    ))


def _derive_payment_status(inv: Invoice, today: Optional[datetime.date] = None) -> str:
    today = today or datetime.date.today()
    gt = float(inv.grand_total or 0.0)
    paid = float(inv.paid_amount or 0.0)
    if gt > 0 and paid + 0.01 >= gt:
        return "paid"
    if paid > 0.01:
        if inv.due_date and inv.due_date < today and inv.workflow_status in ("approved", "sent"):
            return "overdue"
        return "partially_paid"
    if inv.due_date and inv.due_date < today and inv.workflow_status in ("approved", "sent"):
        return "overdue"
    return "unpaid"


def serialize_proforma(inv: Invoice, *, today: Optional[datetime.date] = None) -> Dict[str, Any]:
    today = today or datetime.date.today()
    items = _safe_parse_items(inv.items_json)
    gt = round(float(inv.grand_total or 0.0), 2)
    paid = round(float(inv.paid_amount or 0.0), 2)
    out = round(max(0.0, gt - paid), 2)
    p_status = _derive_payment_status(inv, today=today)
    wf = inv.workflow_status or ("approved" if inv.status == "confirmed" else "draft")
    if inv.due_date and inv.due_date < today and wf in ("draft", "pending_review", "pending_approval", "corrections_requested"):
        effective_expired = True
    else:
        effective_expired = wf == "expired"

    return {
        "id": inv.id,
        "invoice_id": inv.id,
        "shipment_id": inv.shipment_id,
        "invoice_type": inv.invoice_type or "customs_shipment",
        "invoice_number": inv.invoice_number,
        "customer_id": inv.customer_id or (inv.shipment.customer_id if inv.shipment else None),
        "customer_name": inv.customer_name or inv.shipper_name or (inv.shipment.sender_name if inv.shipment else "Customer"),
        "customer_email": inv.customer_email or (inv.shipment.sender_email if inv.shipment else None),
        "customer_phone": inv.customer_phone or inv.shipper_phone,
        "lead_id": inv.lead_id,
        "quotation_id": inv.quotation_id,
        "booking_number": inv.shipment.booking_number if inv.shipment else None,
        "awb_number": inv.airwaybill_no or (inv.shipment.awb_number if inv.shipment else None),
        "invoice_date": inv.invoice_date.isoformat() if inv.invoice_date else today.isoformat(),
        "due_date": inv.due_date.isoformat() if inv.due_date else None,
        "service_description": inv.service_description or inv.carrier_service or "International Logistics & Courier Service",
        "origin": inv.origin or inv.country_of_origin or "India",
        "destination": inv.destination or inv.final_destination or "International",
        "carrier_code": inv.carrier_code,
        "carrier_service": inv.carrier_service,
        "subtotal": round(float(inv.subtotal or 0.0), 2),
        "tax_rate": round(float(inv.tax_rate or 0.0), 2),
        "tax_amount": round(float(inv.tax_amount or 0.0), 2),
        "additional_charges": round(float(inv.additional_charges or 0.0), 2),
        "discount_amount": round(float(inv.discount_amount or 0.0), 2),
        "grand_total": gt,
        "paid_amount": paid,
        "outstanding_amount": out,
        "currency": inv.currency or "INR",
        "status": inv.status,
        "workflow_status": wf,
        "approval_status": inv.approval_status or ("approved" if inv.status == "confirmed" else "pending"),
        "payment_status": p_status,
        "is_expired": effective_expired,
        "is_overdue": p_status == "overdue",
        "payment_terms": inv.payment_terms or "Net 15 Days",
        "commercial_conditions": inv.commercial_conditions or "",
        "bank_details": inv.bank_details or "",
        "notes": inv.notes or "",
        "correction_notes": inv.correction_notes,
        "rejection_reason": inv.rejection_reason,
        "version": inv.version or 1,
        "items": items,
        "shipper_name": inv.shipper_name,
        "shipper_address": inv.shipper_address,
        "consignee_name": inv.consignee_name,
        "consignee_address": inv.consignee_address,
        "amount_in_words": inv.amount_in_words or num_to_words_inr(gt),
        "created_at": inv.created_at.isoformat() if inv.created_at else None,
        "updated_at": inv.updated_at.isoformat() if inv.updated_at else None,
    }


def get_invoice_references(db: Session, *, tenant_id: int) -> Dict[str, Any]:
    customers = (
        db.query(User)
        .filter(User.tenant_id == tenant_id, User.role == "customer", User.is_active.is_(True))
        .order_by(User.full_name.asc())
        .limit(200)
        .all()
    )
    quotes = (
        db.query(CRMQuotation)
        .filter(
            CRMQuotation.tenant_id == tenant_id,
            CRMQuotation.status.in_(["accepted", "approved", "sent", "draft"]),
        )
        .order_by(desc(CRMQuotation.created_at))
        .limit(100)
        .all()
    )
    return {
        "customers": [
            {
                "id": c.id,
                "name": c.full_name or c.email,
                "company": c.company_name,
                "email": c.email,
                "phone": c.phone,
            }
            for c in customers
        ],
        "quotations": [
            {
                "id": q.id,
                "quote_number": q.quote_number,
                "customer_id": q.customer_id,
                "lead_id": q.lead_id,
                "origin_country": q.origin_country,
                "destination_country": q.destination_country,
                "courier_name": q.courier_name,
                "service_name": q.service_name,
                "chargeable_weight": q.chargeable_weight,
                "base_rate": round(float(q.base_rate or 0.0), 2),
                "fuel_surcharge": round(float(q.fuel_surcharge or 0.0), 2),
                "gst_amount": round(float(q.gst_amount or 0.0), 2),
                "insurance_amount": round(float(q.insurance_amount or 0.0), 2),
                "discount_amount": round(float(q.discount_amount or 0.0), 2),
                "final_total": round(float(q.final_total or 0.0), 2),
                "currency": q.currency or "INR",
                "status": q.status,
                "approval_status": q.approval_status,
                "commercial_terms": q.commercial_terms,
            }
            for q in quotes
        ],
    }


def lookup_authoritative_pricing(
    db: Session,
    *,
    destination_country: str,
    actual_weight: float,
    length: float = 20.0,
    width: float = 15.0,
    height: float = 10.0,
    category: str = "Commercial",
    origin_country: str = "India",
    postal_code: Optional[str] = None,
) -> Dict[str, Any]:
    req = PricingRequest(
        origin_country=origin_country,
        destination_country=destination_country,
        postal_code=postal_code,
        actual_weight=max(0.1, float(actual_weight)),
        length=max(1.0, float(length)),
        width=max(1.0, float(width)),
        height=max(1.0, float(height)),
        category=category,
        is_commercial=True,
    )
    res = pricing_service.calculate_pricing(req, db)
    return {
        "chargeable_weight": res.chargeable_weight,
        "options": [
            {
                "courier_name": o.courier_name,
                "carrier_code": o.carrier_code,
                "service_name": o.service_name,
                "estimated_days": o.estimated_days,
                "base_rate": round(float(o.base_rate), 2),
                "fuel_surcharge": round(float(o.fuel_surcharge), 2),
                "gst": round(float(o.gst), 2),
                "total_before_gst": round(float(o.total_before_gst), 2),
                "total": round(float(o.total), 2),
            }
            for o in res.options
        ],
    }


def validate_invoice_record(
    db: Session,
    *,
    tenant_id: int,
    inv: Optional[Invoice] = None,
    payload: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    errors: List[str] = []
    warnings: List[str] = []
    today = datetime.date.today()

    if inv is not None and payload is None:
        data = {
            "id": inv.id,
            "invoice_number": inv.invoice_number,
            "customer_id": inv.customer_id,
            "customer_name": inv.customer_name or inv.shipper_name,
            "quotation_id": inv.quotation_id,
            "invoice_date": inv.invoice_date.isoformat() if inv.invoice_date else None,
            "due_date": inv.due_date.isoformat() if inv.due_date else None,
            "service_description": inv.service_description,
            "items": _safe_parse_items(inv.items_json),
            "subtotal": inv.subtotal,
            "tax_rate": inv.tax_rate,
            "tax_amount": inv.tax_amount,
            "additional_charges": inv.additional_charges,
            "discount_amount": inv.discount_amount,
            "grand_total": inv.grand_total,
            "currency": inv.currency,
        }
        exclude_id = inv.id
    else:
        data = payload or {}
        exclude_id = inv.id if inv else data.get("id")

    inv_num = (data.get("invoice_number") or "").strip()
    if not inv_num:
        errors.append("Missing mandatory invoice number.")
    else:
        dup_q = db.query(Invoice).filter(Invoice.tenant_id == tenant_id, Invoice.invoice_number == inv_num)
        if exclude_id:
            dup_q = dup_q.filter(Invoice.id != exclude_id)
        if dup_q.first():
            errors.append(f"Duplicate invoice number '{inv_num}' already exists in this tenant.")

    if not (data.get("customer_name") or "").strip() and not data.get("customer_id"):
        errors.append("Customer name or existing customer account is required.")

    inv_dt_raw = data.get("invoice_date")
    due_dt_raw = data.get("due_date")
    if inv_dt_raw and due_dt_raw:
        try:
            d1 = datetime.date.fromisoformat(str(inv_dt_raw)[:10])
            d2 = datetime.date.fromisoformat(str(due_dt_raw)[:10])
            if d2 < d1:
                errors.append("Due date cannot be earlier than invoice date.")
            elif d2 < today:
                warnings.append("Due date is already in the past (invoice will mark overdue once approved/sent).")
        except ValueError:
            errors.append("Invalid invoice_date or due_date format.")
    elif not due_dt_raw:
        warnings.append("No due date configured; defaulting terms recommended.")

    items = data.get("items") or []
    if not items and not (data.get("service_description") or "").strip():
        errors.append("At least one itemised line or service description is required.")

    items_sum = 0.0
    for idx, it in enumerate(items):
        qty = float(it.get("quantity") if it.get("quantity") is not None else (it.get("qty") or 1))
        rate = float(it.get("unit_value") or 0.0)
        if qty <= 0 or rate < 0:
            errors.append(f"Line {idx + 1}: quantity must be > 0 and unit rate >= 0.")
        items_sum += round(qty * rate, 2)
    items_sum = round(items_sum, 2)

    sub = round(float(data.get("subtotal") if data.get("subtotal") is not None else items_sum), 2)
    if items and abs(items_sum - sub) > 0.5:
        errors.append(f"Subtotal mismatch: line items sum to {items_sum:.2f} vs declared subtotal {sub:.2f}.")

    add_chg = round(float(data.get("additional_charges") or 0.0), 2)
    disc = round(float(data.get("discount_amount") or 0.0), 2)
    tax_rate = float(data.get("tax_rate") if data.get("tax_rate") is not None else 0.0)
    tax_amt = round(float(data.get("tax_amount") or 0.0), 2)
    expected_grand = round(max(0.0, sub + add_chg - disc + tax_amt), 2)
    declared_grand = round(float(data.get("grand_total") if data.get("grand_total") is not None else expected_grand), 2)

    if abs(expected_grand - declared_grand) > 0.5:
        errors.append(f"Grand total math discrepancy: expected {expected_grand:.2f}, got {declared_grand:.2f}.")
    if expected_grand <= 0:
        errors.append("Total invoice amount must be greater than zero.")
    if tax_rate > 0 and sub > 0 and tax_amt <= 0:
        warnings.append(f"Tax rate {tax_rate}% specified with INR 0.00 tax amount.")

    currency = (data.get("currency") or "INR").upper()
    qid = data.get("quotation_id")
    if qid:
        quote = db.query(CRMQuotation).filter(CRMQuotation.id == int(qid), CRMQuotation.tenant_id == tenant_id).first()
        if not quote:
            errors.append(f"Referenced quotation #{qid} not found in this tenant.")
        else:
            if quote.status in ("rejected", "expired"):
                errors.append(f"Quotation {quote.quote_number} is '{quote.status}' and cannot back a new invoice.")
            if (quote.currency or "INR").upper() != currency:
                errors.append(f"Currency mismatch: Quotation uses {quote.currency} while invoice uses {currency}.")
            if abs(float(quote.final_total or 0.0) - expected_grand) > 1.0 and add_chg == 0:
                warnings.append(
                    f"Invoice total ({currency} {expected_grand:.2f}) differs from Quotation {quote.quote_number} ({quote.currency} {quote.final_total:.2f})."
                )

    return {
        "valid": len(errors) == 0,
        "errors": errors,
        "warnings": warnings,
        "computed": {
            "subtotal": sub,
            "tax_amount": tax_amt,
            "additional_charges": add_chg,
            "discount_amount": disc,
            "grand_total": expected_grand,
        },
    }


def create_commercial_proforma(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    customer_id: Optional[int] = None,
    lead_id: Optional[int] = None,
    quotation_id: Optional[int] = None,
    invoice_number: Optional[str] = None,
    invoice_date: Optional[datetime.date] = None,
    due_date: Optional[datetime.date] = None,
    customer_name: Optional[str] = None,
    customer_email: Optional[str] = None,
    customer_phone: Optional[str] = None,
    customer_address: Optional[str] = None,
    origin: Optional[str] = None,
    destination: Optional[str] = None,
    carrier_code: Optional[str] = None,
    carrier_service: Optional[str] = None,
    service_description: Optional[str] = None,
    items: Optional[List[Dict[str, Any]]] = None,
    subtotal: Optional[float] = None,
    additional_charges: float = 0.0,
    discount_amount: float = 0.0,
    tax_rate: float = 18.0,
    tax_amount: Optional[float] = None,
    currency: str = "INR",
    payment_terms: Optional[str] = "Net 15 Days",
    commercial_conditions: Optional[str] = None,
    bank_details: Optional[str] = None,
    notes: Optional[str] = None,
) -> Dict[str, Any]:
    cust: Optional[User] = None
    if customer_id:
        cust = db.query(User).filter(User.id == customer_id, User.tenant_id == tenant_id).first()
        if not cust:
            raise HTTPException(status_code=404, detail="Customer not found in this tenant.")
        customer_name = customer_name or cust.company_name or cust.full_name or cust.email
        customer_email = customer_email or cust.email
        customer_phone = customer_phone or cust.phone

    quote: Optional[CRMQuotation] = None
    if quotation_id:
        quote = db.query(CRMQuotation).filter(CRMQuotation.id == quotation_id, CRMQuotation.tenant_id == tenant_id).first()
        if not quote:
            raise HTTPException(status_code=404, detail="Quotation not found in this tenant.")
        if quote.status in ("rejected", "expired"):
            raise HTTPException(status_code=400, detail=f"Quotation {quote.quote_number} is {quote.status}.")
        customer_id = customer_id or quote.customer_id
        lead_id = lead_id or quote.lead_id
        origin = origin or quote.origin_country
        destination = destination or quote.destination_country
        carrier_service = carrier_service or f"{quote.courier_name or 'Carrier'} {quote.service_name or ''}".strip()
        currency = quote.currency or currency
        commercial_conditions = commercial_conditions or quote.commercial_terms

        # Pull authoritative pricing directly from approved quotation when no custom lines passed
        if not items:
            items = [
                {
                    "description": f"{quote.courier_name or 'Courier'} {quote.service_name or 'Express'} ({quote.origin_country} -> {quote.destination_country}, {quote.chargeable_weight}kg)",
                    "hsn_code": "996812",
                    "quantity": 1,
                    "unit": "SHPT",
                    "unit_value": round(float(quote.base_rate or 0.0), 2),
                    "total_value": round(float(quote.base_rate or 0.0), 2),
                }
            ]
            if (quote.fuel_surcharge or 0.0) > 0:
                additional_charges = round(float(additional_charges or 0.0) + float(quote.fuel_surcharge or 0.0) + float(quote.insurance_amount or 0.0), 2)
            elif (quote.insurance_amount or 0.0) > 0:
                additional_charges = round(float(additional_charges or 0.0) + float(quote.insurance_amount or 0.0), 2)
            if discount_amount == 0 and (quote.discount_amount or 0.0) > 0:
                discount_amount = round(float(quote.discount_amount or 0.0), 2)
            if tax_amount is None:
                tax_amount = round(float(quote.gst_amount or 0.0), 2)
            if subtotal is None:
                subtotal = round(float(quote.base_rate or 0.0), 2)

    normalized_items: List[Dict[str, Any]] = []
    computed_sub = 0.0
    for idx, it in enumerate(items or []):
        qty = float(it.get("quantity") if it.get("quantity") is not None else (it.get("qty") or 1.0))
        unit_val = float(it.get("unit_value") or 0.0)
        tot = round(qty * unit_val, 2)
        computed_sub += tot
        normalized_items.append({
            "id": it.get("id") or f"li-{idx + 1}",
            "description": str(it.get("description") or service_description or "Freight & Logistics Service"),
            "hsn_code": str(it.get("hsn_code") or "996812"),
            "quantity": qty,
            "unit": str(it.get("unit") or "SHPT"),
            "unit_value": round(unit_val, 2),
            "total_value": tot,
        })

    final_sub = round(float(subtotal if subtotal is not None else computed_sub), 2)
    final_add = round(float(additional_charges or 0.0), 2)
    final_disc = round(float(discount_amount or 0.0), 2)
    taxable_base = max(0.0, final_sub + final_add - final_disc)
    final_tax = round(float(tax_amount if tax_amount is not None else taxable_base * (float(tax_rate or 0.0) / 100.0)), 2)
    grand_total = round(max(0.0, taxable_base + final_tax), 2)

    inv_dt = invoice_date or datetime.date.today()
    due_dt = due_date or (inv_dt + datetime.timedelta(days=15))
    inv_num = (invoice_number or "").strip() or f"PI-{datetime.datetime.utcnow().strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"

    check = validate_invoice_record(
        db,
        tenant_id=tenant_id,
        payload={
            "invoice_number": inv_num,
            "customer_id": customer_id,
            "customer_name": customer_name,
            "quotation_id": quotation_id,
            "invoice_date": inv_dt.isoformat(),
            "due_date": due_dt.isoformat(),
            "service_description": service_description or (normalized_items[0]["description"] if normalized_items else ""),
            "items": normalized_items,
            "subtotal": final_sub,
            "tax_rate": tax_rate,
            "tax_amount": final_tax,
            "additional_charges": final_add,
            "discount_amount": final_disc,
            "grand_total": grand_total,
            "currency": currency,
        },
    )
    if not check["valid"]:
        status_code = 409 if any("Duplicate invoice number" in e for e in check["errors"]) else 400
        raise HTTPException(status_code=status_code, detail="; ".join(check["errors"]))

    inv = Invoice(
        tenant_id=tenant_id,
        shipment_id=None,
        customer_id=customer_id,
        lead_id=lead_id,
        quotation_id=quotation_id,
        invoice_number=inv_num,
        invoice_type="commercial_proforma",
        invoice_date=inv_dt,
        due_date=due_dt,
        status="draft",
        workflow_status="draft",
        approval_status="pending",
        payment_status="unpaid",
        version=1,
        customer_name=customer_name or "Customer",
        customer_email=customer_email,
        customer_phone=customer_phone,
        service_description=service_description or (normalized_items[0]["description"] if normalized_items else "Logistics Services"),
        origin=origin or "India",
        destination=destination or "International",
        carrier_code=carrier_code,
        carrier_service=carrier_service,
        shipper_name=customer_name or "Customer",
        shipper_address=customer_address or "On File",
        shipper_phone=customer_phone,
        consignee_name=customer_name or "Customer",
        consignee_address=customer_address or (destination or "International"),
        consignee_phone=customer_phone,
        country_of_origin=origin or "India",
        final_destination=destination or "International",
        items_json=json.dumps(normalized_items),
        subtotal=final_sub,
        tax_rate=float(tax_rate or 0.0),
        tax_amount=final_tax,
        additional_charges=final_add,
        discount_amount=final_disc,
        grand_total=grand_total,
        paid_amount=0.0,
        outstanding_amount=grand_total,
        currency=(currency or "INR").upper(),
        amount_in_words=num_to_words_inr(grand_total),
        payment_terms=payment_terms or "Net 15 Days",
        commercial_conditions=commercial_conditions,
        bank_details=bank_details,
        notes=notes,
        last_edited_by_id=actor.id,
        last_edited_at=datetime.datetime.utcnow(),
    )
    db.add(inv)
    db.flush()
    _record_revision(db, tenant_id=tenant_id, inv=inv, actor=actor, summary="Created draft proforma invoice")
    audit_service.record(
        db,
        action="invoice.created",
        actor=actor,
        entity_type="Invoice",
        entity_id=inv.id,
        new_value={"invoice_number": inv.invoice_number, "grand_total": grand_total, "quotation_id": quotation_id},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(inv)
    return serialize_proforma(inv)


def list_proforma_dashboard_and_items(
    db: Session,
    *,
    tenant_id: int,
    search: Optional[str] = None,
    workflow_filter: Optional[str] = None,
    payment_filter: Optional[str] = None,
    customer_id: Optional[int] = None,
    sort_by: str = "created_at",
    sort_dir: str = "desc",
    page: int = 1,
    page_size: int = 25,
) -> Dict[str, Any]:
    today = datetime.date.today()
    inv_rows = db.query(Invoice).filter(Invoice.tenant_id == tenant_id).order_by(desc(Invoice.created_at)).all()
    items = [serialize_proforma(inv, today=today) for inv in inv_rows]

    # Include uninitialized shipments as implicit draft records so customs workflow never loses rows
    ship_inv_ids = {inv.shipment_id for inv in inv_rows if inv.shipment_id is not None}
    ships = db.query(Shipment).filter(Shipment.tenant_id == tenant_id).order_by(desc(Shipment.created_at)).limit(250).all()
    for s in ships:
        if s.id in ship_inv_ids:
            continue
        tot = round(float(s.total_price or 0.0), 2)
        paid = tot if s.payment_status == "paid" else 0.0
        out = round(max(0.0, tot - paid), 2)
        items.append({
            "id": -s.id,
            "invoice_id": None,
            "shipment_id": s.id,
            "invoice_type": "customs_shipment",
            "invoice_number": s.invoice_number or f"INV-{s.booking_number}",
            "customer_id": s.customer_id,
            "customer_name": s.sender_name or "Customer",
            "customer_email": s.sender_email,
            "customer_phone": s.sender_phone,
            "lead_id": None,
            "quotation_id": None,
            "booking_number": s.booking_number,
            "awb_number": s.awb_number,
            "invoice_date": s.created_at.date().isoformat() if s.created_at else today.isoformat(),
            "due_date": None,
            "service_description": f"{s.courier_name or 'Courier'} {s.service_name or 'Express'}",
            "origin": s.sender_city or "India",
            "destination": s.receiver_country or "International",
            "carrier_code": s.carrier_code,
            "carrier_service": s.service_name,
            "subtotal": round(float(s.base_price or tot), 2),
            "tax_rate": 18.0,
            "tax_amount": round(float(s.gst or 0.0), 2),
            "additional_charges": round(float(s.fuel_surcharge or 0.0), 2),
            "discount_amount": round(float(s.discount_amount or 0.0), 2),
            "grand_total": tot,
            "paid_amount": paid,
            "outstanding_amount": out,
            "currency": s.currency or "INR",
            "status": "draft",
            "workflow_status": "draft",
            "approval_status": "pending",
            "payment_status": "paid" if paid > 0 else "unpaid",
            "is_expired": False,
            "is_overdue": False,
            "payment_terms": "Prepaid / On Dispatch",
            "commercial_conditions": "",
            "bank_details": "",
            "notes": "",
            "correction_notes": None,
            "rejection_reason": None,
            "version": 1,
            "items": [],
            "created_at": s.created_at.isoformat() if s.created_at else None,
            "updated_at": None,
        })

    # Compute dashboard summary BEFORE pagination/tab slicing (across tenant search/customer filter)
    summary = {
        "total_invoices": len(items),
        "total_amount_inr": round(sum(i["grand_total"] for i in items), 2),
        "draft": {"count": 0, "amount_inr": 0.0},
        "pending_review": {"count": 0, "amount_inr": 0.0},
        "pending_approval": {"count": 0, "amount_inr": 0.0},
        "approved": {"count": 0, "amount_inr": 0.0},
        "sent": {"count": 0, "amount_inr": 0.0},
        "partially_paid": {"count": 0, "amount_inr": 0.0},
        "paid": {"count": 0, "amount_inr": 0.0},
        "rejected": {"count": 0, "amount_inr": 0.0},
        "expired": {"count": 0, "amount_inr": 0.0},
        "overdue": {"count": 0, "amount_inr": 0.0},
    }
    for i in items:
        wf = i["workflow_status"]
        ps = i["payment_status"]
        gt = i["grand_total"]
        if wf in summary and isinstance(summary[wf], dict):
            summary[wf]["count"] += 1
            summary[wf]["amount_inr"] = round(summary[wf]["amount_inr"] + gt, 2)
        if i["is_expired"] and wf != "expired":
            summary["expired"]["count"] += 1
            summary["expired"]["amount_inr"] = round(summary["expired"]["amount_inr"] + gt, 2)
        if ps == "partially_paid":
            summary["partially_paid"]["count"] += 1
            summary["partially_paid"]["amount_inr"] = round(summary["partially_paid"]["amount_inr"] + i["outstanding_amount"], 2)
        elif ps == "paid":
            summary["paid"]["count"] += 1
            summary["paid"]["amount_inr"] = round(summary["paid"]["amount_inr"] + i["paid_amount"], 2)
        elif ps == "overdue":
            summary["overdue"]["count"] += 1
            summary["overdue"]["amount_inr"] = round(summary["overdue"]["amount_inr"] + i["outstanding_amount"], 2)

    q_clean = (search or "").strip().lower()
    filtered = []
    for i in items:
        if customer_id is not None and i.get("customer_id") != customer_id:
            continue
        if workflow_filter and workflow_filter != "all":
            if workflow_filter == "expired":
                if not i["is_expired"]:
                    continue
            elif workflow_filter in ("partially_paid", "paid", "overdue"):
                if i["payment_status"] != workflow_filter:
                    continue
            elif i["workflow_status"] != workflow_filter:
                continue
        if payment_filter and payment_filter != "all" and i["payment_status"] != payment_filter:
            continue
        if q_clean:
            hay = " ".join(
                str(i.get(k) or "")
                for k in ("invoice_number", "customer_name", "booking_number", "awb_number", "service_description", "workflow_status", "payment_status")
            ).lower()
            if q_clean not in hay:
                continue
        filtered.append(i)

    reverse = sort_dir.lower() != "asc"
    def _sk(r: Dict[str, Any]):
        if sort_by == "grand_total":
            return float(r.get("grand_total") or 0.0)
        if sort_by == "due_date":
            return r.get("due_date") or ""
        if sort_by == "customer_name":
            return (r.get("customer_name") or "").lower()
        if sort_by == "invoice_number":
            return r.get("invoice_number") or ""
        if sort_by == "workflow_status":
            return r.get("workflow_status") or ""
        return r.get("created_at") or ""

    filtered.sort(key=_sk, reverse=reverse)
    total = len(filtered)
    total_pages = max(1, (total + page_size - 1) // page_size)
    safe_page = min(max(1, page), total_pages)
    start = (safe_page - 1) * page_size

    return {
        "summary": summary,
        "items": filtered[start : start + page_size],
        "total": total,
        "page": safe_page,
        "page_size": page_size,
        "total_pages": total_pages,
    }


def _get_tenant_invoice(db: Session, *, tenant_id: int, invoice_id: int) -> Invoice:
    inv = db.query(Invoice).filter(Invoice.id == invoice_id, Invoice.tenant_id == tenant_id).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Proforma invoice not found in this tenant.")
    return inv


def update_commercial_proforma(
    db: Session,
    *,
    tenant_id: int,
    invoice_id: int,
    actor: User,
    customer_name: Optional[str] = None,
    due_date: Optional[datetime.date] = None,
    service_description: Optional[str] = None,
    origin: Optional[str] = None,
    destination: Optional[str] = None,
    items: Optional[List[Dict[str, Any]]] = None,
    subtotal: Optional[float] = None,
    additional_charges: Optional[float] = None,
    discount_amount: Optional[float] = None,
    tax_rate: Optional[float] = None,
    tax_amount: Optional[float] = None,
    currency: Optional[str] = None,
    payment_terms: Optional[str] = None,
    commercial_conditions: Optional[str] = None,
    bank_details: Optional[str] = None,
    notes: Optional[str] = None,
) -> Dict[str, Any]:
    inv = _get_tenant_invoice(db, tenant_id=tenant_id, invoice_id=invoice_id)
    cur_wf = inv.workflow_status or ("approved" if inv.status == "confirmed" else "draft")
    if cur_wf not in ("draft", "pending_review", "corrections_requested"):
        raise HTTPException(
            status_code=409,
            detail=f"Cannot edit invoice in '{cur_wf}' status. Use Revise to create an editable draft revision.",
        )

    if customer_name is not None:
        inv.customer_name = customer_name
        inv.shipper_name = customer_name
    if due_date is not None:
        inv.due_date = due_date
    if service_description is not None:
        inv.service_description = service_description
    if origin is not None:
        inv.origin = origin
        inv.country_of_origin = origin
    if destination is not None:
        inv.destination = destination
        inv.final_destination = destination
    if payment_terms is not None:
        inv.payment_terms = payment_terms
    if commercial_conditions is not None:
        inv.commercial_conditions = commercial_conditions
    if bank_details is not None:
        inv.bank_details = bank_details
    if notes is not None:
        inv.notes = notes
    if currency is not None:
        inv.currency = currency.upper()

    if items is not None:
        norm_items = []
        sub_acc = 0.0
        for idx, it in enumerate(items):
            qty = float(it.get("quantity") if it.get("quantity") is not None else (it.get("qty") or 1.0))
            uv = float(it.get("unit_value") or 0.0)
            tv = round(qty * uv, 2)
            sub_acc += tv
            norm_items.append({
                "id": it.get("id") or f"li-{idx + 1}",
                "description": str(it.get("description") or inv.service_description or "Freight & Logistics Service"),
                "hsn_code": str(it.get("hsn_code") or "996812"),
                "quantity": qty,
                "unit": str(it.get("unit") or "SHPT"),
                "unit_value": round(uv, 2),
                "total_value": tv,
            })
        inv.items_json = json.dumps(norm_items)
        inv.subtotal = round(sub_acc, 2)
    elif subtotal is not None:
        inv.subtotal = round(float(subtotal), 2)

    if additional_charges is not None:
        inv.additional_charges = round(float(additional_charges), 2)
    if discount_amount is not None:
        inv.discount_amount = round(float(discount_amount), 2)
    if tax_rate is not None:
        inv.tax_rate = float(tax_rate)

    taxable = max(0.0, float(inv.subtotal or 0.0) + float(inv.additional_charges or 0.0) - float(inv.discount_amount or 0.0))
    if tax_amount is not None:
        inv.tax_amount = round(float(tax_amount), 2)
    else:
        inv.tax_amount = round(taxable * (float(inv.tax_rate or 0.0) / 100.0), 2)

    inv.grand_total = round(max(0.0, taxable + float(inv.tax_amount or 0.0)), 2)
    inv.outstanding_amount = round(max(0.0, inv.grand_total - float(inv.paid_amount or 0.0)), 2)
    inv.amount_in_words = num_to_words_inr(inv.grand_total)
    inv.payment_status = _derive_payment_status(inv)
    inv.last_edited_by_id = actor.id
    inv.last_edited_at = datetime.datetime.utcnow()

    _record_revision(db, tenant_id=tenant_id, inv=inv, actor=actor, summary="Edited draft invoice details/charges")
    audit_service.record(
        db,
        action="invoice.updated",
        actor=actor,
        entity_type="Invoice",
        entity_id=inv.id,
        new_value={"grand_total": inv.grand_total, "subtotal": inv.subtotal},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(inv)
    return serialize_proforma(inv)


def transition_invoice_workflow(
    db: Session,
    *,
    tenant_id: int,
    invoice_id: int,
    actor: User,
    action: str,
    reason: Optional[str] = None,
) -> Dict[str, Any]:
    inv = _get_tenant_invoice(db, tenant_id=tenant_id, invoice_id=invoice_id)
    now = datetime.datetime.utcnow()
    cur = inv.workflow_status or ("approved" if inv.status == "confirmed" else "draft")

    if action == "submit_review":
        if cur not in ("draft", "corrections_requested"):
            raise HTTPException(status_code=409, detail=f"Cannot submit for review from '{cur}'.")
        chk = validate_invoice_record(db, tenant_id=tenant_id, inv=inv)
        if not chk["valid"]:
            raise HTTPException(status_code=400, detail="Validation failed: " + "; ".join(chk["errors"]))
        inv.workflow_status = "pending_review"
        inv.approval_status = "pending"
    elif action == "submit_approval":
        if cur not in ("pending_review", "draft", "corrections_requested"):
            raise HTTPException(status_code=409, detail=f"Cannot submit for approval from '{cur}'.")
        chk = validate_invoice_record(db, tenant_id=tenant_id, inv=inv)
        if not chk["valid"]:
            raise HTTPException(status_code=400, detail="Validation failed: " + "; ".join(chk["errors"]))
        inv.workflow_status = "pending_approval"
        inv.reviewed_by_id = actor.id
        inv.reviewed_at = now
        inv.approval_status = "pending"
    elif action == "approve":
        if actor.role not in APPROVER_ROLES:
            raise HTTPException(status_code=403, detail="Only finance, admin, or superadmin can approve invoices.")
        if cur in ("cancelled", "rejected"):
            raise HTTPException(status_code=409, detail=f"Cannot approve an invoice in '{cur}' state.")
        chk = validate_invoice_record(db, tenant_id=tenant_id, inv=inv)
        if not chk["valid"]:
            raise HTTPException(status_code=400, detail="Validation failed before approval: " + "; ".join(chk["errors"]))
        inv.workflow_status = "approved"
        inv.approval_status = "approved"
        inv.status = "confirmed"
        inv.confirmed_by_id = actor.id
        inv.confirmed_at = now
        inv.approved_by_id = actor.id
        inv.approved_at = now
    elif action == "request_corrections":
        if not (reason or "").strip():
            raise HTTPException(status_code=400, detail="Correction notes are required.")
        if cur not in ("pending_review", "pending_approval"):
            raise HTTPException(status_code=409, detail=f"Cannot request corrections from '{cur}'.")
        inv.workflow_status = "corrections_requested"
        inv.approval_status = "corrections_requested"
        inv.correction_notes = reason.strip()
        inv.status = "draft"
    elif action == "reject":
        if actor.role not in APPROVER_ROLES:
            raise HTTPException(status_code=403, detail="Only finance, admin, or superadmin can reject invoices.")
        if not (reason or "").strip():
            raise HTTPException(status_code=400, detail="Rejection reason is required.")
        inv.workflow_status = "rejected"
        inv.approval_status = "rejected"
        inv.status = "draft"
        inv.rejected_by_id = actor.id
        inv.rejected_at = now
        inv.rejection_reason = reason.strip()
    elif action == "mark_sent":
        if cur != "approved" and inv.status != "confirmed":
            raise HTTPException(status_code=409, detail="Invoice must be approved before marking as sent.")
        inv.workflow_status = "sent"
        inv.sent_at = now
    elif action == "revise":
        if cur == "cancelled":
            raise HTTPException(status_code=409, detail="Cancelled invoices cannot be revised.")
        inv.version = (inv.version or 1) + 1
        inv.workflow_status = "draft"
        inv.approval_status = "pending"
        inv.status = "draft"
        inv.confirmed_by_id = None
        inv.confirmed_at = None
    elif action == "cancel":
        if float(inv.paid_amount or 0.0) > 0.01:
            raise HTTPException(status_code=409, detail="Cannot cancel an invoice with recorded payments.")
        inv.workflow_status = "cancelled"
        inv.status = "draft"
    else:
        raise HTTPException(status_code=400, detail=f"Unsupported workflow action '{action}'.")

    inv.last_edited_by_id = actor.id
    inv.last_edited_at = now
    inv.payment_status = _derive_payment_status(inv)

    _record_revision(db, tenant_id=tenant_id, inv=inv, actor=actor, summary=f"{action}: {reason or inv.workflow_status}")
    audit_service.record(
        db,
        action=f"invoice.{action}",
        actor=actor,
        entity_type="Invoice",
        entity_id=inv.id,
        new_value={"workflow_status": inv.workflow_status, "version": inv.version, "reason": reason},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(inv)
    return serialize_proforma(inv)


def sync_invoice_payments(db: Session, *, tenant_id: int, invoice_id: int) -> Optional[Invoice]:
    inv = db.query(Invoice).filter(Invoice.id == invoice_id, Invoice.tenant_id == tenant_id).first()
    if not inv:
        return None
    payments = (
        db.query(Payment)
        .filter(
            Payment.tenant_id == tenant_id,
            or_(Payment.invoice_id == inv.id, Payment.invoice_number == inv.invoice_number),
            ~Payment.status.in_(["failed", "refunded"]),
        )
        .all()
    )
    total_paid = round(sum(float(p.paid_amount or 0.0) for p in payments), 2)
    inv.paid_amount = total_paid
    gt = float(inv.grand_total or 0.0)
    inv.outstanding_amount = round(max(0.0, gt - total_paid), 2)
    inv.payment_status = _derive_payment_status(inv)
    return inv


def get_invoice_audit_and_revisions(db: Session, *, tenant_id: int, invoice_id: int) -> Dict[str, Any]:
    inv = _get_tenant_invoice(db, tenant_id=tenant_id, invoice_id=invoice_id)
    revisions = (
        db.query(InvoiceRevision)
        .filter(InvoiceRevision.tenant_id == tenant_id, InvoiceRevision.invoice_id == inv.id)
        .order_by(desc(InvoiceRevision.version), desc(InvoiceRevision.created_at))
        .all()
    )
    payments = (
        db.query(Payment)
        .filter(
            Payment.tenant_id == tenant_id,
            or_(Payment.invoice_id == inv.id, Payment.invoice_number == inv.invoice_number),
        )
        .order_by(desc(Payment.created_at))
        .all()
    )
    logs = (
        db.query(AuditLog)
        .filter(AuditLog.tenant_id == tenant_id, AuditLog.entity_type == "Invoice", AuditLog.entity_id == str(inv.id))
        .order_by(desc(AuditLog.created_at))
        .all()
    )
    return {
        "invoice": serialize_proforma(inv),
        "revisions": [
            {
                "id": r.id,
                "version": r.version,
                "workflow_status": r.workflow_status,
                "change_summary": r.change_summary,
                "actor_email": r.actor_email,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in revisions
        ],
        "payments": [
            {
                "id": p.id,
                "payment_reference": p.payment_reference,
                "transaction_id": p.transaction_id,
                "amount": p.amount,
                "paid_amount": p.paid_amount,
                "status": p.status,
                "payment_method": p.payment_method,
                "payment_date": p.payment_date.isoformat() if p.payment_date else None,
            }
            for p in payments
        ],
        "audit_logs": [
            {
                "timestamp": a.created_at.isoformat() if a.created_at else None,
                "action": a.action,
                "actor": a.actor_email or "System",
                "details": a.new_value or a.reason,
            }
            for a in logs
        ],
    }
