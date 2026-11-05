"""Record idempotent tenant usage events.

Revision ID: y0077_tenant_usage_and_pricing
Revises: y0076_tenant_maintenance
"""
from alembic import op
import sqlalchemy as sa

revision = "y0077_tenant_usage_and_pricing"
down_revision = "y0076_tenant_maintenance"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "tenant_usage_events",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
        sa.Column("metric", sa.String(length=50), nullable=False),
        sa.Column("event_key", sa.String(length=160), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("tenant_id", "metric", "event_key", name="uq_tenant_usage_event_key"),
    )
    op.create_index("ix_tenant_usage_events_tenant_id", "tenant_usage_events", ["tenant_id"])
    op.create_index("ix_tenant_usage_events_metric", "tenant_usage_events", ["metric"])
    op.create_index("ix_tenant_usage_events_created_at", "tenant_usage_events", ["created_at"])


def downgrade():
    op.drop_index("ix_tenant_usage_events_created_at", table_name="tenant_usage_events")
    op.drop_index("ix_tenant_usage_events_metric", table_name="tenant_usage_events")
    op.drop_index("ix_tenant_usage_events_tenant_id", table_name="tenant_usage_events")
    op.drop_table("tenant_usage_events")
