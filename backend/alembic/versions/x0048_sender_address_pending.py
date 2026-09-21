"""Add sender_address_pending to shipments

Revision ID: x0048_sender_addr_pending
Revises: x0047_receiver_addr_pending
Create Date: 2026-09-20 00:00:00.000000

Mirrors x0047's receiver_address_pending on the sender side: a customer
can now book with an incomplete pickup address (name/address/city
defaulted to placeholder text), flagged pending, for ops to complete
later via PATCH /api/shipments/{id}/sender-address.
"""
from alembic import op
import sqlalchemy as sa


revision = 'x0048_sender_addr_pending'
down_revision = 'x0047_receiver_addr_pending'
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    cols = [c['name'] for c in insp.get_columns('shipments')]
    if 'sender_address_pending' not in cols:
        op.add_column(
            'shipments',
            sa.Column('sender_address_pending', sa.Boolean(), nullable=True, server_default=sa.false()),
        )
        op.create_index(
            'ix_shipments_sender_address_pending',
            'shipments',
            ['sender_address_pending'],
        )


def downgrade() -> None:
    op.drop_index('ix_shipments_sender_address_pending', table_name='shipments')
    op.drop_column('shipments', 'sender_address_pending')
