"""Canonical Customer AI Booking Session & Order Management (ORM) models.

Links the customer conversational journey, booking wizard UI, live quotations,
ProfitDecisionAgent selection, CRM Lead synchronization, Razorpay payment
capture, Shipment creation, AWB allocation, pickup scheduling, and tracking
under one durable canonical identity.
"""
import datetime

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from app.base_class import Base


ORDER_STATUSES = (
    "DRAFT",
    "PENDING_CONFIRMATION",
    "PENDING_PAYMENT",
    "PAID",
    "BOOKING_CONFIRMED",
    "SHIPMENT_CREATED",
    "IN_TRANSIT",
    "DELIVERED",
    "CANCELLED",
    "FAILED",
    "REQUIRES_INTERVENTION",
)

BOOKING_SESSION_STATES = (
    "INITIAL",
    "ROUTE_COLLECTED",
    "PACKAGE_DETAILS_PENDING",
    "PACKAGE_VALIDATED",
    "SENDER_DETAILS_PENDING",
    "SENDER_VALIDATED",
    "RECEIVER_DETAILS_PENDING",
    "RECEIVER_VALIDATED",
    "CUSTOMS_PENDING",
    "QUOTATION_PENDING",
    "QUOTED",
    "COURIER_SELECTED",
    "BOOKING_REVIEW",
    "BOOKING_CONFIRMED",
    "PAYMENT_PENDING",
    "PAYMENT_VERIFIED",
    "SHIPMENT_PENDING",
    "SHIPMENT_CREATED",
    "AWB_GENERATED",
    "PICKUP_SCHEDULED",
    "TRACKING_ACTIVE",
    "DELIVERED",
    "CANCELLED",
    "FAILED",
    "REQUIRES_INTERVENTION",
)


class Order(Base):
    """Canonical customer Order linking booking session, CRM lead, payment & shipment."""

    __tablename__ = "orders"
    __table_args__ = (
        Index("ix_orders_tenant_customer_status", "tenant_id", "customer_id", "status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    order_number = Column(String, unique=True, index=True, nullable=False)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    customer_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    crm_lead_id = Column(Integer, ForeignKey("crm_leads.id"), nullable=True, index=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id"), nullable=True, unique=True, index=True)
    booking_number = Column(String, nullable=True, index=True)
    awb_number = Column(String, nullable=True, index=True)

    quote_ref = Column(String, nullable=True, index=True)
    origin_country_code = Column(String(4), nullable=True, index=True)
    origin_country_name = Column(String, nullable=True)
    destination_country_code = Column(String(4), nullable=True, index=True)
    destination_country_name = Column(String, nullable=True)
    courier_name = Column(String, nullable=True)
    service_name = Column(String, nullable=True)
    recommended_courier = Column(String, nullable=True)
    recommended_service = Column(String, nullable=True)
    decision_reference = Column(String, nullable=True)

    subtotal_amount = Column(Float, nullable=False, default=0.0)
    tax_amount = Column(Float, nullable=False, default=0.0)
    discount_amount = Column(Float, nullable=False, default=0.0)
    wallet_amount_used = Column(Float, nullable=False, default=0.0)
    final_amount = Column(Float, nullable=False, default=0.0)
    currency = Column(String, nullable=False, default="INR")

    coupon_code = Column(String, nullable=True)
    payment_mode = Column(String, nullable=False, default="prepaid_online")
    payment_reference = Column(String, nullable=True, index=True)
    razorpay_order_id = Column(String, nullable=True, index=True)

    status = Column(String, nullable=False, default="DRAFT", index=True)
    idempotency_key = Column(String, nullable=True, index=True)

    sender_snapshot = Column(JSON, nullable=False, default=dict)
    receiver_snapshot = Column(JSON, nullable=False, default=dict)
    package_snapshot = Column(JSON, nullable=False, default=dict)
    customs_snapshot = Column(JSON, nullable=False, default=dict)
    last_error = Column(Text, nullable=True)

    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)
    updated_at = Column(
        DateTime,
        nullable=False,
        default=datetime.datetime.utcnow,
        onupdate=datetime.datetime.utcnow,
    )


class CustomerBookingSession(Base):
    """Shared state machine across UniEx /book UI and Floating AI Assistant."""

    __tablename__ = "customer_booking_sessions"
    __table_args__ = (
        Index("ix_cbs_tenant_customer_state", "tenant_id", "customer_id", "state"),
    )

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(String, unique=True, index=True, nullable=False)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    customer_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    conversation_session_id = Column(String, nullable=True, index=True)

    version = Column(Integer, nullable=False, default=1)
    state = Column(String, nullable=False, default="INITIAL", index=True)
    current_step = Column(Integer, nullable=False, default=1)

    origin_country_code = Column(String(4), nullable=True, index=True)
    origin_country_name = Column(String, nullable=True)
    destination_country_code = Column(String(4), nullable=True, index=True)
    destination_country_name = Column(String, nullable=True)

    package_data = Column(JSON, nullable=False, default=dict)
    sender_data = Column(JSON, nullable=False, default=dict)
    receiver_data = Column(JSON, nullable=False, default=dict)
    customs_data = Column(JSON, nullable=False, default=dict)
    quote_data = Column(JSON, nullable=False, default=dict)
    payment_data = Column(JSON, nullable=False, default=dict)
    # Staff/audit-only decision telemetry (never exposed via customer serializer)
    decision_internal = Column(JSON, nullable=True)
    validation_errors = Column(JSON, nullable=False, default=list)

    pending_confirmation_hash = Column(String, nullable=True)
    confirmation_accepted_at = Column(DateTime, nullable=True)

    crm_lead_id = Column(Integer, ForeignKey("crm_leads.id"), nullable=True, index=True)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=True, index=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id"), nullable=True, index=True)

    last_error = Column(Text, nullable=True)
    is_prohibited_blocked = Column(Boolean, nullable=False, default=False)

    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)
    updated_at = Column(
        DateTime,
        nullable=False,
        default=datetime.datetime.utcnow,
        onupdate=datetime.datetime.utcnow,
    )
    expires_at = Column(DateTime, nullable=True)

    order = relationship("Order", foreign_keys=[order_id])
