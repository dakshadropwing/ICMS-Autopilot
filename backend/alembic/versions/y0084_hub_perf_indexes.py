"""Add composite indexes on hot Hub Management query paths (Prompt 6).

Revision ID: y0084_hub_perf_indexes
Revises: y0083_hub_management_complete
Create Date: 2026-12-21
"""

from alembic import op

revision = "y0084_hub_perf_indexes"
down_revision = "y0083_hub_management_complete"
branch_labels = None
depends_on = None


def _create_idx(name: str, table: str, cols: list[str]) -> None:
    try:
        op.create_index(name, table, cols, unique=False)
    except Exception:
        pass


def upgrade() -> None:
    _create_idx(
        "ix_hub_inv_hub_arrived",
        "hub_inventory_records",
        ["tenant_id", "hub_id", "custody_state", "arrived_at"],
    )
    _create_idx(
        "ix_hub_inv_hub_cond",
        "hub_inventory_records",
        ["tenant_id", "hub_id", "condition_status"],
    )
    _create_idx(
        "ix_hub_inv_scans_tenant_hub_time",
        "hub_inventory_scans",
        ["tenant_id", "hub_id", "scanned_at"],
    )
    _create_idx(
        "ix_hub_ho_tenant_to_status",
        "hub_handovers",
        ["tenant_id", "to_hub_id", "status"],
    )
    _create_idx(
        "ix_hub_ho_tenant_from_status",
        "hub_handovers",
        ["tenant_id", "from_hub_id", "status"],
    )
    _create_idx(
        "ix_hub_lanes_tenant_hub_status",
        "hub_dispatch_lanes",
        ["tenant_id", "hub_id", "status"],
    )
    _create_idx(
        "ix_hub_shifts_hub_status_created",
        "hub_staff_shifts",
        ["hub_id", "status", "created_at"],
    )


def downgrade() -> None:
    for name, table in (
        ("ix_hub_shifts_hub_status_created", "hub_staff_shifts"),
        ("ix_hub_lanes_tenant_hub_status", "hub_dispatch_lanes"),
        ("ix_hub_ho_tenant_from_status", "hub_handovers"),
        ("ix_hub_ho_tenant_to_status", "hub_handovers"),
        ("ix_hub_inv_scans_tenant_hub_time", "hub_inventory_scans"),
        ("ix_hub_inv_hub_cond", "hub_inventory_records"),
        ("ix_hub_inv_hub_arrived", "hub_inventory_records"),
    ):
        try:
            op.drop_index(name, table_name=table)
        except Exception:
            pass
