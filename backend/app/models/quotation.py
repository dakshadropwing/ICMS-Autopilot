import datetime
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, Text
from app.database import Base


class Quotation(Base):
    __tablename__ = "quotations"

    id = Column(Integer, primary_key=True, index=True)
    quote_number = Column(String, unique=True, index=True, nullable=False)
    customer_name = Column(String, nullable=False)
    customer_email = Column(String, index=True, nullable=True)
    customer_phone = Column(String, index=True, nullable=True)
    company_name = Column(String, nullable=True)
    origin_city = Column(String, default="Chennai")
    destination_country = Column(String, nullable=False)
    
    # Package Specs
    actual_weight = Column(Float, nullable=False)
    length = Column(Float, nullable=True)
    width = Column(Float, nullable=True)
    height = Column(Float, nullable=True)
    chargeable_weight = Column(Float, nullable=False)

    # Courier Details
    courier_name = Column(String, nullable=False)
    service_name = Column(String, nullable=False)
    estimated_days = Column(String, nullable=True)

    # Financials
    base_rate = Column(Float, nullable=False)
    fuel_surcharge = Column(Float, default=0.0)
    discount_percent = Column(Float, default=0.0)
    discount_amount = Column(Float, default=0.0)
    subtotal = Column(Float, nullable=False)
    gst = Column(Float, nullable=False)
    total_price = Column(Float, nullable=False)
    currency = Column(String, default="INR")

    # Lifecycle & Governance
    status = Column(String, default="sent")  # draft, sent, accepted, expired, converted, rejected
    requires_approval = Column(Boolean, default=False)
    approved_by = Column(String, nullable=True)
    valid_until = Column(DateTime, nullable=False)
    notes = Column(Text, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)
