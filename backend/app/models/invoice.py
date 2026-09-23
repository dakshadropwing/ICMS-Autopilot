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
    shipment_id = Column(Integer, ForeignKey("shipments.id"), unique=True, nullable=False, index=True)
    invoice_number = Column(String, unique=True, index=True, nullable=False)
    invoice_date = Column(Date, default=datetime.date.today, nullable=False)

    # Workflow Status & Audit
    status = Column(String, default="draft", nullable=False, index=True)  # draft, confirmed
    confirmed_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    confirmed_at = Column(DateTime, nullable=True)
    last_edited_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    last_edited_at = Column(DateTime, nullable=True)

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
    grand_total = Column(Float, default=0.0, nullable=False)
    amount_in_words = Column(String, nullable=True)
    currency = Column(String, default="INR", nullable=False)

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
    confirmed_by = relationship("User", foreign_keys=[confirmed_by_id])
    last_edited_by = relationship("User", foreign_keys=[last_edited_by_id])
    tenant = relationship("Tenant")
