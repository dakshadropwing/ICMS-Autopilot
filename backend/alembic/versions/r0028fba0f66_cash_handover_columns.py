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
    op.execute(
        """
        ALTER TABLE cash_transactions ADD COLUMN IF NOT EXISTS is_handed_over BOOLEAN NOT NULL DEFAULT FALSE;
        ALTER TABLE cash_transactions ADD COLUMN IF NOT EXISTS handed_over_at TIMESTAMP WITHOUT TIME ZONE;
        ALTER TABLE cash_transactions ADD COLUMN IF NOT EXISTS handed_over_to_id INTEGER REFERENCES users(id);
        CREATE INDEX IF NOT EXISTS ix_cash_transactions_is_handed_over ON cash_transactions (is_handed_over);
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DROP INDEX IF EXISTS ix_cash_transactions_is_handed_over;
        ALTER TABLE cash_transactions DROP COLUMN IF EXISTS handed_over_to_id;
        ALTER TABLE cash_transactions DROP COLUMN IF EXISTS handed_over_at;
        ALTER TABLE cash_transactions DROP COLUMN IF EXISTS is_handed_over;
        """
    )
