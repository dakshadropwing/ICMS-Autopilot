"""Add pincode_cache table (shared India Post lookup cache)

Revision ID: x0051_pincode_cache
Revises: x0050_hubs
Create Date: 2026-09-21 00:00:00.000000

Backs app/services/pincode_service.py. Shared across all tenants/customers so
the free India Post API is queried at most once per pincode per TTL window.
"""
from alembic import op
import sqlalchemy as sa


revision = 'x0051_pincode_cache'
down_revision = 'x0050_hubs'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'pincode_cache',
        sa.Column('pincode', sa.String(), primary_key=True, index=True),
        sa.Column('state', sa.String(), nullable=True),
        sa.Column('district', sa.String(), nullable=True),
        sa.Column('post_offices', sa.JSON(), nullable=True),
        sa.Column('source', sa.String(), nullable=True, server_default='india_post'),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
    )


def downgrade() -> None:
    op.drop_table('pincode_cache')
