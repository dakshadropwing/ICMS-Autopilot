"""Pricing Console Prompt 5 tables: rate sheet versions, pricing rate records,
automation policies, and pricing alerts.

Revision ID: y0091_pricing_console_prompt5
Revises: y0090_vendor_bills_workflow_and_carriers
Create Date: 2026-12-22 13:35:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "y0091_pricing_console_prompt5"
down_revision: Union[str, None] = "y0090_vendor_bills_workflow_and_carriers"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing = set(inspector.get_table_names())

    if "rate_sheet_versions" not in existing:
        op.create_table(
            "rate_sheet_versions",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
            sa.Column("carrier_code", sa.String(length=50), nullable=False),
            sa.Column("carrier_name", sa.String(length=180), nullable=False),
            sa.Column("version_number", sa.String(length=24), nullable=False),
            sa.Column("original_filename", sa.String(length=255), nullable=False),
            sa.Column("file_format", sa.String(length=20), nullable=False, server_default="csv"),
            sa.Column("file_reference", sa.String(length=255), nullable=True),
            sa.Column("column_mapping_json", sa.Text(), nullable=True),
            sa.Column("total_rows", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("valid_rows", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("duplicate_rows", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("invalid_rows", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("unusual_change_rows", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("error_report_json", sa.Text(), nullable=True),
            sa.Column("import_status", sa.String(length=32), nullable=False, server_default="active"),
            sa.Column("is_active_sheet", sa.Boolean(), nullable=False, server_default=sa.text("0")),
            sa.Column("requires_approval", sa.Boolean(), nullable=False, server_default=sa.text("0")),
            sa.Column("approval_reason", sa.Text(), nullable=True),
            sa.Column("approved_by_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("approved_at", sa.DateTime(), nullable=True),
            sa.Column("rejected_by_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("rejected_at", sa.DateTime(), nullable=True),
            sa.Column("rejection_reason", sa.Text(), nullable=True),
            sa.Column("currency", sa.String(length=10), nullable=False, server_default="INR"),
            sa.Column("effective_from", sa.DateTime(), nullable=True),
            sa.Column("effective_to", sa.DateTime(), nullable=True),
            sa.Column("imported_by_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("imported_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_rate_sheet_versions_tenant_id", "rate_sheet_versions", ["tenant_id"])
        op.create_index("ix_rate_sheet_versions_carrier_code", "rate_sheet_versions", ["carrier_code"])
        op.create_index("ix_rate_sheet_versions_import_status", "rate_sheet_versions", ["import_status"])
        op.create_index("ix_rate_sheet_versions_tenant_carrier", "rate_sheet_versions", ["tenant_id", "carrier_code", "import_status"])

    if "pricing_rate_records" not in existing:
        op.create_table(
            "pricing_rate_records",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
            sa.Column("carrier_code", sa.String(length=50), nullable=False),
            sa.Column("carrier_name", sa.String(length=180), nullable=False),
            sa.Column("rate_type", sa.String(length=40), nullable=False, server_default="carrier"),
            sa.Column("service_type", sa.String(length=80), nullable=False, server_default="Express"),
            sa.Column("transport_mode", sa.String(length=32), nullable=False, server_default="air"),
            sa.Column("origin", sa.String(length=120), nullable=True),
            sa.Column("destination", sa.String(length=120), nullable=False),
            sa.Column("zone", sa.String(length=40), nullable=True),
            sa.Column("charge_basis", sa.String(length=32), nullable=False, server_default="fixed"),
            sa.Column("weight_from_kg", sa.Float(), nullable=True),
            sa.Column("weight_to_kg", sa.Float(), nullable=True),
            sa.Column("volume_from_cbm", sa.Float(), nullable=True),
            sa.Column("volume_to_cbm", sa.Float(), nullable=True),
            sa.Column("distance_from_km", sa.Float(), nullable=True),
            sa.Column("distance_to_km", sa.Float(), nullable=True),
            sa.Column("base_rate", sa.Float(), nullable=False, server_default="0"),
            sa.Column("per_unit_rate", sa.Float(), nullable=False, server_default="0"),
            sa.Column("min_charge", sa.Float(), nullable=False, server_default="0"),
            sa.Column("fuel_surcharge_pct", sa.Float(), nullable=False, server_default="0"),
            sa.Column("pickup_charge", sa.Float(), nullable=False, server_default="0"),
            sa.Column("delivery_charge", sa.Float(), nullable=False, server_default="0"),
            sa.Column("handling_charge", sa.Float(), nullable=False, server_default="0"),
            sa.Column("additional_charges", sa.Float(), nullable=False, server_default="0"),
            sa.Column("tax_pct", sa.Float(), nullable=True),
            sa.Column("transit_days", sa.String(length=60), nullable=True),
            sa.Column("currency", sa.String(length=10), nullable=False, server_default="INR"),
            sa.Column("customer_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("contract_ref", sa.String(length=120), nullable=True),
            sa.Column("effective_from", sa.DateTime(), nullable=True),
            sa.Column("effective_to", sa.DateTime(), nullable=True),
            sa.Column("status", sa.String(length=24), nullable=False, server_default="active"),
            sa.Column("approval_status", sa.String(length=24), nullable=False, server_default="approved"),
            sa.Column("approved_by_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("approved_at", sa.DateTime(), nullable=True),
            sa.Column("unusual_change_pct", sa.Float(), nullable=True),
            sa.Column("rate_sheet_version_id", sa.Integer(), sa.ForeignKey("rate_sheet_versions.id", ondelete="SET NULL"), nullable=True),
            sa.Column("source", sa.String(length=120), nullable=True),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("created_by_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_pricing_rate_records_tenant_id", "pricing_rate_records", ["tenant_id"])
        op.create_index("ix_pricing_rate_records_carrier_code", "pricing_rate_records", ["carrier_code"])
        op.create_index("ix_pricing_rate_records_status", "pricing_rate_records", ["status"])
        op.create_index("ix_pricing_rates_tenant_carrier_status", "pricing_rate_records", ["tenant_id", "carrier_code", "status"])
        op.create_index("ix_pricing_rates_tenant_type_route", "pricing_rate_records", ["tenant_id", "rate_type", "destination"])

    if "pricing_automation_policies" not in existing:
        op.create_table(
            "pricing_automation_policies",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
            sa.Column("expiry_reminder_days", sa.Integer(), nullable=False, server_default="14"),
            sa.Column("renewal_alert_days", sa.Integer(), nullable=False, server_default="30"),
            sa.Column("unusual_change_threshold_pct", sa.Float(), nullable=False, server_default="15"),
            sa.Column("require_approval_for_new_rates", sa.Boolean(), nullable=False, server_default=sa.text("0")),
            sa.Column("require_approval_for_rate_overwrite", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("auto_expire_elapsed_rates", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("block_duplicate_imports", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("default_chargeable_weight_rule", sa.String(length=40), nullable=False, server_default="max_actual_volumetric"),
            sa.Column("updated_by_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.UniqueConstraint("tenant_id", name="uq_pricing_auto_policy_tenant"),
        )
        op.create_index("ix_pricing_automation_policies_tenant_id", "pricing_automation_policies", ["tenant_id"])

    if "pricing_automation_alerts" not in existing:
        op.create_table(
            "pricing_automation_alerts",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
            sa.Column("alert_type", sa.String(length=48), nullable=False),
            sa.Column("severity", sa.String(length=16), nullable=False, server_default="medium"),
            sa.Column("carrier_code", sa.String(length=50), nullable=True),
            sa.Column("rate_record_id", sa.Integer(), sa.ForeignKey("pricing_rate_records.id", ondelete="SET NULL"), nullable=True),
            sa.Column("rate_sheet_version_id", sa.Integer(), sa.ForeignKey("rate_sheet_versions.id", ondelete="SET NULL"), nullable=True),
            sa.Column("title", sa.String(length=200), nullable=False),
            sa.Column("message", sa.Text(), nullable=False),
            sa.Column("metadata_json", sa.Text(), nullable=True),
            sa.Column("is_resolved", sa.Boolean(), nullable=False, server_default=sa.text("0")),
            sa.Column("resolved_by_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("resolved_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_pricing_automation_alerts_tenant_id", "pricing_automation_alerts", ["tenant_id"])
        op.create_index("ix_pricing_alerts_tenant_type", "pricing_automation_alerts", ["tenant_id", "alert_type", "is_resolved"])


def downgrade() -> None:
    op.drop_table("pricing_automation_alerts")
    op.drop_table("pricing_automation_policies")
    op.drop_table("pricing_rate_records")
    op.drop_table("rate_sheet_versions")
