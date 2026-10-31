"""
Billing Invoice Model.

Stores tax-compliant SaaS subscription invoices generated automatically upon recurring
gateway charge settlements (Razorpay / Stripe) or manual administrator billing actions.
"""
import datetime
from sqlalchemy import Column, Integer, String, Float, Text, Date, DateTime, ForeignKey, Index
from sqlalchemy.orm import relationship
from app.base_class import Base


class BillingInvoice(Base):
    __tablename__ = "billing_invoices"

    __table_args__ = (
        Index("ix_billing_invoices_tenant_status", "tenant_id", "status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    subscription_id = Column(Integer, ForeignKey("tenant_subscriptions.id"), nullable=True, index=True)
    invoice_number = Column(String, unique=True, index=True, nullable=False)
    invoice_date = Column(Date, default=datetime.date.today, nullable=False)

    period_start = Column(DateTime, nullable=True)
    period_end = Column(DateTime, nullable=True)

    subtotal = Column(Float, default=0.0, nullable=False)
    tax_rate = Column(Float, default=18.0, nullable=False)  # 18% GST (standard SaaS rate in India)
    cgst_amount = Column(Float, default=0.0, nullable=False)
    sgst_amount = Column(Float, default=0.0, nullable=False)
    igst_amount = Column(Float, default=0.0, nullable=False)
    total_amount = Column(Float, default=0.0, nullable=False)
    currency = Column(String, default="INR", nullable=False)

    status = Column(String, default="paid", nullable=False, index=True)  # paid, past_due, failed, void
    gateway = Column(String, default="razorpay", nullable=False)  # razorpay, stripe, manual
    gateway_payment_id = Column(String, nullable=True, index=True)
    gateway_subscription_id = Column(String, nullable=True, index=True)

    # Tax & Compliance details
    hsn_sac_code = Column(String, default="998313", nullable=False)  # SAC 998313: IT & SaaS Software Services
    company_name = Column(String, nullable=True)
    company_gstin = Column(String, nullable=True)
    billing_address = Column(Text, nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)

    tenant = relationship("Tenant")
    subscription = relationship("TenantSubscription")
