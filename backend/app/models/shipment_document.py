"""
Shipment Document model.
Stores shipment-specific compliance, customs, and export documents.
"""
import datetime
from sqlalchemy import Column, Integer, String, Boolean, ForeignKey, DateTime
from sqlalchemy.orm import relationship
from app.base_class import Base


class ShipmentDocument(Base):
    __tablename__ = "shipment_documents"

    id = Column(Integer, primary_key=True, index=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)

    doc_type = Column(String, nullable=False)    # passport, aadhaar, commercial_invoice, packing_list, prescription
    title = Column(String, nullable=True)
    file_url = Column(String, nullable=False)
    file_name = Column(String, nullable=True)
    # Real upload metadata. `file_url` used to hold either a URL or a
    # base64 blob because there was no storage backend.
    storage_path = Column(String, nullable=True)
    mime_type = Column(String, nullable=True)
    size_bytes = Column(Integer, nullable=True)
    checksum = Column(String, nullable=True)
    reviewed_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    reviewed_at = Column(DateTime, nullable=True)

    status = Column(String, default="pending")  # pending, verified, rejected
    rejection_reason = Column(String, nullable=True)
    is_mandatory = Column(Boolean, default=False)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    shipment = relationship("Shipment", back_populates="documents")
    user = relationship("User", foreign_keys=[user_id])
    reviewed_by = relationship("User", foreign_keys=[reviewed_by_id])
