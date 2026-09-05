import datetime
from sqlalchemy import Column, Integer, String, ForeignKey, DateTime, Index
from sqlalchemy.orm import relationship
from app.base_class import Base


class TrackingEvent(Base):
    __tablename__ = "tracking_events"
    __table_args__ = (
        Index("ix_tracking_events_shipment_timestamp", "shipment_id", "timestamp"),
    )

    id = Column(Integer, primary_key=True, index=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id"), nullable=False)
    status = Column(String, nullable=False)
    title = Column(String, nullable=True)
    source = Column(String, nullable=True, default="System")
    location = Column(String, nullable=True)
    description = Column(String, nullable=True)
    # --- Carrier ingestion ------------------------------------------------
    # Set when the checkpoint arrived from a carrier webhook rather than a
    # human. `event_hash` makes ingestion idempotent: carriers retry, and
    # without it every retry appended a duplicate checkpoint to the timeline.
    carrier_code = Column(String, nullable=True, index=True)
    raw_status = Column(String, nullable=True)
    event_hash = Column(String, nullable=True, unique=True, index=True)
    external_event_id = Column(String, nullable=True, index=True)

    timestamp = Column(DateTime, default=datetime.datetime.utcnow)

    shipment = relationship("Shipment", back_populates="tracking_events")

