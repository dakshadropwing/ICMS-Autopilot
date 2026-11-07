"""Upgrade/downgrade of the manifest hub-uniqueness migration on a throwaway SQLite DB."""
import glob
import importlib.util
import os

import pytest
import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations

HERE = os.path.dirname(os.path.abspath(__file__))
MIG = glob.glob(os.path.join(HERE, "..", "alembic", "versions", "*_manifest_hub_uniqueness.py"))[0]


def _load():
    spec = importlib.util.spec_from_file_location("manifest_hub_migration", MIG)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


@pytest.fixture()
def conn(tmp_path):
    engine = sa.create_engine(f"sqlite:///{tmp_path / 'mig.db'}")
    with engine.begin() as c:
        c.execute(sa.text("CREATE TABLE shipments (id INTEGER PRIMARY KEY, hub_id INTEGER)"))
        c.execute(sa.text(
            "CREATE TABLE manifests (id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, "
            "manifest_no VARCHAR(100) NOT NULL, hub_id INTEGER)"))
        c.execute(sa.text(
            "CREATE TABLE manifest_items (id INTEGER PRIMARY KEY, manifest_id INTEGER, shipment_id INTEGER)"))
        c.execute(sa.text("CREATE UNIQUE INDEX ix_manifests_tenant_no ON manifests (tenant_id, manifest_no)"))
        # 1: all items in hub 7 -> backfilled; 2: items span hubs -> left NULL; 3: no items -> NULL
        c.execute(sa.text("INSERT INTO shipments VALUES (1, 7), (2, 7), (3, 8), (4, NULL)"))
        c.execute(sa.text("INSERT INTO manifests VALUES (1, 1, 'M-1', NULL), (2, 1, 'M-2', NULL), (3, 1, 'M-3', NULL), (4, 1, 'M-4', NULL)"))
        c.execute(sa.text("INSERT INTO manifest_items VALUES (1, 1, 1), (2, 1, 2), (3, 2, 2), (4, 2, 3), (5, 4, 4)"))
    with engine.begin() as c:
        yield c


def _run(conn, fn):
    with Operations.context(MigrationContext.configure(conn)):
        fn()


def _indexes(conn):
    return {i["name"]: i for i in sa.inspect(conn).get_indexes("manifests")}


def test_upgrade_backfills_and_allows_same_number_per_hub(conn):
    mod = _load()
    _run(conn, mod.upgrade)
    hubs = dict(conn.execute(sa.text("SELECT id, hub_id FROM manifests")).fetchall())
    assert hubs == {1: 7, 2: None, 3: None, 4: None}

    idx = _indexes(conn)
    assert "ix_manifests_tenant_no" not in idx
    assert idx["ix_manifests_tenant_hub_no"]["unique"]
    assert idx["ix_manifests_tenant_hub_no"]["column_names"] == ["tenant_id", "hub_id", "manifest_no"]

    conn.execute(sa.text("INSERT INTO manifests (tenant_id, manifest_no, hub_id) VALUES (1, 'M-1', 8)"))
    with pytest.raises(sa.exc.IntegrityError):
        with conn.begin_nested():
            conn.execute(sa.text("INSERT INTO manifests (tenant_id, manifest_no, hub_id) VALUES (1, 'M-1', 7)"))


def test_downgrade_restores_tenant_unique_index_without_losing_rows(conn):
    mod = _load()
    _run(conn, mod.upgrade)
    conn.execute(sa.text("INSERT INTO manifests (id, tenant_id, manifest_no, hub_id) VALUES (9, 1, 'M-1', 8)"))
    _run(conn, mod.downgrade)

    idx = _indexes(conn)
    assert "ix_manifests_tenant_hub_no" not in idx
    assert idx["ix_manifests_tenant_no"]["unique"]
    rows = dict(conn.execute(sa.text("SELECT id, manifest_no FROM manifests")).fetchall())
    assert len(rows) == 5
    assert rows[1] == "M-1" and rows[9] == "M-1-9"
    # items are untouched
    assert conn.execute(sa.text("SELECT COUNT(*) FROM manifest_items")).scalar() == 5

    _run(conn, mod.upgrade)  # re-upgrade is clean
    assert "ix_manifests_tenant_hub_no" in _indexes(conn)
