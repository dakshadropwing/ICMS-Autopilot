"""Add pickup_notes to shipments and hub_id to vendor_bills

Revision ID: x0056_add_pickup_notes_and_vendor_bill_hub_id
Revises: x0055_add_handover_photo_url
Create Date: 2026-10-05 18:45:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'x0056_pickup_notes_hub_id'
down_revision = 'x0055_add_handover_photo_url'
branch_labels = None
depends_on = None


def upgrade():
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    shipment_cols = [col['name'] for col in inspector.get_columns('shipments')]
    if 'pickup_notes' not in shipment_cols:
        op.add_column('shipments', sa.Column('pickup_notes', sa.Text(), nullable=True))

    vendor_bill_cols = [col['name'] for col in inspector.get_columns('vendor_bills')]
    if 'hub_id' not in vendor_bill_cols:
        with op.batch_alter_table('vendor_bills') as batch_op:
            batch_op.add_column(sa.Column('hub_id', sa.Integer(), sa.ForeignKey('hubs.id', name='fk_vendor_bills_hub_id'), nullable=True))


def downgrade():
    conn = op.get_bind()
    inspector = sa.inspect(conn)

    shipment_cols = [col['name'] for col in inspector.get_columns('shipments')]
    if 'pickup_notes' in shipment_cols:
        op.drop_column('shipments', 'pickup_notes')

    vendor_bill_cols = [col['name'] for col in inspector.get_columns('vendor_bills')]
    if 'hub_id' in vendor_bill_cols:
        op.drop_column('vendor_bills', 'hub_id')
