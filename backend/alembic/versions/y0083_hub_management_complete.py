"""Complete Hub Management schema extensions:
- Extend hubs with hub_type, manager_id, merged_into_hub_id, merged_at, and (tenant_id, code) uniqueness
- Create hub_merge_logs, hub_bags, hub_inventory_records, hub_inventory_scans,
  hub_handovers, hub_handover_items, hub_dispatch_halls, hub_dispatch_lanes, hub_staff_shifts

Revision ID: y0083_hub_management_complete
Revises: y0082_blog_tenant_slug_contract
Create Date: 2026-12-14 23:55:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "y0083_hub_management_complete"
down_revision: Union[str, Sequence[str], None] = "y0082_blog_tenant_slug_contract"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_table(inspector, name: str) -> bool:
    return name in set(inspector.get_table_names())


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if _has_table(inspector, "hubs"):
        cols = {c["name"] for c in inspector.get_columns("hubs")}
        with op.batch_alter_table("hubs") as batch_op:
            if "hub_type" not in cols:
                batch_op.add_column(sa.Column("hub_type", sa.String(length=30), nullable=False, server_default="spoke"))
            if "manager_id" not in cols:
                batch_op.add_column(sa.Column("manager_id", sa.Integer(), nullable=True))
            if "merged_into_hub_id" not in cols:
                batch_op.add_column(sa.Column("merged_into_hub_id", sa.Integer(), nullable=True))
            if "merged_at" not in cols:
                batch_op.add_column(sa.Column("merged_at", sa.DateTime(), nullable=True))

        # Normalize blank hub codes to NULL so partial uniqueness applies cleanly.
        if not op.get_context().as_sql:
            bind.execute(sa.text("UPDATE hubs SET code = NULL WHERE TRIM(COALESCE(code, '')) = ''"))
            dups = bind.execute(
                sa.text(
                    "SELECT tenant_id, code FROM hubs WHERE code IS NOT NULL "
                    "GROUP BY tenant_id, code HAVING COUNT(*) > 1 LIMIT 1"
                )
            ).fetchall()
            if dups:
                raise RuntimeError(
                    "Duplicate (tenant_id, code) rows exist in hubs; resolve duplicates before upgrading."
                )

        existing_indexes = {idx["name"] for idx in inspector.get_indexes("hubs")}
        if "ix_hubs_manager_id" not in existing_indexes:
            op.create_index("ix_hubs_manager_id", "hubs", ["manager_id"], unique=False)
        if "ix_hubs_merged_into" not in existing_indexes:
            op.create_index("ix_hubs_merged_into", "hubs", ["merged_into_hub_id"], unique=False)
        if "uq_hubs_tenant_code" not in existing_indexes:
            op.create_index(
                "uq_hubs_tenant_code",
                "hubs",
                ["tenant_id", "code"],
                unique=True,
                postgresql_where=sa.text("code IS NOT NULL"),
                sqlite_where=sa.text("code IS NOT NULL"),
            )

    if not _has_table(inspector, "hub_merge_logs"):
        op.create_table(
            "hub_merge_logs",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
            sa.Column("source_hub_id", sa.Integer(), sa.ForeignKey("hubs.id"), nullable=False),
            sa.Column("target_hub_id", sa.Integer(), sa.ForeignKey("hubs.id"), nullable=False),
            sa.Column("merged_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("reason", sa.Text(), nullable=True),
            sa.Column("transfer_open_shipments", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("transfer_staff", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("merge_pincodes", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("summary_json", sa.Text(), nullable=False),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_hub_merge_logs_tenant_source", "hub_merge_logs", ["tenant_id", "source_hub_id"])
        op.create_index("ix_hub_merge_logs_tenant_target", "hub_merge_logs", ["tenant_id", "target_hub_id"])

    if not _has_table(inspector, "hub_bags"):
        op.create_table(
            "hub_bags",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
            sa.Column("hub_id", sa.Integer(), sa.ForeignKey("hubs.id"), nullable=False),
            sa.Column("bag_tag", sa.String(length=80), nullable=False),
            sa.Column("destination_hub_id", sa.Integer(), sa.ForeignKey("hubs.id"), nullable=True),
            sa.Column("destination_hub_code", sa.String(length=40), nullable=False),
            sa.Column("cage_id", sa.String(length=60), nullable=True),
            sa.Column("seal_number", sa.String(length=80), nullable=True),
            sa.Column("status", sa.String(length=30), nullable=False, server_default="sealed"),
            sa.Column("total_shipments", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("expected_weight_kg", sa.Float(), nullable=False, server_default="0"),
            sa.Column("scale_weight_kg", sa.Float(), nullable=False, server_default="0"),
            sa.Column("discrepancy_pct", sa.Float(), nullable=False, server_default="0"),
            sa.Column("weight_discrepancy_flag", sa.Boolean(), nullable=False, server_default=sa.text("0")),
            sa.Column("created_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("sealed_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            sa.UniqueConstraint("tenant_id", "bag_tag", name="uq_hub_bags_tenant_tag"),
        )
        op.create_index("ix_hub_bags_hub_status", "hub_bags", ["hub_id", "status"])

    if not _has_table(inspector, "hub_inventory_records"):
        op.create_table(
            "hub_inventory_records",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
            sa.Column("hub_id", sa.Integer(), sa.ForeignKey("hubs.id"), nullable=False),
            sa.Column("shipment_id", sa.Integer(), sa.ForeignKey("shipments.id", ondelete="CASCADE"), nullable=False),
            sa.Column("custody_state", sa.String(length=40), nullable=False, server_default="in_hub"),
            sa.Column("bin_location", sa.String(length=60), nullable=True),
            sa.Column("bay_code", sa.String(length=60), nullable=True),
            sa.Column("bag_id", sa.Integer(), sa.ForeignKey("hub_bags.id", ondelete="SET NULL"), nullable=True),
            sa.Column("condition_status", sa.String(length=30), nullable=False, server_default="good"),
            sa.Column("condition_notes", sa.Text(), nullable=True),
            sa.Column("arrived_at", sa.DateTime(), nullable=False),
            sa.Column("last_scanned_at", sa.DateTime(), nullable=False),
            sa.Column("last_scanned_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            sa.UniqueConstraint("shipment_id", name="uq_hub_inventory_shipment"),
        )
        op.create_index("ix_hub_inv_tenant_hub_state", "hub_inventory_records", ["tenant_id", "hub_id", "custody_state"])

    if not _has_table(inspector, "hub_inventory_scans"):
        op.create_table(
            "hub_inventory_scans",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
            sa.Column("hub_id", sa.Integer(), sa.ForeignKey("hubs.id"), nullable=False),
            sa.Column("shipment_id", sa.Integer(), sa.ForeignKey("shipments.id", ondelete="CASCADE"), nullable=False),
            sa.Column("scan_type", sa.String(length=40), nullable=False),
            sa.Column("bin_location", sa.String(length=60), nullable=True),
            sa.Column("scanner_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("scanned_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_hub_inv_scans_hub_time", "hub_inventory_scans", ["hub_id", "scanned_at"])

    if not _has_table(inspector, "hub_handovers"):
        op.create_table(
            "hub_handovers",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
            sa.Column("handover_no", sa.String(length=80), nullable=False),
            sa.Column("handover_type", sa.String(length=30), nullable=False, server_default="inter_hub"),
            sa.Column("from_hub_id", sa.Integer(), sa.ForeignKey("hubs.id"), nullable=False),
            sa.Column("to_hub_id", sa.Integer(), sa.ForeignKey("hubs.id"), nullable=True),
            sa.Column("manifest_id", sa.Integer(), sa.ForeignKey("manifests.id", ondelete="SET NULL"), nullable=True),
            sa.Column("vehicle_no", sa.String(length=60), nullable=True),
            sa.Column("driver_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("seal_number", sa.String(length=80), nullable=True),
            sa.Column("status", sa.String(length=30), nullable=False, server_default="in_transit"),
            sa.Column("total_shipments", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("received_shipments", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("discrepancy_notes", sa.Text(), nullable=True),
            sa.Column("created_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("acknowledged_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("dispatched_at", sa.DateTime(), nullable=True),
            sa.Column("arrived_at", sa.DateTime(), nullable=True),
            sa.Column("acknowledged_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            sa.UniqueConstraint("tenant_id", "handover_no", name="uq_hub_handovers_tenant_no"),
        )
        op.create_index("ix_hub_handovers_from_status", "hub_handovers", ["from_hub_id", "status"])
        op.create_index("ix_hub_handovers_to_status", "hub_handovers", ["to_hub_id", "status"])

    if not _has_table(inspector, "hub_handover_items"):
        op.create_table(
            "hub_handover_items",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("handover_id", sa.Integer(), sa.ForeignKey("hub_handovers.id", ondelete="CASCADE"), nullable=False),
            sa.Column("shipment_id", sa.Integer(), sa.ForeignKey("shipments.id", ondelete="CASCADE"), nullable=False),
            sa.Column("awb_number", sa.String(length=100), nullable=False),
            sa.Column("bag_id", sa.Integer(), sa.ForeignKey("hub_bags.id", ondelete="SET NULL"), nullable=True),
            sa.Column("status", sa.String(length=30), nullable=False, server_default="pending"),
            sa.Column("expected_weight_kg", sa.Float(), nullable=True),
            sa.Column("received_weight_kg", sa.Float(), nullable=True),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("scanned_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("scanned_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_hub_handover_items_handover", "hub_handover_items", ["handover_id"])
        op.create_index("ix_hub_handover_items_shipment", "hub_handover_items", ["shipment_id"])

    if not _has_table(inspector, "hub_dispatch_halls"):
        op.create_table(
            "hub_dispatch_halls",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
            sa.Column("hub_id", sa.Integer(), sa.ForeignKey("hubs.id"), nullable=False),
            sa.Column("name", sa.String(length=120), nullable=False),
            sa.Column("code", sa.String(length=40), nullable=False),
            sa.Column("carrier_focus", sa.String(length=80), nullable=True),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("hub_id", "code", name="uq_hub_dispatch_halls_code"),
        )

    if not _has_table(inspector, "hub_dispatch_lanes"):
        op.create_table(
            "hub_dispatch_lanes",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
            sa.Column("hub_id", sa.Integer(), sa.ForeignKey("hubs.id"), nullable=False),
            sa.Column("hall_id", sa.Integer(), sa.ForeignKey("hub_dispatch_halls.id", ondelete="SET NULL"), nullable=True),
            sa.Column("lane_code", sa.String(length=40), nullable=False),
            sa.Column("name", sa.String(length=120), nullable=False),
            sa.Column("carrier_code", sa.String(length=60), nullable=True),
            sa.Column("destination_zone", sa.String(length=120), nullable=True),
            sa.Column("vehicle_no", sa.String(length=60), nullable=True),
            sa.Column("driver_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
            sa.Column("dock_door", sa.String(length=40), nullable=True),
            sa.Column("status", sa.String(length=30), nullable=False, server_default="open"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("1")),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.UniqueConstraint("hub_id", "lane_code", name="uq_hub_dispatch_lanes_code"),
        )

    if not _has_table(inspector, "hub_staff_shifts"):
        op.create_table(
            "hub_staff_shifts",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("tenant_id", sa.Integer(), sa.ForeignKey("tenants.id"), nullable=False),
            sa.Column("hub_id", sa.Integer(), sa.ForeignKey("hubs.id"), nullable=False),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("shift_date", sa.Date(), nullable=False),
            sa.Column("shift_name", sa.String(length=60), nullable=False),
            sa.Column("start_time", sa.String(length=20), nullable=False),
            sa.Column("end_time", sa.String(length=20), nullable=False),
            sa.Column("work_role", sa.String(length=40), nullable=True),
            sa.Column("status", sa.String(length=30), nullable=False, server_default="scheduled"),
            sa.Column("checked_in_at", sa.DateTime(), nullable=True),
            sa.Column("checked_out_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
        op.create_index("ix_hub_staff_shifts_hub_date", "hub_staff_shifts", ["hub_id", "shift_date"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    for tbl in (
        "hub_staff_shifts",
        "hub_dispatch_lanes",
        "hub_dispatch_halls",
        "hub_handover_items",
        "hub_handovers",
        "hub_inventory_scans",
        "hub_inventory_records",
        "hub_bags",
        "hub_merge_logs",
    ):
        if _has_table(inspector, tbl):
            op.drop_table(tbl)

    if _has_table(inspector, "hubs"):
        existing_indexes = {idx["name"] for idx in inspector.get_indexes("hubs")}
        for idx_name in ("uq_hubs_tenant_code", "ix_hubs_merged_into", "ix_hubs_manager_id"):
            if idx_name in existing_indexes:
                op.drop_index(idx_name, table_name="hubs")
        cols = {c["name"] for c in inspector.get_columns("hubs")}
        with op.batch_alter_table("hubs") as batch_op:
            for col in ("merged_at", "merged_into_hub_id", "manager_id", "hub_type"):
                if col in cols:
                    batch_op.drop_column(col)
