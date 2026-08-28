import datetime
from sqlalchemy import Column, Integer, String, Boolean, DateTime
from sqlalchemy.orm import relationship
from app.base_class import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    full_name = Column(String, nullable=True)
    phone = Column(String, nullable=True)
    role = Column(String, default="customer")  # superadmin, operations, finance, crm, pickup_executive, driver, vendor, customer
    is_active = Column(Boolean, default=True)
    is_verified = Column(Boolean, default=False)
    tracking_alerts = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    shipments = relationship("Shipment", back_populates="customer", foreign_keys="Shipment.customer_id")
    addresses = relationship("Address", back_populates="user")
    kyc_documents = relationship("KYCDocument", back_populates="user",
                                 foreign_keys="KYCDocument.user_id")
    support_tickets = relationship("SupportTicket", back_populates="user",
                                   foreign_keys="SupportTicket.user_id")
    notifications = relationship("Notification", back_populates="user", cascade="all, delete-orphan")

