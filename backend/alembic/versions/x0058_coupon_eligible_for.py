"""Add eligible_for column to coupons table

Revision ID: x0058_coupon_eligible_for
Revises: x0057_manifests_table
Create Date: 2026-10-10 12:00:00.000000

Adds a nullable ``eligible_for`` string column to ``coupons``.  Stores a
comma-separated list of customer categories (e.g. ``"student,new_customer"``).
A NULL or empty value means the coupon is available to all customers.
"""
import sqlalchemy as sa
from alembic import op

revision = 'x0058_coupon_eligible_for'
down_revision = 'x0057_manifests_table'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('coupons', sa.Column('eligible_for', sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column('coupons', 'eligible_for')
