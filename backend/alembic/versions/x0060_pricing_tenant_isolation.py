"""Add tenant_id to pricing tables for multi-tenant isolation

Revision ID: x0060_pricing_tenant_isolation
Revises: x0059_vendor_bill_awb_list
Create Date: 2026-10-11 00:00:00.000000
"""
from alembic import op
import sqlalchemy as sa

revision = 'x0060_pricing_tenant_isolation'
down_revision = 'x0059_vendor_bill_awb_list'
branch_labels = None
depends_on = None


def upgrade():
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    dialect = conn.dialect.name  # 'sqlite' in dev, 'postgresql' in prod

    # --- pricing_configs ---------------------------------------------------
    cols = [c['name'] for c in inspector.get_columns('pricing_configs')]
    if 'tenant_id' not in cols:
        op.add_column('pricing_configs', sa.Column('tenant_id', sa.Integer(), nullable=True))
        op.create_index('ix_pricing_configs_tenant_id', 'pricing_configs', ['tenant_id'], unique=False)
        # SQLite doesn't support ALTER TABLE ADD CONSTRAINT; skip on SQLite.
        if dialect != 'sqlite':
            op.create_unique_constraint('uq_pricing_configs_tenant_id', 'pricing_configs', ['tenant_id'])

    # --- country_rate_overrides --------------------------------------------
    cols = [c['name'] for c in inspector.get_columns('country_rate_overrides')]
    if 'tenant_id' not in cols:
        op.add_column('country_rate_overrides', sa.Column('tenant_id', sa.Integer(), nullable=True))
        op.create_index('ix_country_rate_overrides_tenant_id', 'country_rate_overrides', ['tenant_id'], unique=False)

        if dialect != 'sqlite':
            existing_uqs = [uc['name'] for uc in inspector.get_unique_constraints('country_rate_overrides')]
            for uc_name in existing_uqs:
                if uc_name and 'country' in uc_name.lower():
                    try:
                        op.drop_constraint(uc_name, 'country_rate_overrides', type_='unique')
                    except Exception:
                        pass

            for idx in inspector.get_indexes('country_rate_overrides'):
                if idx.get('unique') and 'country_name' in idx.get('column_names', []) and len(idx.get('column_names', [])) == 1:
                    try:
                        op.drop_index(idx['name'], 'country_rate_overrides')
                        op.create_index(idx['name'], 'country_rate_overrides', ['country_name'], unique=False)
                    except Exception:
                        pass

            op.create_unique_constraint(
                'uq_country_rate_overrides_tenant_country',
                'country_rate_overrides',
                ['tenant_id', 'country_name'],
            )

    # --- customer_pricing_rules --------------------------------------------
    cols = [c['name'] for c in inspector.get_columns('customer_pricing_rules')]
    if 'tenant_id' not in cols:
        op.add_column('customer_pricing_rules', sa.Column('tenant_id', sa.Integer(), nullable=True))
        op.create_index('ix_customer_pricing_rules_tenant_id', 'customer_pricing_rules', ['tenant_id'], unique=False)


def downgrade():
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    cols = [c['name'] for c in inspector.get_columns('customer_pricing_rules')]
    if 'tenant_id' in cols:
        op.drop_index('ix_customer_pricing_rules_tenant_id', table_name='customer_pricing_rules')
        op.drop_column('customer_pricing_rules', 'tenant_id')

    cols = [c['name'] for c in inspector.get_columns('country_rate_overrides')]
    if 'tenant_id' in cols:
        try:
            op.drop_constraint('uq_country_rate_overrides_tenant_country', 'country_rate_overrides', type_='unique')
        except Exception:
            pass
        op.drop_index('ix_country_rate_overrides_tenant_id', table_name='country_rate_overrides')
        op.drop_column('country_rate_overrides', 'tenant_id')
        # Restore old single-column unique on country_name
        op.create_unique_constraint('uq_country_rate_overrides_country_name', 'country_rate_overrides', ['country_name'])

    cols = [c['name'] for c in inspector.get_columns('pricing_configs')]
    if 'tenant_id' in cols:
        try:
            op.drop_constraint('uq_pricing_configs_tenant_id', 'pricing_configs', type_='unique')
        except Exception:
            pass
        op.drop_index('ix_pricing_configs_tenant_id', table_name='pricing_configs')
        op.drop_column('pricing_configs', 'tenant_id')
