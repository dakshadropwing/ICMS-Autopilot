import datetime
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, ForeignKey, Index
from sqlalchemy.orm import relationship
from app.base_class import Base


class Hub(Base):
    __tablename__ = "hubs"
    __table_args__ = (
        Index("ix_hubs_tenant_active", "tenant_id", "is_active"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    name = Column(String, nullable=False)
    code = Column(String, nullable=True, index=True)
    address = Column(String, nullable=True)
    city = Column(String, nullable=True)
    state = Column(String, nullable=True)
    pincode = Column(String, nullable=True)
    phone = Column(String, nullable=True)
    serviceable_pincodes = Column(String, nullable=True)
    daily_capacity = Column(Integer, nullable=True)
    operating_hours = Column(String, nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    dispatch_mode = Column(String, default="automated", nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    tenant = relationship("Tenant", foreign_keys=[tenant_id])
    staff = relationship("User", backref="hub", foreign_keys="User.hub_id")
    shipments = relationship("Shipment", backref="hub", foreign_keys="Shipment.hub_id")
