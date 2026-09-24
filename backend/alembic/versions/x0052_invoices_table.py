"""create invoices table for performa invoices

Revision ID: x0052_invoices_table
Revises: x0051_hub_capacity
Create Date: 2026-09-22 19:07:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'x0052_invoices_table'
down_revision = 'x0051_hub_capacity'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'invoices',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('tenant_id', sa.Integer(), nullable=False),
        sa.Column('shipment_id', sa.Integer(), nullable=False),
        sa.Column('invoice_number', sa.String(), nullable=False),
        sa.Column('invoice_date', sa.Date(), nullable=False),
        sa.Column('status', sa.String(), nullable=False, server_default='draft'),
        sa.Column('confirmed_by_id', sa.Integer(), nullable=True),
        sa.Column('confirmed_at', sa.DateTime(), nullable=True),
        sa.Column('last_edited_by_id', sa.Integer(), nullable=True),
        sa.Column('last_edited_at', sa.DateTime(), nullable=True),
        sa.Column('shipper_name', sa.String(), nullable=False),
        sa.Column('shipper_address', sa.Text(), nullable=False),
        sa.Column('shipper_phone', sa.String(), nullable=True),
        sa.Column('shipper_aadhar', sa.String(), nullable=True),
        sa.Column('consignee_name', sa.String(), nullable=False),
        sa.Column('consignee_address', sa.Text(), nullable=False),
        sa.Column('consignee_phone', sa.String(), nullable=True),
        sa.Column('date_of_invoice', sa.String(), nullable=True),
        sa.Column('airwaybill_no', sa.String(), nullable=True),
        sa.Column('country_of_origin', sa.String(), nullable=False, server_default='India'),
        sa.Column('final_destination', sa.String(), nullable=False),
        sa.Column('no_of_boxes', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('total_weight', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('items_json', sa.Text(), nullable=False, server_default='[]'),
        sa.Column('grand_total', sa.Float(), nullable=False, server_default='0.0'),
        sa.Column('amount_in_words', sa.String(), nullable=True),
        sa.Column('currency', sa.String(), nullable=False, server_default='INR'),
        sa.Column('declaration_statement', sa.Text(), nullable=False),
        sa.Column('signature_label', sa.String(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(['tenant_id'], ['tenants.id'], ),
        sa.ForeignKeyConstraint(['shipment_id'], ['shipments.id'], ),
        sa.ForeignKeyConstraint(['confirmed_by_id'], ['users.id'], ),
        sa.ForeignKeyConstraint(['last_edited_by_id'], ['users.id'], ),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('invoice_number'),
        sa.UniqueConstraint('shipment_id'),
    )
    op.create_index('ix_invoices_id', 'invoices', ['id'], unique=False)
    op.create_index('ix_invoices_tenant_id', 'invoices', ['tenant_id'], unique=False)
    op.create_index('ix_invoices_shipment_id', 'invoices', ['shipment_id'], unique=False)
    op.create_index('ix_invoices_invoice_number', 'invoices', ['invoice_number'], unique=False)
    op.create_index('ix_invoices_status', 'invoices', ['status'], unique=False)
    op.create_index('ix_invoices_tenant_status_created', 'invoices', ['tenant_id', 'status', 'created_at'], unique=False)


def downgrade():
    op.drop_index('ix_invoices_tenant_status_created', table_name='invoices')
    op.drop_index('ix_invoices_status', table_name='invoices')
    op.drop_index('ix_invoices_invoice_number', table_name='invoices')
    op.drop_index('ix_invoices_shipment_id', table_name='invoices')
    op.drop_index('ix_invoices_tenant_id', table_name='invoices')
    op.drop_index('ix_invoices_id', table_name='invoices')
    op.drop_table('invoices')
