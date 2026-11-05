"""Email OTP challenge.

Persisted rather than held in a module-level dict so that codes survive a
restart and are shared across worker processes. The previous in-memory store
silently broke under more than one uvicorn worker: a code issued by worker A
could not be verified by worker B.

The code itself is never stored in plaintext — only a keyed hash.
"""
import datetime

from sqlalchemy import Column, DateTime, Integer, String

from app.base_class import Base


class EmailOTP(Base):
    __tablename__ = "email_otps"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, nullable=False, index=True)
    # Bind account-bound email challenges to one account so repeated emails in
    # different tenants cannot verify or reset the wrong user's credentials.
    user_id = Column(Integer, nullable=True, index=True)

    # HMAC-SHA256 of the code, keyed with JWT_SECRET. Never the code itself.
    code_hash = Column(String, nullable=False)

    expires_at = Column(DateTime, nullable=False)
    attempts = Column(Integer, nullable=False, default=0)
    consumed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
