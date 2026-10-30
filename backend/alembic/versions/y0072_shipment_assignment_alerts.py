"""UX-118: admin alerts for shipments with no hub and no pickup executive.

Adds the shipment_assignment_alerts table (one row per unassigned episode,
used for de-duplication, delivery retry and audit) and a nullable `link`
column on notifications so the admin bell can open the shipment directly.

Rollback: `alembic downgrade y0071_maintenance_schedule_bypass` drops the
table and the column; existing notifications are untouched.
"""
from alembic import op
import sqlalchemy as sa

revision = "y0072_shipment_assignment_alerts"
down_revision = "y0071_maintenance_schedule_bypass"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "shipment_assignment_alerts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=True),
        sa.Column("shipment_id", sa.Integer(), sa.ForeignKey("shipments.id", ondelete="CASCADE"), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("source", sa.String(), nullable=False, server_default="scan"),
        sa.Column("delivery_status", sa.String(), nullable=False, server_default="pending"),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("recipient_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("last_attempt_at", sa.DateTime(), nullable=True),
        sa.Column("notified_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column("resolved_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_shipment_assignment_alerts_id", "shipment_assignment_alerts", ["id"])
    op.create_index("ix_shipment_assignment_alerts_tenant_id", "shipment_assignment_alerts", ["tenant_id"])
    op.create_index("ix_shipment_assignment_alerts_shipment_id", "shipment_assignment_alerts", ["shipment_id"])
    op.create_index("ix_shipment_assignment_alerts_resolved_at", "shipment_assignment_alerts", ["resolved_at"])

    op.add_column("notifications", sa.Column("link", sa.String(), nullable=True))


def downgrade():
    op.drop_column("notifications", "link")
    op.drop_index("ix_shipment_assignment_alerts_resolved_at", table_name="shipment_assignment_alerts")
    op.drop_index("ix_shipment_assignment_alerts_shipment_id", table_name="shipment_assignment_alerts")
    op.drop_index("ix_shipment_assignment_alerts_tenant_id", table_name="shipment_assignment_alerts")
    op.drop_index("ix_shipment_assignment_alerts_id", table_name="shipment_assignment_alerts")
    op.drop_table("shipment_assignment_alerts")
