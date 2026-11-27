import datetime
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, ForeignKey, Index, UniqueConstraint, text
from sqlalchemy.orm import relationship
from app.base_class import Base


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        UniqueConstraint("tenant_id", "email", name="uq_users_tenant_email"),
        Index("uq_users_null_tenant_email", "email", unique=True,
              postgresql_where=text("tenant_id IS NULL"),
              sqlite_where=text("tenant_id IS NULL")),
        Index("ix_users_tenant_role_active", "tenant_id", "role", "is_active"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    email = Column(String, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    full_name = Column(String, nullable=True)
    phone = Column(String, nullable=True)
    role = Column(String, default="customer")  # superadmin, admin, pickup_executive, customer
    is_active = Column(Boolean, default=True)
    is_on_duty = Column(Boolean, default=True, nullable=False)
    is_verified = Column(Boolean, default=False)
    tracking_alerts = Column(Boolean, default=True)
    # Fernet-encrypted (app/core/crypto.py), not plaintext -- ciphertext is
    # much longer than the raw base32 TOTP secret it wraps.
    mfa_secret = Column(String(255), nullable=True)
    mfa_enabled = Column(Boolean, default=False, nullable=False)
    
    # Rider work & emergency fields (BE4)
    hub_id = Column(Integer, ForeignKey("hubs.id"), nullable=True, index=True)
    vehicle_type = Column(String, nullable=True)
    vehicle_number = Column(String, nullable=True)
    licence_number = Column(String, nullable=True)
    emergency_contact_name = Column(String, nullable=True)
    emergency_contact_phone = Column(String, nullable=True)
    current_lat = Column(Float, nullable=True)
    current_lng = Column(Float, nullable=True)

    # B2B Credit facility
    credit_limit = Column(Float, default=0.0, nullable=False)
    credit_used = Column(Float, default=0.0, nullable=False)
    credit_expiry = Column(DateTime, nullable=True)
    is_credit_approved = Column(Boolean, default=False, nullable=False)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    tenant = relationship("Tenant", back_populates="users", foreign_keys=[tenant_id])
    shipments = relationship("Shipment", back_populates="customer", foreign_keys="Shipment.customer_id")
    addresses = relationship("Address", back_populates="user")
    kyc_documents = relationship("KYCDocument", back_populates="user",
                                 foreign_keys="KYCDocument.user_id")
    support_tickets = relationship("SupportTicket", back_populates="user",
                                   foreign_keys="SupportTicket.user_id")
    notifications = relationship("Notification", back_populates="user", cascade="all, delete-orphan")
