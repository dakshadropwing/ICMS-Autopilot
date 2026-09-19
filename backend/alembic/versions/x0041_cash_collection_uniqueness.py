"""Add partial unique index preventing duplicate settled cash collections

Revision ID: x0041_cash_collection_uniq
Revises: x0040_wallet_refund_idem
Create Date: 2026-09-19 00:00:00.000000

Defense-in-depth for cash_service.verify_cash_otp, which now locks the shipment
row and re-checks for an existing collection before inserting. This guarantees
at the database level that a single shipment can have at most one OTP-verified
cash collection, even if two collectors race the same OTP.
"""
from alembic import op
from sqlalchemy import text


revision = 'x0041_cash_collection_uniq'
down_revision = 'x0040_wallet_refund_idem'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Raw strings break SQLite's DDL compiler here — see x0039 for the
    # explanation. Use a SQL expression instead (each dialect gets its own
    # boolean literal spelling, so these can't share one text() object).
    op.create_index(
        'ix_cash_tx_unique_verified_shipment',
        'cash_transactions',
        ['shipment_id'],
        unique=True,
        postgresql_where=text("is_otp_verified = true"),
        sqlite_where=text("is_otp_verified = 1"),
    )


def downgrade() -> None:
    op.drop_index('ix_cash_tx_unique_verified_shipment', table_name='cash_transactions')
