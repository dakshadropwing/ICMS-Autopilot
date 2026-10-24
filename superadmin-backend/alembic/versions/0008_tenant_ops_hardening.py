"""Tenant operations hardening: feature hierarchy, per-tenant webhook secret/events, webhook delivery log.

Rollback: `alembic downgrade 0007_billing_invoices` drops the new columns and the delivery log.
"""
from alembic import op
import sqlalchemy as sa

revision = "0008_tenant_ops_hardening"
down_revision = "0007_billing_invoices"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("platform_features", sa.Column("parent_key", sa.String(), nullable=True))
    op.add_column("platform_features", sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"))
    op.create_index("ix_platform_features_parent_key", "platform_features", ["parent_key"])
    op.add_column("tenants", sa.Column("webhook_secret", sa.String(), nullable=True))
    op.add_column("tenants", sa.Column("webhook_events", sa.Text(), nullable=True))
    op.create_table(
        "webhook_deliveries",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
        sa.Column("event", sa.String(), nullable=False),
        sa.Column("url", sa.String(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),          # success | failed
        sa.Column("http_status", sa.Integer(), nullable=True),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("duration_ms", sa.Integer(), nullable=True),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("request_body", sa.Text(), nullable=True),
        sa.Column("response_snippet", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_webhook_deliveries_tenant_id", "webhook_deliveries", ["tenant_id"])
    op.create_index("ix_webhook_deliveries_created_at", "webhook_deliveries", ["created_at"])
    # Older tenants were seeded with the status "completed"; the only finished state is "ready".
    op.execute("UPDATE tenants SET provisioning_status = 'ready' WHERE provisioning_status = 'completed'")


def downgrade():
    op.drop_index("ix_webhook_deliveries_created_at", table_name="webhook_deliveries")
    op.drop_index("ix_webhook_deliveries_tenant_id", table_name="webhook_deliveries")
    op.drop_table("webhook_deliveries")
    op.drop_column("tenants", "webhook_events")
    op.drop_column("tenants", "webhook_secret")
    op.drop_index("ix_platform_features_parent_key", table_name="platform_features")
    op.drop_column("platform_features", "sort_order")
    op.drop_column("platform_features", "parent_key")
