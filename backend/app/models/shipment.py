import datetime
from sqlalchemy import Column, Integer, String, Float, ForeignKey, DateTime, Boolean, Text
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
    sender_lat = Column(Float, nullable=True)
    sender_lng = Column(Float, nullable=True)

    # Receiver info
    receiver_name = Column(String, nullable=False)
    receiver_phone = Column(String, nullable=True)
    receiver_email = Column(String, nullable=True)
    receiver_address = Column(String, nullable=True)
    receiver_city = Column(String, nullable=True)
    receiver_state = Column(String, nullable=True)
    receiver_pincode = Column(String, nullable=True)
    receiver_country = Column(String, nullable=False)
    receiver_lat = Column(Float, nullable=True)
    receiver_lng = Column(Float, nullable=True)

    # Package details
    actual_weight = Column(Float, nullable=False)
    length = Column(Float, nullable=True)
    width = Column(Float, nullable=True)
    height = Column(Float, nullable=True)
    volumetric_weight = Column(Float, nullable=True)
    chargeable_weight = Column(Float, nullable=True)
    category = Column(String, nullable=True)
    description = Column(String, nullable=True)       # parcel contents description
    item_description = Column(Text, nullable=True)    # detailed item manifest
    declared_value = Column(Float, nullable=True)     # customs declared value (INR)
    special_instructions = Column(Text, nullable=True)
    insurance = Column(Boolean, default=False)
    insurance_value = Column(Float, nullable=True)
    boxes_detail = Column(Text, nullable=True)        # JSON string of multi-box dimensions

    # Pricing & Invoice
    courier_name = Column(String, nullable=True)
    service_name = Column(String, nullable=True)
    base_price = Column(Float, nullable=True)
    fuel_surcharge = Column(Float, nullable=True)
    gst = Column(Float, nullable=True)
    total_price = Column(Float, nullable=True)
    currency = Column(String, default="INR")
    invoice_number = Column(String, nullable=True)

    # Estimated delivery
    estimated_days = Column(String, nullable=True)  # e.g. "3-5 business days"

    # Status & tracking
    status = Column(String, default="booked")
    awb_number = Column(String, nullable=True)
    pickup_date = Column(String, nullable=True)
    pickup_slot = Column(String, nullable=True)

    # Payment
    payment_mode = Column(String, default="prepaid_online")  # prepaid_online, cash_on_pickup, etc.
    payment_status = Column(String, default="pending")       # pending, paid, failed, refunded
    payment_id = Column(String, nullable=True)               # Gateway payment_id after capture
    payment_reference = Column(String, nullable=True)        # External reference / UTR
    razorpay_order_id = Column(String, nullable=True)        # Razorpay order_id created on our side

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    customer = relationship("User", back_populates="shipments")
    tracking_events = relationship("TrackingEvent", back_populates="shipment", cascade="all, delete-orphan")
    support_tickets = relationship("SupportTicket", back_populates="shipment")
    documents = relationship("ShipmentDocument", back_populates="shipment", cascade="all, delete-orphan")

