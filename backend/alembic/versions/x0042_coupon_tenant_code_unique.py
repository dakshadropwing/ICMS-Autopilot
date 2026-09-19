"""Scope coupon code uniqueness to the tenant (tenant_id, code)

Revision ID: x0042_coupon_tenant_uniq
Revises: x0041_cash_collection_uniq
Create Date: 2026-09-19 00:00:00.000000

Coupon codes were globally unique (ix_coupons_code, unique), which meant two
tenants could not use the same code and the admin create-check `(code,
tenant_id)` failed at the DB with a confusing IntegrityError. Coupons are
tenant-scoped, so uniqueness must be per tenant. This replaces the global unique
on `code` with a plain lookup index plus a composite unique on
`(tenant_id, code)`.
"""
from alembic import op


revision = 'x0042_coupon_tenant_uniq'
down_revision = 'x0041_cash_collection_uniq'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Drop the global unique index on code and replace with a non-unique lookup
    # index, then add the per-tenant composite unique.
    op.drop_index('ix_coupons_code', table_name='coupons')
    op.create_index('ix_coupons_code', 'coupons', ['code'], unique=False)
    op.create_index(
        'uq_coupons_tenant_code', 'coupons', ['tenant_id', 'code'], unique=True
    )


def downgrade() -> None:
    op.drop_index('uq_coupons_tenant_code', table_name='coupons')
    op.drop_index('ix_coupons_code', table_name='coupons')
    op.create_index('ix_coupons_code', 'coupons', ['code'], unique=True)
