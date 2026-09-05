"""add measured weight columns to shipments

Revision ID: q0027fba0f65
Revises: p0026fba0f64
"""
from alembic import op
import sqlalchemy as sa

revision = 'q0027fba0f65'
down_revision = 'p0026fba0f64'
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
