"""Per-tenant maintenance windows (tenant_maintenance).

The global singleton `maintenance_state` is unchanged and still overrides everything.

Rollback: `alembic downgrade y0072_unassigned_shipment_alerts` drops tenant_maintenance. Any
per-tenant maintenance windows are lost (tenants simply stop being in maintenance); the global
flag and all other data are untouched.
"""
from alembic import op
import sqlalchemy as sa

revision = "y0073_tenant_maintenance"
down_revision = "y0072_unassigned_shipment_alerts"
branch_labels = None
depends_on = None


def upgrade():
    conn = op.get_bind()
    if "tenant_maintenance" in sa.inspect(conn).get_table_names():
        return
    op.create_table(
        "tenant_maintenance",
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("message", sa.Text(), nullable=True),
        sa.Column("expires_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
        sa.Column("updated_by", sa.String(), nullable=True),
    )


def downgrade():
    conn = op.get_bind()
    if "tenant_maintenance" in sa.inspect(conn).get_table_names():
        op.drop_table("tenant_maintenance")
