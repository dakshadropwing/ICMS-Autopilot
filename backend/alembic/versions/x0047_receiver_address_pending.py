"""Add receiver_address_pending to shipments

Revision ID: x0047_receiver_addr_pending
Revises: x0046_vendor_bills
Create Date: 2026-09-20 00:00:00.000000

Backs the 2-option customer booking flow: a customer can book with an
incomplete destination address (name/address/city defaulted to
placeholder text), flagged pending, for ops to complete later via
PATCH /api/shipments/{id}/receiver-address.
"""
from alembic import op
import sqlalchemy as sa


revision = 'x0047_receiver_addr_pending'
down_revision = 'x0046_vendor_bills'
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    cols = [c['name'] for c in insp.get_columns('shipments')]
    if 'receiver_address_pending' not in cols:
        op.add_column(
            'shipments',
            sa.Column('receiver_address_pending', sa.Boolean(), nullable=True, server_default=sa.false()),
        )
        op.create_index(
            'ix_shipments_receiver_address_pending',
            'shipments',
            ['receiver_address_pending'],
        )


def downgrade() -> None:
    op.drop_index('ix_shipments_receiver_address_pending', table_name='shipments')
    op.drop_column('shipments', 'receiver_address_pending')
