import datetime
from sqlalchemy import Column, Integer, String, DateTime, JSON
from app.base_class import Base


class PincodeCache(Base):
    """Shared, tenant-agnostic cache of India Post pincode lookups.

    Populated on the first lookup of a given pincode and reused by every
    customer thereafter, so the free India Post API is hit at most once per
    pincode per TTL window (see ``PINCODE_CACHE_TTL_DAYS``) regardless of how
    many customers enter it. Pincode data is public postal reference data,
    so there is intentionally no tenant scoping.
    """
    __tablename__ = "pincode_cache"

    pincode = Column(String, primary_key=True, index=True)  # 6-digit Indian PIN
    state = Column(String, nullable=True)
    district = Column(String, nullable=True)  # best India-wide proxy for city/town
    post_offices = Column(JSON, default=list)  # [{name, district, state}]
    source = Column(String, nullable=True, default="india_post")  # india_post | not_found
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)
