"""Durable, multi-instance-safe maintenance-mode flag.

Singleton row (id=1). Previously this was a plain in-process dict in
`app/middleware/maintenance.py`, which reset on every restart and was
inconsistent across multiple uvicorn workers/processes -- a control-plane
toggle that only reliably worked for a single worker.
"""
import datetime

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text

from app.base_class import Base


class TenantMaintenanceState(Base):
    """Optional maintenance override for one tenant."""
    __tablename__ = "tenant_maintenance_state"

    tenant_id = Column(Integer, primary_key=True)
    enabled = Column(Boolean, nullable=False, default=False, server_default="false")
    message = Column(Text, nullable=True)
    expires_at = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)
    updated_by = Column(String, nullable=True)


class MaintenanceState(Base):
    __tablename__ = "maintenance_state"

    id = Column(Integer, primary_key=True)
    enabled = Column(Boolean, nullable=False, default=False)
    message = Column(
        Text,
        nullable=False,
        default="System is currently undergoing scheduled maintenance. Please check back shortly.",
    )
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)
    updated_by = Column(String, nullable=True)
    # Planned window (naive UTC). Maintenance is in force while now is inside [start, end).
    scheduled_start = Column(DateTime, nullable=True)
    scheduled_end = Column(DateTime, nullable=True)
    schedule_note = Column(Text, nullable=True)
    # JSON list of IPs / CIDR ranges that keep working during maintenance.
    bypass_ips = Column(Text, nullable=False, default="[]", server_default="[]")


# Alias: the per-tenant maintenance table is `tenant_maintenance_state`.
TenantMaintenance = TenantMaintenanceState
