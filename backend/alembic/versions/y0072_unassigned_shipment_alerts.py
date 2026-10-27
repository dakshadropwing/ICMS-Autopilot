"""Unassigned-shipment alerts table and notifications.action_url.

Rollback: `alembic downgrade y0071_manifest_hub_uniqueness` drops the alerts table and the
notifications.action_url column. Alert history and notification links are lost; the
notifications themselves remain.
"""
from alembic import op
import sqlalchemy as sa

revision = "y0072_unassigned_shipment_alerts"
down_revision = "y0071_manifest_hub_uniqueness"
branch_labels = None
depends_on = None


def upgrade():
    conn = op.get_bind()
    insp = sa.inspect(conn)
    if "action_url" not in [c["name"] for c in insp.get_columns("notifications")]:
        op.add_column("notifications", sa.Column("action_url", sa.String(), nullable=True))
    if "unassigned_shipment_alerts" not in insp.get_table_names():
        op.create_table(
            "unassigned_shipment_alerts",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
            sa.Column("shipment_id", sa.Integer(), sa.ForeignKey("shipments.id", ondelete="CASCADE"), nullable=False),
            sa.Column("status", sa.String(20), nullable=False, server_default="open"),
            sa.Column("awb", sa.String(), nullable=True),
            sa.Column("shipment_status", sa.String(), nullable=True),
            sa.Column("reason", sa.String(), nullable=True),
            sa.Column("action_url", sa.String(), nullable=True),
            sa.Column("source", sa.String(50), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.text("CURRENT_TIMESTAMP")),
            sa.Column("resolved_at", sa.DateTime(), nullable=True),
            sa.Column("resolution", sa.String(50), nullable=True),
            sa.Column("delivery_status", sa.String(20), nullable=False, server_default="pending"),
            sa.Column("delivery_attempts", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("last_attempt_at", sa.DateTime(), nullable=True),
            sa.Column("next_attempt_at", sa.DateTime(), nullable=True),
            sa.Column("last_error", sa.Text(), nullable=True),
            sa.Column("notified_user_ids", sa.Text(), nullable=True),
        )
        op.create_index("ix_unassigned_shipment_alerts_id", "unassigned_shipment_alerts", ["id"])
        op.create_index("ix_unassigned_shipment_alerts_tenant_id", "unassigned_shipment_alerts", ["tenant_id"])
        op.create_index("ix_unassigned_shipment_alerts_shipment_id", "unassigned_shipment_alerts", ["shipment_id"])
        op.create_index("ix_unassigned_alert_delivery", "unassigned_shipment_alerts", ["delivery_status", "next_attempt_at"])
        op.create_index(
            "uq_unassigned_alert_open_shipment", "unassigned_shipment_alerts", ["shipment_id"], unique=True,
            sqlite_where=sa.text("status = 'open'"), postgresql_where=sa.text("status = 'open'"),
        )


def downgrade():
    conn = op.get_bind()
    insp = sa.inspect(conn)
    if "unassigned_shipment_alerts" in insp.get_table_names():
        op.drop_table("unassigned_shipment_alerts")
    if "action_url" in [c["name"] for c in insp.get_columns("notifications")]:
        with op.batch_alter_table("notifications") as batch:
            batch.drop_column("action_url")
