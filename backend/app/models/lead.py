import datetime
from sqlalchemy import Column, Integer, String, Float, DateTime, Text
from app.database import Base


class Lead(Base):
    __tablename__ = "leads"

    id = Column(Integer, primary_key=True, index=True)
    lead_number = Column(String, unique=True, index=True, nullable=False)
    name = Column(String, nullable=False)
    email = Column(String, index=True, nullable=True)
    phone = Column(String, index=True, nullable=True)
    company_name = Column(String, nullable=True)
    origin_city = Column(String, nullable=True)
    destination_country = Column(String, nullable=False)
    estimated_weight = Column(Float, nullable=True)
    cargo_type = Column(String, default="parcel")  # commercial, sample, documents, personal, freight
    source = Column(String, default="website")  # website_chat, contact_form, whatsapp, voice, referral
    status = Column(String, default="new")  # new, contacted, qualified, proposal_sent, converted, lost, spam
    score = Column(Integer, default=50)  # 0 to 100
    priority = Column(String, default="warm")  # hot, warm, cold
    assigned_to = Column(String, nullable=True)
    notes = Column(Text, nullable=True)
    followup_date = Column(String, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)
