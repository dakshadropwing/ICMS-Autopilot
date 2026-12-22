"""
Invoice Model.

Stores editable Performa Invoice / Customs Declaration data with review and confirmation status.
Auto-generated upon booking in 'draft' status; requires explicit operator review & confirmation
before the official Performa Invoice PDF can be downloaded or printed.
"""
import datetime
from sqlalchemy import Column, Integer, String, Float, Text, Date, DateTime, ForeignKey, Index
from sqlalchemy.orm import relationship
from app.base_class import Base


class Invoice(Base):
    __tablename__ = "invoices"
    # shipment_id's index comes from index=True on the column below — an
    # explicit Index("ix_invoices_shipment_id", ...) here would duplicate
    # that (same auto-generated name), and Base.metadata.create_all() (used
    # by seed_fresh.py/seed_demo_data.py and the test suite's schema
    # fixture) fails with "index already exists" when a table declares the
    # same index twice.
    __table_args__ = (
        Index("ix_invoices_tenant_status_created", "tenant_id", "status", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id"), unique=True, nullable=True, index=True)
    customer_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    lead_id = Column(Integer, ForeignKey("crm_leads.id"), nullable=True, index=True)
    quotation_id = Column(Integer, ForeignKey("crm_quotations.id"), nullable=True, index=True)
    invoice_number = Column(String, unique=True, index=True, nullable=False)
    invoice_type = Column(String(32), default="customs_shipment", nullable=False, index=True)
    invoice_date = Column(Date, default=datetime.date.today, nullable=False)
    due_date = Column(Date, nullable=True, index=True)

    # Workflow Status & Audit (status stays 'draft' | 'confirmed' for legacy gates; workflow_status tracks full lifecycle)
    status = Column(String, default="draft", nullable=False, index=True)  # draft, confirmed
    workflow_status = Column(String(32), default="draft", nullable=False, index=True)
    approval_status = Column(String(32), default="pending", nullable=False)
    payment_status = Column(String(32), default="unpaid", nullable=False, index=True)
    confirmed_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    confirmed_at = Column(DateTime, nullable=True)
    reviewed_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    approved_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    approved_at = Column(DateTime, nullable=True)
    rejected_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    rejected_at = Column(DateTime, nullable=True)
    rejection_reason = Column(Text, nullable=True)
    correction_notes = Column(Text, nullable=True)
    sent_at = Column(DateTime, nullable=True)
    version = Column(Integer, default=1, nullable=False)
    parent_invoice_id = Column(Integer, ForeignKey("invoices.id"), nullable=True)
    last_edited_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    last_edited_at = Column(DateTime, nullable=True)

    # Customer & Service Metadata
    customer_name = Column(String(200), nullable=True)
    customer_email = Column(String(200), nullable=True)
    customer_phone = Column(String(64), nullable=True)
    service_description = Column(Text, nullable=True)
    origin = Column(String(160), nullable=True)
    destination = Column(String(160), nullable=True)
    carrier_code = Column(String(64), nullable=True)
    carrier_service = Column(String(120), nullable=True)

    # Shipper / Exporter Details
    shipper_name = Column(String, nullable=False)
    shipper_address = Column(Text, nullable=False)
    shipper_phone = Column(String, nullable=True)
    shipper_aadhar = Column(String, nullable=True)

    # Consignee / Receiver Details
    consignee_name = Column(String, nullable=False)
    consignee_address = Column(Text, nullable=False)
    consignee_phone = Column(String, nullable=True)

    # Document & Logistics Metadata
    date_of_invoice = Column(String, nullable=True)
    airwaybill_no = Column(String, nullable=True)
    country_of_origin = Column(String, default="India", nullable=False)
    final_destination = Column(String, nullable=False)
    no_of_boxes = Column(Integer, default=1, nullable=False)
    total_weight = Column(Float, default=0.0, nullable=False)

    # Goods Table (JSON array of {id, description, hsn_code, qty, unit_value, total_value})
    items_json = Column(Text, nullable=False, default="[]")

    # Financial Totals
    subtotal = Column(Float, default=0.0, nullable=False)
    tax_rate = Column(Float, default=18.0, nullable=False)
    tax_amount = Column(Float, default=0.0, nullable=False)
    additional_charges = Column(Float, default=0.0, nullable=False)
    discount_amount = Column(Float, default=0.0, nullable=False)
    grand_total = Column(Float, default=0.0, nullable=False)
    paid_amount = Column(Float, default=0.0, nullable=False)
    outstanding_amount = Column(Float, default=0.0, nullable=False)
    amount_in_words = Column(String, nullable=True)
    currency = Column(String, default="INR", nullable=False)
    payment_terms = Column(String(160), nullable=True)
    commercial_conditions = Column(Text, nullable=True)
    bank_details = Column(Text, nullable=True)
    notes = Column(Text, nullable=True)

    # Declarations & Signatures
    declaration_statement = Column(
        Text,
        nullable=False,
        default="I/We hereby declare that the information provided in this invoice is true and correct and that the contents of this shipment are as stated above.",
    )
    signature_label = Column(String, nullable=True)

    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow, nullable=False)

    # Relationships
    shipment = relationship("Shipment", backref="invoice_record")
    customer = relationship("User", foreign_keys=[customer_id])
    confirmed_by = relationship("User", foreign_keys=[confirmed_by_id])
    last_edited_by = relationship("User", foreign_keys=[last_edited_by_id])
    tenant = relationship("Tenant")


class InvoiceRevision(Base):
    __tablename__ = "invoice_revisions"

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    invoice_id = Column(Integer, ForeignKey("invoices.id", ondelete="CASCADE"), nullable=False, index=True)
    version = Column(Integer, nullable=False, default=1)
    workflow_status = Column(String(32), nullable=False)
    snapshot_json = Column(Text, nullable=False)
    change_summary = Column(Text, nullable=True)
    actor_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    actor_email = Column(String(200), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
