"""Tenant Carrier Onboarding, Contract, Compliance Documents & Automation Alert models."""
import datetime
from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from app.base_class import Base


class Carrier(Base):
    __tablename__ = "carriers"
    __table_args__ = (
        UniqueConstraint("tenant_id", "code", name="uq_carriers_tenant_code"),
        Index("ix_carriers_tenant_status", "tenant_id", "status", "onboarding_status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    partner_id = Column(Integer, ForeignKey("delivery_partners.id", ondelete="SET NULL"), nullable=True, index=True)

    code = Column(String(50), nullable=False, index=True)
    name = Column(String(180), nullable=False, index=True)
    carrier_type = Column(String(50), nullable=False, default="international_express")  # international_express | domestic | freight | 3pl | linehaul | customs_broker
    contact_person = Column(String(150), nullable=False)
    phone = Column(String(64), nullable=False)
    email = Column(String(180), nullable=False, index=True)
    registered_address = Column(Text, nullable=False)

    operating_regions = Column(Text, nullable=True)  # JSON list or CSV of regions/countries
    services_provided = Column(Text, nullable=True)  # JSON list or CSV of services
    transport_modes = Column(Text, nullable=True)    # Air, Sea, Road, Rail

    # Sensitive tax, registration & banking fields (restricted to admin/superadmin/finance)
    tax_id = Column(String(80), nullable=True, index=True)
    registration_number = Column(String(80), nullable=True)
    bank_account_name = Column(String(180), nullable=True)
    bank_account_number = Column(String(80), nullable=True)
    bank_ifsc_swift = Column(String(40), nullable=True)
    bank_name = Column(String(150), nullable=True)

    contract_ref = Column(String(120), nullable=True)
    contract_start_date = Column(Date, nullable=True)
    contract_end_date = Column(Date, nullable=True)
    default_payment_terms = Column(String(100), nullable=False, default="Net 15 Days")

    documents_json = Column(Text, nullable=True)  # JSON list of {doc_type, file_name, file_url, verified, expiry_date}
    checklist_json = Column(Text, nullable=True)  # JSON dict of onboarding step completion booleans

    onboarding_status = Column(String(40), nullable=False, default="registered", index=True)
    # registered -> info_validated -> duplicate_checked -> docs_collected -> docs_reviewed -> approved -> active | rejected
    status = Column(String(24), nullable=False, default="pending", index=True)  # pending | active | inactive | suspended | rejected
    is_active = Column(Boolean, nullable=False, default=False)
    rejection_reason = Column(Text, nullable=True)
    notes = Column(Text, nullable=True)

    approved_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    approved_at = Column(DateTime, nullable=True)
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow, nullable=False)


class CarrierAutomationAlert(Base):
    __tablename__ = "carrier_automation_alerts"
    __table_args__ = (
        Index("ix_carrier_alerts_tenant_type", "tenant_id", "alert_type", "is_resolved"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    alert_type = Column(String(50), nullable=False)  # upcoming_payment | missing_document | pending_approval | overdue_bill | duplicate_bill | carrier_onboarding | document_expiry
    severity = Column(String(16), nullable=False, default="medium")  # high | medium | low
    entity_type = Column(String(32), nullable=False)  # VendorBill | Carrier
    entity_id = Column(Integer, nullable=False, index=True)
    title = Column(String(200), nullable=False)
    message = Column(Text, nullable=False)
    is_resolved = Column(Boolean, nullable=False, default=False)
    notified_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
