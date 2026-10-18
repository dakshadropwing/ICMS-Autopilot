"""Add hubs table; FK-constrain users.hub_id, rider_applications.hub_id, shipments.hub_id

Revision ID: x0050_hubs
Revises: x0049_weight_pending_adv
Create Date: 2026-09-20 00:00:00.000000

Adds the Hub entity backing the hub-management admin feature. `users.hub_id`
and `rider_applications.hub_id` already existed as bare, unconstrained
integers holding no real data (never populated by any existing code path)
-- safe to leave as-is and just layer a nullable FK onto them with SET NULL,
no backfill needed since there is nothing meaningful to backfill.
`shipments.hub_id` is new (nullable) -- shipments have never been
attributable to a hub before; it stays empty until a future
booking/pickup-assignment flow starts writing to it.
"""
from alembic import op
import sqlalchemy as sa


revision = 'x0050_hubs'
down_revision = 'x0049_weight_pending_adv'
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    tables = insp.get_table_names()

    if 'hubs' not in tables:
        op.create_table(
            'hubs',
            sa.Column('id', sa.Integer(), primary_key=True, index=True),
            sa.Column('tenant_id', sa.Integer(), sa.ForeignKey('tenants.id'), nullable=False, index=True),
            sa.Column('name', sa.String(), nullable=False),
            sa.Column('code', sa.String(), nullable=True, index=True),
            sa.Column('address', sa.String(), nullable=True),
            sa.Column('city', sa.String(), nullable=True),
            sa.Column('state', sa.String(), nullable=True),
            sa.Column('pincode', sa.String(), nullable=True),
            sa.Column('phone', sa.String(), nullable=True),
            sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column('created_at', sa.DateTime(), nullable=True),
            sa.Column('updated_at', sa.DateTime(), nullable=True),
        )
        op.create_index('ix_hubs_tenant_active', 'hubs', ['tenant_id', 'is_active'])

    # Existing unconstrained int columns -- do NOT attempt to validate/backfill
    # their current values (never populated meaningfully). Just add the FK if missing.
    users_fks = [fk['name'] for fk in insp.get_foreign_keys('users')]
    if 'fk_users_hub_id' not in users_fks:
        with op.batch_alter_table('users') as batch_op:
            batch_op.create_foreign_key(
                'fk_users_hub_id', 'hubs', ['hub_id'], ['id'], ondelete='SET NULL'
            )

    rider_fks = [fk['name'] for fk in insp.get_foreign_keys('rider_applications')]
    if 'fk_rider_applications_hub_id' not in rider_fks:
        with op.batch_alter_table('rider_applications') as batch_op:
            batch_op.create_foreign_key(
                'fk_rider_applications_hub_id', 'hubs', ['hub_id'], ['id'], ondelete='SET NULL'
            )

    # New nullable hub_id on shipments (future-facing; not backfilled).
    shipment_cols = [c['name'] for c in insp.get_columns('shipments')]
    shipment_fks = [fk['name'] for fk in insp.get_foreign_keys('shipments')]

    if 'hub_id' not in shipment_cols:
        op.add_column('shipments', sa.Column('hub_id', sa.Integer(), nullable=True))
    if 'fk_shipments_hub_id' not in shipment_fks:
        with op.batch_alter_table('shipments') as batch_op:
            batch_op.create_foreign_key(
                'fk_shipments_hub_id', 'hubs', ['hub_id'], ['id'], ondelete='SET NULL'
            )
    shipment_indexes = [idx['name'] for idx in insp.get_indexes('shipments')]
    if 'ix_shipments_hub_id' not in shipment_indexes:
        op.create_index('ix_shipments_hub_id', 'shipments', ['hub_id'])


def downgrade() -> None:
    op.drop_index('ix_shipments_hub_id', table_name='shipments')
    with op.batch_alter_table('shipments') as batch_op:
        batch_op.drop_constraint('fk_shipments_hub_id', type_='foreignkey')
        batch_op.drop_column('hub_id')

    with op.batch_alter_table('rider_applications') as batch_op:
        batch_op.drop_constraint('fk_rider_applications_hub_id', type_='foreignkey')
    with op.batch_alter_table('users') as batch_op:
        batch_op.drop_constraint('fk_users_hub_id', type_='foreignkey')

    op.drop_index('ix_hubs_tenant_active', table_name='hubs')
    op.drop_table('hubs')
