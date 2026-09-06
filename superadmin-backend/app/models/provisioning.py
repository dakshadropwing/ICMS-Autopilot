"""Durable log of tenant provisioning state-machine transitions.

`Tenant.provisioning_status` holds the current state; this table is the
append-only history of how it got there -- every step attempted, whether it
succeeded or failed, and why. Without this, an operator retrying a failed
provisioning run has no way to see what actually happened on the first try.
"""
import datetime

from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, Text

from app.base_class import Base

# Ordered state machine steps -- see create_tenant/retry_tenant_provisioning
# in app/services/superadmin_service.py for the transitions.
STEP_CREATED = "created"
STEP_SUBSCRIPTION_CREATED = "subscription_created"
STEP_FEATURES_CONFIGURED = "features_configured"
STEP_ADMIN_USER_CREATED = "admin_user_created"
STEP_READY = "ready"
STEP_FAILED = "failed"

PROVISIONING_STEP_ORDER = [
    STEP_CREATED,
    STEP_SUBSCRIPTION_CREATED,
    STEP_FEATURES_CONFIGURED,
    STEP_ADMIN_USER_CREATED,
    STEP_READY,
]


class TenantProvisioningEvent(Base):
    __tablename__ = "tenant_provisioning_events"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)

    step = Column(String, nullable=False, index=True)  # e.g. "subscription_created"
    outcome = Column(String, nullable=False)  # "started", "succeeded", "failed"
    message = Column(Text, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
