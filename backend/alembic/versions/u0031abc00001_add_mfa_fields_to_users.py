"""add mfa_secret and mfa_enabled to users table

Revision ID: u0031abc00001
Revises: t0030fba0f68
Create Date: 2026-09-06 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'u0031abc00001'
down_revision = 't0030fba0f68'
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        inspector = sa.inspect(bind)
        cols = [c["name"] for c in inspector.get_columns("users")]
        if "mfa_secret" not in cols:
            op.execute("ALTER TABLE users ADD COLUMN mfa_secret VARCHAR(64)")
        if "mfa_enabled" not in cols:
            op.execute("ALTER TABLE users ADD COLUMN mfa_enabled BOOLEAN NOT NULL DEFAULT 0")
    else:
        op.execute(
            """
            ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_secret VARCHAR(64);
            ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE;
            """
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        with op.batch_alter_table("users") as batch_op:
            batch_op.drop_column("mfa_enabled")
            batch_op.drop_column("mfa_secret")
    else:
        op.execute(
            """
            ALTER TABLE users DROP COLUMN IF EXISTS mfa_enabled;
            ALTER TABLE users DROP COLUMN IF EXISTS mfa_secret;
            """
        )
