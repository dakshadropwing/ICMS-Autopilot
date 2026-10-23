"""Tenant and user settings store (organisation, operations, IP allow-list, webhook, profile, notifications).

Rollback: `alembic downgrade y0069_user_sessions_and_security` drops both tables.
Saved settings are lost on rollback; the screens fall back to their defaults.
"""
from alembic import op
import sqlalchemy as sa

revision = "y0070_settings_store"
down_revision = "y0069_user_sessions_and_security"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "tenant_settings",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
        sa.Column("key", sa.String(length=64), nullable=False),
        sa.Column("value", sa.Text(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.Column("updated_by_email", sa.String(length=255), nullable=True),
        sa.UniqueConstraint("tenant_id", "key", name="uq_tenant_settings_key"),
    )
    op.create_index("ix_tenant_settings_tenant_id", "tenant_settings", ["tenant_id"])
    op.create_index("ix_tenant_settings_id", "tenant_settings", ["id"])
    op.create_table(
        "user_settings",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("key", sa.String(length=64), nullable=False),
        sa.Column("value", sa.Text(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("user_id", "key", name="uq_user_settings_key"),
    )
    op.create_index("ix_user_settings_user_id", "user_settings", ["user_id"])
    op.create_index("ix_user_settings_id", "user_settings", ["id"])


def downgrade():
    op.drop_index("ix_user_settings_id", table_name="user_settings")
    op.drop_index("ix_user_settings_user_id", table_name="user_settings")
    op.drop_table("user_settings")
    op.drop_index("ix_tenant_settings_id", table_name="tenant_settings")
    op.drop_index("ix_tenant_settings_tenant_id", table_name="tenant_settings")
    op.drop_table("tenant_settings")
