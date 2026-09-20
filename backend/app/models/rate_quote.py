"""Rate lock — the price contract between a quote and a booking.

Historically nothing persisted the price a customer was actually shown: the
rate screen quoted one number, the booking screen re-quoted with a different
payload, and `create_shipment` re-priced a third time. A `RateQuote` row is the
single server-issued price the customer committed to, so the same figure flows
Rate -> Booking -> Payment -> Shipment.

`inputs_hash` fingerprints the pricing-relevant inputs. A booking whose inputs
hash differently must never silently reuse this price — the API re-quotes and
asks the customer to confirm instead.
"""
import datetime

from sqlalchemy import (
    Column, DateTime, Float, ForeignKey, Index, Integer, String, Text,
)

from app.base_class import Base


class RateQuote(Base):
    __tablename__ = "rate_quotes"
    __table_args__ = (
        Index("ix_rate_quotes_ref_status", "quote_ref", "status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    # Opaque token handed to the client; the only identifier it may send back.
    quote_ref = Column(String, unique=True, nullable=False, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    # Null for an anonymous quote; claimed by the customer when it is booked.
    customer_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)

    # Fingerprint + full snapshot of the PricingRequest this price was computed from.
    inputs_hash = Column(String, nullable=False, index=True)
    request_snapshot = Column(Text, nullable=False)

    # The exact courier option the customer chose.
    courier_name = Column(String, nullable=True)
    service_name = Column(String, nullable=True)
    estimated_days = Column(String, nullable=True)
    actual_weight = Column(Float, default=0.0)
    volumetric_weight = Column(Float, default=0.0)
    chargeable_weight = Column(Float, default=0.0)

    # The locked, customer-facing total (GST inclusive).
    total = Column(Float, nullable=False)
    currency = Column(String, default="INR", nullable=False)

    # Customer-safe breakdown, expressed on the FINAL-price basis so it sums to
    # `total` and reveals nothing about vendor cost or margin.
    freight_amount = Column(Float, default=0.0)
    surcharge_amount = Column(Float, default=0.0)
    insurance_amount = Column(Float, default=0.0)
    discount_amount = Column(Float, default=0.0)
    tax_amount = Column(Float, default=0.0)

    # active | consumed | expired
    status = Column(String, default="active", nullable=False, index=True)
    expires_at = Column(DateTime, nullable=False, index=True)
    consumed_shipment_id = Column(Integer, ForeignKey("shipments.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)

    @property
    def is_expired(self) -> bool:
        return bool(self.expires_at and self.expires_at < datetime.datetime.utcnow())
