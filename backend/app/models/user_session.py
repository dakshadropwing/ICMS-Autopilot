"""A signed-in session for one user on one device.

The access token carries the session id as `sid`. Every authenticated request
checks that the session still exists, is not revoked, and has not been idle
past the user's timeout, so "Log out this device" takes effect immediately.
"""
import datetime

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text

from app.base_class import Base


class UserSession(Base):
    __tablename__ = "user_sessions"

    id = Column(String(36), primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    tenant_id = Column(Integer, nullable=True, index=True)
    ip_address = Column(String(64), nullable=True)
    user_agent = Column(Text, nullable=True)
    browser = Column(String(64), nullable=True)
    operating_system = Column(String(64), nullable=True)
    device_type = Column(String(32), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)
    last_seen_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)
    expires_at = Column(DateTime, nullable=False)
    revoked_at = Column(DateTime, nullable=True)
    revoke_reason = Column(String(64), nullable=True)
    is_suspicious_alert_sent = Column(Boolean, nullable=False, default=False)
