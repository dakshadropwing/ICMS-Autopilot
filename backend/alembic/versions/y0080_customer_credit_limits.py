"""Add customer credit facility columns to users.

Revision ID: y0080_customer_credit_limits
Revises: y0079_manifest_hub_uniqueness
"""
from alembic import op
import sqlalchemy as sa

revision = "y0080_customer_credit_limits"
down_revision = "y0079_manifest_hub_uniqueness"
branch_labels = None
depends_on = None


def upgrade():
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    cols = [c["name"] for c in inspector.get_columns("users")]

    if "credit_limit" not in cols:
        op.add_column("users", sa.Column("credit_limit", sa.Float(), nullable=False, server_default="0.0"))
    if "credit_used" not in cols:
        op.add_column("users", sa.Column("credit_used", sa.Float(), nullable=False, server_default="0.0"))
    if "credit_expiry" not in cols:
        op.add_column("users", sa.Column("credit_expiry", sa.DateTime(), nullable=True))
    if "is_credit_approved" not in cols:
        op.add_column("users", sa.Column("is_credit_approved", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade():
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    cols = [c["name"] for c in inspector.get_columns("users")]

    if "is_credit_approved" in cols:
        op.drop_column("users", "is_credit_approved")
    if "credit_expiry" in cols:
        op.drop_column("users", "credit_expiry")
    if "credit_used" in cols:
        op.drop_column("users", "credit_used")
    if "credit_limit" in cols:
        op.drop_column("users", "credit_limit")
