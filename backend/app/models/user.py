import datetime
from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey, Index, UniqueConstraint
from sqlalchemy.orm import relationship
from app.base_class import Base


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        Index("ix_users_tenant_role_active", "tenant_id", "role", "is_active"),
        # B6: email is unique *per tenant*, not globally, so the same person can
        # be a customer of multiple couriers. (Platform superadmins have
        # tenant_id NULL; SQL treats NULLs as distinct, so their global
        # uniqueness is enforced at the application layer in internal.py.)
        UniqueConstraint("tenant_id", "email", name="uq_users_tenant_email"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    email = Column(String, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    full_name = Column(String, nullable=True)
    phone = Column(String, nullable=True)
    role = Column(String, default="customer")  # superadmin, admin, pickup_executive, customer
    is_active = Column(Boolean, default=True)
    is_verified = Column(Boolean, default=False)
    tracking_alerts = Column(Boolean, default=True)
    # Fernet-encrypted (app/core/crypto.py), not plaintext -- ciphertext is
    # much longer than the raw base32 TOTP secret it wraps.
    mfa_secret = Column(String(255), nullable=True)
    mfa_enabled = Column(Boolean, default=False, nullable=False)
    
    # Rider work & emergency fields (BE4)
    hub_id = Column(Integer, nullable=True)
    vehicle_type = Column(String, nullable=True)
    vehicle_number = Column(String, nullable=True)
    licence_number = Column(String, nullable=True)
    emergency_contact_name = Column(String, nullable=True)
    emergency_contact_phone = Column(String, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    tenant = relationship("Tenant", back_populates="users", foreign_keys=[tenant_id])
    shipments = relationship("Shipment", back_populates="customer", foreign_keys="Shipment.customer_id")
    addresses = relationship("Address", back_populates="user")
    kyc_documents = relationship("KYCDocument", back_populates="user",
                                 foreign_keys="KYCDocument.user_id")
    support_tickets = relationship("SupportTicket", back_populates="user",
                                   foreign_keys="SupportTicket.user_id")
    notifications = relationship("Notification", back_populates="user", cascade="all, delete-orphan")
