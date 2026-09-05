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
    op.execute(
        """
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS booked_chargeable_weight FLOAT;
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS measured_actual_weight FLOAT;
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS measured_chargeable_weight FLOAT;
        ALTER TABLE shipments ADD COLUMN IF NOT EXISTS measured_at TIMESTAMP WITHOUT TIME ZONE;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        ALTER TABLE shipments DROP COLUMN IF EXISTS measured_at;
        ALTER TABLE shipments DROP COLUMN IF EXISTS measured_chargeable_weight;
        ALTER TABLE shipments DROP COLUMN IF EXISTS measured_actual_weight;
        ALTER TABLE shipments DROP COLUMN IF EXISTS booked_chargeable_weight;
        """
    )

