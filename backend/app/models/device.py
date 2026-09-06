"""
Device Token model for Push Notifications (FCM / APNs).
"""
import datetime
from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey, Index
from app.base_class import Base


class DeviceToken(Base):
    __tablename__ = "device_tokens"
    __table_args__ = (
        Index("ix_device_tokens_user_active", "user_id", "is_active"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    device_token = Column(String, unique=True, index=True, nullable=False)
    platform = Column(String, default="android") # android, ios, web
    is_active = Column(Boolean, default=True)
    
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)
