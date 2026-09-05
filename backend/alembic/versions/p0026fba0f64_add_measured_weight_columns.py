"""add measured weight columns to shipments

Revision ID: p0026fba0f64
Revises: o0025fba0f63
Create Date: 2026-09-05 12:29:00.000000
"""
from alembic import op
import sqlalchemy as sa

revision = 'p0026fba0f64'
down_revision = 'o0025fba0f63'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Add measured and booked weight columns to shipments
    op.add_column('shipments', sa.Column('booked_chargeable_weight', sa.Float(), nullable=True))
    op.add_column('shipments', sa.Column('measured_actual_weight', sa.Float(), nullable=True))
    op.add_column('shipments', sa.Column('measured_chargeable_weight', sa.Float(), nullable=True))
    op.add_column('shipments', sa.Column('measured_at', sa.DateTime(), nullable=True))


def downgrade() -> None:
    op.drop_column('shipments', 'measured_at')
    op.drop_column('shipments', 'measured_chargeable_weight')
    op.drop_column('shipments', 'measured_actual_weight')
    op.drop_column('shipments', 'booked_chargeable_weight')
