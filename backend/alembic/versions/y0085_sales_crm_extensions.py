"""Add pipeline stage aging timestamp and quotation margin verification audit columns.

Revision ID: y0085_sales_crm_extensions
Revises: y0084_hub_perf_indexes
Create Date: 2026-12-21
"""

from alembic import op
import sqlalchemy as sa

revision = "y0085_sales_crm_extensions"
down_revision = "y0084_hub_perf_indexes"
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
    _add_col_safe("crm_leads", sa.Column("stage_changed_at", sa.DateTime(), nullable=True))
    _create_idx_safe(
        "ix_crm_leads_tenant_stage_changed",
        "crm_leads",
        ["tenant_id", "pipeline_stage", "stage_changed_at"],
    )

    _add_col_safe("crm_quotations", sa.Column("vendor_cost_estimate", sa.Float(), nullable=True))
    _add_col_safe("crm_quotations", sa.Column("gross_margin_amount", sa.Float(), nullable=True))
    _add_col_safe("crm_quotations", sa.Column("gross_margin_pct", sa.Float(), nullable=True))
    _add_col_safe(
        "crm_quotations",
        sa.Column("requires_margin_approval", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    _add_col_safe("crm_quotations", sa.Column("margin_floor_status", sa.String(40), nullable=True))
    _add_col_safe("crm_quotations", sa.Column("margin_verified_by_id", sa.Integer(), nullable=True))
    _add_col_safe("crm_quotations", sa.Column("margin_verified_at", sa.DateTime(), nullable=True))
    _create_idx_safe(
        "ix_crm_quotations_tenant_status_created",
        "crm_quotations",
        ["tenant_id", "status", "created_at"],
    )


def downgrade() -> None:
    for idx, table in (
        ("ix_crm_quotations_tenant_status_created", "crm_quotations"),
        ("ix_crm_leads_tenant_stage_changed", "crm_leads"),
    ):
        try:
            op.drop_index(idx, table_name=table)
        except Exception:
            pass

    for table, col in (
        ("crm_quotations", "margin_verified_at"),
        ("crm_quotations", "margin_verified_by_id"),
        ("crm_quotations", "margin_floor_status"),
        ("crm_quotations", "requires_margin_approval"),
        ("crm_quotations", "gross_margin_pct"),
        ("crm_quotations", "gross_margin_amount"),
        ("crm_quotations", "vendor_cost_estimate"),
        ("crm_leads", "stage_changed_at"),
    ):
        try:
            op.drop_column(table, col)
        except Exception:
            pass
