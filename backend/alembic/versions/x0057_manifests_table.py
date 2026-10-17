"""Create manifests and manifest_items tables for persistent manifest storage

Revision ID: x0057_manifests_table
Revises: x0056_pickup_notes_hub_id
Create Date: 2026-10-10 02:40:00.000000

"""
import datetime
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'x0057_manifests_table'
down_revision = 'x0056_pickup_notes_hub_id'
branch_labels = None
depends_on = None


def upgrade():
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    tables = inspector.get_table_names()

    if 'manifests' not in tables:
        op.create_table(
            'manifests',
            sa.Column('id', sa.Integer(), primary_key=True, index=True),
            sa.Column('tenant_id', sa.Integer(), sa.ForeignKey('tenants.id'), nullable=False, index=True),
            sa.Column('manifest_no', sa.String(length=100), nullable=False, index=True),
            sa.Column('carrier_code', sa.String(length=50), nullable=False, server_default='ALL'),
            sa.Column('hub_id', sa.Integer(), sa.ForeignKey('hubs.id'), nullable=True, index=True),
            sa.Column('dispatch_date', sa.DateTime(), nullable=True),
            sa.Column('total_shipments', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('total_pcs', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('total_weight', sa.Float(), nullable=False, server_default='0.0'),
            sa.Column('total_amount', sa.Float(), nullable=False, server_default='0.0'),
            sa.Column('status', sa.String(length=50), nullable=False, server_default='generated'),
            sa.Column('pdf_path', sa.String(length=500), nullable=True),
            sa.Column('pdf_url', sa.String(length=500), nullable=True),
            sa.Column('remarks', sa.Text(), nullable=True),
            sa.Column('created_by_id', sa.Integer(), sa.ForeignKey('users.id'), nullable=True),
            sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
            sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        )
        op.create_index('ix_manifests_tenant_no', 'manifests', ['tenant_id', 'manifest_no'], unique=True)
        op.create_index('ix_manifests_tenant_carrier', 'manifests', ['tenant_id', 'carrier_code'])
        op.create_index('ix_manifests_created', 'manifests', ['created_at'])

    if 'manifest_items' not in tables:
        op.create_table(
            'manifest_items',
            sa.Column('id', sa.Integer(), primary_key=True, index=True),
            sa.Column('manifest_id', sa.Integer(), sa.ForeignKey('manifests.id', ondelete='CASCADE'), nullable=False),
            sa.Column('shipment_id', sa.Integer(), sa.ForeignKey('shipments.id', ondelete='CASCADE'), nullable=False),
            sa.Column('awb_number', sa.String(length=100), nullable=False),
            sa.Column('carrier_awb', sa.String(length=100), nullable=True),
            sa.Column('consignee_name', sa.String(length=200), nullable=True),
            sa.Column('destination_country', sa.String(length=100), nullable=True),
            sa.Column('service', sa.String(length=100), nullable=True),
            sa.Column('chargeable_weight', sa.Float(), nullable=False, server_default='0.0'),
            sa.Column('actual_weight', sa.Float(), nullable=False, server_default='0.0'),
            sa.Column('amount', sa.Float(), nullable=False, server_default='0.0'),
            sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        )
        op.create_index('ix_manifest_items_manifest', 'manifest_items', ['manifest_id'])
        op.create_index('ix_manifest_items_shipment', 'manifest_items', ['shipment_id'])


def downgrade():
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    tables = inspector.get_table_names()

    if 'manifest_items' in tables:
        op.drop_table('manifest_items')
    if 'manifests' in tables:
        op.drop_table('manifests')
