"""Add configurable pricing parameters to partner_rate_slabs

Revision ID: x0038_slab_params
Revises: x0037_blog_posts
Create Date: 2026-09-12 18:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'x0038_slab_params'
down_revision = 'x0037_blog_posts'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Add configurable parameter columns to partner_rate_slabs
    op.add_column('partner_rate_slabs', sa.Column('base_rate', sa.Float(), nullable=True))
    op.add_column('partner_rate_slabs', sa.Column('base_weight_kg', sa.Float(), nullable=True))
    op.add_column('partner_rate_slabs', sa.Column('increment_step_kg', sa.Float(), nullable=True, server_default='1.0'))
    op.add_column('partner_rate_slabs', sa.Column('min_charge', sa.Float(), nullable=True))
    op.add_column('partner_rate_slabs', sa.Column('min_weight_kg', sa.Float(), nullable=True))


def downgrade() -> None:
    op.drop_column('partner_rate_slabs', 'min_weight_kg')
    op.drop_column('partner_rate_slabs', 'min_charge')
    op.drop_column('partner_rate_slabs', 'increment_step_kg')
    op.drop_column('partner_rate_slabs', 'base_weight_kg')
    op.drop_column('partner_rate_slabs', 'base_rate')
