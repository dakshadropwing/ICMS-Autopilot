"""Platform live-support chat models.

A real-time channel between a tenant-side requester (a tenant admin/operator,
identified by their monolith user id + email carried in the JWT) and a platform
support agent (a super-admin). This service has no `users` table, so participant
ids are plain integers referencing the monolith's users — never foreign keys.
`tenant_id` DOES reference this service's own `tenants` table.
"""
import datetime

from sqlalchemy import (
    Column, Integer, String, Text, DateTime, ForeignKey, Boolean, Index,
)
from sqlalchemy.orm import relationship

from app.base_class import Base


class SupportConversation(Base):
    __tablename__ = "platform_support_conversations"
    __table_args__ = (
        Index("ix_psc_tenant_status", "tenant_id", "status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    # Monolith user id of the requester — NOT a foreign key (users live there).
    requester_id = Column(Integer, nullable=False, index=True)
    requester_email = Column(String, nullable=True)
    requester_name = Column(String, nullable=True)

    subject = Column(String, nullable=True)
    status = Column(String, default="open", nullable=False, index=True)   # open|pending|resolved|closed
    priority = Column(String, default="normal", nullable=False)           # low|normal|high|urgent

    assigned_agent_id = Column(Integer, nullable=True, index=True)
    assigned_agent_email = Column(String, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    last_message_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    closed_at = Column(DateTime, nullable=True)

    tenant = relationship("Tenant")
    messages = relationship(
        "SupportMessage", back_populates="conversation",
        cascade="all, delete-orphan", order_by="SupportMessage.created_at",
    )


class SupportMessage(Base):
    __tablename__ = "platform_support_messages"
    __table_args__ = (
        Index("ix_psm_conv_created", "conversation_id", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    conversation_id = Column(
        Integer, ForeignKey("platform_support_conversations.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    sender_id = Column(Integer, nullable=False)     # monolith user id
    sender_email = Column(String, nullable=True)
    sender_role = Column(String, nullable=False)
    sender_name = Column(String, nullable=True)
    is_staff = Column(Boolean, default=False, nullable=False)
    body = Column(Text, nullable=False)
    attachment_url = Column(String, nullable=True)
    read_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)

    conversation = relationship("SupportConversation", back_populates="messages")
