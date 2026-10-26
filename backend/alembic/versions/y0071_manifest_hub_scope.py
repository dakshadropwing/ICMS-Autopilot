"""Scope manifest numbers to their owning hub.

Revision ID: y0071_manifest_hub_scope
Revises: y0070_settings_store
Create Date: 2026-10-26
"""
from alembic import op
import sqlalchemy as sa

revision = 'y0071_manifest_hub_scope'
down_revision = 'y0070_settings_store'
branch_labels = None
depends_on = None

def upgrade():
    op.drop_index('ix_manifests_tenant_no', table_name='manifests')
    op.create_index('ix_manifests_tenant_hub_no', 'manifests', ['tenant_id', 'hub_id', 'manifest_no'], unique=True)

def downgrade():
    op.drop_index('ix_manifests_tenant_hub_no', table_name='manifests')
    op.create_index('ix_manifests_tenant_no', 'manifests', ['tenant_id', 'manifest_no'], unique=True)
