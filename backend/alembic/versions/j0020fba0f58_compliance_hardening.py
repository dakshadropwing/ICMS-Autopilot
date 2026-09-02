"""compliance hardening, wallet, incentives, and surcharges

Revision ID: j0020fba0f58
Revises: i0019fba0f57
Create Date: 2026-08-31 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'j0020fba0f58'
down_revision: Union[str, None] = 'i0019fba0f57'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)
    
    # 1. Shipments columns
    existing_shipment_cols = {c['name'] for c in insp.get_columns('shipments')}
    cols_to_add = [
        ('remote_area_surcharge', sa.Column('remote_area_surcharge', sa.Float(), server_default='0.0', nullable=True)),
        ('medicine_surcharge', sa.Column('medicine_surcharge', sa.Float(), server_default='0.0', nullable=True)),
        ('electronics_surcharge', sa.Column('electronics_surcharge', sa.Float(), server_default='0.0', nullable=True)),
        ('is_remote_area', sa.Column('is_remote_area', sa.Boolean(), server_default=sa.text('false'), nullable=True)),
        ('wallet_amount_used', sa.Column('wallet_amount_used', sa.Float(), server_default='0.0', nullable=True)),
        ('verified_scale_weight', sa.Column('verified_scale_weight', sa.Float(), nullable=True)),
        ('weight_mismatch_pct', sa.Column('weight_mismatch_pct', sa.Float(), nullable=True)),
        ('scale_photo_url', sa.Column('scale_photo_url', sa.String(), nullable=True)),
        ('package_photo_url', sa.Column('package_photo_url', sa.String(), nullable=True)),
    ]
    for col_name, col in cols_to_add:
        if col_name not in existing_shipment_cols:
            op.add_column('shipments', col)

    # 2. Wallet Accounts
    existing_tables = insp.get_table_names()
    if 'wallet_accounts' not in existing_tables:
        op.create_table(
            'wallet_accounts',
            sa.Column('id', sa.Integer(), primary_key=True),
            sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id'), unique=True, nullable=False),
            sa.Column('balance', sa.Float(), default=0.0, nullable=False),
            sa.Column('currency', sa.String(length=10), server_default='INR', nullable=False),
            sa.Column('is_active', sa.Boolean(), server_default=sa.text('true'), nullable=False),
            sa.Column('created_at', sa.DateTime(), nullable=True),
            sa.Column('updated_at', sa.DateTime(), nullable=True),
        )

    # 3. Wallet Transactions
    if 'wallet_transactions' not in existing_tables:
        op.create_table(
            'wallet_transactions',
            sa.Column('id', sa.Integer(), primary_key=True),
            sa.Column('wallet_id', sa.Integer(), sa.ForeignKey('wallet_accounts.id'), nullable=False),
            sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id'), nullable=False),
            sa.Column('amount', sa.Float(), nullable=False),
            sa.Column('transaction_type', sa.String(length=50), nullable=False),
            sa.Column('reference_id', sa.String(length=100), nullable=True),
            sa.Column('description', sa.Text(), nullable=True),
            sa.Column('balance_after', sa.Float(), nullable=False),
            sa.Column('created_at', sa.DateTime(), nullable=True),
        )

    # 4. Staff Incentives
    if 'staff_incentives' not in existing_tables:
        op.create_table(
            'staff_incentives',
            sa.Column('id', sa.Integer(), primary_key=True),
            sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id'), nullable=False),
            sa.Column('shipment_id', sa.Integer(), sa.ForeignKey('shipments.id'), nullable=True),
            sa.Column('role', sa.String(length=50), server_default='pickup_executive', nullable=True),
            sa.Column('event_type', sa.String(length=50), nullable=False),
            sa.Column('amount', sa.Float(), nullable=False, server_default='0.0'),
            sa.Column('status', sa.String(length=50), server_default='accrued', nullable=True),
            sa.Column('notes', sa.Text(), nullable=True),
            sa.Column('created_at', sa.DateTime(), nullable=True),
            sa.Column('paid_at', sa.DateTime(), nullable=True),
        )


def downgrade() -> None:
    pass
