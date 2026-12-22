import datetime
from sqlalchemy import Boolean, Column, Date, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship
from app.base_class import Base


class Payment(Base):
    __tablename__ = "payments"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    payment_reference = Column(String, unique=True, index=True, nullable=False)
    shipment_id = Column(Integer, ForeignKey("shipments.id"), nullable=True, index=True)
    invoice_id = Column(Integer, ForeignKey("invoices.id"), nullable=True, index=True)
    vendor_bill_id = Column(Integer, ForeignKey("vendor_bills.id"), nullable=True, index=True)
    customer_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    booking_number = Column(String, index=True, nullable=False)
    transaction_id = Column(String, nullable=True, index=True)
    counterparty_name = Column(String(180), nullable=True)
    direction = Column(String(16), nullable=False, default="incoming")  # incoming | outgoing
    amount = Column(Float, nullable=False)
    paid_amount = Column(Float, nullable=False, default=0.0)
    currency = Column(String, default="INR")
    payment_method = Column(String, default="Razorpay")  # UPI, Card, NetBanking, Cash, Bank Transfer
    gateway = Column(String, default="Razorpay")
    status = Column(String, default="completed")  # pending, unpaid, partially_paid, completed, paid, failed, refunded
    invoice_number = Column(String, nullable=True)
    due_date = Column(Date, nullable=True, index=True)
    payment_date = Column(DateTime, nullable=True)
    is_reconciled = Column(Boolean, nullable=False, default=False)
    reconciled_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    reconciled_at = Column(DateTime, nullable=True)
    reconciliation_status = Column(String(32), nullable=False, default="unreconciled")  # unreconciled | matched | mismatch | duplicate | discrepancy
    evidence_note = Column(Text, nullable=True)
    attachment_url = Column(String(500), nullable=True)
    failure_reason = Column(Text, nullable=True)
    recorded_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    notes = Column(String, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    shipment = relationship("Shipment")
    recorded_by = relationship("User", foreign_keys=[recorded_by_id])
    reconciled_by = relationship("User", foreign_keys=[reconciled_by_id])
