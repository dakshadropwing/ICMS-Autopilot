"""widen users.mfa_secret for encrypted storage, add mfa_backup_codes

Revision ID: w0033abc00003
Revises: v0032abc00002
Create Date: 2026-09-06 00:00:00.000000

"""
from alembic import op
import sqlalchemy as sa


revision = 'w0033abc00003'
down_revision = 'v0032abc00002'
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        # SQLite has dynamic typing; VARCHAR(64) and VARCHAR(255) are identical TEXT.
        # Avoid batch_alter_table on users to prevent SQLite circular dependency error.
        inspector = sa.inspect(bind)
        tables = inspector.get_table_names()
        if "mfa_backup_codes" not in tables:
            op.create_table(
                "mfa_backup_codes",
                sa.Column("id", sa.Integer(), primary_key=True),
                sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
                sa.Column("code_hash", sa.String(length=64), nullable=False),
                sa.Column("used_at", sa.DateTime(), nullable=True),
                sa.Column("created_at", sa.DateTime(), nullable=True),
            )
            op.create_index("ix_mfa_backup_codes_user_id", "mfa_backup_codes", ["user_id"])
            op.create_index("ix_mfa_backup_codes_code_hash", "mfa_backup_codes", ["code_hash"])
    else:
        op.execute(
            """
            -- Fernet-encrypted TOTP secrets are much longer than the raw base32
            -- secret the column was sized for; existing plaintext secrets (if
            -- any) are re-encrypted by a one-off admin action, not this migration.
            ALTER TABLE users ALTER COLUMN mfa_secret TYPE VARCHAR(255);

            CREATE TABLE IF NOT EXISTS mfa_backup_codes (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id),
                code_hash VARCHAR(64) NOT NULL,
                used_at TIMESTAMP,
                created_at TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS ix_mfa_backup_codes_user_id ON mfa_backup_codes(user_id);
            CREATE INDEX IF NOT EXISTS ix_mfa_backup_codes_code_hash ON mfa_backup_codes(code_hash);
            """
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "sqlite":
        op.drop_index("ix_mfa_backup_codes_code_hash", table_name="mfa_backup_codes")
        op.drop_index("ix_mfa_backup_codes_user_id", table_name="mfa_backup_codes")
        op.drop_table("mfa_backup_codes")
        with op.batch_alter_table("users") as batch_op:
            batch_op.alter_column("mfa_secret", type_=sa.String(length=64))
    else:
        op.execute(
            """
            DROP TABLE IF EXISTS mfa_backup_codes;
            ALTER TABLE users ALTER COLUMN mfa_secret TYPE VARCHAR(64);
            """
        )
