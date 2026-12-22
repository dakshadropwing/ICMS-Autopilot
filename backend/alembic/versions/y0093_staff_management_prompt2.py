"""Add Staff Management employment, organisational, archival, and activity fields to users.

Revision ID: y0093_staff_management_prompt2
Revises: y0092_incentives_wallet_budgets_prompt6
Create Date: 2026-12-22 14:05:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "y0093_staff_management_prompt2"
down_revision: Union[str, None] = "y0092_incentives_wallet_budgets_prompt6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _add_col_if_missing(inspector, table_name: str, col: sa.Column) -> None:
    cols = {c["name"] for c in inspector.get_columns(table_name)}
    if col.name not in cols:
        op.add_column(table_name, col)


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "users" not in set(inspector.get_table_names()):
        return

    for col in [
        sa.Column("employee_code", sa.String(length=50), nullable=True),
        sa.Column("department", sa.String(length=80), nullable=True),
        sa.Column("designation", sa.String(length=100), nullable=True),
        sa.Column("employment_type", sa.String(length=40), nullable=True),
        sa.Column("employment_status", sa.String(length=32), nullable=True),
        sa.Column("joining_date", sa.DateTime(), nullable=True),
        sa.Column("reporting_manager_id", sa.Integer(), nullable=True),
        sa.Column("profile_image_url", sa.String(length=500), nullable=True),
        sa.Column("identification_ref", sa.String(length=120), nullable=True),
        sa.Column("archived_at", sa.DateTime(), nullable=True),
        sa.Column("suspended_reason", sa.String(length=500), nullable=True),
        sa.Column("last_active_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    ]:
        _add_col_if_missing(inspector, "users", col)


def downgrade() -> None:
    pass
