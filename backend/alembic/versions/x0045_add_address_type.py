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
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if insp.has_table('addresses'):
        cols = {c['name'] for c in insp.get_columns('addresses')}
        if 'address_type' not in cols:
            op.add_column('addresses', sa.Column('address_type', sa.String(), nullable=True, server_default='sender'))


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if insp.has_table('addresses'):
        cols = {c['name'] for c in insp.get_columns('addresses')}
        if 'address_type' in cols:
            op.drop_column('addresses', 'address_type')
