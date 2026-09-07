"""add cash handover columns to cash_transactions

Revision ID: r0028fba0f66
Revises: q0027fba0f65
Create Date: 2026-09-05 23:20:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'r0028fba0f66'
down_revision = 'q0027fba0f65'
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        inspector = sa.inspect(bind)
        columns = [c["name"] for c in inspector.get_columns("cash_transactions")]
        with op.batch_alter_table("cash_transactions") as batch_op:
            if "is_handed_over" not in columns:
                batch_op.add_column(sa.Column("is_handed_over", sa.Boolean(), server_default=sa.text("0"), nullable=False))
            if "handed_over_at" not in columns:
                batch_op.add_column(sa.Column("handed_over_at", sa.DateTime(), nullable=True))
            if "handed_over_to_id" not in columns:
                batch_op.add_column(sa.Column("handed_over_to_id", sa.Integer(), nullable=True))
            batch_op.create_index("ix_cash_transactions_is_handed_over", ["is_handed_over"])
    else:
        op.execute(
            """
            ALTER TABLE cash_transactions ADD COLUMN IF NOT EXISTS is_handed_over BOOLEAN NOT NULL DEFAULT FALSE;
            ALTER TABLE cash_transactions ADD COLUMN IF NOT EXISTS handed_over_at TIMESTAMP WITHOUT TIME ZONE;
            ALTER TABLE cash_transactions ADD COLUMN IF NOT EXISTS handed_over_to_id INTEGER REFERENCES users(id);
            CREATE INDEX IF NOT EXISTS ix_cash_transactions_is_handed_over ON cash_transactions (is_handed_over);
            """
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        inspector = sa.inspect(bind)
        columns = [c["name"] for c in inspector.get_columns("cash_transactions")]
        with op.batch_alter_table("cash_transactions") as batch_op:
            batch_op.drop_index("ix_cash_transactions_is_handed_over", if_exists=True)
            for col in ["handed_over_to_id", "handed_over_at", "is_handed_over"]:
                if col in columns:
                    batch_op.drop_column(col)
    else:
        op.execute(
            """
            DROP INDEX IF EXISTS ix_cash_transactions_is_handed_over;
            ALTER TABLE cash_transactions DROP COLUMN IF EXISTS handed_over_to_id;
            ALTER TABLE cash_transactions DROP COLUMN IF EXISTS handed_over_at;
            ALTER TABLE cash_transactions DROP COLUMN IF EXISTS is_handed_over;
            """
        )

