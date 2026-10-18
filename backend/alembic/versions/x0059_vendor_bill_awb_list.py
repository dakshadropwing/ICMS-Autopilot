"""Add awb_list and manifest_no to vendor_bills

Revision ID: x0059_vendor_bill_awb_list
Revises: x0058_coupon_eligible_for
Create Date: 2026-10-10 03:22:00.000000
"""
from alembic import op
import sqlalchemy as sa

revision = 'x0059_vendor_bill_awb_list'
down_revision = 'x0058_coupon_eligible_for'
branch_labels = None
depends_on = None


def upgrade():
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    cols = [c['name'] for c in inspector.get_columns('vendor_bills')]
    
    if 'awb_list' not in cols:
        op.add_column('vendor_bills', sa.Column('awb_list', sa.Text(), nullable=True))
    
    if 'manifest_no' not in cols:
        op.add_column('vendor_bills', sa.Column('manifest_no', sa.String(length=100), nullable=True))
        op.create_index(op.f('ix_vendor_bills_manifest_no'), 'vendor_bills', ['manifest_no'], unique=False)


def downgrade():
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    cols = [c['name'] for c in inspector.get_columns('vendor_bills')]
    
    if 'manifest_no' in cols:
        op.drop_index(op.f('ix_vendor_bills_manifest_no'), table_name='vendor_bills')
        op.drop_column('vendor_bills', 'manifest_no')
        
    if 'awb_list' in cols:
        op.drop_column('vendor_bills', 'awb_list')
