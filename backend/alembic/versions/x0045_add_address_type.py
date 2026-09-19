"""Add address_type to addresses table

Revision ID: x0045_add_address_type
Revises: x0044_coupon_redemptions
Create Date: 2026-09-19 22:15:00.000000

"""
import sqlalchemy as sa
from alembic import op


revision = 'x0045_add_address_type'
down_revision = 'x0044_coupon_redemptions'
branch_labels = None
depends_on = None


def upgrade() -> None:
    try:
        op.add_column('addresses', sa.Column('address_type', sa.String(), nullable=True, server_default='sender'))
    except Exception:
        pass


def downgrade() -> None:
    try:
        op.drop_column('addresses', 'address_type')
    except Exception:
        pass
