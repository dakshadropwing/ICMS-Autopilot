"""Add latitude/longitude to hubs, is_on_duty/current_lat/lng to users, assignment_pending_reason to shipments

Revision ID: x0054_auto_assign_geo_fields
Revises: x0053_customer_product_value
Create Date: 2026-10-02 23:15:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'x0054_auto_assign_geo_fields'
down_revision = 'x0053_customer_product_value'
branch_labels = None
depends_on = None


def upgrade():
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    # 1. hubs latitude, longitude
    hub_cols = [col['name'] for col in inspector.get_columns('hubs')]
    if 'latitude' not in hub_cols:
        op.add_column('hubs', sa.Column('latitude', sa.Float(), nullable=True))
    if 'longitude' not in hub_cols:
        op.add_column('hubs', sa.Column('longitude', sa.Float(), nullable=True))

    # 2. users is_on_duty, current_lat, current_lng
    user_cols = [col['name'] for col in inspector.get_columns('users')]
    if 'is_on_duty' not in user_cols:
        op.add_column('users', sa.Column('is_on_duty', sa.Boolean(), nullable=False, server_default=sa.true()))
    if 'current_lat' not in user_cols:
        op.add_column('users', sa.Column('current_lat', sa.Float(), nullable=True))
    if 'current_lng' not in user_cols:
        op.add_column('users', sa.Column('current_lng', sa.Float(), nullable=True))

    # 3. shipments assignment_pending_reason
    shipment_cols = [col['name'] for col in inspector.get_columns('shipments')]
    if 'assignment_pending_reason' not in shipment_cols:
        op.add_column('shipments', sa.Column('assignment_pending_reason', sa.String(), nullable=True))


def downgrade():
    op.drop_column('shipments', 'assignment_pending_reason')
    op.drop_column('users', 'current_lng')
    op.drop_column('users', 'current_lat')
    op.drop_column('users', 'is_on_duty')
    op.drop_column('hubs', 'longitude')
    op.drop_column('hubs', 'latitude')
