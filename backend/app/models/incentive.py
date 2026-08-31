import datetime
from sqlalchemy import Column, Integer, String, Float, DateTime, ForeignKey, Text
from sqlalchemy.orm import relationship
from app.base_class import Base


class StaffIncentive(Base):
    __tablename__ = "staff_incentives"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id"), nullable=True, index=True)
    role = Column(String, default="pickup_executive")  # pickup_executive, driver, operations, sales
    event_type = Column(String, nullable=False)  # 'pickup_completed', 'delivery_completed', 'ontime_bonus', 'lead_converted'
    amount = Column(Float, nullable=False, default=0.0)
    status = Column(String, default="accrued")  # accrued, approved, paid
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    paid_at = Column(DateTime, nullable=True)

    user = relationship("User", foreign_keys=[user_id])
    shipment = relationship("Shipment", foreign_keys=[shipment_id])
