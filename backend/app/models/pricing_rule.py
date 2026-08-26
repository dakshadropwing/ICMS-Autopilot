"""
Pricing configuration and country rate overrides models.
Allows superadmin/finance to dynamically adjust fuel surcharges, GST %, courier multipliers,
and per-country per-kg base rates without redeploying code.
"""
import datetime
from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime
from app.database import Base


class PricingConfig(Base):
    __tablename__ = "pricing_configs"

    id = Column(Integer, primary_key=True, index=True)
    gst_percentage = Column(Float, default=18.0)
    fuel_surcharge_percentage = Column(Float, default=18.0)
    dhl_multiplier = Column(Float, default=1.0)
    fedex_multiplier = Column(Float, default=1.05)
    ups_multiplier = Column(Float, default=0.95)
    aramex_multiplier = Column(Float, default=0.88)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class CountryRateOverride(Base):
    __tablename__ = "country_rate_overrides"

    id = Column(Integer, primary_key=True, index=True)
    country_name = Column(String, unique=True, index=True, nullable=False)
    per_kg_rate = Column(Float, nullable=False)
    documents_base_rate = Column(Float, default=850.0)
    estimated_days = Column(String, default="3-5 Business Days")
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)
