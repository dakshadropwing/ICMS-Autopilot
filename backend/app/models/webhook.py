import datetime
from sqlalchemy import Column, Integer, String, Boolean, ForeignKey, DateTime, Text, JSON, Index
from sqlalchemy.orm import relationship
from app.base_class import Base


class WebhookSubscription(Base):
    __tablename__ = "webhook_subscriptions"
    __table_args__ = (
        Index("ix_webhook_subscriptions_tenant_id", "tenant_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)

    url = Column(String(500), nullable=False)
    secret = Column(String(128), nullable=False)  # HMAC-SHA256 secret for payload signing
    description = Column(String(255), nullable=True)
    events = Column(JSON, nullable=False, default=list)  # e.g. ["shipment.created", "shipment.delivered", "ndr.raised"]
    is_active = Column(Boolean, default=True, nullable=False)

    failure_count = Column(Integer, default=0, nullable=False)
    last_delivery_at = Column(DateTime, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow, nullable=False)

    tenant = relationship("Tenant", foreign_keys=[tenant_id])
    deliveries = relationship("WebhookDeliveryLog", back_populates="subscription", cascade="all, delete-orphan", order_by="WebhookDeliveryLog.created_at.desc()")


class WebhookDeliveryLog(Base):
    __tablename__ = "webhook_delivery_logs"
    __table_args__ = (
        Index("ix_webhook_delivery_logs_tenant_id", "tenant_id"),
        Index("ix_webhook_delivery_logs_sub_created", "subscription_id", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    subscription_id = Column(Integer, ForeignKey("webhook_subscriptions.id", ondelete="CASCADE"), nullable=False, index=True)

    event_type = Column(String(64), nullable=False, index=True)
    payload = Column(JSON, nullable=False)

    response_status_code = Column(Integer, nullable=True)
    response_body = Column(Text, nullable=True)
    execution_duration_ms = Column(Integer, nullable=True)

    status = Column(String(32), nullable=False, default="SUCCESS")  # SUCCESS, FAILED, RETRYING
    attempt_number = Column(Integer, default=1, nullable=False)
    error_message = Column(Text, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)

    subscription = relationship("WebhookSubscription", back_populates="deliveries")
