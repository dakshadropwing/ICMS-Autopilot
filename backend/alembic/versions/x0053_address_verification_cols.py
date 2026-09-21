"""Add address verification columns to addresses + shipments

Revision ID: x0053_addr_verify_cols
Revises: x0052_addr_val_cache
Create Date: 2026-09-21 00:00:02.000000

Lets a saved address that was already Google-validated (and a booked
shipment's receiver address) carry its verification verdict + fingerprint, so
reuse skips the paid Google call. All nullable; existing rows read as
UNVERIFIED (NULL) and get validated on next touch.
"""
from alembic import op
import sqlalchemy as sa


revision = 'x0053_addr_verify_cols'
down_revision = 'x0052_addr_val_cache'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('addresses', sa.Column('verification_status', sa.String(), nullable=True))
    op.add_column('addresses', sa.Column('validated_at', sa.DateTime(), nullable=True))
    op.add_column('addresses', sa.Column('address_fingerprint', sa.String(), nullable=True))
    op.create_index('ix_addresses_address_fingerprint', 'addresses', ['address_fingerprint'])

    op.add_column('shipments', sa.Column('receiver_address_verification_status', sa.String(), nullable=True))
    op.add_column('shipments', sa.Column('receiver_address_validated_at', sa.DateTime(), nullable=True))
    op.add_column('shipments', sa.Column('receiver_address_fingerprint', sa.String(), nullable=True))
    op.create_index('ix_shipments_receiver_address_fingerprint', 'shipments', ['receiver_address_fingerprint'])


def downgrade() -> None:
    op.drop_index('ix_shipments_receiver_address_fingerprint', table_name='shipments')
    op.drop_column('shipments', 'receiver_address_fingerprint')
    op.drop_column('shipments', 'receiver_address_validated_at')
    op.drop_column('shipments', 'receiver_address_verification_status')

    op.drop_index('ix_addresses_address_fingerprint', table_name='addresses')
    op.drop_column('addresses', 'address_fingerprint')
    op.drop_column('addresses', 'validated_at')
    op.drop_column('addresses', 'verification_status')
