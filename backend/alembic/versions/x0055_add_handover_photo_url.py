"""Add handover_photo_url to shipments

Revision ID: x0055_add_handover_photo_url
Revises: x0054_auto_assign_geo_fields
Create Date: 2026-10-05 08:15:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'x0055_add_handover_photo_url'
down_revision = 'x0054_auto_assign_geo_fields'
branch_labels = None
depends_on = None


def upgrade():
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    shipment_cols = [col['name'] for col in inspector.get_columns('shipments')]
    if 'handover_photo_url' not in shipment_cols:
        op.add_column('shipments', sa.Column('handover_photo_url', sa.String(), nullable=True))


def downgrade():
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    shipment_cols = [col['name'] for col in inspector.get_columns('shipments')]
    if 'handover_photo_url' in shipment_cols:
        op.drop_column('shipments', 'handover_photo_url')
