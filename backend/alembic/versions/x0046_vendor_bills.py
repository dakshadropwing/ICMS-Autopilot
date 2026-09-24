"""Add vendor_bills and vendor_bill_payments tables

Revision ID: x0046_vendor_bills
Revises: x0045_add_address_type
Create Date: 2026-09-20 00:00:00.000000

Backs app.models.vendor_bill.VendorBill / VendorBillPayment, introduced
alongside the vendor-bill management UI and API (backend/app/api/vendor_bills.py).
The models existed and the router was already wired into api/router.py before
this migration was added — without it, every /api/vendor-bills* call fails
with "no such table" / "relation does not exist".
"""
from alembic import op
import sqlalchemy as sa


revision = 'x0046_vendor_bills'
down_revision = 'x0045_add_address_type'
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    tables = insp.get_table_names()

    if 'vendor_bills' not in tables:
        op.create_table(
            'vendor_bills',
            sa.Column('id', sa.Integer(), primary_key=True, index=True),
            sa.Column('tenant_id', sa.Integer(), sa.ForeignKey('tenants.id', ondelete='CASCADE'), nullable=False, index=True, server_default='1'),

            sa.Column('vendor_code', sa.String(length=50), nullable=False, index=True),
            sa.Column('vendor_name', sa.String(length=150), nullable=False),

            sa.Column('bill_number', sa.String(length=100), nullable=False, index=True),
            sa.Column('bill_date', sa.Date(), nullable=False),
            sa.Column('due_date', sa.Date(), nullable=True),
            sa.Column('period_start', sa.Date(), nullable=True),
            sa.Column('period_end', sa.Date(), nullable=True),
            sa.Column('currency', sa.String(length=10), server_default='INR'),

            sa.Column('subtotal', sa.Float(), server_default='0.0'),
            sa.Column('tax_amount', sa.Float(), server_default='0.0'),
            sa.Column('other_charges', sa.Float(), server_default='0.0'),
            sa.Column('total_amount', sa.Float(), nullable=False, server_default='0.0'),
            sa.Column('paid_amount', sa.Float(), server_default='0.0'),
            sa.Column('balance_amount', sa.Float(), server_default='0.0'),

            sa.Column('payment_status', sa.String(length=30), server_default='unpaid', index=True),

            sa.Column('payment_method', sa.String(length=50), nullable=True),
            sa.Column('payment_reference', sa.String(length=150), nullable=True),
            sa.Column('paid_at', sa.DateTime(), nullable=True),

            sa.Column('attachment_url', sa.String(length=500), nullable=True),
            sa.Column('attachment_name', sa.String(length=255), nullable=True),
            sa.Column('notes', sa.Text(), nullable=True),
            sa.Column('awb_count', sa.Integer(), server_default='0'),

            sa.Column('created_by_user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='SET NULL'), nullable=True),
            sa.Column('created_at', sa.DateTime(), nullable=True),
            sa.Column('updated_at', sa.DateTime(), nullable=True),
        )

    if 'vendor_bill_payments' not in tables:
        op.create_table(
            'vendor_bill_payments',
            sa.Column('id', sa.Integer(), primary_key=True, index=True),
            sa.Column('vendor_bill_id', sa.Integer(), sa.ForeignKey('vendor_bills.id', ondelete='CASCADE'), nullable=False, index=True),

            sa.Column('amount_paid', sa.Float(), nullable=False),
            sa.Column('payment_method', sa.String(length=50), nullable=False, server_default='bank_transfer'),
            sa.Column('transaction_reference', sa.String(length=150), nullable=True),
            sa.Column('payment_date', sa.Date(), nullable=False),
            sa.Column('receipt_attachment_url', sa.String(length=500), nullable=True),
            sa.Column('notes', sa.Text(), nullable=True),

            sa.Column('recorded_by_user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='SET NULL'), nullable=True),
            sa.Column('created_at', sa.DateTime(), nullable=True),
        )


def downgrade() -> None:
    op.drop_table('vendor_bill_payments')
    op.drop_table('vendor_bills')
