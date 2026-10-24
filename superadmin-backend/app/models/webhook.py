import datetime
from sqlalchemy import Column, Integer, String, DateTime, Text, ForeignKey
from app.base_class import Base


class WebhookDelivery(Base):
    """One outbound webhook attempt series (all retries) for a tenant event."""
    __tablename__ = "webhook_deliveries"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    event = Column(String, nullable=False)
    url = Column(String, nullable=False)
    status = Column(String, nullable=False)  # success | failed
    http_status = Column(Integer, nullable=True)
    attempts = Column(Integer, nullable=False, default=1)
    duration_ms = Column(Integer, nullable=True)
    error = Column(Text, nullable=True)
    request_body = Column(Text, nullable=True)
    response_snippet = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow, index=True)
