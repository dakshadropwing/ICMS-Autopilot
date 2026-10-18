"""add marketing enquiries (superadmin_leads) for the ShippySoft website

Revision ID: 0007_marketing_leads
Revises: 0006_system_announcements_and_rate_limits
Create Date: 2026-10-19 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

revision = '0007_marketing_leads'
down_revision = '0006_system_announcements_and_rate_limits'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'superadmin_leads',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('source', sa.String(length=50), nullable=False),
        sa.Column('intent', sa.String(length=20), nullable=False),
        sa.Column('full_name', sa.String(length=120), nullable=False),
        sa.Column('email', sa.String(length=200), nullable=False),
        sa.Column('company', sa.String(length=160), nullable=False),
        sa.Column('job_title', sa.String(length=120), nullable=True),
        sa.Column('website', sa.String(length=200), nullable=True),
        sa.Column('country', sa.String(length=100), nullable=False),
        sa.Column('volume_tier', sa.String(length=50), nullable=True),
        sa.Column('improvement_notes', sa.Text(), nullable=False),
        sa.Column('contact_method', sa.String(length=20), nullable=True),
        sa.Column('phone', sa.String(length=40), nullable=True),
        sa.Column('consent_given', sa.Boolean(), nullable=False),
        sa.Column('status', sa.String(length=20), server_default='new', nullable=False),
        sa.Column('is_priority', sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column('submitted_at', sa.DateTime(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_superadmin_leads_email', 'superadmin_leads', ['email'])
    op.create_index('ix_superadmin_leads_status', 'superadmin_leads', ['status'])
    op.create_index('ix_superadmin_leads_is_priority', 'superadmin_leads', ['is_priority'])
    op.create_index('ix_superadmin_leads_created_at', 'superadmin_leads', ['created_at'])


def downgrade():
    op.drop_index('ix_superadmin_leads_created_at', table_name='superadmin_leads')
    op.drop_index('ix_superadmin_leads_is_priority', table_name='superadmin_leads')
    op.drop_index('ix_superadmin_leads_status', table_name='superadmin_leads')
    op.drop_index('ix_superadmin_leads_email', table_name='superadmin_leads')
    op.drop_table('superadmin_leads')
