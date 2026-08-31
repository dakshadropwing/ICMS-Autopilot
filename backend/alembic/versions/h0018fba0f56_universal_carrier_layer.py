"""universal_carrier_layer

Revision ID: h0018fba0f56
Revises: g0017fba0f56
Create Date: 2026-08-30 21:55:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = 'h0018fba0f56'
down_revision: Union[str, Sequence[str], None] = 'g0017fba0f56'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Add carrier_awb to shipments
    op.add_column('shipments', sa.Column('carrier_awb', sa.String(), nullable=True))
    op.create_index(op.f('ix_shipments_carrier_awb'), 'shipments', ['carrier_awb'], unique=False)

    # 2. Create carrier_shipments table
    op.create_table(
        'carrier_shipments',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('shipment_id', sa.Integer(), nullable=False),
        sa.Column('carrier_code', sa.String(length=50), nullable=False),
        sa.Column('carrier_service', sa.String(length=100), nullable=True),
        sa.Column('carrier_shipment_id', sa.String(length=100), nullable=True),
        sa.Column('carrier_tracking_number', sa.String(length=100), nullable=False),
        sa.Column('idempotency_key', sa.String(length=128), nullable=False),
        sa.Column('status', sa.String(length=50), server_default='allocated', nullable=True),
        sa.Column('label_format', sa.String(length=20), server_default='pdf', nullable=True),
        sa.Column('label_data', sa.Text(), nullable=True),
        sa.Column('label_url', sa.String(length=500), nullable=True),
        sa.Column('raw_response', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['shipment_id'], ['shipments.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_carrier_shipments_id'), 'carrier_shipments', ['id'], unique=False)
    op.create_index(op.f('ix_carrier_shipments_shipment_id'), 'carrier_shipments', ['shipment_id'], unique=True)
    op.create_index(op.f('ix_carrier_shipments_carrier_code'), 'carrier_shipments', ['carrier_code'], unique=False)
    op.create_index(op.f('ix_carrier_shipments_carrier_tracking_number'), 'carrier_shipments', ['carrier_tracking_number'], unique=False)
    op.create_index(op.f('ix_carrier_shipments_idempotency_key'), 'carrier_shipments', ['idempotency_key'], unique=True)

    # 3. Create carrier_integration_configs table
    op.create_table(
        'carrier_integration_configs',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('carrier_code', sa.String(length=50), nullable=False),
        sa.Column('display_name', sa.String(length=100), nullable=False),
        sa.Column('enabled', sa.Boolean(), server_default='1', nullable=True),
        sa.Column('is_live_api_active', sa.Boolean(), server_default='0', nullable=True),
        sa.Column('environment', sa.String(length=20), server_default='production', nullable=True),
        sa.Column('credentials_json', sa.Text(), nullable=True),
        sa.Column('webhook_secret', sa.String(length=128), nullable=True),
        sa.Column('last_health_check_at', sa.DateTime(), nullable=True),
        sa.Column('health_status', sa.String(length=50), server_default='rate_card_only', nullable=True),
        sa.Column('last_error', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_carrier_integration_configs_id'), 'carrier_integration_configs', ['id'], unique=False)
    op.create_index(op.f('ix_carrier_integration_configs_carrier_code'), 'carrier_integration_configs', ['carrier_code'], unique=True)


def downgrade() -> None:
    op.drop_table('carrier_integration_configs')
    op.drop_table('carrier_shipments')
    op.drop_index(op.f('ix_shipments_carrier_awb'), table_name='shipments')
    op.drop_column('shipments', 'carrier_awb')
