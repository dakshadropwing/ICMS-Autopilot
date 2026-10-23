import datetime

from sqlalchemy import Column, DateTime, Integer, String, Text

from app.base_class import Base


class AuthEvent(Base):
    """Sign-in and session security history shown on the Settings page."""
    __tablename__ = "auth_events"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, nullable=True, index=True)
    tenant_id = Column(Integer, nullable=True, index=True)
    email = Column(String(255), nullable=True)
    event_type = Column(String(48), nullable=False, index=True)
    outcome = Column(String(16), nullable=False)  # success | failed | warning
    ip_address = Column(String(64), nullable=True)
    user_agent = Column(Text, nullable=True)
    detail = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow, index=True)
