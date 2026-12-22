"""Extend invoices for commercial Proforma Invoice lifecycle, payments sync, and invoice_revisions.

Revision ID: y0089_proforma_invoice_management
Revises: y0088_finance_budgets_and_payments_ledger
Create Date: 2026-12-22
"""

from alembic import op
import sqlalchemy as sa

revision = "y0089_proforma_invoice_management"
down_revision = "y0088_finance_budgets_and_payments_ledger"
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
    # Make invoices.shipment_id nullable safely across PostgreSQL & SQLite
    try:
        with op.batch_alter_table("invoices") as batch_op:
            batch_op.alter_column("shipment_id", existing_type=sa.Integer(), nullable=True)
    except Exception:
        pass

    cols = [
        sa.Column("customer_id", sa.Integer(), nullable=True),
        sa.Column("lead_id", sa.Integer(), nullable=True),
        sa.Column("quotation_id", sa.Integer(), nullable=True),
        sa.Column("invoice_type", sa.String(length=32), nullable=False, server_default="customs_shipment"),
        sa.Column("due_date", sa.Date(), nullable=True),
        sa.Column("workflow_status", sa.String(length=32), nullable=False, server_default="draft"),
        sa.Column("approval_status", sa.String(length=32), nullable=False, server_default="pending"),
        sa.Column("payment_status", sa.String(length=32), nullable=False, server_default="unpaid"),
        sa.Column("reviewed_by_id", sa.Integer(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(), nullable=True),
        sa.Column("approved_by_id", sa.Integer(), nullable=True),
        sa.Column("approved_at", sa.DateTime(), nullable=True),
        sa.Column("rejected_by_id", sa.Integer(), nullable=True),
        sa.Column("rejected_at", sa.DateTime(), nullable=True),
        sa.Column("rejection_reason", sa.Text(), nullable=True),
        sa.Column("correction_notes", sa.Text(), nullable=True),
        sa.Column("sent_at", sa.DateTime(), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("parent_invoice_id", sa.Integer(), nullable=True),
        sa.Column("customer_name", sa.String(length=200), nullable=True),
        sa.Column("customer_email", sa.String(length=200), nullable=True),
        sa.Column("customer_phone", sa.String(length=64), nullable=True),
        sa.Column("service_description", sa.Text(), nullable=True),
        sa.Column("origin", sa.String(length=160), nullable=True),
        sa.Column("destination", sa.String(length=160), nullable=True),
        sa.Column("carrier_code", sa.String(length=64), nullable=True),
        sa.Column("carrier_service", sa.String(length=120), nullable=True),
        sa.Column("subtotal", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("tax_rate", sa.Float(), nullable=False, server_default="18.0"),
        sa.Column("tax_amount", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("additional_charges", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("discount_amount", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("paid_amount", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("outstanding_amount", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("payment_terms", sa.String(length=160), nullable=True),
        sa.Column("commercial_conditions", sa.Text(), nullable=True),
        sa.Column("bank_details", sa.Text(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
    ]
    for c in cols:
        _add_col_safe("invoices", c)

    _create_idx_safe("ix_invoices_customer_id", "invoices", ["customer_id"])
    _create_idx_safe("ix_invoices_quotation_id", "invoices", ["quotation_id"])
    _create_idx_safe("ix_invoices_workflow_status", "invoices", ["workflow_status"])
    _create_idx_safe("ix_invoices_payment_status", "invoices", ["payment_status"])
    _create_idx_safe("ix_invoices_due_date", "invoices", ["due_date"])

    # Backfill existing confirmed rows cleanly
    op.execute("UPDATE invoices SET workflow_status = 'approved', approval_status = 'approved', outstanding_amount = COALESCE(grand_total, 0.0) WHERE status = 'confirmed' AND (workflow_status IS NULL OR workflow_status = 'draft')")
    op.execute("UPDATE invoices SET outstanding_amount = COALESCE(grand_total, 0.0) WHERE outstanding_amount = 0.0 AND COALESCE(grand_total, 0.0) > 0.0 AND COALESCE(paid_amount, 0.0) = 0.0")

    _add_col_safe("payments", sa.Column("invoice_id", sa.Integer(), nullable=True))
    _create_idx_safe("ix_payments_invoice_id", "payments", ["invoice_id"])

    try:
        op.create_table(
            "invoice_revisions",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), nullable=False),
            sa.Column("invoice_id", sa.Integer(), sa.ForeignKey("invoices.id", ondelete="CASCADE"), nullable=False),
            sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("workflow_status", sa.String(length=32), nullable=False),
            sa.Column("snapshot_json", sa.Text(), nullable=False),
            sa.Column("change_summary", sa.Text(), nullable=True),
            sa.Column("actor_user_id", sa.Integer(), nullable=True),
            sa.Column("actor_email", sa.String(length=200), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.text("CURRENT_TIMESTAMP")),
        )
        _create_idx_safe("ix_invoice_revisions_invoice_id", "invoice_revisions", ["invoice_id"])
    except Exception:
        pass


def downgrade() -> None:
    try:
        op.drop_table("invoice_revisions")
    except Exception:
        pass

