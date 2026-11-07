"""Manifest numbers are unique per hub, not per tenant.

Backfills manifests.hub_id from the shipments they list (only when every item agrees on
one hub), then replaces the unique (tenant_id, manifest_no) index with a unique
(tenant_id, hub_id, manifest_no) index so the same number can exist in different hubs.

Rollback: `alembic downgrade y0078_tenant_scoped_user_emails` restores the tenant-wide unique index.
A manifest number that is now used in several hubs is renamed to "<number>-<id>" for every
copy except the oldest, so the old index can be rebuilt; no manifest or item is deleted.
Backfilled hub_id values are left in place.

Idempotent: a database where the unique (tenant_id, hub_id, manifest_no) index already exists
(the live server had it applied by hand as y0072_manifest_hub_uniqueness) passes through unchanged.
"""
from alembic import op
import sqlalchemy as sa

revision = "y0079_manifest_hub_uniqueness"
down_revision = "y0078_tenant_scoped_user_emails"
branch_labels = None
depends_on = None


def _has_index(conn, name):
    return any(i["name"] == name for i in sa.inspect(conn).get_indexes("manifests"))


def upgrade():
    conn = op.get_bind()
    conn.execute(sa.text("""
        UPDATE manifests SET hub_id = (
            SELECT MIN(s.hub_id) FROM manifest_items mi
            JOIN shipments s ON s.id = mi.shipment_id
            WHERE mi.manifest_id = manifests.id
        )
        WHERE hub_id IS NULL
          AND EXISTS (SELECT 1 FROM manifest_items mi WHERE mi.manifest_id = manifests.id)
          AND (
            SELECT COUNT(DISTINCT COALESCE(s.hub_id, -1)) FROM manifest_items mi
            JOIN shipments s ON s.id = mi.shipment_id
            WHERE mi.manifest_id = manifests.id
          ) = 1
          AND (
            SELECT MIN(s.hub_id) FROM manifest_items mi
            JOIN shipments s ON s.id = mi.shipment_id
            WHERE mi.manifest_id = manifests.id
          ) IS NOT NULL
    """))
    if _has_index(conn, "ix_manifests_tenant_no"):
        op.drop_index("ix_manifests_tenant_no", table_name="manifests")  # contract-phase: replaced in the same step by the hub-scoped unique index; verified on a copy of live data
    if not _has_index(conn, "ix_manifests_tenant_hub_no"):
        op.create_index(
            "ix_manifests_tenant_hub_no", "manifests",
            ["tenant_id", "hub_id", "manifest_no"], unique=True,
        )


def downgrade():
    conn = op.get_bind()
    rows = conn.execute(sa.text(
        "SELECT id, tenant_id, manifest_no FROM manifests ORDER BY id"
    )).fetchall()
    seen = set()
    for row in rows:
        key = (row.tenant_id, row.manifest_no)
        if key in seen:
            conn.execute(
                sa.text("UPDATE manifests SET manifest_no = :n WHERE id = :i"),
                {"n": f"{row.manifest_no}-{row.id}"[:100], "i": row.id},
            )
        else:
            seen.add(key)
    if _has_index(conn, "ix_manifests_tenant_hub_no"):
        op.drop_index("ix_manifests_tenant_hub_no", table_name="manifests")
    if not _has_index(conn, "ix_manifests_tenant_no"):
        op.create_index(
            "ix_manifests_tenant_no", "manifests", ["tenant_id", "manifest_no"], unique=True,
        )
