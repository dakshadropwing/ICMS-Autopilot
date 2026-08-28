"""
Shipment Document model.
Stores shipment-specific compliance, customs, and export documents.
"""
import datetime
from sqlalchemy import Column, Integer, String, Boolean, ForeignKey, DateTime
from sqlalchemy.orm import relationship
from app.database import Base


class ShipmentDocument(Base):
    __tablename__ = "shipment_documents"

    id = Column(Integer, primary_key=True, index=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)

    doc_type = Column(String, nullable=False)    # passport, aadhaar, commercial_invoice, packing_list, prescription
    title = Column(String, nullable=True)
    file_url = Column(String, nullable=False)
    file_name = Column(String, nullable=True)
    status = Column(String, default="pending")  # pending, verified, rejected
    rejection_reason = Column(String, nullable=True)
    is_mandatory = Column(Boolean, default=False)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    shipment = relationship("Shipment", back_populates="documents")
    user = relationship("User")
