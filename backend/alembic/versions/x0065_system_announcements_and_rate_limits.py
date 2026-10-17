"""add system announcements and tenant rate limit

Revision ID: x0065
Revises: x0064
Create Date: 2026-10-14 19:10:00.000000

"""
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = 'x0065_system_announcements_and_rate_limits'
down_revision = 'x0064_claims_api_keys_webhooks'
branch_labels = None
depends_on = None


def upgrade():
    # 1. System Announcements table
    op.create_table(
        'system_announcements',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('title', sa.String(length=200), nullable=False),
        sa.Column('message', sa.Text(), nullable=False),
        sa.Column('severity', sa.String(length=20), server_default='info', nullable=False),
        sa.Column('target_tenant_id', sa.Integer(), nullable=True),
        sa.Column('target_role', sa.String(length=50), nullable=True),
        sa.Column('is_active', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('is_dismissible', sa.Boolean(), server_default='true', nullable=False),
        sa.Column('link_url', sa.String(length=500), nullable=True),
        sa.Column('link_label', sa.String(length=100), nullable=True),
        sa.Column('starts_at', sa.DateTime(), nullable=False),
        sa.Column('expires_at', sa.DateTime(), nullable=True),
        sa.Column('created_by', sa.String(length=100), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_system_announcements_id'), 'system_announcements', ['id'], unique=False)
    op.create_index(op.f('ix_system_announcements_is_active'), 'system_announcements', ['is_active'], unique=False)
    op.create_index(op.f('ix_system_announcements_target_tenant_id'), 'system_announcements', ['target_tenant_id'], unique=False)

    # 2. Add rate_limit_rpm column to tenants table
    with op.batch_alter_table('tenants') as batch_op:
        batch_op.add_column(sa.Column('rate_limit_rpm', sa.Integer(), server_default='120', nullable=True))


def downgrade():
    with op.batch_alter_table('tenants') as batch_op:
        batch_op.drop_column('rate_limit_rpm')

    op.drop_index(op.f('ix_system_announcements_target_tenant_id'), table_name='system_announcements')
    op.drop_index(op.f('ix_system_announcements_is_active'), table_name='system_announcements')
    op.drop_index(op.f('ix_system_announcements_id'), table_name='system_announcements')
    op.drop_table('system_announcements')
