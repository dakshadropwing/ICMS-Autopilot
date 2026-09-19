"""Live support models: real-time chat between customers and support staff.

Distinct from the existing `SupportTicket`/`SupportTicketReply` (an async,
SLA-tracked ticket queue). A `SupportConversation` is a live chat thread; its
`SupportMessage` rows stream over a WebSocket (see app/api/live_support.py and
app/core/ws_manager.py) with a REST fallback for history and offline sending.
"""
import datetime

from sqlalchemy import (
    Column, Integer, String, Text, DateTime, ForeignKey, Boolean, Index,
)
from sqlalchemy.orm import relationship

from app.base_class import Base


class SupportConversation(Base):
    __tablename__ = "support_conversations"
    __table_args__ = (
        Index("ix_support_conv_tenant_status", "tenant_id", "status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    # The customer / requester who opened the chat.
    customer_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    subject = Column(String, nullable=True)
    # open | pending | resolved | closed
    status = Column(String, default="open", nullable=False, index=True)
    # low | normal | high | urgent
    priority = Column(String, default="normal", nullable=False)
    # Support agent currently handling the chat (a staff User).
    assigned_agent_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    last_message_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    closed_at = Column(DateTime, nullable=True)
    # Per-participant read pointers so the customer's and staff's unread counts
    # don't clobber each other (a single message-level read_at let whoever opened
    # first zero the other side's unread for messages they never saw).
    customer_last_read_at = Column(DateTime, nullable=True)
    staff_last_read_at = Column(DateTime, nullable=True)

    customer = relationship("User", foreign_keys=[customer_id])
    assigned_agent = relationship("User", foreign_keys=[assigned_agent_id])
    messages = relationship(
        "SupportMessage", back_populates="conversation",
        cascade="all, delete-orphan", order_by="SupportMessage.created_at, SupportMessage.id",
    )


class SupportMessage(Base):
    __tablename__ = "support_messages"
    __table_args__ = (
        Index("ix_support_msg_conv_created", "conversation_id", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    conversation_id = Column(
        Integer, ForeignKey("support_conversations.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    sender_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    # Denormalised so the transcript stays readable and role-labelled even if
    # the sending user later changes role or is removed.
    sender_role = Column(String, nullable=False)
    sender_name = Column(String, nullable=True)
    is_staff = Column(Boolean, default=False, nullable=False)
    body = Column(Text, nullable=False)
    attachment_url = Column(String, nullable=True)
    read_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)

    conversation = relationship("SupportConversation", back_populates="messages")
    sender = relationship("User", foreign_keys=[sender_id])
