"""tenant integration overrides table

Revision ID: o0025fba0f63
Revises: n0024fba0f62
Create Date: 2026-09-03 00:01:00.000000
"""
from alembic import op
import sqlalchemy as sa

revision = 'o0025fba0f63'
down_revision = 'n0024fba0f62'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'tenant_integration_overrides',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('tenant_id', sa.Integer(), nullable=False),
        sa.Column('provider_code', sa.String(), nullable=False),
        sa.Column('is_enabled', sa.Boolean(), nullable=True),
        sa.Column('environment', sa.String(), nullable=True),
        sa.Column('credentials_json', sa.Text(), nullable=True),
        sa.Column('config_json', sa.Text(), nullable=True),
        sa.Column('last_tested_at', sa.DateTime(), nullable=True),
        sa.Column('last_test_success', sa.Boolean(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['tenant_id'], ['tenants.id'], ),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('tenant_id', 'provider_code', name='uq_tenant_integration'),
    )
    op.create_index(op.f('ix_tenant_integration_overrides_id'), 'tenant_integration_overrides', ['id'], unique=False)
    op.create_index(op.f('ix_tenant_integration_overrides_tenant_id'), 'tenant_integration_overrides', ['tenant_id'], unique=False)
    op.create_index(op.f('ix_tenant_integration_overrides_provider_code'), 'tenant_integration_overrides', ['provider_code'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_tenant_integration_overrides_provider_code'), table_name='tenant_integration_overrides')
    op.drop_index(op.f('ix_tenant_integration_overrides_tenant_id'), table_name='tenant_integration_overrides')
    op.drop_index(op.f('ix_tenant_integration_overrides_id'), table_name='tenant_integration_overrides')
    op.drop_table('tenant_integration_overrides')
