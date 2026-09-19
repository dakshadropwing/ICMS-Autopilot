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
    # postgresql_where/sqlite_where need a SQL expression, not a raw string —
    # SQLite's DDL compiler calls _compiler_dispatch on it directly (Postgres's
    # dialect happens to tolerate a bare string here, SQLite's does not).
    where_clause = text("transaction_type = 'credit' AND reference_id IS NOT NULL")
    op.create_index(
        'ix_wallet_tx_unique_credit_reference',
        'wallet_transactions',
        ['user_id', 'reference_id'],
        unique=True,
        postgresql_where=where_clause,
        sqlite_where=where_clause,
    )


def downgrade() -> None:
    op.drop_index('ix_wallet_tx_unique_credit_reference', table_name='wallet_transactions')
