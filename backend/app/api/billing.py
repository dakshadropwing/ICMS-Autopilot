"""
SaaS Recurring Billing & Tax Invoices Router.

Endpoints:
  - POST /api/billing/webhook/razorpay  (Razorpay Subscriptions Webhook)
  - POST /api/billing/webhook/stripe    (Stripe Billing Webhook)
  - GET  /api/billing/invoices          (List Tenant SaaS Tax Invoices)
  - GET  /api/billing/invoices/{id}     (Get Individual Invoice Details)
  - GET  /api/billing/invoices/{id}/pdf (Download Printable PDF of Invoice)
"""
import json
import logging
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import get_db, require_role, get_tenant_id
from app.models.user import User
from app.models.billing_invoice import BillingInvoice
from app.services import billing_service

logger = logging.getLogger("icms.billing.api")

router = APIRouter(prefix="/billing", tags=["SaaS Billing & Subscriptions"])


# --- Schemas ---

class BillingInvoiceOut(BaseModel):
    id: int
    tenant_id: int
    subscription_id: Optional[int]
    invoice_number: str
    invoice_date: str
    period_start: Optional[str]
    period_end: Optional[str]
    subtotal: float
    tax_rate: float
    cgst_amount: float
    sgst_amount: float
    igst_amount: float
    total_amount: float
    currency: str
    status: str
    gateway: str
    gateway_payment_id: Optional[str]
    gateway_subscription_id: Optional[str]
    hsn_sac_code: str
    company_name: Optional[str]
    company_gstin: Optional[str]
    billing_address: Optional[str]
    notes: Optional[str]
    created_at: str

    class Config:
        from_attributes = True


# --- Webhooks (Unauthenticated, verified via HMAC signature) ---

@router.post("/webhook/razorpay")
async def razorpay_subscription_webhook(request: Request, db: Session = Depends(get_db)):
    """Receives and verifies Razorpay subscription events (subscription.charged, etc.)."""
    raw_body = await request.body()
    signature = request.headers.get("x-razorpay-signature", "")

    if not billing_service.verify_razorpay_webhook_signature(raw_body, signature):
        logger.warning("Invalid Razorpay webhook signature received")
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid signature")

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Malformed JSON")

    event = payload.get("event")
    logger.info("Razorpay subscription webhook received: event=%s", event)

    if event == "subscription.charged":
        sub_entity = payload.get("payload", {}).get("subscription", {}).get("entity", {})
        payment_entity = payload.get("payload", {}).get("payment", {}).get("entity", {})

        sub_id = sub_entity.get("id")
        payment_id = payment_entity.get("id") or "pay_manual"
        # amount is in paise in Razorpay
        amount_paise = payment_entity.get("amount") or sub_entity.get("paid_count", 0)
        amount_inr = round(float(amount_paise) / 100.0, 2)
        currency = payment_entity.get("currency", "INR")

        # Check tenant_id from notes if attached
        notes = sub_entity.get("notes", {})
        tenant_id = int(notes["tenant_id"]) if "tenant_id" in notes else None

        success, msg, _inv = billing_service.process_subscription_renewal(
            db=db,
            gateway="razorpay",
            gateway_subscription_id=sub_id,
            payment_id=payment_id,
            amount_paid=amount_inr,
            currency=currency,
            tenant_id=tenant_id,
        )
        return {"status": "ok", "message": msg}

    elif event in ("payment.failed", "subscription.halted"):
        sub_entity = payload.get("payload", {}).get("subscription", {}).get("entity", {})
        sub_id = sub_entity.get("id")
        billing_service.process_subscription_failure(
            db=db,
            gateway="razorpay",
            gateway_subscription_id=sub_id,
            reason=f"Event {event}",
        )
        return {"status": "ok", "message": f"Processed {event}"}

    return {"status": "ignored", "event": event}


@router.post("/webhook/stripe")
async def stripe_billing_webhook(request: Request, db: Session = Depends(get_db)):
    """Receives and verifies Stripe billing events (invoice.paid, etc.)."""
    raw_body = await request.body()
    sig_header = request.headers.get("stripe-signature", "")

    if not billing_service.verify_stripe_webhook_signature(raw_body, sig_header):
        logger.warning("Invalid Stripe webhook signature received")
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid signature")

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Malformed JSON")

    event_type = payload.get("type")
    data_obj = payload.get("data", {}).get("object", {})

    logger.info("Stripe billing webhook received: event=%s", event_type)

    if event_type == "invoice.paid":
        sub_id = data_obj.get("subscription")
        payment_id = data_obj.get("payment_intent") or data_obj.get("charge") or data_obj.get("id")
        # Stripe amounts are in cents
        amount_cents = data_obj.get("amount_paid", 0)
        amount = round(float(amount_cents) / 100.0, 2)
        currency = data_obj.get("currency", "INR").upper()

        # Check metadata for tenant_id
        meta = data_obj.get("metadata", {}) or {}
        tenant_id = int(meta["tenant_id"]) if "tenant_id" in meta else None

        success, msg, _inv = billing_service.process_subscription_renewal(
            db=db,
            gateway="stripe",
            gateway_subscription_id=sub_id,
            payment_id=payment_id,
            amount_paid=amount,
            currency=currency,
            tenant_id=tenant_id,
        )
        return {"status": "ok", "message": msg}

    elif event_type == "invoice.payment_failed":
        sub_id = data_obj.get("subscription")
        billing_service.process_subscription_failure(
            db=db,
            gateway="stripe",
            gateway_subscription_id=sub_id,
            reason="Stripe invoice payment failed",
        )
        return {"status": "ok", "message": "Recorded payment failure"}

    return {"status": "ignored", "event": event_type}


# --- Tenant Billing Invoices Management ---

@router.get("/invoices")
def list_billing_invoices(
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin")),
):
    """Lists SaaS recurring subscription tax invoices for current tenant."""
    query = db.query(BillingInvoice)
    if current_user.role != "superadmin":
        query = query.filter(BillingInvoice.tenant_id == tenant_id)

    invoices = query.order_by(BillingInvoice.id.desc()).all()
    return [
        {
            "id": inv.id,
            "tenant_id": inv.tenant_id,
            "subscription_id": inv.subscription_id,
            "invoice_number": inv.invoice_number,
            "invoice_date": inv.invoice_date.isoformat() if inv.invoice_date else None,
            "period_start": inv.period_start.isoformat() if inv.period_start else None,
            "period_end": inv.period_end.isoformat() if inv.period_end else None,
            "subtotal": inv.subtotal,
            "tax_rate": inv.tax_rate,
            "cgst_amount": inv.cgst_amount,
            "sgst_amount": inv.sgst_amount,
            "igst_amount": inv.igst_amount,
            "total_amount": inv.total_amount,
            "currency": inv.currency,
            "status": inv.status,
            "gateway": inv.gateway,
            "gateway_payment_id": inv.gateway_payment_id,
            "gateway_subscription_id": inv.gateway_subscription_id,
            "hsn_sac_code": inv.hsn_sac_code,
            "company_name": inv.company_name,
            "company_gstin": inv.company_gstin,
            "billing_address": inv.billing_address,
            "notes": inv.notes,
            "created_at": inv.created_at.isoformat() if inv.created_at else None,
        }
        for inv in invoices
    ]


@router.get("/invoices/{id}")
def get_billing_invoice(
    id: int,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin")),
):
    """Retrieve detailed breakdown of an individual tax invoice."""
    query = db.query(BillingInvoice).filter(BillingInvoice.id == id)
    if current_user.role != "superadmin":
        query = query.filter(BillingInvoice.tenant_id == tenant_id)

    inv = query.first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")

    return {
        "id": inv.id,
        "tenant_id": inv.tenant_id,
        "subscription_id": inv.subscription_id,
        "invoice_number": inv.invoice_number,
        "invoice_date": inv.invoice_date.isoformat() if inv.invoice_date else None,
        "period_start": inv.period_start.isoformat() if inv.period_start else None,
        "period_end": inv.period_end.isoformat() if inv.period_end else None,
        "subtotal": inv.subtotal,
        "tax_rate": inv.tax_rate,
        "cgst_amount": inv.cgst_amount,
        "sgst_amount": inv.sgst_amount,
        "igst_amount": inv.igst_amount,
        "total_amount": inv.total_amount,
        "currency": inv.currency,
        "status": inv.status,
        "gateway": inv.gateway,
        "gateway_payment_id": inv.gateway_payment_id,
        "gateway_subscription_id": inv.gateway_subscription_id,
        "hsn_sac_code": inv.hsn_sac_code,
        "company_name": inv.company_name,
        "company_gstin": inv.company_gstin,
        "billing_address": inv.billing_address,
        "notes": inv.notes,
        "created_at": inv.created_at.isoformat() if inv.created_at else None,
    }


@router.get("/invoices/{id}/download")
def download_billing_invoice_pdf(
    id: int,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role("admin", "superadmin")),
):
    """Generates and downloads a clean printable HTML/PDF GST Tax Invoice representation."""
    query = db.query(BillingInvoice).filter(BillingInvoice.id == id)
    if current_user.role != "superadmin":
        query = query.filter(BillingInvoice.tenant_id == tenant_id)

    inv = query.first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")

    html_content = f"""<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>Tax Invoice - {inv.invoice_number}</title>
<style>
  body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #1e293b; padding: 40px; }}
  .header {{ display: flex; justify-content: space-between; border-bottom: 2px solid #e2e8f0; padding-bottom: 20px; }}
  .logo {{ font-size: 24px; font-weight: 800; color: #0284c7; }}
  .badge {{ background: #dcfce7; color: #15803d; padding: 4px 12px; border-radius: 9999px; font-weight: 600; font-size: 13px; }}
  .meta-grid {{ display: grid; grid-template-columns: 1fr 1fr; margin-top: 24px; gap: 24px; font-size: 14px; }}
  .table {{ width: 100%; border-collapse: collapse; margin-top: 32px; }}
  .table th {{ background: #f8fafc; text-align: left; padding: 12px; border-bottom: 1px solid #cbd5e1; font-size: 13px; text-transform: uppercase; color: #64748b; }}
  .table td {{ padding: 14px 12px; border-bottom: 1px solid #f1f5f9; font-size: 14px; }}
  .total-card {{ margin-top: 24px; margin-left: auto; width: 320px; background: #f8fafc; border-radius: 8px; padding: 16px; border: 1px solid #e2e8f0; }}
  .total-row {{ display: flex; justify-content: space-between; padding: 6px 0; font-size: 14px; }}
  .grand-total {{ font-size: 18px; font-weight: bold; border-top: 2px solid #cbd5e1; padding-top: 10px; margin-top: 6px; color: #0f172a; }}
</style>
</head>
<body>
<div class="header">
  <div>
    <div class="logo">UniEx Cloud Platform</div>
    <div style="color: #64748b; font-size: 13px; margin-top: 4px;">SaaS Subscription Tax Invoice (SAC: {inv.hsn_sac_code})</div>
  </div>
  <div style="text-align: right;">
    <span class="badge">PAID</span>
    <div style="font-size: 18px; font-weight: bold; margin-top: 8px;">{inv.invoice_number}</div>
    <div style="color: #64748b; font-size: 13px;">Date: {inv.invoice_date}</div>
  </div>
</div>

<div class="meta-grid">
  <div>
    <strong style="color: #475569;">Billed To:</strong>
    <div style="font-size: 16px; font-weight: 600; margin-top: 4px;">{inv.company_name or 'Valued Customer'}</div>
    <div style="color: #64748b; margin-top: 2px;">GSTIN: {inv.company_gstin or 'Unregistered'}</div>
    <div style="color: #64748b; margin-top: 2px;">{inv.billing_address or ''}</div>
  </div>
  <div>
    <strong style="color: #475569;">Billing Period:</strong>
    <div style="margin-top: 4px;">{inv.period_start.strftime('%d %b %Y') if inv.period_start else 'N/A'} to {inv.period_end.strftime('%d %b %Y') if inv.period_end else 'N/A'}</div>
    <div style="color: #64748b; margin-top: 4px;">Gateway: {inv.gateway.title()} ({inv.gateway_payment_id or 'N/A'})</div>
  </div>
</div>

<table class="table">
  <thead>
    <tr>
      <th>Description</th>
      <th>SAC Code</th>
      <th style="text-align: right;">Taxable Amount</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>UniEx International Courier SaaS Platform Subscription</td>
      <td>{inv.hsn_sac_code}</td>
      <td style="text-align: right;">{inv.currency} {inv.subtotal:,.2f}</td>
    </tr>
  </tbody>
</table>

<div class="total-card">
  <div class="total-row"><span>Subtotal:</span><span>{inv.currency} {inv.subtotal:,.2f}</span></div>
  <div class="total-row"><span>CGST (9%):</span><span>{inv.currency} {inv.cgst_amount:,.2f}</span></div>
  <div class="total-row"><span>SGST (9%):</span><span>{inv.currency} {inv.sgst_amount:,.2f}</span></div>
  {'<div class="total-row"><span>IGST (18%):</span><span>' + inv.currency + ' ' + f'{inv.igst_amount:,.2f}' + '</span></div>' if inv.igst_amount > 0 else ''}
  <div class="total-row grand-total"><span>Total Paid:</span><span>{inv.currency} {inv.total_amount:,.2f}</span></div>
</div>
</body>
</html>
"""
    return Response(
        content=html_content,
        media_type="text/html",
        headers={"Content-Disposition": f'inline; filename="{inv.invoice_number}.html"'},
    )
