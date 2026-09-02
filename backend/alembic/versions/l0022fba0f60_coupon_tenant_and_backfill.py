"""Add coupons.tenant_id and backfill NULL tenant_ids to the default tenant

Revision ID: l0022fba0f60
Revises: k0021fba0f59
Create Date: 2026-09-02 16:00:00.000000

Completes the multi-tenant rollout for the customer app:

- Adds the `tenant_id` column to `coupons` (the API already filters by it, but
  the model/table never got the column, so every coupon endpoint 500'd).
- Ensures a default tenant (id=1) row exists.
- Backfills NULL `tenant_id` on coupons / shipments / users to the default
  tenant so pre-multi-tenant rows remain visible to the default tenant's staff
  after the tenant-scoped queries go live.

Idempotent and safe to re-run.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'l0022fba0f60'
down_revision: Union[str, None] = 'k0021fba0f59'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

DEFAULT_TENANT_ID = 1


def upgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)
    tables = set(insp.get_table_names())

    # 1) Add coupons.tenant_id if missing.
    if 'coupons' in tables:
        cols = {c['name'] for c in insp.get_columns('coupons')}
        if 'tenant_id' not in cols:
            op.add_column('coupons', sa.Column('tenant_id', sa.Integer(), nullable=True))
            op.create_index('ix_coupons_tenant_id', 'coupons', ['tenant_id'])

    # 2) Ensure a default tenant row exists (so scoped queries and FKs resolve).
    if 'tenants' in tables:
        exists = conn.execute(
            sa.text("SELECT 1 FROM tenants WHERE id = :tid"),
            {"tid": DEFAULT_TENANT_ID},
        ).first()
        if not exists:
            conn.execute(
                sa.text(
                    "INSERT INTO tenants (id, company_name, slug, status, is_active) "
                    "VALUES (:tid, 'UniEx', 'uniex', 'active', true)"
                ),
                {"tid": DEFAULT_TENANT_ID},
            )

    # 3) Backfill NULL tenant_id on the tables the customer app + staff read.
    for table in ('coupons', 'shipments', 'users'):
        if table not in tables:
            continue
        cols = {c['name'] for c in insp.get_columns(table)}
        if 'tenant_id' not in cols:
            continue
        conn.execute(
            sa.text(f"UPDATE {table} SET tenant_id = :tid WHERE tenant_id IS NULL"),
            {"tid": DEFAULT_TENANT_ID},
        )


def downgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)
    tables = set(insp.get_table_names())
    if 'coupons' in tables:
        cols = {c['name'] for c in insp.get_columns('coupons')}
        if 'tenant_id' in cols:
            try:
                op.drop_index('ix_coupons_tenant_id', table_name='coupons')
            except Exception:
                pass
            with op.batch_alter_table('coupons') as batch:
                batch.drop_column('tenant_id')
