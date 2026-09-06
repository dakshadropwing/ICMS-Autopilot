"""
User Policy Consent model.
Tracks versioned acceptance of Privacy Policy and Terms of Service.
"""
import datetime
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, Index
from app.base_class import Base


class UserPolicyConsent(Base):
    __tablename__ = "user_policy_consents"
    __table_args__ = (
        Index("ix_user_policy_consents_user_doc", "user_id", "document_type"),
    )

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    document_type = Column(String, nullable=False)  # privacy_policy, terms_of_service
    version = Column(String, nullable=False)        # e.g., "1.0", "2026-v1"
    ip_address = Column(String, nullable=True)
    user_agent = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
