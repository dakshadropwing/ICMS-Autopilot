"""add dispatch_mode to hubs table

Revision ID: x0067_hub_dispatch_mode
Revises: x0066_package_categories
Create Date: 2026-10-18 23:35:00.000000

"""
from alembic import op
import sqlalchemy as sa

revision = 'x0067_hub_dispatch_mode'
down_revision = 'x0066_package_categories'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    hub_cols = [c['name'] for c in inspector.get_columns('hubs')]

    with op.batch_alter_table('hubs') as batch_op:
        if 'dispatch_mode' not in hub_cols:
            batch_op.add_column(
                sa.Column('dispatch_mode', sa.String(length=50), server_default='automated', nullable=False)
            )


def downgrade():
    with op.batch_alter_table('hubs') as batch_op:
        batch_op.drop_column('dispatch_mode')
