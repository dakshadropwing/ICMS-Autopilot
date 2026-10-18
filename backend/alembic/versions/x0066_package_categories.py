"""add package categories table

Revision ID: x0066_package_categories
Revises: x0065_announcements_rate_limits
Create Date: 2026-10-18 10:55:00.000000

"""
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = 'x0066_package_categories'
down_revision = 'x0065_system_announcements_and_rate_limits'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    if 'package_categories' not in tables:
        op.create_table(
            'package_categories',
            sa.Column('id', sa.Integer(), nullable=False),
            sa.Column('tenant_id', sa.Integer(), nullable=True),
            sa.Column('code', sa.String(length=100), nullable=False),
            sa.Column('label', sa.String(length=100), nullable=False),
            sa.Column('description', sa.String(length=255), nullable=True),
            sa.Column('is_med', sa.Boolean(), server_default='false', nullable=False),
            sa.Column('is_elec', sa.Boolean(), server_default='false', nullable=False),
            sa.Column('is_active', sa.Boolean(), server_default='true', nullable=False),
            sa.ForeignKeyConstraint(['tenant_id'], ['tenants.id'], ),
            sa.PrimaryKeyConstraint('id')
        )
        op.create_index(op.f('ix_package_categories_id'), 'package_categories', ['id'], unique=False)
        op.create_index(op.f('ix_package_categories_tenant_id'), 'package_categories', ['tenant_id'], unique=False)


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = inspector.get_table_names()

    if 'package_categories' in tables:
        op.drop_index(op.f('ix_package_categories_tenant_id'), table_name='package_categories')
        op.drop_index(op.f('ix_package_categories_id'), table_name='package_categories')
        op.drop_table('package_categories')
