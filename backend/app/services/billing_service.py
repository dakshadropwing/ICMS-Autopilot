"""
SaaS Recurring Billing & Tax Invoice Service.

Handles recurring payment webhooks from Razorpay Subscriptions and Stripe Billing,
automatically renewing tenant subscriptions, recording audit trails, and generating
GST-compliant tax invoices in `billing_invoices`.
"""
import hmac
import hashlib
import datetime
import logging
from typing import Optional, Dict, Any, Tuple
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.core.config import settings
from app.models.tenant import Tenant, TenantSubscription, Plan
from app.models.billing_invoice import BillingInvoice
from app.models.audit_log import AuditLog
from app.models.notification import Notification
from app.models.user import User

logger = logging.getLogger("icms.billing")


def verify_razorpay_webhook_signature(body: bytes, received_signature: str, secret: Optional[str] = None) -> bool:
    """Verifies HMAC SHA256 signature for Razorpay webhook payloads."""
    sec = secret or settings.RAZORPAY_WEBHOOK_SECRET
    if not sec:
        # In non-production environments with empty secret, allow mock testing
        if not settings.is_production:
            return True
        return False

    expected = hmac.new(sec.encode("utf-8"), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, received_signature or "")


def verify_stripe_webhook_signature(payload: bytes, sig_header: str, secret: Optional[str] = None) -> bool:
    """Verifies Stripe webhook signature."""
    sec = secret or settings.STRIPE_WEBHOOK_SECRET
    if not sec:
        if not settings.is_production:
            return True
        return False

    # Standard Stripe header parser: t=timestamp,v1=signature
    try:
        parts = dict(item.split("=", 1) for item in sig_header.split(","))
        timestamp = parts.get("t")
        v1_sig = parts.get("v1")
        if not timestamp or not v1_sig:
            return False

        signed_payload = f"{timestamp}.".encode("utf-8") + payload
        expected = hmac.new(sec.encode("utf-8"), signed_payload, hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected, v1_sig)
    except Exception:
        return False


def create_gst_billing_invoice(
    db: Session,
    tenant_id: int,
    subscription_id: Optional[int],
    subtotal: float,
    gateway: str,
    payment_id: str,
    period_start: Optional[datetime.datetime] = None,
    period_end: Optional[datetime.datetime] = None,
    gateway_subscription_id: Optional[str] = None,
    currency: str = "INR",
    tax_rate: float = 18.0,
    is_interstate: bool = False,
    notes: Optional[str] = None,
) -> BillingInvoice:
    """
    Creates and commits a GST-compliant SaaS Tax Invoice.
    For intra-state transactions: 9% CGST + 9% SGST.
    For inter-state transactions: 18% IGST.
    """
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    company_name = tenant.company_name if tenant else "UniEx Tenant"
    company_gstin = getattr(tenant, "gstin", None) or getattr(tenant, "tax_id", None)
    billing_address = getattr(tenant, "address", None) or "Address on file"

    now = datetime.datetime.utcnow()
    # Generate sequential invoice number: INV-YYYYMM-XXXX
    month_prefix = f"INV-{now.strftime('%Y%m')}-"
    last_inv = (
        db.query(BillingInvoice)
        .filter(BillingInvoice.invoice_number.like(f"{month_prefix}%"))
        .order_by(BillingInvoice.id.desc())
        .first()
    )
    if last_inv:
        try:
            seq = int(last_inv.invoice_number.split("-")[-1]) + 1
        except Exception:
            seq = 1
    else:
        seq = 1
    invoice_number = f"{month_prefix}{seq:04d}"

    # Calculate GST breakdowns
    total_tax_amount = round(subtotal * (tax_rate / 100.0), 2)
    if is_interstate:
        cgst = 0.0
        sgst = 0.0
        igst = total_tax_amount
    else:
        cgst = round(total_tax_amount / 2.0, 2)
        sgst = round(total_tax_amount - cgst, 2)
        igst = 0.0

    total_amount = round(subtotal + total_tax_amount, 2)

    invoice = BillingInvoice(
        tenant_id=tenant_id,
        subscription_id=subscription_id,
        invoice_number=invoice_number,
        invoice_date=datetime.date.today(),
        period_start=period_start or now,
        period_end=period_end or (now + datetime.timedelta(days=30)),
        subtotal=subtotal,
        tax_rate=tax_rate,
        cgst_amount=cgst,
        sgst_amount=sgst,
        igst_amount=igst,
        total_amount=total_amount,
        currency=currency.upper(),
        status="paid",
        gateway=gateway.lower(),
        gateway_payment_id=payment_id,
        gateway_subscription_id=gateway_subscription_id,
        hsn_sac_code="998313",  # SAC Code for IT & SaaS Cloud Software Services
        company_name=company_name,
        company_gstin=company_gstin,
        billing_address=billing_address,
        notes=notes or f"SaaS Subscription Recurring Settlement ({gateway.title()})",
    )
    db.add(invoice)
    db.commit()
    db.refresh(invoice)

    # In-app notification for tenant admins
    admins = db.query(User).filter(
        User.tenant_id == tenant_id,
        User.role.in_(["admin", "superadmin"]),
        User.is_active == True,
    ).all()
    for adm in admins:
        db.add(Notification(
            user_id=adm.id,
            title="🧾 SaaS Tax Invoice Generated",
            message=f"Tax Invoice {invoice.invoice_number} for {currency} {total_amount:,.2f} is now available in your Billing Portal.",
            type="billing",
            reference_id=invoice.invoice_number,
            link=f"/admin/settings?tab=invoices&invoice_id={invoice.id}",
        ))
    try:
        db.commit()
    except Exception:
        db.rollback()

    return invoice


def process_subscription_renewal(
    db: Session,
    gateway: str,
    gateway_subscription_id: str,
    payment_id: str,
    amount_paid: float,
    currency: str = "INR",
    tenant_id: Optional[int] = None,
    plan_code: Optional[str] = None,
) -> Tuple[bool, str, Optional[BillingInvoice]]:
    """
    Processes a recurring subscription renewal payment.
    Finds the subscription, advances validity, marks tenant active, and generates GST invoice.
    """
    sub = None
    if gateway_subscription_id:
        sub = (
            db.query(TenantSubscription)
            .filter(TenantSubscription.gateway_subscription_id == gateway_subscription_id)
            .order_by(TenantSubscription.id.desc())
            .first()
        )

    if not sub and tenant_id:
        sub = (
            db.query(TenantSubscription)
            .filter(TenantSubscription.tenant_id == tenant_id)
            .order_by(TenantSubscription.id.desc())
            .first()
        )

    if not sub:
        # Search tenant directly if tenant_id provided
        if not tenant_id:
            logger.warning("Subscription renewal failed: could not locate subscription (%s)", gateway_subscription_id)
            return False, f"Subscription not found for ID {gateway_subscription_id}", None

    resolved_tenant_id = sub.tenant_id if sub else tenant_id
    tenant = db.query(Tenant).filter(Tenant.id == resolved_tenant_id).first()
    if not tenant:
        return False, f"Tenant not found for ID {resolved_tenant_id}", None

    now = datetime.datetime.utcnow()
    # Compute new validity end date
    # Monthly: +30 days, Annual: +365 days
    cycle = sub.billing_cycle if sub else "monthly"
    days_to_add = 365 if cycle == "annual" else (sub.duration_months * 30 if sub and sub.duration_months else 30)

    # If current validity is still in future, extend from that; otherwise from now
    base_date = tenant.subscription_ends_at if (tenant.subscription_ends_at and tenant.subscription_ends_at > now) else now
    new_end_date = base_date + datetime.timedelta(days=days_to_add)

    # Update Tenant
    tenant.subscription_ends_at = new_end_date
    tenant.status = "active"
    tenant.is_active = True

    # Update or create subscription row
    if sub:
        sub.status = "active"
        sub.renewal_date = new_end_date
        sub.last_payment_id = payment_id
        sub.gateway = gateway
        if gateway_subscription_id:
            sub.gateway_subscription_id = gateway_subscription_id
    else:
        # Create a new subscription row
        plan = db.query(Plan).filter(Plan.code == (plan_code or "starter")).first()
        plan_id = plan.id if plan else 1
        sub = TenantSubscription(
            tenant_id=tenant.id,
            plan_id=plan_id,
            status="active",
            billing_cycle=cycle,
            amount=amount_paid,
            currency=currency,
            start_date=now,
            renewal_date=new_end_date,
            gateway=gateway,
            gateway_subscription_id=gateway_subscription_id,
            last_payment_id=payment_id,
        )
        db.add(sub)

    # Record Audit Log
    db.add(AuditLog(
        tenant_id=tenant.id,
        actor_id=0,
        actor_email=f"system@{gateway}.webhook",
        actor_role="system",
        action="TENANT_SUBSCRIPTION_RENEWED",
        entity_type="tenant_subscription",
        entity_id=str(sub.id if sub else tenant.id),
        new_value=f"Renewed via {gateway}. New expiry: {new_end_date.strftime('%Y-%m-%d')}. Payment: {payment_id}",
    ))
    db.commit()
    if sub:
        db.refresh(sub)

    # Calculate subtotal (amount_paid / 1.18 if total includes GST)
    subtotal = round(amount_paid / 1.18, 2) if amount_paid > 0 else 0.0

    # Auto-generate GST Tax Invoice
    invoice = create_gst_billing_invoice(
        db=db,
        tenant_id=tenant.id,
        subscription_id=sub.id if sub else None,
        subtotal=subtotal,
        gateway=gateway,
        payment_id=payment_id,
        period_start=base_date,
        period_end=new_end_date,
        gateway_subscription_id=gateway_subscription_id,
        currency=currency,
    )

    logger.info("Successfully renewed subscription for tenant %s. Generated invoice %s", tenant.id, invoice.invoice_number)
    return True, f"Subscription renewed successfully until {new_end_date.strftime('%Y-%m-%d')}", invoice


def process_subscription_failure(
    db: Session,
    gateway: str,
    gateway_subscription_id: str,
    reason: str = "Payment failed",
    tenant_id: Optional[int] = None,
) -> bool:
    """Marks subscription past_due and triggers warning alerts."""
    sub = None
    if gateway_subscription_id:
        sub = (
            db.query(TenantSubscription)
            .filter(TenantSubscription.gateway_subscription_id == gateway_subscription_id)
            .first()
        )
    if not sub and tenant_id:
        sub = db.query(TenantSubscription).filter(TenantSubscription.tenant_id == tenant_id).first()

    if not sub:
        return False

    sub.status = "past_due"
    tenant = db.query(Tenant).filter(Tenant.id == sub.tenant_id).first()
    if tenant:
        tenant.status = "past_due"

        admins = db.query(User).filter(
            User.tenant_id == tenant.id,
            User.role.in_(["admin", "superadmin"]),
            User.is_active == True,
        ).all()
        for adm in admins:
            db.add(Notification(
                user_id=adm.id,
                title="⚠️ SaaS Renewal Payment Failed",
                message=f"Recurring subscription renewal payment failed via {gateway.title()}: {reason}. Please update your payment method.",
                type="error",
                reference_id=f"FAIL-{gateway}",
                link="/admin/settings?tab=subscription",
            ))

    db.commit()
    return True
