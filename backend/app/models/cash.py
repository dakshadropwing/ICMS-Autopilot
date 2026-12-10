"""Cash collection and reconciliation.

project-details.pdf 7.3:

    "For every cash transaction record: Cash Transaction ID, Collector, Amount,
     Customer, Booking ID, Shipment ID, AWB, Receipt, Timestamp, OTP /
     Customer Confirmation where supported, Branch, Remarks. Cash must be
     reconciled daily. Unreconciled cash automatically creates an Exception."

The compatibility report described only the OTP half of this. Daily
reconciliation and the automatic exception are equally part of the requirement
and are modelled here.

Note the spec does not state an OTP length - the "4-digit" figure comes from an
implementation-plan draft - so the length is configurable.
"""
import datetime

from sqlalchemy import (
    Boolean, Column, Date, DateTime, Float, ForeignKey, Integer, String, Text,
)
from sqlalchemy.orm import relationship

from app.base_class import Base


class CashTransaction(Base):
    __tablename__ = "cash_transactions"

    id = Column(Integer, primary_key=True, index=True)
    transaction_ref = Column(String, unique=True, index=True, nullable=False)

    shipment_id = Column(Integer, ForeignKey("shipments.id"),
                         nullable=False, index=True)
    booking_number = Column(String, nullable=True, index=True)
    awb_number = Column(String, nullable=True)

    customer_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    collector_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    amount = Column(Float, nullable=False)
    branch = Column(String, nullable=True)
    receipt_number = Column(String, nullable=True)
    remarks = Column(Text, nullable=True)

    # OTP / customer confirmation "where supported"
    is_otp_verified = Column(Boolean, default=False, nullable=False)

    collected_at = Column(DateTime, default=datetime.datetime.utcnow,
                          nullable=False, index=True)

    # --- Cash handover to hub manager -----------------------------------
    is_handed_over = Column(Boolean, default=False, nullable=False, index=True)
    handed_over_at = Column(DateTime, nullable=True)
    handed_over_to_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    # --- Daily reconciliation -------------------------------------------
    is_reconciled = Column(Boolean, default=False, nullable=False, index=True)
    reconciled_at = Column(DateTime, nullable=True)
    reconciled_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    reconciliation_date = Column(Date, nullable=True, index=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    shipment = relationship("Shipment", back_populates="cash_transactions")
    customer = relationship("User", foreign_keys=[customer_id])
    collector = relationship("User", foreign_keys=[collector_id])
    handed_over_to = relationship("User", foreign_keys=[handed_over_to_id])
    reconciled_by = relationship("User", foreign_keys=[reconciled_by_id])


class Exception_(Base):
    """Operational exception.

    Spec 7.3 requires unreconciled cash to create one automatically; spec 7.1
    requires an exception to block release. Named `Exception_` in Python to
    avoid shadowing the builtin.
    """

    __tablename__ = "exceptions"

    id = Column(Integer, primary_key=True, index=True)
    exception_type = Column(String, nullable=False, index=True)
    severity = Column(String, default="medium")        # low | medium | high
    status = Column(String, default="open", index=True)  # open | resolved

    shipment_id = Column(Integer, ForeignKey("shipments.id"),
                         nullable=True, index=True)
    cash_transaction_id = Column(Integer, ForeignKey("cash_transactions.id"),
                                 nullable=True)

    title = Column(String, nullable=False)
    detail = Column(Text, nullable=True)

    resolved_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    resolved_at = Column(DateTime, nullable=True)
    resolution_note = Column(Text, nullable=True)

    assigned_to_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    assigned_at = Column(DateTime, nullable=True)
    escalated_to_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    escalated_at = Column(DateTime, nullable=True)
    escalation_reason = Column(Text, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)

    shipment = relationship("Shipment", back_populates="exceptions")
    resolved_by = relationship("User", foreign_keys=[resolved_by_id])
    assigned_to = relationship("User", foreign_keys=[assigned_to_id])
    escalated_to = relationship("User", foreign_keys=[escalated_to_id])
