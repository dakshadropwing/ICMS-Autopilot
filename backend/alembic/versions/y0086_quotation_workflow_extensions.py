"""Add quotation versioning, verification/approval workflow, itemized costs, and commercial terms.

Revision ID: y0086_quotation_workflow_extensions
Revises: y0085_sales_crm_extensions
Create Date: 2026-12-21
"""

from alembic import op
import sqlalchemy as sa

revision = "y0086_quotation_workflow_extensions"
down_revision = "y0085_sales_crm_extensions"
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
    _add_col_safe("crm_quotations", sa.Column("version", sa.Integer(), nullable=False, server_default="1"))
    _add_col_safe("crm_quotations", sa.Column("parent_quote_id", sa.Integer(), nullable=True))
    _add_col_safe(
        "crm_quotations",
        sa.Column("verification_status", sa.String(40), nullable=False, server_default="pending_verification"),
    )
    _add_col_safe(
        "crm_quotations",
        sa.Column("approval_status", sa.String(40), nullable=False, server_default="not_required"),
    )
    _add_col_safe("crm_quotations", sa.Column("approved_by_id", sa.Integer(), nullable=True))
    _add_col_safe("crm_quotations", sa.Column("approved_at", sa.DateTime(), nullable=True))
    _add_col_safe("crm_quotations", sa.Column("override_reason", sa.Text(), nullable=True))
    _add_col_safe("crm_quotations", sa.Column("cost_breakdown_json", sa.Text(), nullable=True))
    _add_col_safe("crm_quotations", sa.Column("commercial_terms", sa.Text(), nullable=True))
    _add_col_safe("crm_quotations", sa.Column("shipment_frequency", sa.String(40), nullable=True))
    _add_col_safe("crm_quotations", sa.Column("expected_monthly_volume", sa.Integer(), nullable=True))
    _create_idx_safe("ix_crm_quotations_parent_quote", "crm_quotations", ["tenant_id", "parent_quote_id"])
    _create_idx_safe("ix_crm_quotations_verif_appr", "crm_quotations", ["tenant_id", "verification_status", "approval_status"])


def downgrade() -> None:
    for idx in ("ix_crm_quotations_verif_appr", "ix_crm_quotations_parent_quote"):
        try:
            op.drop_index(idx, table_name="crm_quotations")
        except Exception:
            pass
    for col in (
        "expected_monthly_volume",
        "shipment_frequency",
        "commercial_terms",
        "cost_breakdown_json",
        "override_reason",
        "approved_at",
        "approved_by_id",
        "approval_status",
        "verification_status",
        "parent_quote_id",
        "version",
    ):
        try:
            op.drop_column("crm_quotations", col)
        except Exception:
            pass
