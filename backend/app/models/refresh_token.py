"""Refresh tokens.

There was no refresh mechanism at all: an access token lasted 8 hours and then
the user had to log in again, and there was no logout, no revocation and no
blacklist. `create_access_token` even mints a `jti` with the comment "unique
token ID for future blacklisting", which nothing consumed.

Tokens are stored as a hash. A stolen database row cannot be replayed as a
token, and rotation-on-use means a captured refresh token is single-shot.
"""
import datetime

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import relationship

from app.base_class import Base


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)

    token_hash = Column(String, unique=True, nullable=False, index=True)
    expires_at = Column(DateTime, nullable=False)

    revoked_at = Column(DateTime, nullable=True)
    # Set when this token is rotated, so a replay of the old token can be
    # detected as reuse rather than merely rejected.
    replaced_by_hash = Column(String, nullable=True)

    user_agent = Column(String, nullable=True)
    session_id = Column(String(36), nullable=True, index=True)
    ip_address = Column(String, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    user = relationship("User", foreign_keys=[user_id])

    @property
    def is_active(self) -> bool:
        return (
            self.revoked_at is None
            and self.expires_at > datetime.datetime.utcnow()
        )
