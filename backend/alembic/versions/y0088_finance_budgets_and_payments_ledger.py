"""Add finance_budgets, finance_budget_allocations, and extended Payment ledger/reconciliation fields.

Revision ID: y0088_finance_budgets_and_payments_ledger
Revises: y0087_customer_crm_profile
Create Date: 2026-12-22
"""

from alembic import op
import sqlalchemy as sa

revision = "y0088_finance_budgets_and_payments_ledger"
down_revision = "y0087_customer_crm_profile"
branch_labels = None
depends_on = None


def _add_col_safe(table: str, col: sa.Column) -> None:
    try:
        op.add_column(table, col)
    except Exception:
        pass


def _create_idx_safe(name: str, table: str, cols: list[str]) -> None:
    try:
        op.create_index(name, table, cols, unique=False)
    except Exception:
        pass


def upgrade() -> None:
    op.create_table(
        "finance_budgets",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
        sa.Column("hub_id", sa.Integer(), sa.ForeignKey("hubs.id", ondelete="SET NULL"), nullable=True),
        sa.Column("category", sa.String(length=64), nullable=False, server_default="general"),
        sa.Column("fiscal_period", sa.String(length=16), nullable=False),
        sa.Column("allocated_amount", sa.Float(), nullable=False, server_default="0"),
        sa.Column("spent_amount", sa.Float(), nullable=False, server_default="0"),
        sa.Column("committed_amount", sa.Float(), nullable=False, server_default="0"),
        sa.Column("warning_threshold_pct", sa.Float(), nullable=False, server_default="80"),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="active"),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("owner_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("tenant_id", "hub_id", "category", "fiscal_period", name="uq_finance_budget_scope"),
    )
    _create_idx_safe("ix_finance_budgets_tenant_period", "finance_budgets", ["tenant_id", "fiscal_period"])

    op.create_table(
        "finance_budget_allocations",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
        sa.Column("budget_id", sa.Integer(), sa.ForeignKey("finance_budgets.id", ondelete="CASCADE"), nullable=False),
        sa.Column("action_type", sa.String(length=32), nullable=False),
        sa.Column("amount", sa.Float(), nullable=False, server_default="0"),
        sa.Column("reference", sa.String(length=150), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("actor_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )
    _create_idx_safe("ix_finance_budget_alloc_budget", "finance_budget_allocations", ["budget_id"])

    _add_col_safe("payments", sa.Column("tenant_id", sa.Integer(), nullable=True))
    _add_col_safe("payments", sa.Column("vendor_bill_id", sa.Integer(), nullable=True))
    _add_col_safe("payments", sa.Column("customer_id", sa.Integer(), nullable=True))
    _add_col_safe("payments", sa.Column("counterparty_name", sa.String(length=180), nullable=True))
    _add_col_safe("payments", sa.Column("direction", sa.String(length=16), nullable=False, server_default="incoming"))
    _add_col_safe("payments", sa.Column("paid_amount", sa.Float(), nullable=False, server_default="0"))
    _add_col_safe("payments", sa.Column("due_date", sa.Date(), nullable=True))
    _add_col_safe("payments", sa.Column("payment_date", sa.DateTime(), nullable=True))
    _add_col_safe("payments", sa.Column("is_reconciled", sa.Boolean(), nullable=False, server_default="0"))
    _add_col_safe("payments", sa.Column("reconciled_by_id", sa.Integer(), nullable=True))
    _add_col_safe("payments", sa.Column("reconciled_at", sa.DateTime(), nullable=True))
    _add_col_safe("payments", sa.Column("reconciliation_status", sa.String(length=32), nullable=False, server_default="unreconciled"))
    _add_col_safe("payments", sa.Column("evidence_note", sa.Text(), nullable=True))
    _add_col_safe("payments", sa.Column("attachment_url", sa.String(length=500), nullable=True))
    _add_col_safe("payments", sa.Column("failure_reason", sa.Text(), nullable=True))
    _add_col_safe("payments", sa.Column("recorded_by_id", sa.Integer(), nullable=True))
    _add_col_safe("payments", sa.Column("updated_at", sa.DateTime(), nullable=True))

    _create_idx_safe("ix_payments_tenant", "payments", ["tenant_id"])
    _create_idx_safe("ix_payments_due_date", "payments", ["due_date"])
    try:
        with op.batch_alter_table("payments") as batch_op:
            batch_op.alter_column("shipment_id", existing_type=sa.Integer(), nullable=True)
    except Exception:
        pass


def downgrade() -> None:
    op.drop_table("finance_budget_allocations")
    op.drop_table("finance_budgets")
