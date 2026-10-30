"""Add valid_from column to coupons table

Revision ID: y0072_coupon_valid_from
Revises: y0071_maintenance_schedule_bypass
Create Date: 2026-10-30 06:50:00.000000

Adds a nullable valid_from datetime column to coupons.
"""
from alembic import op
import sqlalchemy as sa

revision = "y0072_coupon_valid_from"
down_revision = "y0071_maintenance_schedule_bypass"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("coupons", sa.Column("valid_from", sa.DateTime(), nullable=True))


def downgrade():
    op.drop_column("coupons", "valid_from")
