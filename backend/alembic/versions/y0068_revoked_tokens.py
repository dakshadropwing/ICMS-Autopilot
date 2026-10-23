"""Durable JWT revocation list.

Replaces the in-memory token blacklist, which was lost on every backend
restart and not shared between instances.

Rollback: `alembic downgrade x0067_hub_dispatch_mode` drops the table.
Revoked tokens become valid again after rollback until they expire.
"""
from alembic import op
import sqlalchemy as sa

revision = "y0068_revoked_tokens"
down_revision = "x0067_hub_dispatch_mode"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "revoked_tokens",
        sa.Column("jti", sa.String(length=64), primary_key=True),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("revoked_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_revoked_tokens_user_id", "revoked_tokens", ["user_id"])
    op.create_index("ix_revoked_tokens_expires_at", "revoked_tokens", ["expires_at"])


def downgrade():
    op.drop_index("ix_revoked_tokens_expires_at", table_name="revoked_tokens")
    op.drop_index("ix_revoked_tokens_user_id", table_name="revoked_tokens")
    op.drop_table("revoked_tokens")
