"""White-label SaaS upgrades: usage metering, domain verified_at, tenant webhook_url.

Revision ID: 0005
Revises: 0004
Create Date: 2026-09-15
"""
from alembic import op
import sqlalchemy as sa

revision = "0005_white_label_saas"
down_revision = "0004_platform_feature_catalog"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # tenant_usage table for quota metering
    op.create_table(
        "tenant_usage",
        sa.Column("id", sa.Integer, primary_key=True, index=True),
        sa.Column("tenant_id", sa.Integer, sa.ForeignKey("tenants.id"), nullable=False, index=True),
        sa.Column("month_key", sa.String(7), nullable=False, index=True),
        sa.Column("metric", sa.String(50), nullable=False, index=True),
        sa.Column("count", sa.Integer, default=0, nullable=False),
        sa.Column("updated_at", sa.DateTime, nullable=True),
        sa.UniqueConstraint("tenant_id", "month_key", "metric", name="uq_tenant_usage_month_metric"),
    )

    # Tenant: outbound webhook URL for lifecycle events
    op.add_column("tenants", sa.Column("webhook_url", sa.String, nullable=True))

    # TenantDomain: timestamp of verification
    op.add_column("tenant_domains", sa.Column("verified_at", sa.DateTime, nullable=True))


def downgrade() -> None:
    op.drop_column("tenant_domains", "verified_at")
    op.drop_column("tenants", "webhook_url")
    op.drop_table("tenant_usage")
