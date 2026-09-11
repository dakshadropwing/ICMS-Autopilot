"""
Support ticket model.
Allows customers to raise issues; operations/admin can reply.
"""
import datetime
from sqlalchemy import Column, Integer, String, ForeignKey, DateTime, Text
from sqlalchemy.orm import relationship
from app.base_class import Base


class SupportTicket(Base):
    __tablename__ = "support_tickets"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    ticket_number = Column(String, unique=True, index=True, nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id"), nullable=True)

    guest_name = Column(String, nullable=True)
    guest_email = Column(String, nullable=True)
    guest_phone = Column(String, nullable=True)
    source = Column(String, nullable=True, default="contact_form")

    subject = Column(String, nullable=False)
    message = Column(Text, nullable=False)
    # Spec 6 status set: OPEN, ASSIGNED, IN PROGRESS, WAITING CUSTOMER,
    # WAITING VENDOR, ESCALATED, RESOLVED, CLOSED. The model previously had
    # only four of these and validated none of them.
    status = Column(String, default="open")
    priority = Column(String, default="normal")   # low, normal, high, critical
    category = Column(String, default="general")

    # --- Ownership and SLA ------------------------------------------------
    assigned_to_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    assigned_at = Column(DateTime, nullable=True)
    sla_deadline = Column(DateTime, nullable=True)
    first_response_at = Column(DateTime, nullable=True)
    resolved_at = Column(DateTime, nullable=True)
    resolution_summary = Column(Text, nullable=True)
    customer_rating = Column(Integer, nullable=True)   # 1-5, set on close

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    @property
    def is_sla_breached(self) -> bool:
        if self.sla_deadline is None or self.resolved_at is not None:
            return False
        return datetime.datetime.utcnow() > self.sla_deadline

    user = relationship("User", back_populates="support_tickets",
                        foreign_keys=[user_id])
    assigned_to = relationship("User", foreign_keys=[assigned_to_id])
    shipment = relationship("Shipment", back_populates="support_tickets")
    replies = relationship("SupportTicketReply", back_populates="ticket", cascade="all, delete-orphan")


class SupportTicketReply(Base):
    __tablename__ = "support_ticket_replies"

    id = Column(Integer, primary_key=True, index=True)
    ticket_id = Column(Integer, ForeignKey("support_tickets.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    message = Column(Text, nullable=False)
    is_staff_reply = Column(Integer, default=0)  # 0=customer, 1=staff

    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    ticket = relationship("SupportTicket", back_populates="replies")
    user = relationship("User")
