"""durable impersonation codes table

Revision ID: n0024fba0f62
Revises: m0023fba0f61
Create Date: 2026-09-03 00:00:00.000000
"""
from alembic import op
import sqlalchemy as sa

revision = 'n0024fba0f62'
down_revision = 'm0023fba0f61'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'impersonation_codes',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('code', sa.String(length=128), nullable=False),
        sa.Column('access_token', sa.String(), nullable=False),
        sa.Column('tenant_id', sa.Integer(), nullable=False),
        sa.Column('tenant_name', sa.String(), nullable=False),
        sa.Column('superadmin_email', sa.String(), nullable=False),
        sa.Column('audit_ref', sa.String(length=32), nullable=False),
        sa.Column('expires_at', sa.DateTime(), nullable=False),
        sa.Column('redeemed_at', sa.DateTime(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_impersonation_codes_id'), 'impersonation_codes', ['id'], unique=False)
    op.create_index(op.f('ix_impersonation_codes_code'), 'impersonation_codes', ['code'], unique=True)
    op.create_index(op.f('ix_impersonation_codes_expires_at'), 'impersonation_codes', ['expires_at'], unique=False)
    op.create_index(op.f('ix_impersonation_codes_tenant_id'), 'impersonation_codes', ['tenant_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_impersonation_codes_tenant_id'), table_name='impersonation_codes')
    op.drop_index(op.f('ix_impersonation_codes_expires_at'), table_name='impersonation_codes')
    op.drop_index(op.f('ix_impersonation_codes_code'), table_name='impersonation_codes')
    op.drop_index(op.f('ix_impersonation_codes_id'), table_name='impersonation_codes')
    op.drop_table('impersonation_codes')
