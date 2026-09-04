"""Durable impersonation exchange code store."""
import datetime
from sqlalchemy import Column, Integer, String, DateTime
from app.base_class import Base


class ImpersonationCode(Base):
    __tablename__ = "impersonation_codes"
    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(128), unique=True, nullable=False, index=True)
    access_token = Column(String, nullable=False)  # short-lived JWT only
    tenant_id = Column(Integer, nullable=False, index=True)
    tenant_name = Column(String, nullable=False)
    superadmin_email = Column(String, nullable=False)
    audit_ref = Column(String(32), nullable=False)
    expires_at = Column(DateTime, nullable=False, index=True)
    redeemed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
