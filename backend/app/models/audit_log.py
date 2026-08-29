"""Durable audit trail for privileged actions.

project-details.pdf 7.2 requires that every price override record "User,
Original Price, New Price, Discount, Reason, Approval, Date, Time", and 7.1
requires the same for a release-gate override. The only logging that existed
was `AuditLogMiddleware`, which writes request-level JSON to stdout -- nothing
durable and nothing that captures before/after values. Role changes, pricing
config edits and document approvals therefore left no trail at all.
"""
import datetime

from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, Text

from app.base_class import Base


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, default=1, index=True)

    # Who
    actor_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    actor_email = Column(String, nullable=True)
    actor_role = Column(String, nullable=True)

    # What
    action = Column(String, nullable=False, index=True)
    entity_type = Column(String, nullable=True, index=True)
    entity_id = Column(String, nullable=True, index=True)

    # Before / after, JSON-encoded so any shape can be recorded
    old_value = Column(Text, nullable=True)
    new_value = Column(Text, nullable=True)

    # Why, and who authorised it where an override needs approval
    reason = Column(Text, nullable=True)
    approved_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    request_id = Column(String, nullable=True)
    ip_address = Column(String, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
