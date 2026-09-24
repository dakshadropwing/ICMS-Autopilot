"""Add capacity, serviceable_pincodes, and operating_hours to hubs table

Revision ID: x0051_hub_capacity
Revises: x0050_hubs
Create Date: 2026-09-21 00:00:00.000000

Adds capacity, serviceable pincodes, and operating hours metadata to the Hub entity.
"""
from alembic import op
import sqlalchemy as sa


revision = 'x0051_hub_capacity'
down_revision = '7db4423889fb'
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    hub_cols = [c['name'] for c in insp.get_columns('hubs')]

    with op.batch_alter_table('hubs') as batch_op:
        if 'serviceable_pincodes' not in hub_cols:
            batch_op.add_column(sa.Column('serviceable_pincodes', sa.Text(), nullable=True))
        if 'daily_capacity' not in hub_cols:
            batch_op.add_column(sa.Column('daily_capacity', sa.Integer(), nullable=True))
        if 'operating_hours' not in hub_cols:
            batch_op.add_column(sa.Column('operating_hours', sa.String(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('hubs') as batch_op:
        batch_op.drop_column('operating_hours')
        batch_op.drop_column('daily_capacity')
        batch_op.drop_column('serviceable_pincodes')
