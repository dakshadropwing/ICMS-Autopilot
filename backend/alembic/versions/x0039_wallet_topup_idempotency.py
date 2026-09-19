"""Add partial unique index preventing duplicate wallet top-up credits

Revision ID: x0039_wallet_topup_idem
Revises: x0038_slab_params
Create Date: 2026-09-16 00:00:00.000000

Defense-in-depth alongside the row-locking + idempotency check added in
wallet_service.py: even if two concurrent requests for the same Razorpay
order both slip past the application-level check, the database will refuse
to insert a second 'credit' transaction with the same (user_id, reference_id).
"""
from alembic import op
from sqlalchemy import text


revision = 'x0039_wallet_topup_idem'
down_revision = 'x0038_slab_params'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index(
        'ix_wallet_tx_unique_credit_reference',
        'wallet_transactions',
        ['user_id', 'reference_id'],
        unique=True,
        postgresql_where=text("transaction_type = 'credit' AND reference_id IS NOT NULL"),
        sqlite_where=text("transaction_type = 'credit' AND reference_id IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_index('ix_wallet_tx_unique_credit_reference', table_name='wallet_transactions')
