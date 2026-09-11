"""
KYC (Know Your Customer) document model.
Stores uploaded identity / address proof documents for each user.
"""
import datetime
from sqlalchemy import Column, Integer, String, ForeignKey, DateTime, Boolean
from sqlalchemy.orm import relationship
from app.base_class import Base


class KYCDocument(Base):
    __tablename__ = "kyc_documents"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)

    # Document metadata
    doc_type = Column(String, nullable=False)    # passport, aadhaar, pan, driving_license
    file_url = Column(String, nullable=False)    # S3 / local upload path
    file_name = Column(String, nullable=True)
    # Real upload metadata. `file_url` used to hold either a URL or a
    # base64 blob because there was no storage backend.
    storage_path = Column(String, nullable=True)
    mime_type = Column(String, nullable=True)
    size_bytes = Column(Integer, nullable=True)
    checksum = Column(String, nullable=True)
    reviewed_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    expires_at = Column(DateTime, nullable=True)
    is_superseded = Column(Boolean, default=False)

    status = Column(String, default="pending")  # pending, approved, rejected, superseded
    rejection_reason = Column(String, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    # Two FKs to users now exist (user_id, reviewed_by_id), so the join
    # column must be stated explicitly.
    user = relationship("User", back_populates="kyc_documents",
                        foreign_keys=[user_id])
    reviewed_by = relationship("User", foreign_keys=[reviewed_by_id])


class KYCUpdateRequest(Base):
    __tablename__ = "kyc_update_requests"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    existing_doc_id = Column(Integer, ForeignKey("kyc_documents.id"), nullable=True)

    # Document details
    doc_type = Column(String, nullable=False)    # passport, aadhaar, pan, driving_license, gst_certificate, etc.
    reason = Column(String, nullable=False)      # reason for changing/updating document
    file_url = Column(String, nullable=False)    # upload path or URL
    file_name = Column(String, nullable=True)
    storage_path = Column(String, nullable=True)
    mime_type = Column(String, nullable=True)
    size_bytes = Column(Integer, nullable=True)
    checksum = Column(String, nullable=True)

    status = Column(String, default="pending")  # pending, approved, rejected
    rejection_reason = Column(String, nullable=True)
    reviewed_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    reviewed_at = Column(DateTime, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    user = relationship("User", foreign_keys=[user_id])
    existing_doc = relationship("KYCDocument", foreign_keys=[existing_doc_id])
    reviewed_by = relationship("User", foreign_keys=[reviewed_by_id])

