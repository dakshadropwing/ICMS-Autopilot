"""Admin alert for a shipment left with neither a hub nor a pickup executive.

One row per unassigned episode: it stays open (resolved_at is NULL) while the
shipment remains unassigned, which is what suppresses duplicate notifications.
Assigning a hub or executive resolves it; if the shipment later becomes
unassigned again, a new row is opened and the admins are notified again.
"""
import datetime

from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, Text

from app.base_class import Base


class ShipmentAssignmentAlert(Base):
    __tablename__ = "shipment_assignment_alerts"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=True, index=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id", ondelete="CASCADE"), nullable=False, index=True)

    reason = Column(Text, nullable=True)
    source = Column(String, nullable=False, default="scan")  # routing | hub_unassign | scan

    delivery_status = Column(String, nullable=False, default="pending")  # pending | sent | failed
    attempts = Column(Integer, nullable=False, default=0)
    recipient_count = Column(Integer, nullable=False, default=0)
    last_error = Column(Text, nullable=True)
    last_attempt_at = Column(DateTime, nullable=True)
    notified_at = Column(DateTime, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    resolved_at = Column(DateTime, nullable=True, index=True)
