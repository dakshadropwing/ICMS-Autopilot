import datetime
from sqlalchemy import Column, String, DateTime, JSON
from app.base_class import Base


class AddressValidationCache(Base):
    """Fingerprint-keyed cache of Google Address Validation results.

    The exact same address (by normalized fingerprint) is validated by Google
    at most once — every later booking or saved-address reuse of that address
    hits this cache instead of the paid API. The fingerprint is only a cache
    key (see app/services/address_normalize.py); the authoritative verdict is
    ``status`` + ``result``.
    """
    __tablename__ = "address_validation_cache"

    fingerprint = Column(String, primary_key=True, index=True)  # sha256 of normalized address
    status = Column(String, nullable=False)  # VERIFIED | PARTIALLY_VERIFIED | NEEDS_CORRECTION | INVALID | UNAVAILABLE
    result = Column(JSON, default=dict)  # trimmed Google verdict (components, granularity, formatted)
    source = Column(String, nullable=True, default="google_address_validation")
    validated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)
