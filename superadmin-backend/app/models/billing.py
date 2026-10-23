"""Tax invoices issued by the platform to its tenants.

Invoices are immutable once issued: the seller and buyer details, rates and
totals are copied into the row, so a later edit to the tenant or the seller
profile never rewrites an invoice that has already been sent.
"""
import datetime

from sqlalchemy import Column, Date, DateTime, ForeignKey, Integer, Numeric, String, Text, UniqueConstraint

from app.base_class import Base


class BillingSellerProfile(Base):
    """Single-row configuration of the issuing company. Nothing here is assumed."""
    __tablename__ = "billing_seller_profile"

    id = Column(Integer, primary_key=True)
    legal_name = Column(String, nullable=True)
    gstin = Column(String(15), nullable=True)
    address = Column(Text, nullable=True)
    state = Column(String, nullable=True)
    pincode = Column(String, nullable=True)
    email = Column(String, nullable=True)
    phone = Column(String, nullable=True)
    invoice_prefix = Column(String, nullable=False, default="INV")
    default_gst_rate = Column(Numeric(5, 2), nullable=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class InvoiceSequence(Base):
    """Per-financial-year counter. Row-locked while a number is allocated."""
    __tablename__ = "invoice_sequences"

    financial_year = Column(String, primary_key=True)
    last_number = Column(Integer, nullable=False, default=0)


class Invoice(Base):
    __tablename__ = "billing_invoices"
    __table_args__ = (UniqueConstraint("invoice_number", name="uq_billing_invoices_number"),)

    id = Column(Integer, primary_key=True, index=True)
    invoice_number = Column(String, nullable=False, index=True)
    financial_year = Column(String, nullable=False)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    subscription_id = Column(Integer, ForeignKey("tenant_subscriptions.id"), nullable=True, index=True)

    issue_date = Column(Date, nullable=False)
    due_date = Column(Date, nullable=True)
    currency = Column(String(3), nullable=False, default="INR")

    seller_snapshot = Column(Text, nullable=False)
    buyer_snapshot = Column(Text, nullable=False)
    line_items = Column(Text, nullable=False)

    subtotal = Column(Numeric(14, 2), nullable=False)
    tax_rate = Column(Numeric(5, 2), nullable=False)
    tax_treatment = Column(String, nullable=False)  # intra_state (CGST+SGST) or inter_state (IGST)
    cgst_amount = Column(Numeric(14, 2), nullable=False, default=0)
    sgst_amount = Column(Numeric(14, 2), nullable=False, default=0)
    igst_amount = Column(Numeric(14, 2), nullable=False, default=0)
    total = Column(Numeric(14, 2), nullable=False)

    payment_status = Column(String, nullable=False, default="unpaid")
    notes = Column(Text, nullable=True)
    created_by_email = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
