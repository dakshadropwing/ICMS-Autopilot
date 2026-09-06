"""add partner min cost gate and surcharges

Revision ID: u0031fba0f69
Revises: t0030fba0f68
Create Date: 2026-09-06 13:12:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'u0031fba0f69'
down_revision = 't0030fba0f68'
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "delivery_partners" in inspector.get_table_names():
        columns = [c["name"] for c in inspector.get_columns("delivery_partners")]
        with op.batch_alter_table("delivery_partners") as batch_op:
            if "min_cost" not in columns:
                batch_op.add_column(sa.Column("min_cost", sa.Float(), server_default="0.0", nullable=True))
            if "percentage_surcharge" not in columns:
                batch_op.add_column(sa.Column("percentage_surcharge", sa.Float(), server_default="0.0", nullable=True))
            if "per_kg_surcharge" not in columns:
                batch_op.add_column(sa.Column("per_kg_surcharge", sa.Float(), server_default="0.0", nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("delivery_partners") as batch_op:
        batch_op.drop_column("per_kg_surcharge")
        batch_op.drop_column("percentage_surcharge")
        batch_op.drop_column("min_cost")
