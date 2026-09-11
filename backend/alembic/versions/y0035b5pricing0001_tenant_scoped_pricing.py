"""B5: tenant-scoped pricing config & country rate overrides

Adds a nullable ``tenant_id`` to ``pricing_configs`` and ``country_rate_overrides``
so each tenant can override the platform-wide defaults. ``tenant_id IS NULL``
remains the shared default that every tenant falls back to (prefer-tenant-then-
global lookups in ``pricing_service``), so existing single-tenant pricing is
unchanged — the current global rows keep working untouched.

Also relaxes the global unique on ``country_rate_overrides.country_name`` to a
composite unique ``(tenant_id, country_name)`` so two tenants can each set their
own rate for the same country.

Revision ID: y0035b5pricing0001
Revises: x0034merge0001
Create Date: 2026-09-11 00:00:00.000000
"""
from alembic import op
import sqlalchemy as sa


revision = 'y0035b5pricing0001'
down_revision = 'x0034merge0001'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # --- pricing_configs.tenant_id --------------------------------------
    with op.batch_alter_table('pricing_configs') as batch:
        batch.add_column(sa.Column('tenant_id', sa.Integer(), nullable=True))
        batch.create_index('ix_pricing_configs_tenant_id', ['tenant_id'])
        batch.create_foreign_key(
            'fk_pricing_configs_tenant_id', 'tenants', ['tenant_id'], ['id']
        )

    # --- country_rate_overrides.tenant_id + composite unique ------------
    # Drop the old global unique index on country_name; uniqueness is now
    # per-tenant so the same country may recur once per tenant (+ once global).
    with op.batch_alter_table('country_rate_overrides') as batch:
        batch.add_column(sa.Column('tenant_id', sa.Integer(), nullable=True))
        batch.drop_index('ix_country_rate_overrides_country_name')
        batch.create_index('ix_country_rate_overrides_country_name', ['country_name'], unique=False)
        batch.create_index('ix_country_rate_overrides_tenant_id', ['tenant_id'])
        batch.create_foreign_key(
            'fk_country_rate_overrides_tenant_id', 'tenants', ['tenant_id'], ['id']
        )
        batch.create_unique_constraint(
            'uq_country_rate_tenant_country', ['tenant_id', 'country_name']
        )


def downgrade() -> None:
    with op.batch_alter_table('country_rate_overrides') as batch:
        batch.drop_constraint('uq_country_rate_tenant_country', type_='unique')
        batch.drop_constraint('fk_country_rate_overrides_tenant_id', type_='foreignkey')
        batch.drop_index('ix_country_rate_overrides_tenant_id')
        batch.drop_index('ix_country_rate_overrides_country_name')
        batch.create_index('ix_country_rate_overrides_country_name', ['country_name'], unique=True)
        batch.drop_column('tenant_id')

    with op.batch_alter_table('pricing_configs') as batch:
        batch.drop_constraint('fk_pricing_configs_tenant_id', type_='foreignkey')
        batch.drop_index('ix_pricing_configs_tenant_id')
        batch.drop_column('tenant_id')
