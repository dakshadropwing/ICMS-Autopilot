"""
In-app notification model.
Stores notifications for users (shipment updates, support replies, compliance alerts, etc.)
"""
import datetime
from sqlalchemy import Column, Integer, String, Boolean, ForeignKey, DateTime, Text
from sqlalchemy.orm import relationship
from app.base_class import Base


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)

    title = Column(String, nullable=False)
    message = Column(Text, nullable=False)
    type = Column(String, default="system")  # shipment, support, compliance, system, promo
    reference_id = Column(String, nullable=True)  # e.g. booking number, ticket number
    link = Column(String, nullable=True)  # in-app path the notification opens, e.g. /shipments?q=BK-123
    is_read = Column(Boolean, default=False)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    user = relationship("User", back_populates="notifications")
