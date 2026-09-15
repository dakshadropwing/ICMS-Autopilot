"""Usage metering — monthly counters per tenant for quota enforcement.

The superadmin service does NOT own the actual shipments/customers/users
tables (those live in the monolith). This table receives increment signals
from the monolith via an internal endpoint and is read here to enforce plan
quota caps.
"""
import datetime

from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy.orm import relationship

from app.base_class import Base


class TenantUsage(Base):
    """Monthly usage counter per tenant per metric.

    One row per (tenant_id, month_key, metric). month_key is YYYY-MM, e.g. "2026-09".
    """
    __tablename__ = "tenant_usage"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    month_key = Column(String(7), nullable=False, index=True)  # YYYY-MM
    metric = Column(String(50), nullable=False, index=True)    # shipments, customers, users
    count = Column(Integer, default=0, nullable=False)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    __table_args__ = (
        UniqueConstraint("tenant_id", "month_key", "metric", name="uq_tenant_usage_month_metric"),
    )
