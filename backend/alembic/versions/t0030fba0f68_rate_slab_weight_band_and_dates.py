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
    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        inspector = sa.inspect(bind)
        columns = [c["name"] for c in inspector.get_columns("partner_rate_slabs")]
        with op.batch_alter_table("partner_rate_slabs") as batch_op:
            if "from_weight_kg" not in columns:
                batch_op.add_column(sa.Column("from_weight_kg", sa.Float(), server_default="0.0", nullable=False))
            if "effective_to" not in columns:
                batch_op.add_column(sa.Column("effective_to", sa.DateTime(), nullable=True))
    else:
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
    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        inspector = sa.inspect(bind)
        columns = [c["name"] for c in inspector.get_columns("partner_rate_slabs")]
        with op.batch_alter_table("partner_rate_slabs") as batch_op:
            for col in ["effective_to", "from_weight_kg"]:
                if col in columns:
                    batch_op.drop_column(col)
    else:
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

