import datetime
import uuid

from sqlalchemy import Boolean, Column, DateTime, Index, String, Text

from app.database import Base


class MarketingLead(Base):
    """An enquiry (demo, quote or contact request) received from the ShippySoft website.

    Column sizes match the website's own form limits, so a submission the form accepts is never
    rejected here for length.
    """

    __tablename__ = "superadmin_leads"
    __table_args__ = (Index("ix_superadmin_leads_created_at", "created_at"),)

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    source = Column(String(50), nullable=False)
    intent = Column(String(20), nullable=False)  # demo | quote | contact
    full_name = Column(String(120), nullable=False)
    email = Column(String(200), nullable=False, index=True)
    company = Column(String(160), nullable=False)
    job_title = Column(String(120), nullable=True)
    website = Column(String(200), nullable=True)
    country = Column(String(100), nullable=False)
    volume_tier = Column(String(50), nullable=True)
    improvement_notes = Column(Text, nullable=False)
    contact_method = Column(String(20), nullable=True)
    phone = Column(String(40), nullable=True)
    consent_given = Column(Boolean, nullable=False, default=False)
    status = Column(String(20), nullable=False, default="new", index=True)
    # Set for the highest volume band, so sales can see enterprise-sized enquiries first.
    is_priority = Column(Boolean, nullable=False, default=False, index=True)
    submitted_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.datetime.utcnow)
    updated_at = Column(
        DateTime,
        nullable=False,
        default=datetime.datetime.utcnow,
        onupdate=datetime.datetime.utcnow,
    )
