import datetime
from sqlalchemy import Column, Integer, String, Boolean, DateTime, Float, Text, ForeignKey, Index
from sqlalchemy.orm import relationship
from app.base_class import Base


class CRMLead(Base):
    __tablename__ = "crm_leads"
    __table_args__ = (
        Index("uq_crm_leads_tenant_phone", "tenant_id", "phone", unique=True),
        Index("uq_crm_leads_tenant_email", "tenant_id", "email", unique=True),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    
    # Personal info
    full_name = Column(String, nullable=False, index=True)
    phone = Column(String, nullable=False, index=True)
    alternate_phone = Column(String, nullable=True)
    email = Column(String, nullable=True, index=True)
    address = Column(Text, nullable=True)
    city = Column(String, nullable=True)
    state = Column(String, nullable=True)
    country = Column(String, nullable=True)
    origin_country = Column(String, nullable=True)
    origin_country_code = Column(String(4), nullable=True)
    destination_country = Column(String, nullable=True)
    destination_country_code = Column(String(4), nullable=True)

    # Business info
    company_name = Column(String, nullable=True, index=True)
    customer_type = Column(String, default="individual")  # individual, corporate, sme, ecommerce
    business_type = Column(String, nullable=True)  # exporter, importer, retail, manufacturer
    shipment_category = Column(String, default="Document & Parcels")
    expected_shipment_volume = Column(Float, default=1.0)
    expected_monthly_shipments = Column(Integer, default=5)
    preferred_destination_countries = Column(String, nullable=True)  # Comma separated
    preferred_service = Column(String, default="Standard Express")
    estimated_monthly_value = Column(Float, default=0.0)

    # CRM Pipeline & Assignment
    source = Column(String, default="Website", index=True)  # Website, Rate Calculator, Quote Request, Referral, WhatsApp, Phone, Email, Campaign, Manual Entry
    assigned_user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    pipeline_stage = Column(String, default="New", index=True)  # New, Contacted, Qualified, Requirement Identified, Quotation Sent, Negotiation, Won, Lost
    status = Column(String, default="open", index=True)  # open, qualified, won, lost, converted
    priority = Column(String, default="medium", index=True)  # low, medium, high, urgent
    lead_score = Column(Integer, default=10)
    score_category = Column(String, default="Warm")  # Cold, Warm, Hot
    expected_conversion_date = Column(DateTime, nullable=True)
    last_contacted_at = Column(DateTime, nullable=True)
    next_follow_up_at = Column(DateTime, nullable=True)
    tags = Column(String, nullable=True)  # Comma separated
    notes = Column(Text, nullable=True)
    lost_reason = Column(Text, nullable=True)

    # Lead Conversion Tracking
    converted_customer_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    converted_at = Column(DateTime, nullable=True)
    converted_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    created_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    stage_changed_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    # Relationships
    assigned_user = relationship("User", foreign_keys=[assigned_user_id])
    created_by = relationship("User", foreign_keys=[created_by_id])
    converted_customer = relationship("User", foreign_keys=[converted_customer_id])
    activities = relationship("CRMActivity", back_populates="lead", cascade="all, delete-orphan")
    followups = relationship("CRMFollowUp", back_populates="lead", cascade="all, delete-orphan")
    tasks = relationship("CRMTask", back_populates="lead", cascade="all, delete-orphan")
    quotations = relationship("CRMQuotation", back_populates="lead", cascade="all, delete-orphan")


class CRMFollowUp(Base):
    __tablename__ = "crm_followups"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    lead_id = Column(Integer, ForeignKey("crm_leads.id"), nullable=True, index=True)
    customer_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    
    title = Column(String, nullable=False)
    type = Column(String, default="Call")  # Call, Email, WhatsApp, Meeting, Quote Follow-up, Payment Follow-up, General
    assigned_user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    due_date = Column(DateTime, nullable=False, index=True)
    due_time = Column(String, nullable=True)  # e.g. "14:30"
    priority = Column(String, default="medium")  # low, medium, high, urgent
    status = Column(String, default="pending", index=True)  # pending, completed, rescheduled, cancelled
    notes = Column(Text, nullable=True)
    outcome = Column(Text, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    lead = relationship("CRMLead", back_populates="followups")
    assigned_user = relationship("User", foreign_keys=[assigned_user_id])


class CRMTask(Base):
    __tablename__ = "crm_tasks"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    lead_id = Column(Integer, ForeignKey("crm_leads.id"), nullable=True, index=True)
    customer_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    
    title = Column(String, nullable=False)
    description = Column(Text, nullable=True)
    assigned_user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    priority = Column(String, default="medium")  # low, medium, high, urgent
    due_date = Column(DateTime, nullable=True, index=True)
    status = Column(String, default="pending", index=True)  # pending, in_progress, completed, cancelled
    created_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    completed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    lead = relationship("CRMLead", back_populates="tasks")
    assigned_user = relationship("User", foreign_keys=[assigned_user_id])


class CRMActivity(Base):
    __tablename__ = "crm_activities"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    lead_id = Column(Integer, ForeignKey("crm_leads.id"), nullable=True, index=True)
    customer_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    
    activity_type = Column(String, nullable=False, index=True)  # Call, Email, WhatsApp, Meeting, Note, Stage Change, Quote Sent, Lead Converted
    notes = Column(Text, nullable=False)
    outcome = Column(String, nullable=True)
    next_action = Column(String, nullable=True)
    channel = Column(String, default="Manual")  # Manual, Twilio, MSG91, SMTP
    direction = Column(String, default="Outbound")  # Inbound, Outbound
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)

    lead = relationship("CRMLead", back_populates="activities")
    user = relationship("User", foreign_keys=[user_id])


class CRMQuotation(Base):
    __tablename__ = "crm_quotations"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    quote_number = Column(String, unique=True, nullable=False, index=True)
    lead_id = Column(Integer, ForeignKey("crm_leads.id"), nullable=True, index=True)
    customer_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    
    origin_country = Column(String, default="India")
    destination_country = Column(String, nullable=False)
    actual_weight = Column(Float, default=1.0)
    length = Column(Float, default=10.0)
    width = Column(Float, default=10.0)
    height = Column(Float, default=10.0)
    chargeable_weight = Column(Float, default=1.0)
    category = Column(String, default="Document & Parcels")
    
    courier_name = Column(String, nullable=True)  # DHL, FedEx, UPS, Aramex, Self Linehaul
    service_name = Column(String, default="Express")
    estimated_days = Column(String, default="3-5 Business Days")
    
    base_rate = Column(Float, default=0.0)
    fuel_surcharge = Column(Float, default=0.0)
    gst_amount = Column(Float, default=0.0)
    insurance_amount = Column(Float, default=0.0)
    discount_amount = Column(Float, default=0.0)
    final_total = Column(Float, default=0.0)
    currency = Column(String, default="INR")
    
    status = Column(String, default="draft", index=True)  # draft, sent, viewed, negotiation, accepted, rejected, expired
    valid_until = Column(DateTime, nullable=True)
    notes = Column(Text, nullable=True)
    converted_shipment_id = Column(Integer, ForeignKey("shipments.id"), nullable=True)
    vendor_cost_estimate = Column(Float, nullable=True)
    gross_margin_amount = Column(Float, nullable=True)
    gross_margin_pct = Column(Float, nullable=True)
    requires_margin_approval = Column(Boolean, default=False, nullable=False)
    margin_floor_status = Column(String(40), nullable=True)
    margin_verified_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    margin_verified_at = Column(DateTime, nullable=True)
    version = Column(Integer, default=1, nullable=False)
    parent_quote_id = Column(Integer, ForeignKey("crm_quotations.id"), nullable=True, index=True)
    verification_status = Column(String(40), default="pending_verification", nullable=False)
    approval_status = Column(String(40), default="not_required", nullable=False)
    approved_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    approved_at = Column(DateTime, nullable=True)
    override_reason = Column(Text, nullable=True)
    cost_breakdown_json = Column(Text, nullable=True)
    commercial_terms = Column(Text, nullable=True)
    shipment_frequency = Column(String(40), nullable=True)
    expected_monthly_volume = Column(Integer, nullable=True)
    
    created_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    lead = relationship("CRMLead", back_populates="quotations")
    created_by = relationship("User", foreign_keys=[created_by_id])
    margin_verified_by = relationship("User", foreign_keys=[margin_verified_by_id])
    approved_by = relationship("User", foreign_keys=[approved_by_id])
