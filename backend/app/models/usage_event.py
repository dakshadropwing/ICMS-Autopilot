import datetime

from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, UniqueConstraint

from app.base_class import Base


class TenantUsageEvent(Base):
    """Deduplicated usage events owned by one tenant."""

    __tablename__ = "tenant_usage_events"
    __table_args__ = (
        UniqueConstraint("tenant_id", "metric", "event_key", name="uq_tenant_usage_event_key"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    metric = Column(String(50), nullable=False, index=True)
    event_key = Column(String(160), nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False, index=True)
