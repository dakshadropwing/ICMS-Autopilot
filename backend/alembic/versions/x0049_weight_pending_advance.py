"""Add weight_pending/advance_amount/balance_due to shipments + shipment_balance_payments ledger

Revision ID: x0049_weight_pending_adv
Revises: x0048_sender_addr_pending
Create Date: 2026-09-21 00:00:00.000000

Backs the "book without knowing exact weight/dimensions" flow: the
customer is charged an advance estimate at booking, then owes a
balance once ops re-weighs the package and reprices. The ledger table
records how that balance was eventually collected (UPI/wallet/cash).
"""
from alembic import op
import sqlalchemy as sa


revision = 'x0049_weight_pending_adv'
down_revision = 'x0048_sender_addr_pending'
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    cols = [c['name'] for c in insp.get_columns('shipments')]
    tables = insp.get_table_names()

    if 'weight_pending' not in cols:
        op.add_column('shipments', sa.Column('weight_pending', sa.Boolean(), nullable=True, server_default=sa.false()))
        op.create_index('ix_shipments_weight_pending', 'shipments', ['weight_pending'])
    if 'advance_amount' not in cols:
        op.add_column('shipments', sa.Column('advance_amount', sa.Float(), nullable=True))
    if 'balance_due' not in cols:
        op.add_column('shipments', sa.Column('balance_due', sa.Float(), nullable=True, server_default='0.0'))

    if 'shipment_balance_payments' not in tables:
        op.create_table(
            'shipment_balance_payments',
            sa.Column('id', sa.Integer(), primary_key=True, index=True),
            sa.Column('shipment_id', sa.Integer(), sa.ForeignKey('shipments.id', ondelete='CASCADE'), nullable=False, index=True),
            sa.Column('amount', sa.Float(), nullable=False),
            sa.Column('method', sa.String(length=20), nullable=False),
            sa.Column('status', sa.String(length=20), nullable=False, server_default='pending', index=True),
            sa.Column('razorpay_order_id', sa.String(), nullable=True, index=True),
            sa.Column('razorpay_payment_id', sa.String(), nullable=True),
            sa.Column('wallet_transaction_id', sa.Integer(), sa.ForeignKey('wallet_transactions.id'), nullable=True),
            sa.Column('recorded_by_user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='SET NULL'), nullable=True),
            sa.Column('notes', sa.Text(), nullable=True),
            sa.Column('created_at', sa.DateTime(), nullable=True),
            sa.Column('paid_at', sa.DateTime(), nullable=True),
        )


def downgrade() -> None:
    op.drop_table('shipment_balance_payments')
    op.drop_column('shipments', 'balance_due')
    op.drop_column('shipments', 'advance_amount')
    op.drop_index('ix_shipments_weight_pending', table_name='shipments')
    op.drop_column('shipments', 'weight_pending')
