"""Vendor Bill & Third-Party Dealer Payment Models.

Models for tracking invoices received from linehaul carriers and courier dealers
(FedEx, DHL, Aramex, Atlantic, SkyNet, UPS, etc.), and logging all payments/transfers
made to them.
"""
import datetime
from sqlalchemy import (
    Boolean, Column, Integer, String, Float, DateTime, Date, Text, ForeignKey, Index
)
from sqlalchemy.orm import relationship

from app.base_class import Base


class VendorBill(Base):
    """Stores third-party courier vendor bills / invoices."""
    __tablename__ = "vendor_bills"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True, default=1)
    hub_id = Column(Integer, ForeignKey("hubs.id", ondelete="SET NULL"), nullable=True, index=True)

    # Vendor / Dealer information
    vendor_code = Column(String(50), nullable=False, index=True)  # FEDEX, DHL, ARAMEX, ATLANTIC, SKYNET, UPS, CUSTOM
    vendor_name = Column(String(150), nullable=False)

    # Bill metadata
    bill_number = Column(String(100), nullable=False, index=True)
    bill_date = Column(Date, nullable=False, default=datetime.date.today)
    due_date = Column(Date, nullable=True)
    period_start = Column(Date, nullable=True)
    period_end = Column(Date, nullable=True)
    currency = Column(String(10), default="INR")

    # Financial Breakdown
    subtotal = Column(Float, default=0.0)
    tax_amount = Column(Float, default=0.0)  # GST / Taxes
    other_charges = Column(Float, default=0.0)  # Surcharges / Fuel / Remote / Handling
    total_amount = Column(Float, nullable=False, default=0.0)
    paid_amount = Column(Float, default=0.0)
    balance_amount = Column(Float, default=0.0)

    # Status: unpaid | partially_paid | paid | overdue | disputed
    payment_status = Column(String(30), default="unpaid", index=True)
    workflow_status = Column(String(32), default="draft", nullable=False, index=True)  # draft | pending_review | pending_approval | approved | scheduled_payment | partially_paid | paid | overdue | rejected
    approval_status = Column(String(32), default="pending", nullable=False)  # pending | approved | rejected | flagged
    verification_status = Column(String(32), default="unverified", nullable=False)  # unverified | verified | warning | flagged
    verification_flags_json = Column(Text, nullable=True)
    is_flagged = Column(Boolean, default=False, nullable=False)
    tax_rate = Column(Float, default=18.0, nullable=False)
    carrier_id = Column(Integer, ForeignKey("carriers.id", ondelete="SET NULL"), nullable=True, index=True)
    carrier_name = Column(String(150), nullable=True)
    service_reference = Column(String(150), nullable=True)
    supporting_docs_json = Column(Text, nullable=True)
    extracted_fields_json = Column(Text, nullable=True)
    reviewed_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    approved_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    approved_at = Column(DateTime, nullable=True)
    rejected_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    rejected_at = Column(DateTime, nullable=True)
    rejection_reason = Column(Text, nullable=True)
    scheduled_payment_date = Column(Date, nullable=True)

    # Latest payment info (denormalized for quick list view)
    payment_method = Column(String(50), nullable=True)  # bank_transfer, neft_rtgs, upi, cheque, cash, corporate_card
    payment_reference = Column(String(150), nullable=True)  # UTR / Cheque # / Ref
    paid_at = Column(DateTime, nullable=True)

    # Attachments & notes
    attachment_url = Column(String(500), nullable=True)
    attachment_name = Column(String(255), nullable=True)
    notes = Column(Text, nullable=True)
    awb_count = Column(Integer, default=0)
    awb_list = Column(Text, nullable=True)  # JSON-encoded array of constituent AWBs and itemized details
    manifest_no = Column(String(100), nullable=True, index=True)

    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    # Relationships
    payments = relationship("VendorBillPayment", back_populates="bill", cascade="all, delete-orphan", order_by="desc(VendorBillPayment.payment_date)")


class VendorBillPayment(Base):
    """Payment transaction ledger logged against a vendor bill."""
    __tablename__ = "vendor_bill_payments"

    id = Column(Integer, primary_key=True, index=True)
    vendor_bill_id = Column(Integer, ForeignKey("vendor_bills.id", ondelete="CASCADE"), nullable=False, index=True)

    amount_paid = Column(Float, nullable=False)
    payment_method = Column(String(50), nullable=False, default="bank_transfer")
    transaction_reference = Column(String(150), nullable=True)  # UTR / Bank Ref / Cheque No
    payment_date = Column(Date, nullable=False, default=datetime.date.today)
    receipt_attachment_url = Column(String(500), nullable=True)
    notes = Column(Text, nullable=True)

    recorded_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    bill = relationship("VendorBill", back_populates="payments")
