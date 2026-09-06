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
    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        inspector = sa.inspect(bind)
        columns = [c["name"] for c in inspector.get_columns("shipments")]
        with op.batch_alter_table("shipments") as batch_op:
            if "booked_chargeable_weight" not in columns:
                batch_op.add_column(sa.Column("booked_chargeable_weight", sa.Float(), nullable=True))
            if "measured_actual_weight" not in columns:
                batch_op.add_column(sa.Column("measured_actual_weight", sa.Float(), nullable=True))
            if "measured_chargeable_weight" not in columns:
                batch_op.add_column(sa.Column("measured_chargeable_weight", sa.Float(), nullable=True))
            if "measured_at" not in columns:
                batch_op.add_column(sa.Column("measured_at", sa.DateTime(), nullable=True))
    else:
        op.execute(
            """
            ALTER TABLE shipments ADD COLUMN IF NOT EXISTS booked_chargeable_weight FLOAT;
            ALTER TABLE shipments ADD COLUMN IF NOT EXISTS measured_actual_weight FLOAT;
            ALTER TABLE shipments ADD COLUMN IF NOT EXISTS measured_chargeable_weight FLOAT;
            ALTER TABLE shipments ADD COLUMN IF NOT EXISTS measured_at TIMESTAMP WITHOUT TIME ZONE;
            """
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        inspector = sa.inspect(bind)
        columns = [c["name"] for c in inspector.get_columns("shipments")]
        with op.batch_alter_table("shipments") as batch_op:
            for col in ["measured_at", "measured_chargeable_weight", "measured_actual_weight", "booked_chargeable_weight"]:
                if col in columns:
                    batch_op.drop_column(col)
    else:
        op.execute(
            """
            ALTER TABLE shipments DROP COLUMN IF EXISTS measured_at;
            ALTER TABLE shipments DROP COLUMN IF EXISTS measured_chargeable_weight;
            ALTER TABLE shipments DROP COLUMN IF EXISTS measured_actual_weight;
            ALTER TABLE shipments DROP COLUMN IF EXISTS booked_chargeable_weight;
            """
        )


