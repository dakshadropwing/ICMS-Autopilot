"""Add 3PL carrier service routing and assignment fields

Revision ID: x0061_carrier_service_routing
Revises: x0060_pricing_tenant_isolation
Create Date: 2026-10-12 23:50:00.000000
"""
from alembic import op
import sqlalchemy as sa

revision = 'x0061_carrier_service_routing'
down_revision = 'x0060_pricing_tenant_isolation'
branch_labels = None
depends_on = None


def upgrade():
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    # --- pricing_configs.carrier_assignment_mode ---
    p_cols = [c['name'] for c in inspector.get_columns('pricing_configs')]
    if 'carrier_assignment_mode' not in p_cols:
        op.add_column(
            'pricing_configs',
            sa.Column('carrier_assignment_mode', sa.String(50), nullable=True, server_default='auto'),
        )

    # --- shipments routing fields ---
    s_cols = [c['name'] for c in inspector.get_columns('shipments')]
    if 'service_tier' not in s_cols:
        op.add_column('shipments', sa.Column('service_tier', sa.String(50), nullable=True))
        op.create_index('ix_shipments_service_tier', 'shipments', ['service_tier'], unique=False)

    if 'carrier_code' not in s_cols:
        op.add_column('shipments', sa.Column('carrier_code', sa.String(50), nullable=True))
        op.create_index('ix_shipments_carrier_code', 'shipments', ['carrier_code'], unique=False)

    if 'recommended_carrier_code' not in s_cols:
        op.add_column('shipments', sa.Column('recommended_carrier_code', sa.String(50), nullable=True))
        op.create_index('ix_shipments_recommended_carrier_code', 'shipments', ['recommended_carrier_code'], unique=False)

    if 'recommended_courier_name' not in s_cols:
        op.add_column('shipments', sa.Column('recommended_courier_name', sa.String(100), nullable=True))

    if 'carrier_assignment_status' not in s_cols:
        op.add_column(
            'shipments',
            sa.Column('carrier_assignment_status', sa.String(50), nullable=True, server_default='auto_assigned'),
        )
        op.create_index('ix_shipments_carrier_assignment_status', 'shipments', ['carrier_assignment_status'], unique=False)


def downgrade():
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    s_cols = [c['name'] for c in inspector.get_columns('shipments')]
    if 'carrier_assignment_status' in s_cols:
        op.drop_index('ix_shipments_carrier_assignment_status', table_name='shipments')
        op.drop_column('shipments', 'carrier_assignment_status')
    if 'recommended_courier_name' in s_cols:
        op.drop_column('shipments', 'recommended_courier_name')
    if 'recommended_carrier_code' in s_cols:
        op.drop_index('ix_shipments_recommended_carrier_code', table_name='shipments')
        op.drop_column('shipments', 'recommended_carrier_code')
    if 'carrier_code' in s_cols:
        op.drop_index('ix_shipments_carrier_code', table_name='shipments')
        op.drop_column('shipments', 'carrier_code')
    if 'service_tier' in s_cols:
        op.drop_index('ix_shipments_service_tier', table_name='shipments')
        op.drop_column('shipments', 'service_tier')

    p_cols = [c['name'] for c in inspector.get_columns('pricing_configs')]
    if 'carrier_assignment_mode' in p_cols:
        op.drop_column('pricing_configs', 'carrier_assignment_mode')
