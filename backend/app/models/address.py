from sqlalchemy import Column, Integer, String, Boolean, Float, ForeignKey, DateTime
from sqlalchemy.orm import relationship
from app.base_class import Base


class Address(Base):
    __tablename__ = "addresses"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    label = Column(String, nullable=True)  # e.g. Home, Office
    full_name = Column(String, nullable=False)
    phone = Column(String, nullable=True)
    address_line1 = Column(String, nullable=False)
    city = Column(String, nullable=False)
    state = Column(String, nullable=True)
    pincode = Column(String, nullable=True)
    country = Column(String, nullable=False, default="India")
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    is_default = Column(Boolean, default=False)
    address_type = Column(String, nullable=True, default="sender")  # 'sender' | 'receiver'

    # Address-validation cache state (see app/services/address_normalize.py and
    # google_address_validation_service.py). Lets a saved address that was
    # already Google-validated be reused for a booking WITHOUT another paid call.
    verification_status = Column(String, nullable=True)  # UNVERIFIED | VERIFIED | PARTIALLY_VERIFIED | NEEDS_CORRECTION | INVALID | UNAVAILABLE
    validated_at = Column(DateTime, nullable=True)
    address_fingerprint = Column(String, nullable=True, index=True)

    user = relationship("User", back_populates="addresses")

