import datetime
from sqlalchemy import Column, Integer, String, Float, ForeignKey, DateTime, Text, JSON, Index
from sqlalchemy.orm import relationship
from app.base_class import Base


class Claim(Base):
    __tablename__ = "claims"
    __table_args__ = (
        Index("ix_claims_tenant_status", "tenant_id", "status"),
        Index("ix_claims_shipment_id", "shipment_id"),
        Index("ix_claims_customer_id", "customer_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    claim_number = Column(String(32), unique=True, index=True, nullable=False)
    shipment_id = Column(Integer, ForeignKey("shipments.id", ondelete="CASCADE"), nullable=False)
    customer_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)

    claim_type = Column(String(32), nullable=False, index=True)  # DAMAGED, LOST, DELAYED, PILFERED, WRONG_DELIVERY
    status = Column(String(32), nullable=False, default="SUBMITTED", index=True)  # SUBMITTED, UNDER_REVIEW, APPROVED, REJECTED, SETTLED

    amount_claimed = Column(Float, nullable=False)
    amount_approved = Column(Float, nullable=True)
    currency = Column(String(3), default="INR", nullable=False)

    description = Column(Text, nullable=False)
    evidence_urls = Column(JSON, nullable=True)  # List of URLs to photos, invoice copies, repair estimates

    # Insurance & carrier adjudication
    insurer_reference = Column(String(100), nullable=True)  # 3PL policy or claim ticket ID
    resolution_notes = Column(Text, nullable=True)  # Resolution explanation
    settlement_type = Column(String(32), nullable=True)  # WALLET_REFUND, DIRECT_BANK, CREDIT_NOTE
    refund_wallet_tx_id = Column(Integer, ForeignKey("wallet_transactions.id", ondelete="SET NULL"), nullable=True)

    adjudicated_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    adjudicated_at = Column(DateTime, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow, nullable=False)

    # Relationships
    shipment = relationship("Shipment", foreign_keys=[shipment_id], backref="claims")
    customer = relationship("User", foreign_keys=[customer_id])
    adjudicator = relationship("User", foreign_keys=[adjudicated_by_id])
    wallet_transaction = relationship("WalletTransaction", foreign_keys=[refund_wallet_tx_id])
