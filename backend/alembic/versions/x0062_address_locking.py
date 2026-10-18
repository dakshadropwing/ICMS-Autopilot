"""Add sender_address_locked and receiver_address_locked to shipments

Revision ID: x0062_address_locking
Revises: x0061_carrier_service_routing
Create Date: 2026-10-14 11:55:00.000000
"""
from alembic import op
import sqlalchemy as sa


revision = 'x0062_address_locking'
down_revision = 'x0061_carrier_service_routing'
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    cols = [c['name'] for c in inspector.get_columns('shipments')]

    if 'sender_address_locked' not in cols:
        op.add_column(
            'shipments',
            sa.Column('sender_address_locked', sa.Boolean(), nullable=True, server_default=sa.false()),
        )
        op.create_index(
            'ix_shipments_sender_address_locked',
            'shipments',
            ['sender_address_locked'],
        )

    if 'receiver_address_locked' not in cols:
        op.add_column(
            'shipments',
            sa.Column('receiver_address_locked', sa.Boolean(), nullable=True, server_default=sa.false()),
        )
        op.create_index(
            'ix_shipments_receiver_address_locked',
            'shipments',
            ['receiver_address_locked'],
        )


def downgrade() -> None:
    op.drop_index('ix_shipments_receiver_address_locked', table_name='shipments')
    op.drop_column('shipments', 'receiver_address_locked')
    op.drop_index('ix_shipments_sender_address_locked', table_name='shipments')
    op.drop_column('shipments', 'sender_address_locked')
