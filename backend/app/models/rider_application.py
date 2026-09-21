"""
Rider Application model for field executive onboarding.
"""
import datetime
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey
from app.base_class import Base


class RiderApplication(Base):
    __tablename__ = "rider_applications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    
    full_name = Column(String, nullable=False)
    email = Column(String, nullable=False)
    phone = Column(String, nullable=False)
    city = Column(String, nullable=True)
    hub_id = Column(Integer, ForeignKey("hubs.id"), nullable=True)
    
    vehicle_type = Column(String, nullable=True)     # motorcycle, scooter, van, bicycle
    vehicle_number = Column(String, nullable=True)
    licence_number = Column(String, nullable=True)
    
    emergency_contact_name = Column(String, nullable=True)
    emergency_contact_phone = Column(String, nullable=True)
    
    status = Column(String, default="pending")        # pending, approved, rejected
    reviewed_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    rejection_reason = Column(String, nullable=True)
    
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
