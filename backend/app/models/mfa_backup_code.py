"""One-time-use MFA recovery codes.

Generated (10 at a time, shown once in plaintext) when MFA is enabled or
regenerated. Each code is stored as an HMAC-SHA256 hash -- same treatment as
password-reset tokens in app/api/auth.py -- and consumed exactly once via
`used_at`, so a superadmin who loses their authenticator device still has a
way in without an operator having to disable MFA out-of-band.
"""
import datetime

from sqlalchemy import Column, DateTime, ForeignKey, Integer, String

from app.base_class import Base


class MFABackupCode(Base):
    __tablename__ = "mfa_backup_codes"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    code_hash = Column(String(64), nullable=False, index=True)
    used_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
