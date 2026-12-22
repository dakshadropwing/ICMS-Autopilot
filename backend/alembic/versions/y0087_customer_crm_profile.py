"""Add CRM B2B customer profile fields, account manager link, and status on users.

Revision ID: y0087_customer_crm_profile
Revises: y0086_quotation_workflow_extensions
Create Date: 2026-12-21
"""

from alembic import op
import sqlalchemy as sa

revision = "y0087_customer_crm_profile"
down_revision = "y0086_quotation_workflow_extensions"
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
    _add_col_safe("users", sa.Column("company_name", sa.String(length=255), nullable=True))
    _add_col_safe("users", sa.Column("business_type", sa.String(length=64), nullable=True))
    _add_col_safe("users", sa.Column("industry", sa.String(length=120), nullable=True))
    _add_col_safe("users", sa.Column("city", sa.String(length=120), nullable=True))
    _add_col_safe("users", sa.Column("state", sa.String(length=120), nullable=True))
    _add_col_safe("users", sa.Column("country", sa.String(length=120), nullable=True))
    _add_col_safe("users", sa.Column("address", sa.Text(), nullable=True))
    _add_col_safe("users", sa.Column("billing_info", sa.Text(), nullable=True))
    _add_col_safe("users", sa.Column("business_requirements", sa.Text(), nullable=True))
    _add_col_safe("users", sa.Column("customer_preferences", sa.Text(), nullable=True))
    _add_col_safe("users", sa.Column("commercial_terms", sa.Text(), nullable=True))
    _add_col_safe("users", sa.Column("internal_notes", sa.Text(), nullable=True))
    _add_col_safe("users", sa.Column("account_manager_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True))
    _add_col_safe("users", sa.Column("customer_status", sa.String(length=32), nullable=False, server_default="active"))

    _create_idx_safe("ix_users_tenant_company", "users", ["tenant_id", "company_name"])
    _create_idx_safe("ix_users_tenant_customer_status", "users", ["tenant_id", "role", "customer_status"])


def downgrade() -> None:
    for idx in ("ix_users_tenant_customer_status", "ix_users_tenant_company"):
        try:
            op.drop_index(idx, table_name="users")
        except Exception:
            pass
    for col in (
        "customer_status",
        "account_manager_id",
        "internal_notes",
        "commercial_terms",
        "customer_preferences",
        "business_requirements",
        "billing_info",
        "address",
        "country",
        "state",
        "city",
        "industry",
        "business_type",
        "company_name",
    ):
        try:
            op.drop_column("users", col)
        except Exception:
            pass
