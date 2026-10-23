import datetime

from sqlalchemy import Boolean, Column, DateTime, Integer

from app.base_class import Base


class UserSecurityPreferences(Base):
    __tablename__ = "user_security_preferences"

    user_id = Column(Integer, primary_key=True)
    session_timeout_minutes = Column(Integer, nullable=True)  # null = role default
    suspicious_login_alerts = Column(Boolean, nullable=False, default=True)
    single_device_enforcement = Column(Boolean, nullable=False, default=False)
    strict_ip_check = Column(Boolean, nullable=False, default=False)
    updated_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)
