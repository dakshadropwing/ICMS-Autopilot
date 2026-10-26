import datetime
from sqlalchemy import Column, Integer, String, Float, DateTime, ForeignKey, Index, Text
from sqlalchemy.orm import relationship
from app.base_class import Base


class Manifest(Base):
    """
    Persistent Dispatch Manifest entity.
    Tracks historical batches of consignments dispatched to 3PL carriers,
    inter-hub linehaul transfer vehicles, or last-mile delivery partners.
    """
    __tablename__ = "manifests"
    __table_args__ = (
        Index("ix_manifests_tenant_hub_no", "tenant_id", "hub_id", "manifest_no", unique=True),
        Index("ix_manifests_tenant_carrier", "tenant_id", "carrier_code"),
        Index("ix_manifests_created", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    manifest_no = Column(String(100), nullable=False, index=True)
    carrier_code = Column(String(50), nullable=False, default="ALL")
    hub_id = Column(Integer, ForeignKey("hubs.id"), nullable=True, index=True)
    dispatch_date = Column(DateTime, nullable=True)
    total_shipments = Column(Integer, default=0, nullable=False)
    total_pcs = Column(Integer, default=0, nullable=False)
    total_weight = Column(Float, default=0.0, nullable=False)
    total_amount = Column(Float, default=0.0, nullable=False)
    status = Column(String(50), default="generated", nullable=False)  # generated, dispatched, completed, cancelled
    pdf_path = Column(String(500), nullable=True)
    pdf_url = Column(String(500), nullable=True)
    remarks = Column(Text, nullable=True)
    created_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow, nullable=False)

    tenant = relationship("Tenant", foreign_keys=[tenant_id])
    hub = relationship("Hub", foreign_keys=[hub_id])
    created_by = relationship("User", foreign_keys=[created_by_id])
    items = relationship("ManifestItem", back_populates="manifest", cascade="all, delete-orphan", order_by="ManifestItem.id.asc()")


class ManifestItem(Base):
    """
    Individual consignment linked to a Manifest run.
    Stores point-in-time snapshot of the consignment weights and tracking AWBs.
    """
    __tablename__ = "manifest_items"
    __table_args__ = (
        Index("ix_manifest_items_manifest", "manifest_id"),
        Index("ix_manifest_items_shipment", "shipment_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    manifest_id = Column(Integer, ForeignKey("manifests.id", ondelete="CASCADE"), nullable=False)
    shipment_id = Column(Integer, ForeignKey("shipments.id", ondelete="CASCADE"), nullable=False)
    awb_number = Column(String(100), nullable=False)
    carrier_awb = Column(String(100), nullable=True)
    consignee_name = Column(String(200), nullable=True)
    destination_country = Column(String(100), nullable=True)
    service = Column(String(100), nullable=True)
    chargeable_weight = Column(Float, default=0.0)
    actual_weight = Column(Float, default=0.0)
    amount = Column(Float, default=0.0)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)

    manifest = relationship("Manifest", back_populates="items")
    shipment = relationship("Shipment", foreign_keys=[shipment_id])
