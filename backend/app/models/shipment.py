import datetime
from sqlalchemy import Column, Integer, String, Float, ForeignKey, DateTime
from sqlalchemy.orm import relationship
from app.database import Base


class Shipment(Base):
    __tablename__ = "shipments"

    id = Column(Integer, primary_key=True, index=True)
    booking_number = Column(String, unique=True, index=True, nullable=False)
    customer_id = Column(Integer, ForeignKey("users.id"), nullable=False)

    # Sender info
    sender_name = Column(String, nullable=False)
    sender_phone = Column(String, nullable=True)
    sender_email = Column(String, nullable=True)
    sender_address = Column(String, nullable=True)
    sender_pincode = Column(String, nullable=True)
    sender_city = Column(String, nullable=True)
    sender_state = Column(String, nullable=True)

    # Receiver info
    receiver_name = Column(String, nullable=False)
    receiver_phone = Column(String, nullable=True)
    receiver_address = Column(String, nullable=True)
    receiver_city = Column(String, nullable=True)
    receiver_country = Column(String, nullable=False)

    # Package details
    actual_weight = Column(Float, nullable=False)
    length = Column(Float, nullable=True)
    width = Column(Float, nullable=True)
    height = Column(Float, nullable=True)
    volumetric_weight = Column(Float, nullable=True)
    chargeable_weight = Column(Float, nullable=True)
    category = Column(String, nullable=True)

    # Pricing
    courier_name = Column(String, nullable=True)
    service_name = Column(String, nullable=True)
    base_price = Column(Float, nullable=True)
    fuel_surcharge = Column(Float, nullable=True)
    gst = Column(Float, nullable=True)
    total_price = Column(Float, nullable=True)
    currency = Column(String, default="INR")

    # Estimated delivery
    estimated_days = Column(String, nullable=True)  # e.g. "3-5 business days"

    # Status & tracking
    status = Column(String, default="booked")
    awb_number = Column(String, nullable=True)
    pickup_date = Column(String, nullable=True)
    pickup_slot = Column(String, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    customer = relationship("User", back_populates="shipments")
    tracking_events = relationship("TrackingEvent", back_populates="shipment")
