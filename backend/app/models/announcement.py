import datetime
from typing import Optional
from sqlalchemy import Column, Integer, String, Boolean, DateTime, Text
from app.database import Base


class SystemAnnouncement(Base):
    __tablename__ = "system_announcements"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    message = Column(Text, nullable=False)
    severity = Column(String(20), default="info", nullable=False)  # info, warning, critical, maintenance
    target_tenant_id = Column(Integer, nullable=True, index=True)  # None = broadcast to all tenants
    target_role = Column(String(50), nullable=True)  # None = all roles, or "admin", "customer"
    is_active = Column(Boolean, default=True, index=True)
    is_dismissible = Column(Boolean, default=True)
    link_url = Column(String(500), nullable=True)
    link_label = Column(String(100), nullable=True)
    starts_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    expires_at = Column(DateTime, nullable=True)
    created_by = Column(String(100), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow, nullable=False)
