"""Add partial unique index preventing duplicate wallet refund credits

Revision ID: x0040_wallet_refund_idem
Revises: x0039_wallet_topup_idem
Create Date: 2026-09-19 00:00:00.000000

Defense-in-depth for the cancellation refund flow (shipments.update_shipment_status
-> _refund_on_cancel). The refund is already idempotent at the application layer
(credit_wallet re-checks (user_id, reference_id, transaction_type) under a row
lock, and the refund reference is the stable ``refund:{booking_number}``), but a
DB-level partial unique guarantees a paid shipment can never be refunded twice
even under a race that slips past the application check.

Mirrors x0039 (which covers 'credit' top-ups); this one covers 'refund'.
"""
from alembic import op


revision = 'x0040_wallet_refund_idem'
down_revision = 'x0039_wallet_topup_idem'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index(
        'ix_wallet_tx_unique_refund_reference',
        'wallet_transactions',
        ['user_id', 'reference_id'],
        unique=True,
        postgresql_where="transaction_type = 'refund' AND reference_id IS NOT NULL",
        sqlite_where="transaction_type = 'refund' AND reference_id IS NOT NULL",
    )


def downgrade() -> None:
    op.drop_index('ix_wallet_tx_unique_refund_reference', table_name='wallet_transactions')
