"""Alert raised when a routed shipment has neither a hub nor a pickup executive.

One row per unassigned episode: it stays `open` while the shipment remains
unassigned (which is what suppresses duplicate notifications) and is `resolved`
once a hub or rider is assigned. A later loss of assignment opens a new row.
"""
import datetime

from sqlalchemy import Column, DateTime, ForeignKey, Index, Integer, String, Text, text

from app.base_class import Base


class UnassignedShipmentAlert(Base):
    __tablename__ = "unassigned_shipment_alerts"
    __table_args__ = (
        # At most one open alert per shipment, enforced by the database as well as the service.
        Index(
            "uq_unassigned_alert_open_shipment", "shipment_id", unique=True,
            sqlite_where=text("status = 'open'"), postgresql_where=text("status = 'open'"),
        ),
        Index("ix_unassigned_alert_delivery", "delivery_status", "next_attempt_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id", ondelete="CASCADE"), nullable=False, index=True)

    status = Column(String(20), nullable=False, default="open")  # open | resolved
    awb = Column(String, nullable=True)
    shipment_status = Column(String, nullable=True)
    reason = Column(String, nullable=True)
    action_url = Column(String, nullable=True)
    source = Column(String(50), nullable=True)  # what detected it: routing, hub_unassign, sweep, ...

    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    resolved_at = Column(DateTime, nullable=True)
    resolution = Column(String(50), nullable=True)

    # Delivery to admins: pending -> delivered | failed (retried with backoff) -> abandoned
    delivery_status = Column(String(20), nullable=False, default="pending")
    delivery_attempts = Column(Integer, nullable=False, default=0)
    last_attempt_at = Column(DateTime, nullable=True)
    next_attempt_at = Column(DateTime, nullable=True)
    last_error = Column(Text, nullable=True)
    notified_user_ids = Column(Text, nullable=True)  # JSON list; recipients already notified
