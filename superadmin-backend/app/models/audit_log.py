"""Durable audit trail for privileged superadmin actions.

Adapted from the monolith (backend/app/models/audit_log.py): this table now
records platform/tenant-lifecycle actions taken via THIS service (tenant
create/status/plan/subscription changes, operator/KYC actions relayed
through the monolith proxy, etc).

Difference from the monolith's version: `actor_id`/`approved_by_id` are kept
as plain integer columns WITHOUT a ForeignKey to `users.id` -- the `users`
table does not exist in this service's database (it lives in the monolith's
database, a separate Postgres instance), so a cross-database FK is not
possible. The values still store the acting superadmin's numeric user id
(from the JWT `sub` claim) for traceability; joins against `User` must be
done on the monolith side if ever needed.
"""
import datetime

from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, Text

from app.base_class import Base


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)

    # Who (no FK to users.id -- that table lives in the monolith's DB)
    actor_id = Column(Integer, nullable=True, index=True)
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
    approved_by_id = Column(Integer, nullable=True)

    request_id = Column(String, nullable=True)
    ip_address = Column(String, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
