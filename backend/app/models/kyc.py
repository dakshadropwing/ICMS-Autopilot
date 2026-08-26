"""
KYC (Know Your Customer) document model.
Stores uploaded identity / address proof documents for each user.
"""
import datetime
from sqlalchemy import Column, Integer, String, ForeignKey, DateTime
from sqlalchemy.orm import relationship
from app.database import Base


class KYCDocument(Base):
    __tablename__ = "kyc_documents"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)

    # Document metadata
    doc_type = Column(String, nullable=False)    # passport, aadhaar, pan, driving_license
    file_url = Column(String, nullable=False)    # S3 / local upload path
    file_name = Column(String, nullable=True)
    status = Column(String, default="pending")  # pending, approved, rejected
    rejection_reason = Column(String, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    user = relationship("User", back_populates="kyc_documents")
