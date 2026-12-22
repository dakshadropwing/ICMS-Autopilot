"""
KYC (Know Your Customer) document model.
Stores uploaded identity / address proof documents for each user.
"""
import datetime
from sqlalchemy import Column, Integer, String, ForeignKey, DateTime, Boolean, Text
from sqlalchemy.orm import relationship
from app.base_class import Base


class KYCSubmission(Base):
    """Multi-document KYC submission dossier across staff, customer, vendor, carrier & business entities."""

    __tablename__ = "kyc_submissions"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    kyc_code = Column(String(40), nullable=False, unique=True, index=True)

    entity_type = Column(String(32), nullable=False, default="customer", index=True)  # staff | customer | vendor | carrier | business
    entity_id = Column(Integer, nullable=True, index=True)  # User.id or Carrier.id
    applicant_name = Column(String(200), nullable=False)
    applicant_email = Column(String(200), nullable=True)
    applicant_phone = Column(String(64), nullable=True)
    applicant_code = Column(String(64), nullable=True, index=True)  # e.g. EMP-0102 or CARRIER-CODE

    status = Column(String(32), nullable=False, default="not_submitted", index=True)
    # not_submitted | submitted | under_review | additional_info_required | approved | rejected | expired

    assigned_reviewer_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    assigned_at = Column(DateTime, nullable=True)
    submitted_at = Column(DateTime, nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    approved_at = Column(DateTime, nullable=True)
    rejected_at = Column(DateTime, nullable=True)
    rejection_reason = Column(Text, nullable=True)
    reviewer_notes = Column(Text, nullable=True)
    resubmission_count = Column(Integer, nullable=False, default=0)
    earliest_expiry_at = Column(DateTime, nullable=True)
    requires_manual_review = Column(Boolean, nullable=False, default=False)
    manual_review_reason = Column(Text, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    assigned_reviewer = relationship("User", foreign_keys=[assigned_reviewer_id])
    documents = relationship(
        "KYCDocument",
        back_populates="submission",
        foreign_keys="KYCDocument.submission_id",
        order_by="KYCDocument.created_at.desc()",
    )


class KYCDocument(Base):
    __tablename__ = "kyc_documents"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    submission_id = Column(Integer, ForeignKey("kyc_submissions.id", ondelete="SET NULL"), nullable=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=True, index=True)
    entity_type = Column(String(32), nullable=True, default="individual")
    entity_id = Column(Integer, nullable=True, index=True)

    # Document metadata
    doc_category = Column(String(40), nullable=True, default="identity")  # identity | tax_registration | address_proof | transport_compliance | banking_kyc | employment_kyc
    doc_type = Column(String, nullable=False)    # passport, aadhaar, pan, driving_license
    doc_number_masked = Column(String(80), nullable=True)
    doc_number_hash = Column(String(64), nullable=True, index=True)
    issuing_authority = Column(String(120), nullable=True)
    issue_date = Column(DateTime, nullable=True)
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
    reviewer_notes = Column(Text, nullable=True)
    is_valid = Column(Boolean, nullable=True)
    expires_at = Column(DateTime, nullable=True)
    is_superseded = Column(Boolean, default=False)

    status = Column(String, default="pending")  # pending, under_review, additional_info_required, approved, rejected, superseded, expired
    rejection_reason = Column(String, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    # Two FKs to users now exist (user_id, reviewed_by_id), so the join
    # column must be stated explicitly.
    user = relationship("User", back_populates="kyc_documents",
                        foreign_keys=[user_id])
    reviewed_by = relationship("User", foreign_keys=[reviewed_by_id])
    submission = relationship("KYCSubmission", back_populates="documents", foreign_keys=[submission_id])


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

