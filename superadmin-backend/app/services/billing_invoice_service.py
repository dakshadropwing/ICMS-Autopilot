"""Issuing platform tax invoices to tenants.

Rules, all configured rather than assumed:
- Seller identity, GSTIN and the GST rate come from BillingSellerProfile. If any
  required field is missing, issuing is refused and the missing fields are named.
- Buyer identity comes from the tenant record. Missing buyer details are refused too.
- Intra-state supplies (same state for seller and buyer) split the tax into CGST and
  SGST; otherwise the full tax is IGST. Place-of-supply rules beyond this comparison
  are not modelled and must be checked with the accountant.
- Numbers are allocated from a per-financial-year row locked inside the same
  transaction as the insert, so concurrent requests cannot share a number.
"""
import datetime
import json
from decimal import ROUND_HALF_UP, Decimal
from typing import List, Optional

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.models.billing import BillingSellerProfile, Invoice, InvoiceSequence
from app.models.tenant import Plan, Tenant, TenantSubscription

CENT = Decimal("0.01")
IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
MAX_ALLOCATION_ATTEMPTS = 3


class BillingError(Exception):
    def __init__(self, status_code: int, message: str, missing: Optional[List[str]] = None):
        super().__init__(message)
        self.status_code = status_code
        self.message = message
        self.missing = missing or []


def _money(value) -> Decimal:
    return Decimal(str(value)).quantize(CENT, rounding=ROUND_HALF_UP)


def financial_year(day: datetime.date) -> str:
    start = day.year if day.month >= 4 else day.year - 1
    return f"{start}-{(start + 1) % 100:02d}"


def _norm(text: Optional[str]) -> str:
    return " ".join((text or "").lower().split())


def seller_missing_fields(profile: Optional[BillingSellerProfile]) -> List[str]:
    missing = []
    if profile is None:
        return ["legal_name", "gstin", "address", "state", "default_gst_rate"]
    if not (profile.legal_name or "").strip():
        missing.append("legal_name")
    if not (profile.gstin or "").strip():
        missing.append("gstin")
    if not (profile.address or "").strip():
        missing.append("address")
    if not (profile.state or "").strip():
        missing.append("state")
    if profile.default_gst_rate is None:
        missing.append("default_gst_rate")
    return missing


def buyer_missing_fields(tenant: Tenant) -> List[str]:
    missing = []
    if not ((tenant.legal_name or tenant.company_name) or "").strip():
        missing.append("legal_name")
    if not (tenant.address or "").strip():
        missing.append("address")
    if not (tenant.state or "").strip():
        missing.append("state")
    return missing


def default_line_items(db: Session, subscription: TenantSubscription) -> List[dict]:
    plan = db.get(Plan, subscription.plan_id)
    plan_name = plan.name if plan else "Platform subscription"
    cycle = subscription.billing_cycle or "monthly"
    months = subscription.duration_months or 1
    return [{
        "description": f"Platform subscription: {plan_name} ({cycle}, {months} month(s))",
        "quantity": "1",
        "unit_price": str(subscription.amount or 0),
    }]


def _normalise_items(items: List[dict]) -> List[dict]:
    if not items:
        raise BillingError(422, "At least one line item is required.")
    out = []
    for raw in items:
        description = (raw.get("description") or "").strip()
        if not description:
            raise BillingError(422, "Every line item needs a description.")
        quantity = Decimal(str(raw.get("quantity", "1")))
        unit_price = Decimal(str(raw.get("unit_price", "0")))
        if quantity <= 0:
            raise BillingError(422, f"Quantity must be positive for '{description}'.")
        if unit_price < 0:
            raise BillingError(422, f"Unit price cannot be negative for '{description}'.")
        amount = _money(quantity * unit_price)
        out.append({
            "description": description,
            "quantity": str(quantity),
            "unit_price": str(_money(unit_price)),
            "amount": str(amount),
        })
    return out


def _allocate_number(db: Session, profile: BillingSellerProfile, fy: str, issued: datetime.date) -> str:
    row = (
        db.query(InvoiceSequence)
        .filter(InvoiceSequence.financial_year == fy)
        .with_for_update()
        .first()
    )
    if row is None:
        row = InvoiceSequence(financial_year=fy, last_number=0)
        db.add(row)
        db.flush()
        row = (
            db.query(InvoiceSequence)
            .filter(InvoiceSequence.financial_year == fy)
            .with_for_update()
            .first()
        )
    row.last_number += 1
    prefix = (profile.invoice_prefix or "INV").strip() or "INV"
    return f"{prefix}/{fy}/{row.last_number:05d}"


def generate_invoice(
    db: Session,
    *,
    tenant_id: int,
    subscription_id: Optional[int],
    line_items: Optional[List[dict]],
    due_date: Optional[datetime.date],
    notes: Optional[str],
    actor_email: Optional[str],
    actor_role: Optional[str],
) -> Invoice:
    tenant = db.get(Tenant, tenant_id)
    if tenant is None:
        raise BillingError(404, "Tenant not found.")

    subscription = None
    if subscription_id is not None:
        subscription = db.get(TenantSubscription, subscription_id)
        if subscription is None or subscription.tenant_id != tenant.id:
            raise BillingError(404, "Subscription not found for this tenant.")

    if line_items:
        items = _normalise_items(line_items)
    elif subscription is not None:
        items = _normalise_items(default_line_items(db, subscription))
    else:
        raise BillingError(422, "Provide a subscription or explicit line items.")

    profile = db.query(BillingSellerProfile).first()
    missing = [f"seller.{f}" for f in seller_missing_fields(profile)]
    missing += [f"buyer.{f}" for f in buyer_missing_fields(tenant)]
    if missing:
        raise BillingError(
            422,
            "Invoice cannot be issued until these business details are provided.",
            missing=missing,
        )

    subtotal = sum((Decimal(i["amount"]) for i in items), Decimal("0")).quantize(CENT)
    if subtotal <= 0:
        raise BillingError(422, "The invoice total must be greater than zero.")

    rate = Decimal(str(profile.default_gst_rate))
    tax_total = _money(subtotal * rate / Decimal("100"))
    intra = _norm(profile.state) == _norm(tenant.state)
    if intra:
        cgst = _money(tax_total / Decimal("2"))
        sgst = tax_total - cgst
        igst = Decimal("0.00")
        treatment = "intra_state"
    else:
        cgst = Decimal("0.00")
        sgst = Decimal("0.00")
        igst = tax_total
        treatment = "inter_state"
    total = subtotal + cgst + sgst + igst

    today = datetime.datetime.now(IST).date()
    fy = financial_year(today)
    seller_snapshot = {
        "legal_name": profile.legal_name, "gstin": profile.gstin, "address": profile.address,
        "state": profile.state, "pincode": profile.pincode, "email": profile.email, "phone": profile.phone,
    }
    buyer_snapshot = {
        "legal_name": tenant.legal_name or tenant.company_name, "gstin": tenant.gst_number,
        "address": tenant.address, "city": tenant.city, "state": tenant.state,
        "pincode": None, "email": tenant.email, "phone": tenant.phone,
    }

    for attempt in range(MAX_ALLOCATION_ATTEMPTS):
        try:
            number = _allocate_number(db, profile, fy, today)
            invoice = Invoice(
                invoice_number=number,
                financial_year=fy,
                tenant_id=tenant.id,
                subscription_id=subscription.id if subscription else None,
                issue_date=today,
                due_date=due_date,
                currency="INR",
                seller_snapshot=json.dumps(seller_snapshot),
                buyer_snapshot=json.dumps(buyer_snapshot),
                line_items=json.dumps(items),
                subtotal=subtotal,
                tax_rate=rate,
                tax_treatment=treatment,
                cgst_amount=cgst,
                sgst_amount=sgst,
                igst_amount=igst,
                total=total,
                payment_status="unpaid",
                notes=(notes or "").strip() or None,
                created_by_email=actor_email,
                created_at=datetime.datetime.utcnow(),
            )
            db.add(invoice)
            db.add(AuditLog(
                tenant_id=tenant.id,
                actor_email=actor_email,
                actor_role=actor_role,
                action="invoice_issued",
                entity_type="invoice",
                entity_id=number,
                new_value=json.dumps({"total": str(total), "treatment": treatment}),
                created_at=datetime.datetime.utcnow(),
            ))
            db.commit()
            db.refresh(invoice)
            return invoice
        except IntegrityError:
            db.rollback()
            if attempt == MAX_ALLOCATION_ATTEMPTS - 1:
                raise BillingError(409, "Could not allocate an invoice number. Please retry.")
            profile = db.query(BillingSellerProfile).first()
    raise BillingError(409, "Could not allocate an invoice number. Please retry.")


def invoice_to_dict(inv: Invoice) -> dict:
    return {
        "id": inv.id,
        "invoice_number": inv.invoice_number,
        "financial_year": inv.financial_year,
        "tenant_id": inv.tenant_id,
        "subscription_id": inv.subscription_id,
        "issue_date": inv.issue_date.isoformat(),
        "due_date": inv.due_date.isoformat() if inv.due_date else None,
        "currency": inv.currency,
        "seller": json.loads(inv.seller_snapshot),
        "buyer": json.loads(inv.buyer_snapshot),
        "line_items": json.loads(inv.line_items),
        "subtotal": str(inv.subtotal),
        "tax_rate": str(inv.tax_rate),
        "tax_treatment": inv.tax_treatment,
        "cgst_amount": str(inv.cgst_amount),
        "sgst_amount": str(inv.sgst_amount),
        "igst_amount": str(inv.igst_amount),
        "total": str(inv.total),
        "payment_status": inv.payment_status,
        "notes": inv.notes,
        "created_by_email": inv.created_by_email,
        "created_at": inv.created_at.isoformat() if inv.created_at else None,
    }
