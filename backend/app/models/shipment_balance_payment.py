"""Balance-payment ledger for weight-pending shipments.

When a customer books without knowing the exact weight/dimensions
(Shipment.weight_pending), the estimate they pay at booking time
(Shipment.advance_amount) can fall short of the true price once ops
re-weighs the package (Shipment.balance_due). This table records every
attempt/success at collecting that outstanding balance, across whichever
channel the customer or ops actually used (UPI, wallet, cash).
"""
import datetime
from sqlalchemy import Column, Integer, String, Float, DateTime, ForeignKey, Text
from sqlalchemy.orm import relationship

from app.base_class import Base


class ShipmentBalancePayment(Base):
    __tablename__ = "shipment_balance_payments"

    id = Column(Integer, primary_key=True, index=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id", ondelete="CASCADE"), nullable=False, index=True)

    amount = Column(Float, nullable=False)
    method = Column(String(20), nullable=False)  # upi | wallet | cash
    status = Column(String(20), nullable=False, default="pending", index=True)  # pending | paid | failed

    # UPI (Razorpay) — a separate order id from Shipment.razorpay_order_id
    # (the original booking payment) so the two can never collide.
    razorpay_order_id = Column(String, nullable=True, index=True)
    razorpay_payment_id = Column(String, nullable=True)

    # Wallet
    wallet_transaction_id = Column(Integer, ForeignKey("wallet_transactions.id"), nullable=True)

    # Cash — staff-recorded, mirrors vendor_bill_service's manual entry pattern
    recorded_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    notes = Column(Text, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    paid_at = Column(DateTime, nullable=True)

    shipment = relationship("Shipment")
