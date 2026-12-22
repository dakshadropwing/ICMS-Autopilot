"""Add vendor bill lifecycle/verification fields, carriers table, and carrier_automation_alerts table.

Revision ID: y0090_vendor_bills_workflow_and_carriers
Revises: y0089_proforma_invoice_management
Create Date: 2026-12-22
"""

from alembic import op
import sqlalchemy as sa

revision = "y0090_vendor_bills_workflow_and_carriers"
down_revision = "y0089_proforma_invoice_management"
branch_labels = None
depends_on = None


def _add_col_safe(table: str, col: sa.Column) -> None:
    try:
        op.add_column(table, col)
    except Exception:
        pass


def _create_idx_safe(name: str, table: str, cols: list[str]) -> None:
    try:
        op.create_index(name, table, cols)
    except Exception:
        pass


def upgrade() -> None:
    try:
        op.create_table(
            "carriers",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), nullable=False),
            sa.Column("partner_id", sa.Integer(), nullable=True),
            sa.Column("code", sa.String(length=50), nullable=False),
            sa.Column("name", sa.String(length=180), nullable=False),
            sa.Column("carrier_type", sa.String(length=50), nullable=False, server_default="international_express"),
            sa.Column("contact_person", sa.String(length=150), nullable=False),
            sa.Column("phone", sa.String(length=64), nullable=False),
            sa.Column("email", sa.String(length=180), nullable=False),
            sa.Column("registered_address", sa.Text(), nullable=False),
            sa.Column("operating_regions", sa.Text(), nullable=True),
            sa.Column("services_provided", sa.Text(), nullable=True),
            sa.Column("transport_modes", sa.Text(), nullable=True),
            sa.Column("tax_id", sa.String(length=80), nullable=True),
            sa.Column("registration_number", sa.String(length=80), nullable=True),
            sa.Column("bank_account_name", sa.String(length=180), nullable=True),
            sa.Column("bank_account_number", sa.String(length=80), nullable=True),
            sa.Column("bank_ifsc_swift", sa.String(length=40), nullable=True),
            sa.Column("bank_name", sa.String(length=150), nullable=True),
            sa.Column("contract_ref", sa.String(length=120), nullable=True),
            sa.Column("contract_start_date", sa.Date(), nullable=True),
            sa.Column("contract_end_date", sa.Date(), nullable=True),
            sa.Column("default_payment_terms", sa.String(length=100), nullable=False, server_default="Net 15 Days"),
            sa.Column("documents_json", sa.Text(), nullable=True),
            sa.Column("checklist_json", sa.Text(), nullable=True),
            sa.Column("onboarding_status", sa.String(length=40), nullable=False, server_default="registered"),
            sa.Column("status", sa.String(length=24), nullable=False, server_default="pending"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("0")),
            sa.Column("rejection_reason", sa.Text(), nullable=True),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("approved_by_user_id", sa.Integer(), nullable=True),
            sa.Column("approved_at", sa.DateTime(), nullable=True),
            sa.Column("created_by_user_id", sa.Integer(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.text("CURRENT_TIMESTAMP")),
            sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.text("CURRENT_TIMESTAMP")),
            sa.UniqueConstraint("tenant_id", "code", name="uq_carriers_tenant_code"),
        )
        _create_idx_safe("ix_carriers_tenant_status", "carriers", ["tenant_id", "status", "onboarding_status"])
        _create_idx_safe("ix_carriers_code", "carriers", ["code"])
    except Exception:
        pass

    try:
        op.create_table(
            "carrier_automation_alerts",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), nullable=False),
            sa.Column("alert_type", sa.String(length=50), nullable=False),
            sa.Column("severity", sa.String(length=16), nullable=False, server_default="medium"),
            sa.Column("entity_type", sa.String(length=32), nullable=False),
            sa.Column("entity_id", sa.Integer(), nullable=False),
            sa.Column("title", sa.String(length=200), nullable=False),
            sa.Column("message", sa.Text(), nullable=False),
            sa.Column("is_resolved", sa.Boolean(), nullable=False, server_default=sa.text("0")),
            sa.Column("notified_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.text("CURRENT_TIMESTAMP")),
        )
        _create_idx_safe("ix_carrier_alerts_tenant_type", "carrier_automation_alerts", ["tenant_id", "alert_type", "is_resolved"])
    except Exception:
        pass

    vb_cols = [
        sa.Column("workflow_status", sa.String(length=32), nullable=False, server_default="draft"),
        sa.Column("approval_status", sa.String(length=32), nullable=False, server_default="pending"),
        sa.Column("verification_status", sa.String(length=32), nullable=False, server_default="unverified"),
        sa.Column("verification_flags_json", sa.Text(), nullable=True),
        sa.Column("is_flagged", sa.Boolean(), nullable=False, server_default=sa.text("0")),
        sa.Column("tax_rate", sa.Float(), nullable=False, server_default="18.0"),
        sa.Column("carrier_id", sa.Integer(), nullable=True),
        sa.Column("carrier_name", sa.String(length=150), nullable=True),
        sa.Column("service_reference", sa.String(length=150), nullable=True),
        sa.Column("supporting_docs_json", sa.Text(), nullable=True),
        sa.Column("extracted_fields_json", sa.Text(), nullable=True),
        sa.Column("reviewed_by_user_id", sa.Integer(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(), nullable=True),
        sa.Column("approved_by_user_id", sa.Integer(), nullable=True),
        sa.Column("approved_at", sa.DateTime(), nullable=True),
        sa.Column("rejected_by_user_id", sa.Integer(), nullable=True),
        sa.Column("rejected_at", sa.DateTime(), nullable=True),
        sa.Column("rejection_reason", sa.Text(), nullable=True),
        sa.Column("scheduled_payment_date", sa.Date(), nullable=True),
    ]
    for c in vb_cols:
        _add_col_safe("vendor_bills", c)

    _create_idx_safe("ix_vendor_bills_workflow_status", "vendor_bills", ["workflow_status"])
    _create_idx_safe("ix_vendor_bills_carrier_id", "vendor_bills", ["carrier_id"])

    op.execute(
        "UPDATE vendor_bills SET workflow_status = CASE WHEN payment_status = 'paid' THEN 'paid' WHEN payment_status = 'partially_paid' THEN 'partially_paid' WHEN payment_status = 'overdue' THEN 'overdue' ELSE 'approved' END, approval_status = 'approved' WHERE workflow_status = 'draft'"
    )


def downgrade() -> None:
    try:
        op.drop_table("carrier_automation_alerts")
        op.drop_table("carriers")
    except Exception:
        pass
