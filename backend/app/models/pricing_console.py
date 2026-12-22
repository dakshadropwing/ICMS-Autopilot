"""Pricing Console Prompt 5 models: multi-mode rate directory, rate sheet versioning,
pricing automation policies, and pricing alerts.
"""
import datetime
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from app.base_class import Base


class RateSheetVersion(Base):
    __tablename__ = "rate_sheet_versions"
    __table_args__ = (
        Index("ix_rate_sheet_versions_tenant_carrier", "tenant_id", "carrier_code", "import_status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    carrier_code = Column(String(50), nullable=False, index=True)
    carrier_name = Column(String(180), nullable=False)
    version_number = Column(String(24), nullable=False)  # e.g. v1, v2
    original_filename = Column(String(255), nullable=False)
    file_format = Column(String(20), nullable=False, default="csv")
    file_reference = Column(String(255), nullable=True)
    column_mapping_json = Column(Text, nullable=True)

    total_rows = Column(Integer, nullable=False, default=0)
    valid_rows = Column(Integer, nullable=False, default=0)
    duplicate_rows = Column(Integer, nullable=False, default=0)
    invalid_rows = Column(Integer, nullable=False, default=0)
    unusual_change_rows = Column(Integer, nullable=False, default=0)
    error_report_json = Column(Text, nullable=True)

    import_status = Column(String(32), nullable=False, default="active", index=True)
    # previewed | pending_approval | active | superseded | rejected
    is_active_sheet = Column(Boolean, nullable=False, default=False)
    requires_approval = Column(Boolean, nullable=False, default=False)
    approval_reason = Column(Text, nullable=True)

    approved_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    approved_at = Column(DateTime, nullable=True)
    rejected_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    rejected_at = Column(DateTime, nullable=True)
    rejection_reason = Column(Text, nullable=True)

    currency = Column(String(10), nullable=False, default="INR")
    effective_from = Column(DateTime, nullable=True)
    effective_to = Column(DateTime, nullable=True)
    imported_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    imported_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)


class PricingRateRecord(Base):
    __tablename__ = "pricing_rate_records"
    __table_args__ = (
        Index("ix_pricing_rates_tenant_carrier_status", "tenant_id", "carrier_code", "status"),
        Index("ix_pricing_rates_tenant_type_route", "tenant_id", "rate_type", "destination"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    carrier_code = Column(String(50), nullable=False, index=True)
    carrier_name = Column(String(180), nullable=False)

    rate_type = Column(String(40), nullable=False, default="carrier", index=True)
    # carrier | transport | freight | pickup | delivery | handling | fuel | distance | weight | volume | additional_service | customer_specific | contract
    service_type = Column(String(80), nullable=False, default="Express", index=True)
    transport_mode = Column(String(32), nullable=False, default="air")  # air | road | sea | rail | multimodal
    origin = Column(String(120), nullable=True, index=True)
    destination = Column(String(120), nullable=False, index=True)
    zone = Column(String(40), nullable=True, index=True)

    charge_basis = Column(String(32), nullable=False, default="fixed")
    # fixed | per_km | per_kg | weight_slab | volume_cbm | percentage
    weight_from_kg = Column(Float, nullable=True)
    weight_to_kg = Column(Float, nullable=True)
    volume_from_cbm = Column(Float, nullable=True)
    volume_to_cbm = Column(Float, nullable=True)
    distance_from_km = Column(Float, nullable=True)
    distance_to_km = Column(Float, nullable=True)

    base_rate = Column(Float, nullable=False, default=0.0)
    per_unit_rate = Column(Float, nullable=False, default=0.0)
    min_charge = Column(Float, nullable=False, default=0.0)
    fuel_surcharge_pct = Column(Float, nullable=False, default=0.0)
    pickup_charge = Column(Float, nullable=False, default=0.0)
    delivery_charge = Column(Float, nullable=False, default=0.0)
    handling_charge = Column(Float, nullable=False, default=0.0)
    additional_charges = Column(Float, nullable=False, default=0.0)
    tax_pct = Column(Float, nullable=True)
    transit_days = Column(String(60), nullable=True)
    currency = Column(String(10), nullable=False, default="INR")

    customer_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    contract_ref = Column(String(120), nullable=True)

    effective_from = Column(DateTime, nullable=True)
    effective_to = Column(DateTime, nullable=True)
    status = Column(String(24), nullable=False, default="active", index=True)
    # draft | pending_approval | active | expired | archived | rejected
    approval_status = Column(String(24), nullable=False, default="approved", index=True)
    approved_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    approved_at = Column(DateTime, nullable=True)
    unusual_change_pct = Column(Float, nullable=True)

    rate_sheet_version_id = Column(Integer, ForeignKey("rate_sheet_versions.id", ondelete="SET NULL"), nullable=True, index=True)
    source = Column(String(120), nullable=True)
    notes = Column(Text, nullable=True)

    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow, nullable=False)


class PricingAutomationPolicy(Base):
    __tablename__ = "pricing_automation_policies"
    __table_args__ = (
        UniqueConstraint("tenant_id", name="uq_pricing_auto_policy_tenant"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    expiry_reminder_days = Column(Integer, nullable=False, default=14)
    renewal_alert_days = Column(Integer, nullable=False, default=30)
    unusual_change_threshold_pct = Column(Float, nullable=False, default=15.0)
    require_approval_for_new_rates = Column(Boolean, nullable=False, default=False)
    require_approval_for_rate_overwrite = Column(Boolean, nullable=False, default=True)
    auto_expire_elapsed_rates = Column(Boolean, nullable=False, default=True)
    block_duplicate_imports = Column(Boolean, nullable=False, default=True)
    default_chargeable_weight_rule = Column(String(40), nullable=False, default="max_actual_volumetric")
    updated_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow, nullable=False)


class PricingAutomationAlert(Base):
    __tablename__ = "pricing_automation_alerts"
    __table_args__ = (
        Index("ix_pricing_alerts_tenant_type", "tenant_id", "alert_type", "is_resolved"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True)
    alert_type = Column(String(48), nullable=False)
    # rate_expiry | renewal_upcoming | unusual_rate_change | rate_approval_pending | duplicate_detected | rule_violation
    severity = Column(String(16), nullable=False, default="medium")
    carrier_code = Column(String(50), nullable=True, index=True)
    rate_record_id = Column(Integer, ForeignKey("pricing_rate_records.id", ondelete="SET NULL"), nullable=True)
    rate_sheet_version_id = Column(Integer, ForeignKey("rate_sheet_versions.id", ondelete="SET NULL"), nullable=True)
    title = Column(String(200), nullable=False)
    message = Column(Text, nullable=False)
    metadata_json = Column(Text, nullable=True)
    is_resolved = Column(Boolean, nullable=False, default=False)
    resolved_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    resolved_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
