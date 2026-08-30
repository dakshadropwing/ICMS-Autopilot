import datetime
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.base_class import Base


class CarrierShipment(Base):
    """Stores external carrier shipment booking, tracking number, and label metadata."""
    __tablename__ = "carrier_shipments"

    id = Column(Integer, primary_key=True, index=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    carrier_code = Column(String(50), nullable=False, index=True)
    carrier_service = Column(String(100), nullable=True)
    carrier_shipment_id = Column(String(100), nullable=True)
    carrier_tracking_number = Column(String(100), nullable=False, index=True)
    idempotency_key = Column(String(128), unique=True, nullable=False, index=True)
    status = Column(String(50), default="allocated")  # allocated, label_created, dispatched, in_transit, delivered, failed
    carrier_raw_status = Column(String(200), nullable=True)
    carrier_event_code = Column(String(50), nullable=True)
    last_sync_at = Column(DateTime, nullable=True)
    last_successful_sync_at = Column(DateTime, nullable=True)
    last_sync_status = Column(String(50), default="PENDING")  # HEALTHY, DEGRADED, CREDENTIAL_REQUIRED, RATE_LIMITED, PENDING
    last_sync_error = Column(Text, nullable=True)
    consecutive_failures = Column(Integer, default=0)
    next_sync_at = Column(DateTime, nullable=True)
    is_terminal = Column(Boolean, default=False, index=True)
    label_format = Column(String(20), default="pdf")  # pdf, zpl, png, url, base64
    label_data = Column(Text, nullable=True)
    label_url = Column(String(500), nullable=True)
    raw_response = Column(Text, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    shipment = relationship("Shipment", back_populates="carrier_shipment")


class CarrierIntegrationConfig(Base):
    """Dynamic configuration and health telemetry for external carrier pipes."""
    __tablename__ = "carrier_integration_configs"

    id = Column(Integer, primary_key=True, index=True)
    carrier_code = Column(String(50), unique=True, nullable=False, index=True)
    display_name = Column(String(100), nullable=False)
    enabled = Column(Boolean, default=True)
    is_live_api_active = Column(Boolean, default=False)
    environment = Column(String(20), default="production")  # sandbox, production
    credentials_json = Column(Text, nullable=True)
    webhook_secret = Column(String(128), nullable=True)
    last_health_check_at = Column(DateTime, nullable=True)
    health_status = Column(String(50), default="rate_card_only")
    last_error = Column(Text, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)
