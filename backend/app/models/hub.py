import datetime
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, ForeignKey, Index, text
from sqlalchemy.orm import relationship
from app.base_class import Base


class Hub(Base):
    __tablename__ = "hubs"
    __table_args__ = (
        Index("ix_hubs_tenant_active", "tenant_id", "is_active"),
        Index(
            "uq_hubs_tenant_code",
            "tenant_id",
            "code",
            unique=True,
            postgresql_where=text("code IS NOT NULL"),
            sqlite_where=text("code IS NOT NULL"),
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    name = Column(String, nullable=False)
    code = Column(String, nullable=True, index=True)
    hub_type = Column(String(30), default="spoke", nullable=False)  # mother_hub | spoke | micro_hub | gateway
    manager_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    merged_into_hub_id = Column(Integer, ForeignKey("hubs.id"), nullable=True, index=True)
    merged_at = Column(DateTime, nullable=True)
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
    manager = relationship("User", foreign_keys=[manager_id])
    staff = relationship("User", backref="hub", foreign_keys="User.hub_id")
    shipments = relationship("Shipment", backref="hub", foreign_keys="Shipment.hub_id")
