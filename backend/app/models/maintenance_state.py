"""Durable, multi-instance-safe maintenance-mode flag.

Singleton row (id=1). Previously this was a plain in-process dict in
`app/middleware/maintenance.py`, which reset on every restart and was
inconsistent across multiple uvicorn workers/processes -- a control-plane
toggle that only reliably worked for a single worker.
"""
import datetime

from sqlalchemy import Boolean, Column, DateTime, Integer, String, Text

from app.base_class import Base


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
