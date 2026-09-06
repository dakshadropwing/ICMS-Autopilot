"""add from_weight_kg lower bound and effective_to date to partner rate slabs

Revision ID: t0030fba0f68
Revises: s0029fba0f67
Create Date: 2026-09-06 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 't0030fba0f68'
down_revision = 's0029fba0f67'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        ALTER TABLE partner_rate_slabs ADD COLUMN IF NOT EXISTS from_weight_kg FLOAT NOT NULL DEFAULT 0.0;
        ALTER TABLE partner_rate_slabs ADD COLUMN IF NOT EXISTS effective_to TIMESTAMP WITHOUT TIME ZONE;

        ALTER TABLE partner_rate_slabs DROP CONSTRAINT IF EXISTS uq_partner_rate_slab;
        ALTER TABLE partner_rate_slabs
            ADD CONSTRAINT uq_partner_rate_slab
            UNIQUE (partner_code, service, category, zone, from_weight_kg, upto_weight_kg);
        """
    )


def downgrade() -> None:
    op.execute(
        """
        ALTER TABLE partner_rate_slabs DROP CONSTRAINT IF EXISTS uq_partner_rate_slab;
        ALTER TABLE partner_rate_slabs
            ADD CONSTRAINT uq_partner_rate_slab
            UNIQUE (partner_code, service, category, zone, upto_weight_kg);

        ALTER TABLE partner_rate_slabs DROP COLUMN IF EXISTS effective_to;
        ALTER TABLE partner_rate_slabs DROP COLUMN IF EXISTS from_weight_kg;
        """
    )
